import 'reflect-metadata';
import { Controller, Get, Module, Req } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type { Request } from 'express';
import request from 'supertest';
import { configureApp } from '../bootstrap';
import { expressTrustProxy, isTrustProxyList, type TrustProxy } from './security-options';

const VISITOR = '203.0.113.7';
const SPOOFED = '198.51.100.1';

@Controller('test')
class IpController {
  @Get('ip')
  ip(@Req() req: Request): { ip: string | undefined; protocol: string } {
    return { ip: req.ip, protocol: req.protocol };
  }
}

@Module({ controllers: [IpController] })
class IpModule {}

async function appWith(trustProxy: TrustProxy): Promise<NestExpressApplication> {
  const moduleRef = await Test.createTestingModule({ imports: [IpModule] }).compile();
  const app = configureApp(moduleRef.createNestApplication<NestExpressApplication>(), {
    allowedOrigins: ['http://localhost:3000'],
    trustProxy,
  });
  await app.init();
  return app;
}

function isLoopback(ip: string | undefined): boolean {
  return ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';
}

describe('isTrustProxyList', () => {
  it('acepta palabras clave, IPs y redes CIDR separadas por coma', () => {
    expect(isTrustProxyList('loopback')).toBe(true);
    expect(isTrustProxyList('loopback, 10.0.0.0/8, ::1, fd00::/8')).toBe(true);
    expect(isTrustProxyList('127.0.0.1')).toBe(true);
  });

  it('rechaza texto que no es una dirección', () => {
    expect(isTrustProxyList('quizas')).toBe(false);
    expect(isTrustProxyList('')).toBe(false);
    expect(isTrustProxyList('loopback,')).toBe(false);
    expect(isTrustProxyList('10.0.0.0/33')).toBe(false);
    expect(isTrustProxyList('10.0.0.0/8/1')).toBe(false);
    expect(isTrustProxyList('300.0.0.1')).toBe(false);
  });
});

describe('expressTrustProxy', () => {
  it('true sigue siendo un salto; false y números pasan igual; el texto se vuelve lista', () => {
    expect(expressTrustProxy(true)).toBe(1);
    expect(expressTrustProxy(false)).toBe(false);
    expect(expressTrustProxy(2)).toBe(2);
    expect(expressTrustProxy('loopback, 10.0.0.1')).toEqual(['loopback', '10.0.0.1']);
  });
});

describe('IP del visitante según TRUST_PROXY', () => {
  const apps: NestExpressApplication[] = [];
  let loopback: NestExpressApplication;
  let none: NestExpressApplication;
  let oneHop: NestExpressApplication;

  beforeAll(async () => {
    loopback = await appWith('loopback');
    none = await appWith(false);
    oneHop = await appWith(true);
    apps.push(loopback, none, oneHop);
  });

  afterAll(async () => {
    await Promise.all(apps.map((app) => app.close()));
  });

  const get = (app: NestExpressApplication, xff?: string) => {
    const req = request(app.getHttpServer()).get('/api/v1/test/ip');
    if (xff !== undefined) req.set('X-Forwarded-For', xff).set('X-Forwarded-Proto', 'https');
    return req.expect(200);
  };

  describe('loopback (Nginx en el mismo servidor)', () => {
    it('toma la IP que pone Nginx y el protocolo https', async () => {
      const res = await get(loopback, VISITOR);
      expect(res.body).toEqual({ ip: VISITOR, protocol: 'https' });
    });

    it('con un salto más por 127.0.0.1 (proxy de Next) sigue viendo al visitante', async () => {
      const res = await get(loopback, `${VISITOR}, 127.0.0.1`);
      expect(res.body.ip).toBe(VISITOR);
    });

    it('ignora una IP falsa que el visitante agregue al inicio', async () => {
      const res = await get(loopback, `${SPOOFED}, ${VISITOR}`);
      expect(res.body.ip).toBe(VISITOR);
    });

    it('sin cabecera, la IP es la de la conexión', async () => {
      const res = await get(loopback);
      expect(isLoopback(res.body.ip)).toBe(true);
      expect(res.body.protocol).toBe('http');
    });
  });

  it('false ignora X-Forwarded-For por completo', async () => {
    const res = await get(none, VISITOR);
    expect(isLoopback(res.body.ip)).toBe(true);
    expect(res.body.protocol).toBe('http');
  });

  it('true (un salto) confunde al visitante con el proxy de Next: por eso loopback', async () => {
    const res = await get(oneHop, `${VISITOR}, 127.0.0.1`);
    expect(res.body.ip).toBe('127.0.0.1');
  });
});
