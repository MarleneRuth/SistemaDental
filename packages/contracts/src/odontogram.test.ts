import { describe, expect, it } from 'vitest';
import {
  clinicalChartError,
  emptyClinicalChart,
  isClinicalChartEmpty,
  isFdiTooth,
  normalizeClinicalChart,
  planFindings,
  TOOTH_STATES,
  TOOTH_FACES,
  FDI_TEETH,
  type ClinicalChart,
} from './odontogram';

const chart = (over: Partial<ClinicalChart> = {}): ClinicalChart => ({
  ...emptyClinicalChart(),
  ...over,
});

describe('piezas FDI', () => {
  it('hay 52 piezas válidas, incluidas las temporales', () => {
    expect(FDI_TEETH).toHaveLength(52);
    for (const tooth of ['11', '18', '28', '38', '48', '51', '55', '65', '75', '85']) {
      expect(isFdiTooth(tooth)).toBe(true);
    }
    for (const tooth of ['19', '29', '56', '00', '10', '91', '1', '111', 'ab']) {
      expect(isFdiTooth(tooth)).toBe(false);
    }
  });
  it('las 5 caras y los 31 códigos de la hoja del consultorio', () => {
    expect(TOOTH_FACES.map((f) => f.code)).toEqual(['V', 'PL', 'M', 'D', 'O']);
    expect(TOOTH_STATES).toHaveLength(31);
    expect(TOOTH_STATES.map((s) => s.code)).toContain('Ñ');
    expect(TOOTH_STATES.map((s) => s.code)).toContain('Z4');
  });
});

describe('validación de la ficha', () => {
  it('acepta una ficha vacía y una completa', () => {
    expect(clinicalChartError(emptyClinicalChart())).toBeNull();
    expect(
      clinicalChartError(
        chart({
          consultationReason: 'Dolor en molar',
          vitalSigns: { bloodPressure: '120/80', pulse: '72', temperature: '36.5' },
          brushing: { morning: true, afternoon: false, night: true },
          teeth: [
            { tooth: '16', code: 'B', faces: ['O', 'M'], treatment: 'Obturación' },
            { tooth: '55', code: 'Y', faces: [], treatment: '' },
          ],
        }),
      ),
    ).toBeNull();
  });
  it('rechaza lo que no es una ficha', () => {
    expect(clinicalChartError(null)).not.toBeNull();
    expect(clinicalChartError('x')).not.toBeNull();
    expect(clinicalChartError({})).not.toBeNull();
    expect(clinicalChartError({ ...emptyClinicalChart(), extra: 1 })).not.toBeNull();
  });
  it('rechaza pieza, código o cara inválidos', () => {
    const bad = (finding: object) =>
      clinicalChartError(chart({ teeth: [finding as ClinicalChart['teeth'][number]] }));
    expect(bad({ tooth: '19', code: 'A', faces: [], treatment: '' })).toMatch(/pieza/i);
    expect(bad({ tooth: '16', code: 'Z9', faces: [], treatment: '' })).toMatch(/código/i);
    expect(bad({ tooth: '16', code: 'A', faces: ['X'], treatment: '' })).toMatch(/cara/i);
    expect(bad({ tooth: '16', code: 'A', faces: ['O', 'O'], treatment: '' })).toMatch(/cara/i);
    expect(bad({ tooth: '16', code: 'A', faces: [], treatment: 'a'.repeat(201) })).toMatch(
      /tratamiento/i,
    );
  });
  it('rechaza el mismo código repetido en una pieza y una cara con dos códigos', () => {
    expect(
      clinicalChartError(
        chart({
          teeth: [
            { tooth: '16', code: 'A', faces: ['O'], treatment: '' },
            { tooth: '16', code: 'A', faces: ['M'], treatment: '' },
          ],
        }),
      ),
    ).toMatch(/repetido/i);
    expect(
      clinicalChartError(
        chart({
          teeth: [
            { tooth: '16', code: 'A', faces: ['O'], treatment: '' },
            { tooth: '16', code: 'Z', faces: ['O', 'D'], treatment: '' },
          ],
        }),
      ),
    ).toMatch(/cara/i);
  });
  it('rechaza textos demasiado largos y respuestas de anamnesis desconocidas', () => {
    expect(clinicalChartError(chart({ consultationReason: 'a'.repeat(1001) }))).not.toBeNull();
    expect(
      clinicalChartError(
        chart({ vitalSigns: { bloodPressure: 'a'.repeat(21), pulse: '', temperature: '' } }),
      ),
    ).not.toBeNull();
    expect(clinicalChartError(chart({ answers: { inventada: 'si' } }))).not.toBeNull();
  });
});

describe('normalización y plan', () => {
  it('ordena piezas y caras para que el orden no cuente como cambio', () => {
    const a = normalizeClinicalChart(
      chart({
        consultationReason: '  Dolor \r\n',
        teeth: [
          { tooth: '36', code: 'A', faces: ['O', 'V'], treatment: ' Sellante ' },
          { tooth: '16', code: 'Z', faces: [], treatment: '' },
        ],
      }),
    );
    expect(a.consultationReason).toBe('Dolor');
    expect(a.teeth.map((t) => t.tooth)).toEqual(['16', '36']);
    expect(a.teeth[1]).toEqual({
      tooth: '36',
      code: 'A',
      faces: ['V', 'O'],
      treatment: 'Sellante',
    });
  });
  it('una ficha antigua sin datos ({}) se lee como vacía', () => {
    expect(normalizeClinicalChart({})).toEqual(emptyClinicalChart());
    expect(isClinicalChartEmpty(normalizeClinicalChart({}))).toBe(true);
    expect(
      isClinicalChartEmpty(chart({ brushing: { morning: true, afternoon: false, night: false } })),
    ).toBe(false);
  });
  it('el plan solo trae hallazgos, salvo que se pidan también sanas, ausentes y tratadas', () => {
    const teeth: ClinicalChart['teeth'] = [
      { tooth: '11', code: 'X', faces: [], treatment: '' },
      { tooth: '12', code: 'Y', faces: [], treatment: '' },
      { tooth: '13', code: 'Z2', faces: [], treatment: '' },
      { tooth: '14', code: 'B', faces: ['O'], treatment: '' },
    ];
    expect(planFindings(teeth, false).map((t) => t.tooth)).toEqual(['14']);
    expect(planFindings(teeth, true)).toHaveLength(4);
  });
});
