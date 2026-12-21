'use client';

import type { ClinicSettings } from '@sistema-dental/contracts';
import { useEffect, useState } from 'react';
import { ErrorAlert } from '@/components/ErrorAlert';
import { clinicApi } from '@/features/clinic/api';
import { ClinicImagesForm } from '@/features/clinic/ClinicImagesForm';
import { ClinicSettingsForm } from '@/features/clinic/ClinicSettingsForm';

/**
 * Configuración de la clínica (T-01): precio, anticipo único, QR, WhatsApp y, desde V-37, la marca
 * del portal (eslogan, redes e imágenes).
 */
export default function ClinicSettingsPage() {
  const [settings, setSettings] = useState<ClinicSettings | null>(null);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    clinicApi.get().then(setSettings, setLoadError);
  }, []);

  return (
    <>
      <h1>Configuración</h1>
      <p className="muted">
        Precio de la consulta, anticipo, QR de pago, WhatsApp, eslogan, redes e imágenes del portal.
      </p>
      <section className="section card" aria-labelledby="datos">
        <h2 id="datos">Datos de la clínica</h2>
        {notice ? (
          <p className="alert alert-success" role="status">
            {notice}
          </p>
        ) : null}
        <ErrorAlert error={loadError} />
        {settings === null && !loadError ? <p className="muted">Cargando…</p> : null}
        {settings ? (
          <ClinicSettingsForm
            key={settings.updatedAt}
            initial={settings}
            onSubmit={async (values) => {
              setSettings(await clinicApi.update(values));
              setNotice('Configuración guardada.');
            }}
          />
        ) : null}
      </section>
      {settings ? (
        <section className="section card" aria-labelledby="imagenes">
          <h2 id="imagenes">Imágenes del portal</h2>
          <ClinicImagesForm
            settings={settings}
            onChange={(next, message) => {
              setSettings(next);
              setNotice(message);
            }}
          />
        </section>
      ) : null}
    </>
  );
}
