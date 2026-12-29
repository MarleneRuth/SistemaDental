import type { Radiograph } from '@sistema-dental/contracts';
import { startTestApp, TEST_WEB_ORIGIN, type TestApp } from './helpers';
import { insertPatient } from './patient-fixtures';

/** Archivos sintéticos: solo importan sus primeros bytes (nunca radiografías reales). */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYPj/HwADAgH/hzQrSQAAAABJRU5ErkJggg==',
  'base64',
);
const PDF = Buffer.from('%PDF-1.4\n% archivo sintético de prueba\n%%EOF\n', 'latin1');
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(32, 1)]);

/** Radiografías del paciente (V-38, PostgreSQL real). */
describe('radiografías del paciente (V-38, PostgreSQL real)', () => {
  let ctx: TestApp;
  let cookie: string;
  let patientId: string;
  let otherPatientId: string;
  let seq = 0;

  const base = (id = patientId) => `/api/v1/admin/patients/${id}/radiographs`;
  const upload = (
    file: Buffer | null,
    fields: Record<string, string> = { kind: 'panoramica', takenOn: '2026-12-01' },
    filename = 'Panorámica control.pdf',
    id = patientId,
  ) => {
    let req = ctx.http().post(base(id)).set('Origin', TEST_WEB_ORIGIN).set('Cookie', cookie);
    for (const [k, v] of Object.entries(fields)) req = req.field(k, v);
    if (file) req = req.attach('file', file, { filename, contentType: 'application/pdf' });
    return req;
  };
  const getBinary = (url: string) =>
    ctx
      .http()
      .get(url)
      .set('Cookie', cookie)
      .buffer(true)
      .parse((r, cb) => {
        const chunks: Buffer[] = [];
        r.on('data', (c: Buffer) => chunks.push(c));
        r.on('end', () => cb(null, Buffer.concat(chunks)));
      });

  async function auditRows(action: string) {
    return ctx.db.query(
      'SELECT before_json, after_json FROM audit_log WHERE action = $1 ORDER BY occurred_at',
      [action],
    );
  }

  beforeAll(async () => {
    ctx = await startTestApp();
    cookie = await ctx.loginAsDentist();
  });

  beforeEach(async () => {
    seq += 1;
    patientId = await insertPatient(ctx.db, {
      givenNames: 'Rayos',
      firstSurname: `Prueba ${String.fromCharCode(96 + seq)}`,
      phone: `7300${String(seq).padStart(4, '0')}`,
    });
    otherPatientId = await insertPatient(ctx.db, {
      givenNames: 'Otro',
      firstSurname: `Paciente ${String.fromCharCode(96 + seq)}`,
      phone: `7400${String(seq).padStart(4, '0')}`,
    });
  });

  afterAll(async () => {
    await ctx?.close();
  });

  it('sube un PDF, lo lista y lo sirve para verlo en el panel, sin caché', async () => {
    const res = await upload(PDF, {
      kind: 'panoramica',
      takenOn: '2026-12-01',
      description: '  Control general.  ',
    }).expect(201);
    const r = res.body as Radiograph;
    expect(r).toMatchObject({
      patientId,
      kind: 'panoramica',
      takenOn: '2026-12-01',
      description: 'Control general.',
      mimeType: 'application/pdf',
      fileName: 'Panorámica control.pdf',
      sizeBytes: PDF.length,
    });

    const list = await ctx.http().get(base()).set('Cookie', cookie).expect(200);
    expect(list.body).toHaveLength(1);
    expect(list.body[0]).not.toHaveProperty('bytes');

    const file = await getBinary(`${base()}/${r.id}/file`).expect(200);
    expect(file.headers['content-type']).toBe('application/pdf');
    expect(file.headers['cache-control']).toBe('private, no-store');
    expect(file.headers['x-content-type-options']).toBe('nosniff');
    expect(file.headers['content-disposition']).toMatch(/^inline;/);
    // Se puede mostrar en un marco del mismo sitio (el visor del panel), no en otro.
    expect(file.headers['content-security-policy']).toBe("frame-ancestors 'self'");
    expect(file.headers['x-frame-options']).toBe('SAMEORIGIN');
    expect(Buffer.compare(file.body as Buffer, PDF)).toBe(0);
  });

  it('solo acepta PDF, decidido por el contenido: rechaza PNG, JPEG o texto con nombre .pdf', async () => {
    const pdf = await upload(PDF, { kind: 'oclusal', takenOn: '2026-11-03' }, 'informe.png').expect(
      201,
    );
    expect(pdf.body).toMatchObject({ mimeType: 'application/pdf', fileName: 'informe.pdf' });

    const png = await upload(PNG, undefined, 'radiografia.pdf').expect(400);
    expect(png.body.message).toBe('La radiografía debe ser un archivo PDF.');
    await upload(JPEG).expect(400);
    await upload(Buffer.from('<svg onload="alert(1)"></svg>')).expect(400);
  });

  it('la descarga va como adjunto y queda auditada sin el archivo', async () => {
    const r = (await upload(PDF).expect(201)).body as Radiograph;
    const before = (await auditRows('radiograph_downloaded')).length;
    const file = await getBinary(`${base()}/${r.id}/file?download=1`).expect(200);
    expect(file.headers['content-disposition']).toMatch(/^attachment;/);
    expect(file.headers['content-security-policy']).toBe("default-src 'none'");
    expect(await auditRows('radiograph_downloaded')).toHaveLength(before + 1);

    const [uploaded] = (await auditRows('radiograph_uploaded')).slice(-1);
    expect(uploaded.after_json).toMatchObject({ kind: 'panoramica', mimeType: 'application/pdf' });
    expect(JSON.stringify(uploaded.after_json)).not.toContain(PDF.toString('base64'));
  });

  it('edita tipo, fecha y descripción, audita antes y después y no cambia el archivo', async () => {
    const r = (await upload(PDF).expect(201)).body as Radiograph;
    const res = await ctx
      .http()
      .patch(`${base()}/${r.id}`)
      .set('Origin', TEST_WEB_ORIGIN)
      .set('Cookie', cookie)
      .send({ kind: 'periapical', takenOn: '2026-11-20', description: 'Pieza 36.' })
      .expect(200);
    expect(res.body).toMatchObject({
      kind: 'periapical',
      takenOn: '2026-11-20',
      description: 'Pieza 36.',
      sizeBytes: PDF.length,
    });
    const [row] = (await auditRows('radiograph_updated')).slice(-1);
    expect(row.before_json.kind).toBe('panoramica');
    expect(row.after_json.kind).toBe('periapical');

    const cleared = await ctx
      .http()
      .patch(`${base()}/${r.id}`)
      .set('Origin', TEST_WEB_ORIGIN)
      .set('Cookie', cookie)
      .send({ description: '   ' })
      .expect(200);
    expect(cleared.body.description).toBeNull();
  });

  it('valida los datos: tipo, fecha, futuro, descripción y archivo', async () => {
    const kind = await upload(PDF, { kind: 'resonancia', takenOn: '2026-12-01' }).expect(400);
    expect(kind.body.message).toEqual(['Elige el tipo de radiografía.']);
    await upload(PDF, { kind: 'panoramica', takenOn: '01/12/2026' }).expect(400);
    const bad = await upload(PDF, { kind: 'panoramica', takenOn: '2026-02-30' }).expect(400);
    expect(bad.body.message).toBe('La fecha de la radiografía no es válida.');
    const future = await upload(PDF, { kind: 'panoramica', takenOn: '2099-01-01' }).expect(400);
    expect(future.body.message).toBe('La fecha de la radiografía no puede ser posterior a hoy.');
    await upload(PDF, {
      kind: 'panoramica',
      takenOn: '2026-12-01',
      description: 'x'.repeat(501),
    }).expect(400);
    const none = await upload(null).expect(400);
    expect(none.body.message).toBe('Elige un archivo PDF.');
    const big = Buffer.concat([PDF, Buffer.alloc(10 * 1024 * 1024)]);
    await upload(big).expect(413);
  });

  it('cada paciente ve solo sus radiografías; un paciente o archivo inexistente da 404', async () => {
    const r = (await upload(PDF).expect(201)).body as Radiograph;
    await ctx
      .http()
      .get(`${base(otherPatientId)}/${r.id}/file`)
      .set('Cookie', cookie)
      .expect(404);
    await ctx
      .http()
      .patch(`${base(otherPatientId)}/${r.id}`)
      .set('Origin', TEST_WEB_ORIGIN)
      .set('Cookie', cookie)
      .send({ kind: 'otra' })
      .expect(404);
    const empty = await ctx.http().get(base(otherPatientId)).set('Cookie', cookie).expect(200);
    expect(empty.body).toEqual([]);
    const missing = '3f2b8a4e-1c5d-4e6f-8a9b-0c1d2e3f4a5b';
    const res = await ctx.http().get(base(missing)).set('Cookie', cookie).expect(404);
    expect(res.body.message).toBe('El paciente no existe.');
    await upload(PDF, undefined, 'a.pdf', missing).expect(404);
  });

  it('exige sesión del dentista y el Origin de la web', async () => {
    await ctx.http().get(base()).expect(401);
    await ctx
      .http()
      .post(base())
      .set('Origin', TEST_WEB_ORIGIN)
      .field('kind', 'panoramica')
      .field('takenOn', '2026-12-01')
      .attach('file', PDF, { filename: 'a.pdf', contentType: 'application/pdf' })
      .expect(401);
    await ctx
      .http()
      .post(base())
      .set('Cookie', cookie)
      .field('kind', 'panoramica')
      .field('takenOn', '2026-12-01')
      .attach('file', PDF, { filename: 'a.pdf', contentType: 'application/pdf' })
      .expect(403);
  });

  it('la base exige tipo, formato y tamaño válidos y no tiene forma de borrar desde la API', async () => {
    const insert = (kind: string, mime: string, bytes: Buffer, size = bytes.length) =>
      ctx.db.query(
        `INSERT INTO patient_radiograph (patient_id, kind, taken_on, mime_type, file_name, bytes,
                                         size_bytes, sha256)
         VALUES ($1, $2, '2026-12-01', $3, 'a.pdf', $4, $5, repeat('a', 64))`,
        [patientId, kind, mime, bytes, size],
      );
    const violation = { driverError: { code: '23514' } };
    await expect(insert('resonancia', 'application/pdf', PDF)).rejects.toMatchObject(violation);
    await expect(insert('panoramica', 'image/png', PNG)).rejects.toMatchObject(violation);
    await expect(insert('panoramica', 'application/pdf', PDF, 1)).rejects.toMatchObject(violation);

    const r = (await upload(PDF).expect(201)).body as Radiograph;
    await ctx
      .http()
      .delete(`${base()}/${r.id}`)
      .set('Origin', TEST_WEB_ORIGIN)
      .set('Cookie', cookie)
      .expect(404);
  });
});
