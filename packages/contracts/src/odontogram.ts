/**
 * Ficha estructurada de la historia clínica (T-16): anamnesis, estado bucal, odontograma por
 * caras y plan de tratamiento. Se guarda completa dentro de cada versión clínica (inmutable).
 * Fuente de los códigos: docs/ODONTOGRAMA-T16.md §3. Sin costos (fuera de alcance, V-23).
 */

/** Notación FDI: 32 permanentes (11–48) + 20 temporales (51–85). */
export const FDI_TEETH: readonly string[] = [
  ...[1, 2, 3, 4].flatMap((q) => [1, 2, 3, 4, 5, 6, 7, 8].map((p) => `${q}${p}`)),
  ...[5, 6, 7, 8].flatMap((q) => [1, 2, 3, 4, 5].map((p) => `${q}${p}`)),
];
const FDI_SET = new Set(FDI_TEETH);

export function isFdiTooth(value: string): boolean {
  return FDI_SET.has(value);
}

export type ToothFace = 'V' | 'PL' | 'M' | 'D' | 'O';

/** Las 5 caras de cada cuadro, en el orden canónico. */
export const TOOTH_FACES: readonly { code: ToothFace; short: string; name: string }[] = [
  { code: 'V', short: 'V', name: 'Vestibular' },
  { code: 'PL', short: 'P/L', name: 'Palatino / Lingual' },
  { code: 'M', short: 'M', name: 'Mesial' },
  { code: 'D', short: 'D', name: 'Distal' },
  { code: 'O', short: 'O', name: 'Oclusal' },
];
const FACE_ORDER = TOOTH_FACES.map((f) => f.code);

/** Grupo para colorear y filtrar el plan. */
export type ToothStateKind = 'hallazgo' | 'sano' | 'ausente' | 'tratado';

export interface ToothState {
  code: string;
  name: string;
  kind: ToothStateKind;
}

const state = (code: string, name: string, kind: ToothStateKind = 'hallazgo'): ToothState => ({
  code,
  name,
  kind,
});

/** Índice diagnóstico de la hoja del consultorio (31 códigos). K sigue por confirmar. */
export const TOOTH_STATES: readonly ToothState[] = [
  state('A', 'Carie de esmalte'),
  state('B', 'Carie de dentina'),
  state('C', 'Exposición pulpar'),
  state('D', 'Herida pulpar'),
  state('E', 'Carie rampante'),
  state('F', 'Pulpitis reversible'),
  state('G', 'Pulpitis irreversible'),
  state('H', 'Absceso dentoalveolar agudo'),
  state('I', 'Necrosis'),
  state('J', 'Gangrena'),
  state('K', 'Pulpo pulpar (por confirmar)'),
  state('L', 'Diente retenido'),
  state('M', 'Resto coronal'),
  state('N', 'Resto radicular'),
  state('Ñ', 'Deshiscencia'),
  state('O', 'Fenestración'),
  state('P', 'Pericoronaritis'),
  state('Q', 'Bolsa periodontal'),
  state('R', 'Enfermedad periodontal'),
  state('S', 'Alveolitis húmeda'),
  state('T', 'Alveolitis seca'),
  state('U', 'Pigmentación'),
  state('V', 'Fractura'),
  state('W', 'Supernumerario'),
  state('X', 'Sano', 'sano'),
  state('Y', 'Ausente', 'ausente'),
  state('Z', 'Obturado', 'tratado'),
  state('Z1', 'Provisorio', 'tratado'),
  state('Z2', 'C/TX conducto', 'tratado'),
  state('Z3', 'Prótesis fija', 'tratado'),
  state('Z4', 'Prótesis removible', 'tratado'),
];
const STATE_BY_CODE = new Map(TOOTH_STATES.map((s) => [s.code, s]));

export function toothState(code: string): ToothState | undefined {
  return STATE_BY_CODE.get(code);
}

/** Preguntas Sí/No de la anamnesis. PENDIENTE: la lista la envía el consultorio. */
export const ANAMNESIS_QUESTIONS: readonly { key: string; label: string }[] = [];

export type AnamnesisAnswer = 'si' | 'no';

/** Un código del índice en una pieza. Sin caras = la pieza completa. */
export interface ToothFinding {
  tooth: string;
  code: string;
  faces: ToothFace[];
  /** Tratamiento a realizar (plan). Sin costos. */
  treatment: string;
}

