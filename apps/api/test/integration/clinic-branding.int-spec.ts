import type { ClinicSettings, PublicClinicInfo } from '@sistema-dental/contracts';
import { startTestApp, TEST_WEB_ORIGIN, type TestApp } from './helpers';

/** PNG de 1×1 px, JPEG y WebP mínimos: solo importan sus primeros bytes. */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYPj/HwADAgH/hzQrSQAAAABJRU5ErkJggg==',
  'base64',
);
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(32, 1)]);
const WEBP = Buffer.concat([
  Buffer.from('RIFF'),
  Buffer.from([0x20, 0, 0, 0]),
  Buffer.from('WEBPVP8 '),
  Buffer.alloc(20, 2),
]);

/**
 * Marca del portal configurable (V-37, PostgreSQL real): eslogan, redes sociales e imágenes de
 * portada, logo e ícono guardadas en la base.
 */
describe('marca del portal (V-37, PostgreSQL real)', () => {
  let ctx: TestApp;
  let cookie: string;

  const ADMIN = '/api/v1/admin/clinic-settings';
  const patch = (body: object) =>
    ctx.http().patch(ADMIN).set('Origin', TEST_WEB_ORIGIN).set('Cookie', cookie).send(body);
  const upload = (kind: string, bytes: Buffer, filename = 'foto.png', contentType = 'image/png') =>
    ctx
      .http()
      .put(`${ADMIN}/images/${kind}`)
      .set('Origin', TEST_WEB_ORIGIN)
      .set('Cookie', cookie)
      .attach('file', bytes, { filename, contentType });
  const remove = (kind: string) =>
    ctx
      .http()
      .delete(`${ADMIN}/images/${kind}`)
      .set('Origin', TEST_WEB_ORIGIN)
      .set('Cookie', cookie);

  /** audit_log es solo de inserción: cada prueba mira lo agregado desde que empezó. */
  const baseline: Record<string, number> = {};
  async function allAuditRows(entityType: string) {
    return ctx.db.query(
      `SELECT action, before_json, after_json FROM audit_log
        WHERE entity_type = $1 ORDER BY occurred_at`,
      [entityType],
    );
  }
  async function auditRows(entityType: string) {
    return (await allAuditRows(entityType)).slice(baseline[entityType] ?? 0);
  }

  beforeAll(async () => {
    ctx = await startTestApp();
    cookie = await ctx.loginAsDentist();
  });

  beforeEach(async () => {
    await ctx.db.query('DELETE FROM clinic_image');
    await ctx.db.query(
      `UPDATE clinic_settings SET slogan = NULL, slogan_highlight = NULL,
         facebook_url = NULL, instagram_url = NULL, tiktok_url = NULL`,
    );
    for (const type of ['clinic_settings', 'clinic_image']) {
      baseline[type] = (await allAuditRows(type)).length;
    }
  });

  afterAll(async () => {
    await ctx?.db.query('DELETE FROM clinic_image');
    await ctx?.close();
  });

  describe('eslogan y redes', () => {
    it('guarda eslogan y redes sin espacios de más, los muestra en el portal y los audita', async () => {
      const res = await patch({
        slogan: '  Sonrisas sanas,  ',
        sloganHighlight: ' para toda la familia. ',
        facebookUrl: ' https://www.facebook.com/consultorio.prueba ',
        instagramUrl: 'https://instagram.com/consultorio.prueba',
        tiktokUrl: 'https://www.tiktok.com/@consultorio.prueba',
      }).expect(200);
      expect(res.body).toMatchObject({
        slogan: 'Sonrisas sanas,',
        sloganHighlight: 'para toda la familia.',
        socials: {
          facebook: 'https://www.facebook.com/consultorio.prueba',
          instagram: 'https://instagram.com/consultorio.prueba',
          tiktok: 'https://www.tiktok.com/@consultorio.prueba',
        },
      } satisfies Partial<ClinicSettings>);

      const pub = (await ctx.http().get('/api/v1/clinic').expect(200)).body as PublicClinicInfo;
      expect(pub.slogan).toBe('Sonrisas sanas,');
      expect(pub.socials.tiktok).toBe('https://www.tiktok.com/@consultorio.prueba');

      const rows = await auditRows('clinic_settings');
      const last = rows[rows.length - 1];
      expect(last.after_json.slogan).toBe('Sonrisas sanas,');
      expect(last.after_json.socials.facebook).toBe('https://www.facebook.com/consultorio.prueba');
    });

    it('un texto vacío vuelve a null (eslogan por defecto, red oculta)', async () => {
      await patch({ slogan: 'Algo', facebookUrl: 'https://facebook.com/x' }).expect(200);
      const res = await patch({ slogan: '  ', facebookUrl: '' }).expect(200);
      expect(res.body.slogan).toBeNull();
      expect(res.body.socials.facebook).toBeNull();
    });

    it('rechaza un enlace de otra red, sin https o que no es enlace (400)', async () => {
      const wrong = await patch({ facebookUrl: 'https://instagram.com/x' }).expect(400);
      expect(wrong.body.message).toEqual([
        'El enlace de Facebook debe empezar con https:// y ser de Facebook.',
      ]);
      await patch({ instagramUrl: 'http://instagram.com/x' }).expect(400);
      await patch({ tiktokUrl: 'javascript:alert(1)' }).expect(400);
      await patch({ tiktokUrl: 'https://tiktok.com.evil.test/@x' }).expect(400);
    });

    it('rechaza un eslogan o una parte destacada demasiado larga (400)', async () => {
      const res = await patch({ slogan: 'x'.repeat(121) }).expect(400);
      expect(res.body.message).toEqual(['El eslogan admite hasta 120 caracteres.']);
      await patch({ sloganHighlight: 'x'.repeat(61) }).expect(400);
    });

    it('la base exige https en las redes, sin pasar por la API', async () => {
      await expect(
        ctx.db.query(`UPDATE clinic_settings SET facebook_url = 'http://facebook.com/x'`),
      ).rejects.toMatchObject({ driverError: { code: '23514' } });
    });
  });

  describe('imágenes', () => {
    it('sube la portada, la sirve con su tipo y versión, y la audita sin los bytes', async () => {
      const res = await upload('hero', PNG).expect(200);
      const version = (res.body as ClinicSettings).images.hero;
      expect(version).toMatch(/^[0-9a-f]{16}$/);
      expect(res.body.images).toMatchObject({ logo: null, icon: null });

      const pub = (await ctx.http().get('/api/v1/clinic').expect(200)).body as PublicClinicInfo;
      expect(pub.images.hero).toBe(version);

      const img = await ctx
        .http()
        .get(`/api/v1/clinic/images/hero?v=${version}`)
        .buffer(true)
        .parse((r, cb) => {
          const chunks: Buffer[] = [];
          r.on('data', (c: Buffer) => chunks.push(c));
          r.on('end', () => cb(null, Buffer.concat(chunks)));
        })
        .expect(200);
      expect(img.headers['content-type']).toBe('image/png');
      expect(img.headers['x-content-type-options']).toBe('nosniff');
      expect(img.headers['cache-control']).toContain('immutable');
      expect(img.headers.etag).toBe(`"${version}"`);
      expect(Buffer.compare(img.body as Buffer, PNG)).toBe(0);

      const old = await ctx.http().get('/api/v1/clinic/images/hero?v=vieja').expect(200);
      expect(old.headers['cache-control']).toBe('public, max-age=300');
      await ctx
        .http()
        .get('/api/v1/clinic/images/hero')
        .set('If-None-Match', `"${version}"`)
        .expect(304);

      const [row] = await auditRows('clinic_image');
      expect(row.action).toBe('clinic_image_updated');
      expect(row.after_json).toEqual({
        kind: 'hero',
        mimeType: 'image/png',
        sizeBytes: PNG.length,
        sha256: expect.stringMatching(/^[0-9a-f]{64}$/),
      });
    });

    it('decide el tipo por el contenido: acepta JPEG y WebP, rechaza un texto con nombre .png', async () => {
      await upload('logo', JPEG, 'logo.jpg', 'image/jpeg').expect(200);
      await upload('icon', WEBP, 'icono.webp', 'image/webp').expect(200);
      const img = await ctx.http().get('/api/v1/clinic/images/icon').expect(200);
      expect(img.headers['content-type']).toBe('image/webp');

      const fake = await upload('hero', Buffer.from('<svg onload="alert(1)"></svg>')).expect(400);
      expect(fake.body.message).toBe('La imagen debe ser PNG, JPG o WebP.');
    });

    it('subir la misma imagen otra vez no deja otra auditoría', async () => {
      await upload('logo', PNG).expect(200);
      await upload('logo', PNG).expect(200);
      expect(await auditRows('clinic_image')).toHaveLength(1);
    });

    it('respeta el tope de cada imagen', async () => {
      const big = Buffer.concat([PNG, Buffer.alloc(1024 * 1024)]);
      const res = await upload('logo', big).expect(400);
      expect(res.body.message).toBe('Logo: el archivo supera 1 MB.');
      await upload('hero', big).expect(200);
      await upload('hero', Buffer.concat([PNG, Buffer.alloc(2 * 1024 * 1024)])).expect(413);
    });

    it('sin archivo responde 400; una imagen que no existe, 404', async () => {
      const res = await ctx
        .http()
        .put(`${ADMIN}/images/hero`)
        .set('Origin', TEST_WEB_ORIGIN)
        .set('Cookie', cookie)
        .expect(400);
      expect(res.body.message).toBe('Elige un archivo de imagen.');
      await upload('fondo', PNG).expect(404);
      await ctx.http().get('/api/v1/clinic/images/fondo').expect(404);
      await ctx.http().get('/api/v1/clinic/images/hero').expect(404);
    });

    it('exige sesión del dentista y el Origin de la web', async () => {
      await ctx
        .http()
        .put(`${ADMIN}/images/hero`)
        .set('Origin', TEST_WEB_ORIGIN)
        .attach('file', PNG, { filename: 'a.png', contentType: 'image/png' })
        .expect(401);
      await ctx
        .http()
        .put(`${ADMIN}/images/hero`)
        .set('Cookie', cookie)
        .attach('file', PNG, { filename: 'a.png', contentType: 'image/png' })
        .expect(403);
      await ctx.http().delete(`${ADMIN}/images/hero`).set('Origin', TEST_WEB_ORIGIN).expect(401);
    });

    it('quitar la imagen vuelve a la por defecto y lo audita', async () => {
      await upload('hero', PNG).expect(200);
      const res = await remove('hero').expect(200);
      expect(res.body.images.hero).toBeNull();
      await ctx.http().get('/api/v1/clinic/images/hero').expect(404);
      await remove('hero').expect(200);
      const rows = await auditRows('clinic_image');
      expect(rows.map((r: { action: string }) => r.action)).toEqual([
        'clinic_image_updated',
        'clinic_image_removed',
      ]);
    });

    it('la base rechaza tipos, nombres o tamaños fuera de regla', async () => {
      const insert = (kind: string, mime: string, bytes: Buffer, size = bytes.length) =>
        ctx.db.query(
          `INSERT INTO clinic_image (kind, mime_type, bytes, size_bytes, sha256)
           VALUES ($1, $2, $3, $4, repeat('a', 64))`,
          [kind, mime, bytes, size],
        );
      const violation = { driverError: { code: '23514' } };
      await expect(insert('fondo', 'image/png', PNG)).rejects.toMatchObject(violation);
      await expect(insert('hero', 'image/svg+xml', PNG)).rejects.toMatchObject(violation);
      await expect(insert('hero', 'image/png', PNG, 1)).rejects.toMatchObject(violation);
      await expect(insert('icon', 'image/png', Buffer.alloc(512 * 1024 + 1))).rejects.toMatchObject(
        violation,
      );
    });
  });
});
