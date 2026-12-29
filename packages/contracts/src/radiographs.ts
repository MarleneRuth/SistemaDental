/**
 * Radiografías del paciente (V-38, PROPUESTA; pedido de la propietaria, 2026-12-29). Solo la
 * doctora las ve. Solo se acepta PDF (decisión de la propietaria, 2026-12-29; antes PNG y PDF); el
 * archivo no cambia después de subirlo, solo sus datos (tipo, fecha y descripción).
 */

export const RADIOGRAPH_KINDS = [
  'periapical',
  'panoramica',
  'bitewing',
  'oclusal',
  'otra',
] as const;
export type RadiographKind = (typeof RADIOGRAPH_KINDS)[number];

export const RADIOGRAPH_KIND_LABELS: Record<RadiographKind, string> = {
  periapical: 'Periapical',
  panoramica: 'Panorámica',
  bitewing: 'Bite-wing',
  oclusal: 'Oclusal',
  otra: 'Otra',
};

/** Tipos aceptados; la API los comprueba por el contenido del archivo, no por su nombre. */
export const RADIOGRAPH_MIME_TYPES = ['application/pdf'] as const;
export type RadiographMimeType = (typeof RADIOGRAPH_MIME_TYPES)[number];

/** Tamaño máximo de un archivo: 10 MB. */
export const RADIOGRAPH_MAX_BYTES = 10 * 1024 * 1024;

export const RADIOGRAPH_DESCRIPTION_MAX_LENGTH = 500;

/** Datos de una radiografía (sin el archivo). */
export interface Radiograph {
  id: string;
  patientId: string;
  kind: RadiographKind;
  /** Fecha de la toma, `YYYY-MM-DD`. */
  takenOn: string;
  description: string | null;
  mimeType: RadiographMimeType;
  fileName: string;
  sizeBytes: number;
  createdAt: string;
  updatedAt: string;
}

/** Campos del formulario de subida (multipart, junto al archivo en el campo `file`). */
export interface UploadRadiographFields {
  kind: RadiographKind;
  takenOn: string;
  description?: string | null;
}

/** Solo cambian los datos; el archivo no se reemplaza. */
export interface UpdateRadiographRequest {
  kind?: RadiographKind;
  takenOn?: string;
  description?: string | null;
}

/** Ruta del archivo (mismo origen que el panel; requiere la sesión de la doctora). */
export function radiographFilePath(
  patientId: string,
  radiographId: string,
  download = false,
): string {
  return `/api/v1/admin/patients/${patientId}/radiographs/${radiographId}/file${download ? '?download=1' : ''}`;
}