export interface ClinicalChart {
  consultationReason: string;
  /** Respuestas de las preguntas Sí/No; una pregunta sin responder no aparece. */
  answers: Record<string, AnamnesisAnswer>;
  familyHistory: { father: string; mother: string; others: string };
  vitalSigns: { bloodPressure: string; pulse: string; temperature: string };
  brushType: string;
  brushingTechnique: string;
  /** Cepillado dental: en qué momentos del día. */
  brushing: { morning: boolean; afternoon: boolean; night: boolean };
  oralState: string;
  teeth: ToothFinding[];
}

export const CHART_LIMITS = {
  consultationReason: 1000,
  family: 500,
  vital: 20,
  short: 120,
  oralState: 1000,
  treatment: 200,
  findings: 300,
} as const;

export function emptyClinicalChart(): ClinicalChart {
  return {
    consultationReason: '',
    answers: {},
    familyHistory: { father: '', mother: '', others: '' },
    vitalSigns: { bloodPressure: '', pulse: '', temperature: '' },
    brushType: '',
    brushingTechnique: '',
    brushing: { morning: false, afternoon: false, night: false },
    oralState: '',
    teeth: [],
  };
}

type Plain = Record<string, unknown>;

function isPlain(value: unknown): value is Plain {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function sameKeys(value: Plain, keys: readonly string[]): boolean {
  const own = Object.keys(value);
  return own.length === keys.length && keys.every((k) => Object.hasOwn(value, k));
}

function textError(value: unknown, max: number, label: string): string | null {
  if (typeof value !== 'string') return `${label} debe ser texto.`;
  if (value.length > max) return `${label} es demasiado largo.`;
  return null;
}

const CHART_KEYS = Object.keys(emptyClinicalChart());
const QUESTION_KEYS = new Set(ANAMNESIS_QUESTIONS.map((q) => q.key));

/** Revisa la forma completa de la ficha. Devuelve el mensaje de error en español, o null. */
export function clinicalChartError(input: unknown): string | null {
  if (!isPlain(input) || !sameKeys(input, CHART_KEYS)) {
    return 'La ficha clínica no tiene el formato esperado.';
  }
  const texts: [unknown, number, string][] = [
    [input.consultationReason, CHART_LIMITS.consultationReason, 'El motivo de consulta'],
    [input.brushType, CHART_LIMITS.short, 'El tipo de cepillo'],
    [input.brushingTechnique, CHART_LIMITS.short, 'Cómo se cepilla'],
    [input.oralState, CHART_LIMITS.oralState, 'El estado bucal general'],
  ];
  const family = input.familyHistory;
  if (!isPlain(family) || !sameKeys(family, ['father', 'mother', 'others'])) {
    return 'Los antecedentes familiares no tienen el formato esperado.';
  }
  texts.push(
    [family.father, CHART_LIMITS.family, 'El antecedente del padre'],
    [family.mother, CHART_LIMITS.family, 'El antecedente de la madre'],
    [family.others, CHART_LIMITS.family, 'El antecedente de otros'],
  );
  const vital = input.vitalSigns;
  if (!isPlain(vital) || !sameKeys(vital, ['bloodPressure', 'pulse', 'temperature'])) {
    return 'Los signos vitales no tienen el formato esperado.';
  }
  texts.push(
    [vital.bloodPressure, CHART_LIMITS.vital, 'La presión arterial'],
    [vital.pulse, CHART_LIMITS.vital, 'El pulso'],
    [vital.temperature, CHART_LIMITS.vital, 'La temperatura'],
  );
  for (const [value, max, label] of texts) {
    const error = textError(value, max, label);
    if (error) return error;
  }
  const brushing = input.brushing;
  if (
    !isPlain(brushing) ||
    !sameKeys(brushing, ['morning', 'afternoon', 'night']) ||
    !Object.values(brushing).every((v) => typeof v === 'boolean')
  ) {
    return 'El cepillado dental no tiene el formato esperado.';
  }
  const answers = input.answers;
  if (!isPlain(answers)) return 'Las respuestas de la anamnesis no tienen el formato esperado.';
  for (const [key, value] of Object.entries(answers)) {
    if (!QUESTION_KEYS.has(key) || (value !== 'si' && value !== 'no')) {
      return 'Hay una respuesta de la anamnesis que no corresponde.';
    }
  }
  return teethError(input.teeth);
}

function teethError(teeth: unknown): string | null {
  if (!Array.isArray(teeth)) return 'El odontograma no tiene el formato esperado.';
  if (teeth.length > CHART_LIMITS.findings) return 'El odontograma tiene demasiadas marcas.';
  const seenCodes = new Set<string>();
  const usedFaces = new Map<string, Set<string>>();
  for (const finding of teeth) {
    if (!isPlain(finding) || !sameKeys(finding, ['tooth', 'code', 'faces', 'treatment'])) {
      return 'Una marca del odontograma no tiene el formato esperado.';
    }
    const { tooth, code, faces, treatment } = finding;
    if (typeof tooth !== 'string' || !isFdiTooth(tooth)) {
      return 'Hay una pieza que no es válida en la notación FDI.';
    }
    if (typeof code !== 'string' || !STATE_BY_CODE.has(code)) {
      return `La pieza ${tooth} tiene un código que no está en el índice diagnóstico.`;
    }
    const treatmentError = textError(treatment, CHART_LIMITS.treatment, 'El tratamiento');
    if (treatmentError) return treatmentError;
    if (
      !Array.isArray(faces) ||
      new Set(faces).size !== faces.length ||
      !faces.every((f) => FACE_ORDER.includes(f as ToothFace))
    ) {
      return `La pieza ${tooth} tiene una cara que no es válida.`;
    }
    const key = `${tooth}|${code}`;
    if (seenCodes.has(key)) return `La pieza ${tooth} tiene el código ${code} repetido.`;
    seenCodes.add(key);
    const used = usedFaces.get(tooth) ?? new Set<string>();
    for (const face of faces as string[]) {
      if (used.has(face)) return `La pieza ${tooth} tiene una cara con dos códigos.`;
      used.add(face);
    }
    usedFaces.set(tooth, used);
  }
  return null;
}

const clean = (value: unknown): string =>
  typeof value === 'string' ? value.replace(/\r\n?/g, '\n').trim() : '';

/**
 * Forma canónica: textos sin espacios sobrantes, piezas ordenadas (FDI y luego código) y caras
 * en orden V, P/L, M, D, O. Acepta datos parciales (versiones guardadas antes de T-16 = `{}`).
 */
export function normalizeClinicalChart(input: unknown): ClinicalChart {
  const raw = isPlain(input) ? input : {};
  const part = (value: unknown): Plain => (isPlain(value) ? value : {});
  const family = part(raw.familyHistory);
  const vital = part(raw.vitalSigns);
  const brushing = part(raw.brushing);
  const answers: Record<string, AnamnesisAnswer> = {};
  for (const [key, value] of Object.entries(part(raw.answers)).sort(([a], [b]) =>
    a.localeCompare(b),
  )) {
    if (value === 'si' || value === 'no') answers[key] = value;
  }
  const teeth = (Array.isArray(raw.teeth) ? raw.teeth : [])
    .filter(isPlain)
    .map((finding) => ({
      tooth: String(finding.tooth),
      code: String(finding.code),
      faces: FACE_ORDER.filter((f) => Array.isArray(finding.faces) && finding.faces.includes(f)),
      treatment: clean(finding.treatment),
    }))
    .sort(
      (a, b) =>
        FDI_TEETH.indexOf(a.tooth) - FDI_TEETH.indexOf(b.tooth) ||
        TOOTH_STATES.findIndex((s) => s.code === a.code) -
          TOOTH_STATES.findIndex((s) => s.code === b.code),
    );
  return {
    consultationReason: clean(raw.consultationReason),
    answers,
    familyHistory: {
      father: clean(family.father),
      mother: clean(family.mother),
      others: clean(family.others),
    },
    vitalSigns: {
      bloodPressure: clean(vital.bloodPressure),
      pulse: clean(vital.pulse),
      temperature: clean(vital.temperature),
    },
    brushType: clean(raw.brushType),
    brushingTechnique: clean(raw.brushingTechnique),
    brushing: {
      morning: brushing.morning === true,
      afternoon: brushing.afternoon === true,
      night: brushing.night === true,
    },
    oralState: clean(raw.oralState),
    teeth,
  };
}

export function isClinicalChartEmpty(chart: ClinicalChart): boolean {
  return JSON.stringify(normalizeClinicalChart(chart)) === JSON.stringify(emptyClinicalChart());
}

/** Filas del plan de tratamiento: los hallazgos; con `showAll`, también sanas, ausentes y tratadas. */
export function planFindings(teeth: readonly ToothFinding[], showAll: boolean): ToothFinding[] {
  return teeth.filter((t) => showAll || toothState(t.code)?.kind === 'hallazgo');
}
