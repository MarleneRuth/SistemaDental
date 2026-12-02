import {
  emptyClinicalChart,
  isClinicalChartEmpty,
  normalizeClinicalChart,
  type ClinicalChart,
} from './odontogram';

/** Historia clínica por versiones (RF-24, T-15) con ficha y odontograma (T-16). Solo el dentista. */

export const CLINICAL_ANAMNESIS_MAX_LENGTH = 5000;
export const CLINICAL_DIAGNOSIS_MAX_LENGTH = 2000;
export const CLINICAL_INDEX_MAX_LENGTH = 40;

/** Contenido clínico de una versión. Texto vacío = sin dato. */
export interface ClinicalContent {
  anamnesis: string;
  /** Tipo de índice (p. ej. el que use la doctora). Va junto con su valor. */
  dentalIndexType: string;
  dentalIndexValue: string;
  /** Diagnóstico general / observaciones. */
  diagnosis: string;
  /** Ficha estructurada (T-16). Las versiones anteriores a T-16 la traen vacía. */
  chart: ClinicalChart;
}

export type SaveClinicalVersionRequest = ClinicalContent;

export interface ClinicalVersionSummary {
  versionNumber: number;
  createdAt: string;
  createdByName: string;
}

export interface ClinicalVersion extends ClinicalVersionSummary, ClinicalContent {
  id: string;
}

export interface ClinicalHistory {
  /** La versión vigente (la más reciente), o `null` si todavía no hay historia. */
  current: ClinicalVersion | null;
  /** De la más reciente a la más antigua, sin contenido. */
  versions: ClinicalVersionSummary[];
}

export interface SaveClinicalVersionResponse {
  /** `false` si no había cambios (o todo estaba vacío): no se creó versión. */
  saved: boolean;
  current: ClinicalVersion | null;
}

/** Quita espacios sobrantes y normaliza saltos de línea, para comparar y guardar igual. */
export function normalizeClinicalContent(content: ClinicalContent): ClinicalContent {
  const clean = (value: string) => value.replace(/\r\n?/g, '\n').trim();
  return {
    anamnesis: clean(content.anamnesis),
    dentalIndexType: clean(content.dentalIndexType),
    dentalIndexValue: clean(content.dentalIndexValue),
    diagnosis: clean(content.diagnosis),
    chart: normalizeClinicalChart(content.chart ?? emptyClinicalChart()),
  };
}

export function isClinicalContentEmpty(content: ClinicalContent): boolean {
  const { chart, ...texts } = content;
  return Object.values(texts).every((value) => value === '') && isClinicalChartEmpty(chart);
}

export function sameClinicalContent(a: ClinicalContent, b: ClinicalContent): boolean {
  return (
    JSON.stringify(normalizeClinicalContent(a)) === JSON.stringify(normalizeClinicalContent(b))
  );
}
