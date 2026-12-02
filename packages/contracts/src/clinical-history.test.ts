import { describe, expect, it } from 'vitest';
import {
  isClinicalContentEmpty,
  normalizeClinicalContent,
  sameClinicalContent,
  type ClinicalContent,
} from './clinical-history';
import { emptyClinicalChart } from './odontogram';

const base: ClinicalContent = {
  anamnesis: 'Sin alergias conocidas.',
  dentalIndexType: 'CPO-D',
  dentalIndexValue: '3',
  diagnosis: 'Caries en 36',
  chart: emptyClinicalChart(),
};

describe('contenido clínico', () => {
  it('normaliza espacios y saltos de línea', () => {
    expect(normalizeClinicalContent({ ...base, anamnesis: '  a\r\nb  ' }).anamnesis).toBe('a\nb');
  });
  it('detecta contenido vacío', () => {
    expect(
      isClinicalContentEmpty(
        normalizeClinicalContent({
          anamnesis: ' ',
          dentalIndexType: '',
          dentalIndexValue: '',
          diagnosis: '\n',
          chart: emptyClinicalChart(),
        }),
      ),
    ).toBe(true);
    expect(isClinicalContentEmpty(base)).toBe(false);
  });
  it('dos contenidos son iguales si solo difieren en espacios', () => {
    expect(sameClinicalContent(base, { ...base, diagnosis: '  Caries en 36 ' })).toBe(true);
    expect(sameClinicalContent(base, { ...base, dentalIndexValue: '4' })).toBe(false);
  });
  it('el odontograma cuenta: el orden no, un código sí', () => {
    const a = { tooth: '16', code: 'B', faces: ['O' as const], treatment: '' };
    const b = { tooth: '36', code: 'Z', faces: [], treatment: '' };
    const withTeeth = (teeth: (typeof a)[]) => ({
      ...base,
      chart: { ...emptyClinicalChart(), teeth },
    });
    expect(sameClinicalContent(withTeeth([a, b]), withTeeth([b, a]))).toBe(true);
    expect(sameClinicalContent(withTeeth([a, b]), withTeeth([a, { ...b, code: 'Z1' }]))).toBe(
      false,
    );
    expect(
      isClinicalContentEmpty({
        ...withTeeth([a]),
        anamnesis: '',
        dentalIndexType: '',
        dentalIndexValue: '',
        diagnosis: '',
      }),
    ).toBe(false);
  });
});
