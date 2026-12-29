import type {
  AdminPatient,
  ClinicalContent,
  ClinicalHistory,
  ClinicalVersion,
  CreatePatientRequest,
  PatientRecord,
  PatientWriteResponse,
  Radiograph,
  UpdateRadiographRequest,
  UploadRadiographFields,
  SaveClinicalVersionResponse,
  UpdatePatientRequest,
} from '@sistema-dental/contracts';
import { apiFetch } from '@/lib/api-client';

/** Llamadas del panel para pacientes (T-05). */
export const patientsApi = {
  search: (q: string) =>
    apiFetch<AdminPatient[]>(`/admin/patients${q ? `?q=${encodeURIComponent(q)}` : ''}`),
  clinicalHistory: (id: string) =>
    apiFetch<ClinicalHistory>(`/admin/patients/${id}/clinical-history`),
  clinicalVersion: (id: string, version: number) =>
    apiFetch<ClinicalVersion>(`/admin/patients/${id}/clinical-history/versions/${version}`),
  saveClinicalHistory: (id: string, body: ClinicalContent) =>
    apiFetch<SaveClinicalVersionResponse>(`/admin/patients/${id}/clinical-history`, {
      method: 'PUT',
      body,
    }),
  record: (id: string) => apiFetch<PatientRecord>(`/admin/patients/${id}/record`),
  create: (body: CreatePatientRequest) =>
    apiFetch<PatientWriteResponse>('/admin/patients', { method: 'POST', body }),
  update: (id: string, body: UpdatePatientRequest) =>
    apiFetch<PatientWriteResponse>(`/admin/patients/${id}`, { method: 'PATCH', body }),
  /** Radiografías (V-38): solo datos; el archivo se pide con `radiographFilePath`. */
  radiographs: (id: string) => apiFetch<Radiograph[]>(`/admin/patients/${id}/radiographs`),
  uploadRadiograph: (id: string, file: File, fields: UploadRadiographFields) => {
    const body = new FormData();
    body.append('kind', fields.kind);
    body.append('takenOn', fields.takenOn);
    if (fields.description) body.append('description', fields.description);
    body.append('file', file);
    return apiFetch<Radiograph>(`/admin/patients/${id}/radiographs`, { method: 'POST', body });
  },
  updateRadiograph: (id: string, radiographId: string, body: UpdateRadiographRequest) =>
    apiFetch<Radiograph>(`/admin/patients/${id}/radiographs/${radiographId}`, {
      method: 'PATCH',
      body,
    }),
};

/** `2030-05-10` -> `10/05/2030` (formato de pantalla, RNF-11). */
export function formatBirthDate(birthDate: string | null): string {
  if (!birthDate) {
    return '—';
  }
  const [year, month, day] = birthDate.split('-');
  return `${day}/${month}/${year}`;
}

/** `591`, `70000000` -> `+591 70000000` (celular con su código de país). */
export function formatPhone(dialCode: string | null, phone: string): string {
  return `+${dialCode ?? '591'} ${phone}`;
}
