import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { DataSource, EntityManager } from 'typeorm';

const KEY = /^[A-Za-z0-9_.:-]{8,128}$/;
const TTL_HOURS = 24;

export const IDEMPOTENCY_KEY_INVALID =
  'El encabezado Idempotency-Key no es válido (8 a 128 caracteres: letras, números, _ . : -).';
export const IDEMPOTENCY_KEY_REUSED = 'Esa clave de idempotencia ya se usó con otra solicitud.';
export const IDEMPOTENCY_IN_PROGRESS =
  'La misma solicitud todavía se está procesando. Intenta de nuevo en un momento.';

export type Claim = { state: 'new' } | { state: 'replay'; response: Record<string, unknown> };

/** Huella estable del cuerpo: el mismo JSON con otro orden de claves da la misma huella. */
export function requestHash(body: unknown): string {
  const canonical = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(canonical);
    if (value && typeof value === 'object') {
      return Object.fromEntries(
        Object.entries(value as Record<string, unknown>)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([k, v]) => [k, canonical(v)]),
      );
    }
    return value;
  };
  return createHash('sha256')
    .update(JSON.stringify(canonical(body)))
    .digest('hex');
}

/**
 * Clave de idempotencia por POST (adaptado de SPASystem). La primera petición reserva la clave
 * (fuera de la transacción del negocio, para que una repetición simultánea la vea); al terminar,
 * la respuesta se guarda en la MISMA transacción que crea el recurso. Una repetición con el mismo
 * cuerpo recibe esa respuesta; con otro cuerpo, 409. Si la petición falla, la clave se libera.
 */
@Injectable()
export class IdempotencyService {
  constructor(private readonly dataSource: DataSource) {}

  async claim(scope: string, key: string, hash: string): Promise<Claim> {
    if (!KEY.test(key)) {
      throw new BadRequestException(IDEMPOTENCY_KEY_INVALID);
    }
    // Limpieza de TODAS las claves vencidas (no solo esta): sin esto la tabla crece (API4).
    await this.dataSource.query('DELETE FROM idempotency_key WHERE expires_at < now()');
    const inserted = await this.dataSource.query<unknown[]>(
      `INSERT INTO idempotency_key (scope, key, request_hash, expires_at)
       VALUES ($1, $2, $3, now() + make_interval(hours => $4::int))
       ON CONFLICT DO NOTHING RETURNING key`,
      [scope, key, hash, TTL_HOURS],
    );
    if (inserted.length > 0) return { state: 'new' };
    const [row] = await this.dataSource.query<
      { request_hash: string; response: Record<string, unknown> | null }[]
    >('SELECT request_hash, response FROM idempotency_key WHERE scope = $1 AND key = $2', [
      scope,
      key,
    ]);
    if (row && row.request_hash !== hash) throw new ConflictException(IDEMPOTENCY_KEY_REUSED);
    if (!row || row.response === null) throw new ConflictException(IDEMPOTENCY_IN_PROGRESS);
    return { state: 'replay', response: row.response };
  }

  /** Guarda la respuesta; llamar con el `manager` de la transacción que crea el recurso. */
  async complete(
    manager: EntityManager,
    scope: string,
    key: string,
    statusCode: number,
    response: object,
  ): Promise<void> {
    await manager.query(
      'UPDATE idempotency_key SET status_code = $3, response = $4 WHERE scope = $1 AND key = $2',
      [scope, key, statusCode, JSON.stringify(response)],
    );
  }

  /** Libera una clave que no llegó a completarse (la petición falló). */
  async release(scope: string, key: string): Promise<void> {
    await this.dataSource.query(
      'DELETE FROM idempotency_key WHERE scope = $1 AND key = $2 AND response IS NULL',
      [scope, key],
    );
  }
}
