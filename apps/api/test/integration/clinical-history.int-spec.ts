import { emptyClinicalChart, type ClinicalChart } from '@sistema-dental/contracts';
import { startTestApp, TEST_WEB_ORIGIN, type TestApp } from './helpers';
import { insertPatient } from './patient-fixtures';

/** Historia clínica por versiones (T-15) con PostgreSQL real. Datos inventados. */
describe('historia clínica por versiones (T-15, PostgreSQL real)', () => {
  let ctx: TestApp;
  let cookie: string;
  let patientId: string;

  const content = (over: object = {}) => ({
    anamnesis: 'Sin alergias conocidas.',
    dentalIndexType: 'CPO-D',
    dentalIndexValue: '3',
    diagnosis: 'Caries en 36',
    chart: emptyClinicalChart(),
    ...over,
  });
  const chart = (over: Partial<ClinicalChart> = {}): ClinicalChart => ({
    ...emptyClinicalChart(),
    ...over,
  });
  const url = (id = patientId) => `/api/v1/admin/patients/${id}/clinical-history`;
  const save = (body: unknown, id = patientId) =>
    ctx
      .http()
      .put(url(id))
      .set('Origin', TEST_WEB_ORIGIN)
      .set('Cookie', cookie)
      .send(body as object);
  const read = (id = patientId) => ctx.http().get(url(id)).set('Cookie', cookie);

  async function newPatient(name: string, phone: string): Promise<string> {
    const [givenNames = '', ...rest] = name.split(' ');
    return insertPatient(ctx.db, {
      givenNames,
      firstSurname: rest.join(' ') || givenNames,
      phone,
      origin: 'web',
    });
  }

  beforeAll(async () => {
    ctx = await startTestApp();
    cookie = await ctx.loginAsDentist();
    patientId = await newPatient('Paciente Historia', '75800001');
  });
  afterAll(async () => {
    await ctx?.close();
  });

  it('exige sesión en las tres rutas y valida los datos', async () => {
    await ctx.http().get(url()).expect(401);
    await ctx.http().get(`${url()}/versions/1`).expect(401);
    await ctx.http().put(url()).set('Origin', TEST_WEB_ORIGIN).send(content()).expect(401);
    await read('no-es-uuid').expect(400);
    await read('3f2b8a4e-1c5d-4e6f-8a9b-0c1d2e3f4a5b').expect(404);
    await save(content(), '3f2b8a4e-1c5d-4e6f-8a9b-0c1d2e3f4a5b').expect(404);
    await save({ ...content(), anamnesis: 5 }).expect(400);
    await save({ anamnesis: 'x' }).expect(400);
    await save(content({ anamnesis: 'a'.repeat(5001) })).expect(400);
    await save(content({ diagnosis: 'a'.repeat(2001) })).expect(400);
    await save(content({ dentalIndexType: 'a'.repeat(41) })).expect(400);
    // Sin ficha o con ficha inválida
    const noChart: Record<string, unknown> = content();
    delete noChart.chart;
    await save(noChart).expect(400);
    await save(content({ chart: 'x' })).expect(400);
  });

  it('sin historia: vigente nula y ninguna versión; guardar todo vacío no crea nada', async () => {
    const res = await read().expect(200);
    expect(res.body).toEqual({ current: null, versions: [] });
    const empty = await save(
      content({
        anamnesis: ' ',
        dentalIndexType: '',
        dentalIndexValue: '',
        diagnosis: '\n',
        chart: chart({ consultationReason: '  ' }),
      }),
    ).expect(200);
    expect(empty.body).toEqual({ saved: false, current: null });
  });

  it('la primera versión es la 1 y guarda quién la hizo', async () => {
    const res = await save(content({ anamnesis: '  Sin alergias conocidas.  ' })).expect(200);
    expect(res.body.saved).toBe(true);
    expect(res.body.current).toMatchObject({
      versionNumber: 1,
      anamnesis: 'Sin alergias conocidas.',
      dentalIndexType: 'CPO-D',
      diagnosis: 'Caries en 36',
    });
    expect(typeof res.body.current.createdByName).toBe('string');
  });

  it('guardar sin cambios (aunque cambien solo espacios) no crea versión', async () => {
    const res = await save(content({ diagnosis: '  Caries en 36 \r\n' })).expect(200);
    expect(res.body).toMatchObject({ saved: false, current: { versionNumber: 1 } });
    const [{ n }] = await ctx.db.query(
      'SELECT count(*)::int AS n FROM clinical_version v JOIN clinical_record r ON r.id = v.clinical_record_id WHERE r.patient_id = $1',
      [patientId],
    );
    expect(n).toBe(1);
  });

  it('un cambio crea la versión 2 y la 1 queda intacta y consultable', async () => {
    const res = await save(content({ diagnosis: 'Caries en 36 y 37' })).expect(200);
    expect(res.body).toMatchObject({ saved: true, current: { versionNumber: 2 } });

    const history = await read().expect(200);
    expect(history.body.current).toMatchObject({
      versionNumber: 2,
      diagnosis: 'Caries en 36 y 37',
    });
    expect(history.body.versions.map((v: { versionNumber: number }) => v.versionNumber)).toEqual([
      2, 1,
    ]);
    // La lista no trae contenido clínico
    expect(JSON.stringify(history.body.versions)).not.toMatch(/Caries|alergias/);

    const old = await ctx.http().get(`${url()}/versions/1`).set('Cookie', cookie).expect(200);
    expect(old.body).toMatchObject({ versionNumber: 1, diagnosis: 'Caries en 36' });
    await ctx.http().get(`${url()}/versions/9`).set('Cookie', cookie).expect(404);
    await ctx.http().get(`${url()}/versions/0`).set('Cookie', cookie).expect(404);
    await ctx.http().get(`${url()}/versions/abc`).set('Cookie', cookie).expect(400);
  });

  it('las versiones no se pueden editar ni borrar en la base (23514)', async () => {
    await expect(
      ctx.db.query(`UPDATE clinical_version SET diagnosis = 'otro' WHERE version_number = 1`),
    ).rejects.toMatchObject({ code: '23514' });
    await expect(ctx.db.query('DELETE FROM clinical_version')).rejects.toMatchObject({
      code: '23514',
    });
  });

  it('cada paciente tiene su historia y las versiones no se mezclan', async () => {
    const other = await newPatient('Otra Paciente', '75800002');
    expect((await read(other).expect(200)).body).toEqual({ current: null, versions: [] });
    const res = await save(content({ diagnosis: 'Gingivitis' }), other).expect(200);
    expect(res.body.current.versionNumber).toBe(1);
    expect((await read().expect(200)).body.current.diagnosis).toBe('Caries en 36 y 37');
  });

  it('guardados simultáneos con el mismo contenido crean una sola versión', async () => {
    const id = await newPatient('Paciente Carrera', '75800003');
    const results = await Promise.all(
      Array.from({ length: 5 }, () => save(content({ diagnosis: 'Carrera' }), id)),
    );
    expect(results.every((r) => r.status === 200)).toBe(true);
    expect(results.filter((r) => r.body.saved).length).toBe(1);
    const [{ n }] = await ctx.db.query(
      'SELECT count(*)::int AS n FROM clinical_version v JOIN clinical_record r ON r.id = v.clinical_record_id WHERE r.patient_id = $1',
      [id],
    );
    expect(n).toBe(1);
  });

  it('guardados simultáneos con contenido distinto se numeran sin repetir', async () => {
    const id = await newPatient('Paciente Numera', '75800004');
    const results = await Promise.all(
      [1, 2, 3, 4].map((i) => save(content({ diagnosis: `Versión ${i}` }), id)),
    );
    expect(results.map((r) => r.status)).toEqual([200, 200, 200, 200]);
    const numbers = await ctx.db.query(
      `SELECT version_number FROM clinical_version v
         JOIN clinical_record r ON r.id = v.clinical_record_id
        WHERE r.patient_id = $1 ORDER BY version_number`,
      [id],
    );
    expect(numbers.map((r: { version_number: number }) => r.version_number)).toEqual([1, 2, 3, 4]);
  });

  describe('ficha y odontograma (T-16)', () => {
    let id: string;
    const teeth: ClinicalChart['teeth'] = [
      { tooth: '36', code: 'B', faces: ['O', 'M'], treatment: 'Obturación' },
      { tooth: '55', code: 'Y', faces: [], treatment: '' },
      { tooth: '16', code: 'Z', faces: ['O'], treatment: '' },
    ];
    const full = (over: Partial<ClinicalChart> = {}) =>
      content({
        chart: chart({
          consultationReason: 'Dolor al masticar',
          familyHistory: { father: 'Diabetes', mother: '', others: '' },
          vitalSigns: { bloodPressure: '120/80', pulse: '72', temperature: '36.5' },
          brushType: 'Suave',
          brushingTechnique: 'Horizontal',
          brushing: { morning: true, afternoon: false, night: true },
          oralState: 'Placa moderada',
          teeth,
          ...over,
        }),
      });

    beforeAll(async () => {
      id = await newPatient('Paciente Odontograma', '75800005');
    });

    it('guarda la ficha completa y la devuelve en orden canónico', async () => {
      const res = await save(full(), id).expect(200);
      expect(res.body.saved).toBe(true);
      expect(res.body.current.chart.teeth.map((t: { tooth: string }) => t.tooth)).toEqual([
        '16',
        '36',
        '55',
      ]);
      expect(res.body.current.chart.teeth[1]).toEqual({
        tooth: '36',
        code: 'B',
        faces: ['M', 'O'],
        treatment: 'Obturación',
      });
      expect(res.body.current.chart.vitalSigns.pulse).toBe('72');
    });

    it('rechaza pieza, código, cara o campos inválidos (400, en español)', async () => {
      const bad = async (over: Partial<ClinicalChart>, pattern: RegExp) => {
        const res = await save(full(over), id).expect(400);
        expect(JSON.stringify(res.body)).toMatch(pattern);
      };
      await bad({ teeth: [{ tooth: '19', code: 'A', faces: [], treatment: '' }] }, /FDI/);
      await bad({ teeth: [{ tooth: '16', code: 'Z9', faces: [], treatment: '' }] }, /código/);
      await bad(
        { teeth: [{ tooth: '16', code: 'A', faces: ['X' as 'O'], treatment: '' }] },
        /cara/,
      );
      await bad(
        {
          teeth: [
            { tooth: '16', code: 'A', faces: ['O'], treatment: '' },
            { tooth: '16', code: 'B', faces: ['O'], treatment: '' },
          ],
        },
        /dos códigos/,
      );
      await bad({ answers: { inventada: 'si' } }, /anamnesis/);
      await bad({ consultationReason: 'a'.repeat(1001) }, /demasiado largo/);
      const extra = { ...full().chart, extra: true };
      await save(content({ chart: extra }), id).expect(400);
    });

    it('el mismo odontograma en otro orden no crea versión; cambiar un código sí', async () => {
      const same = await save(full({ teeth: [...teeth].reverse() }), id).expect(200);
      expect(same.body).toMatchObject({ saved: false, current: { versionNumber: 1 } });

      const changed = teeth.map((t) => (t.tooth === '16' ? { ...t, code: 'Z1' } : t));
      const res = await save(full({ teeth: changed }), id).expect(200);
      expect(res.body).toMatchObject({ saved: true, current: { versionNumber: 2 } });

      const old = await ctx
        .http()
        .get(`${url(id)}/versions/1`)
        .set('Cookie', cookie)
        .expect(200);
      expect(old.body.chart.teeth.find((t: { tooth: string }) => t.tooth === '16').code).toBe('Z');
    });

    it('la ficha tampoco se puede editar en la base (23514)', async () => {
      await expect(
        ctx.db.query(`UPDATE clinical_version SET chart = '{}'::jsonb`),
      ).rejects.toMatchObject({ code: '23514' });
    });

    it('una versión guardada antes de T-16 (ficha {}) se lee con la ficha vacía', async () => {
      const res = await read().expect(200);
      expect(res.body.current.chart).toEqual(emptyClinicalChart());
    });
  });

  it('audita lecturas y cambios sin copiar el contenido clínico', async () => {
    const rows = await ctx.db.query(
      `SELECT action, actor_kind, before_json, after_json FROM audit_log
        WHERE action IN ('clinical_history_read','clinical_version_read','clinical_version_created')`,
    );
    const actions = new Set(rows.map((r: { action: string }) => r.action));
    expect(actions).toEqual(
      new Set(['clinical_history_read', 'clinical_version_read', 'clinical_version_created']),
    );
    expect(rows.every((r: { actor_kind: string }) => r.actor_kind === 'dentist')).toBe(true);
    const dump = JSON.stringify(rows);
    for (const secret of ['Caries', 'alergias', 'Gingivitis', 'CPO-D', 'Obturación', 'masticar']) {
      expect(dump).not.toContain(secret);
    }
  });
});
