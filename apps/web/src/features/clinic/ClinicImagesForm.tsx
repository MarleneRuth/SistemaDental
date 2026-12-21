'use client';

import {
  CLINIC_IMAGE_KINDS,
  CLINIC_IMAGE_LABELS,
  CLINIC_IMAGE_MAX_BYTES,
  clinicImagePath,
  type ClinicImageKind,
  type ClinicSettings,
} from '@sistema-dental/contracts';
import { useId, useState, type ChangeEvent } from 'react';
import { ErrorAlert } from '@/components/ErrorAlert';
import { ApiError } from '@/lib/api-client';
import { clinicApi } from './api';

const HINTS: Record<ClinicImageKind, string> = {
  hero: 'La foto grande de la portada. Mejor horizontal o cuadrada, de buena calidad.',
  logo: 'Se muestra en la cabecera y el pie. Mejor PNG con fondo transparente.',
  icon: 'El ícono de la pestaña del navegador. Mejor cuadrado (por ejemplo 512 × 512 px).',
};

function sizeLabel(bytes: number): string {
  return bytes >= 1024 * 1024 ? `${bytes / (1024 * 1024)} MB` : `${bytes / 1024} KB`;
}

interface Props {
  settings: ClinicSettings;
  onChange: (settings: ClinicSettings, notice: string) => void;
}

/**
 * Imágenes del portal (V-37): portada, logo e ícono. Cada una se sube o se quita por separado; sin
 * imagen propia, el portal usa la del sitio. La API vuelve a revisar tipo y tamaño.
 */
export function ClinicImagesForm({ settings, onChange }: Props) {
  const id = useId();
  const [busy, setBusy] = useState<ClinicImageKind | null>(null);
  const [error, setError] = useState<unknown>(null);

  async function run(kind: ClinicImageKind, action: () => Promise<ClinicSettings>, done: string) {
    setBusy(kind);
    setError(null);
    try {
      onChange(await action(), done);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(null);
    }
  }

  function handleFile(kind: ClinicImageKind, event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    if (file.size > CLINIC_IMAGE_MAX_BYTES[kind]) {
      setError(
        new ApiError(400, [
          `${CLINIC_IMAGE_LABELS[kind]}: el archivo supera ${sizeLabel(CLINIC_IMAGE_MAX_BYTES[kind])}.`,
        ]),
      );
      return;
    }
    void run(
      kind,
      () => clinicApi.uploadImage(kind, file),
      `${CLINIC_IMAGE_LABELS[kind]} actualizada.`,
    );
  }

  return (
    <div className="form">
      <ErrorAlert error={error} />
      {CLINIC_IMAGE_KINDS.map((kind) => {
        const version = settings.images[kind];
        const inputId = `${id}-${kind}`;
        return (
          <div className="fieldset" key={kind}>
            <label htmlFor={inputId} style={{ fontWeight: 700 }}>
              {CLINIC_IMAGE_LABELS[kind]}
            </label>
            {version ? (
              // Vista previa de la imagen guardada (mismo origen; sin optimizar a propósito).
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={clinicImagePath(kind, version)}
                alt={`${CLINIC_IMAGE_LABELS[kind]} actual`}
                style={{
                  maxWidth: kind === 'hero' ? 280 : 160,
                  maxHeight: kind === 'hero' ? 180 : 80,
                  objectFit: 'contain',
                  borderRadius: 8,
                  border: '1px solid var(--color-border)',
                }}
              />
            ) : (
              <p className="muted" style={{ margin: 0 }}>
                Se usa la imagen del sitio.
              </p>
            )}
            <input
              id={inputId}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              disabled={busy !== null}
              onChange={(event) => handleFile(kind, event)}
            />
            <span className="hint">
              {HINTS[kind]} PNG, JPG o WebP, hasta {sizeLabel(CLINIC_IMAGE_MAX_BYTES[kind])}.
            </span>
            {busy === kind ? <p className="muted">Guardando…</p> : null}
            {version ? (
              <div className="btn-row">
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={busy !== null}
                  onClick={() =>
                    void run(
                      kind,
                      () => clinicApi.removeImage(kind),
                      `${CLINIC_IMAGE_LABELS[kind]}: se volvió a la imagen del sitio.`,
                    )
                  }
                >
                  Usar la imagen del sitio
                </button>
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
