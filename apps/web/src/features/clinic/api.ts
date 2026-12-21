import type {
  ClinicImageKind,
  ClinicSettings,
  UpdateClinicSettingsRequest,
} from '@sistema-dental/contracts';
import { apiFetch } from '@/lib/api-client';

/** Llamadas del panel para la configuración de la clínica (T-01). */
export const clinicApi = {
  get: () => apiFetch<ClinicSettings>('/admin/clinic-settings'),
  update: (body: UpdateClinicSettingsRequest) =>
    apiFetch<ClinicSettings>('/admin/clinic-settings', { method: 'PATCH', body }),
  /** Sube o reemplaza una imagen del portal (V-37). */
  uploadImage: (kind: ClinicImageKind, file: File) => {
    const body = new FormData();
    body.append('file', file);
    return apiFetch<ClinicSettings>(`/admin/clinic-settings/images/${kind}`, {
      method: 'PUT',
      body,
    });
  },
  /** Quita la imagen propia: el portal vuelve a la del sitio. */
  removeImage: (kind: ClinicImageKind) =>
    apiFetch<ClinicSettings>(`/admin/clinic-settings/images/${kind}`, { method: 'DELETE' }),
};
