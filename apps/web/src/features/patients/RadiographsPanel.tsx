'use client';

import {
  CLINIC_TIME_ZONE,
  RADIOGRAPH_DESCRIPTION_MAX_LENGTH,
  RADIOGRAPH_KIND_LABELS,
  RADIOGRAPH_KINDS,
  RADIOGRAPH_MAX_BYTES,
  radiographFilePath,
  type Radiograph,
  type RadiographKind,
} from '@sistema-dental/contracts';
import { useEffect, useId, useMemo, useState, type FormEvent } from 'react';
import { ErrorAlert } from '@/components/ErrorAlert';
import { ApiError } from '@/lib/api-client';
import { patientsApi } from './api';
import { RadiographFullscreen } from './RadiographFullscreen';

/** `2026-12-12` -> `12 dic. 2026`. */
function formatTakenOn(value: string): string {
  return new Intl.DateTimeFormat('es-BO', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${value}T00:00:00Z`));
}

/** Hoy en La Paz, `YYYY-MM-DD` (valor del campo de fecha). */
function todayInClinic(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: CLINIC_TIME_ZONE }).format(new Date());
}

function PdfIcon({ size = 54 }: { size?: number }) {
  return (
    <svg width={size} height={(size * 66) / 54} viewBox="0 0 54 66" aria-hidden="true">
      <path
        d="M4 2h32l14 14v46a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
      />
      <path d="M36 2v14h14" fill="none" stroke="currentColor" strokeWidth="2.5" />
      <text x="27" y="46" textAnchor="middle" fontSize="13" fontWeight="700" fill="currentColor">
        PDF
      </text>
    </svg>
  );
}

/**
 * En la tarjeta, el ícono del PDF con su nombre (un visor por tarjeta pesaría demasiado). En el
 * visor, el PDF mismo con el lector del navegador.
 */
function Preview({ r, large = false }: { r: Radiograph; large?: boolean }) {
  if (!large) {
    return (
      <span className="rx-pdf">
        <PdfIcon size={48} />
        <span>{r.fileName}</span>
      </span>
    );
  }
  return (
    <iframe
      className="rx-frame"
      src={`${radiographFilePath(r.patientId, r.id)}#navpanes=0&view=FitH`}
      title={`Radiografía ${RADIOGRAPH_KIND_LABELS[r.kind].toLowerCase()} del ${formatTakenOn(r.takenOn)}`}
    />
  );
}

interface FormValues {
  kind: RadiographKind;
  takenOn: string;
  description: string;
}

/** Campos comunes de subir y editar: tipo, fecha y descripción. */
function MetaFields({
  values,
  onChange,
}: {
  values: FormValues;
  onChange: (values: FormValues) => void;
}) {
  const id = useId();
  return (
    <>
      <div className="field">
        <label htmlFor={`${id}-kind`}>Tipo de radiografía</label>
        <select
          id={`${id}-kind`}
          value={values.kind}
          onChange={(e) => onChange({ ...values, kind: e.target.value as RadiographKind })}
        >
          {RADIOGRAPH_KINDS.map((k) => (
            <option key={k} value={k}>
              {RADIOGRAPH_KIND_LABELS[k]}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label htmlFor={`${id}-date`}>Fecha</label>
        <input
          id={`${id}-date`}
          type="date"
          value={values.takenOn}
          max={todayInClinic()}
          required
          onChange={(e) => onChange({ ...values, takenOn: e.target.value })}
        />
      </div>
      <div className="field">
        <label htmlFor={`${id}-desc`}>Descripción</label>
        <textarea
          id={`${id}-desc`}
          rows={3}
          maxLength={RADIOGRAPH_DESCRIPTION_MAX_LENGTH}
          value={values.description}
          onChange={(e) => onChange({ ...values, description: e.target.value })}
        />
      </div>
    </>
  );
}

function UploadForm({
  patientId,
  onDone,
  onCancel,
}: {
  patientId: string;
  onDone: (r: Radiograph) => void;
  onCancel: () => void;
}) {
  const id = useId();
  const [file, setFile] = useState<File | null>(null);
  const [values, setValues] = useState<FormValues>({
    kind: 'periapical',
    takenOn: todayInClinic(),
    description: '',
  });
  const [error, setError] = useState<unknown>(null);
  const [sending, setSending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file) {
      setError(new ApiError(400, ['Elige un archivo PDF.']));
      return;
    }
    if (!/\.pdf$/i.test(file.name)) {
      setError(new ApiError(400, ['La radiografía debe ser un archivo PDF.']));
      return;
    }
    if (file.size > RADIOGRAPH_MAX_BYTES) {
      setError(new ApiError(400, ['El archivo supera 10 MB.']));
      return;
    }
    setSending(true);
    setError(null);
    try {
      onDone(
        await patientsApi.uploadRadiograph(patientId, file, {
          kind: values.kind,
          takenOn: values.takenOn,
          description: values.description.trim() || null,
        }),
      );
    } catch (err) {
      setError(err);
    } finally {
      setSending(false);
    }
  }

  return (
    <form className="form rx-upload" onSubmit={submit} noValidate>
      <h3>Subir radiografía</h3>
      <ErrorAlert error={error} />
      <div className="field">
        <label htmlFor={`${id}-file`}>Archivo</label>
        <input
          id={`${id}-file`}
          type="file"
          accept=".pdf,application/pdf"
          onChange={(e) => setFile(e.currentTarget.files?.[0] ?? null)}
        />
        <span className="hint">Solo PDF, hasta 10 MB.</span>
      </div>
      <MetaFields values={values} onChange={setValues} />
      <div className="btn-row">
        <button className="btn" type="submit" disabled={sending}>
          {sending ? 'Subiendo…' : 'Subir'}
        </button>
        <button className="btn btn-secondary" type="button" onClick={onCancel}>
          Cancelar
        </button>
      </div>
    </form>
  );
}

function EditForm({
  r,
  onDone,
  onCancel,
}: {
  r: Radiograph;
  onDone: (r: Radiograph) => void;
  onCancel: () => void;
}) {
  const [values, setValues] = useState<FormValues>({
    kind: r.kind,
    takenOn: r.takenOn,
    description: r.description ?? '',
  });
  const [error, setError] = useState<unknown>(null);
  const [sending, setSending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSending(true);
    setError(null);
    try {
      onDone(
        await patientsApi.updateRadiograph(r.patientId, r.id, {
          kind: values.kind,
          takenOn: values.takenOn,
          description: values.description,
        }),
      );
    } catch (err) {
      setError(err);
    } finally {
      setSending(false);
    }
  }

  return (
    <form className="form" onSubmit={submit} noValidate>
      <ErrorAlert error={error} />
      <MetaFields values={values} onChange={setValues} />
      <div className="btn-row">
        <button className="btn" type="submit" disabled={sending}>
          {sending ? 'Guardando…' : 'Guardar'}
        </button>
        <button className="btn btn-secondary" type="button" onClick={onCancel}>
          Cancelar
        </button>
      </div>
    </form>
  );
}

/**
 * Radiografías de la ficha (V-38, PROPUESTA): lista con filtro por tipo, visor con fecha y
 * descripción, y Descargar, Editar, Comparar y Pantalla completa. Solo PDF; el archivo no se
 * reemplaza.
 */
export function RadiographsPanel({ patientId }: { patientId: string }) {
  const filterId = useId();
  const compareId = useId();
  const [items, setItems] = useState<Radiograph[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [filter, setFilter] = useState<RadiographKind | 'all'>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mode, setMode] = useState<'view' | 'edit' | 'compare'>('view');
  const [compareWith, setCompareWith] = useState<string>('');
  const [uploading, setUploading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [fullscreen, setFullscreen] = useState(false);

  useEffect(() => {
    let active = true;
    patientsApi
      .radiographs(patientId)
      .then((list) => {
        if (!active) return;
        setItems(list);
        setSelectedId(list[0]?.id ?? null);
      })
      .catch((err: unknown) => active && setError(err));
    return () => {
      active = false;
    };
  }, [patientId]);

  const visible = useMemo(
    () => (items ?? []).filter((r) => filter === 'all' || r.kind === filter),
    [items, filter],
  );
  const selected = items?.find((r) => r.id === selectedId) ?? null;
  const other = items?.find((r) => r.id === compareWith) ?? null;

  function select(id: string) {
    setSelectedId(id);
    setMode('view');
    setNotice(null);
  }

  function replace(updated: Radiograph) {
    setItems((list) =>
      (list ?? [])
        .map((r) => (r.id === updated.id ? updated : r))
        .sort((a, b) => b.takenOn.localeCompare(a.takenOn)),
    );
  }

  return (
    <section id="radiografias" className="section card rx" aria-labelledby="rx-title">
      <div className="rx-head">
        <h2 id="rx-title">
          Radiografías{' '}
          {items ? (
            <span className="rx-count">
              {items.length} {items.length === 1 ? 'archivo' : 'archivos'}
            </span>
          ) : null}
        </h2>
        <div className="rx-head-action">
          <button
            className="btn"
            type="button"
            onClick={() => {
              setUploading(true);
              setNotice(null);
            }}
          >
            + Subir radiografía
          </button>
          <span className="hint">Solo PDF, hasta 10 MB</span>
        </div>
      </div>

      {notice ? (
        <p className="alert alert-success" role="status">
          {notice}
        </p>
      ) : null}
      <ErrorAlert error={error} />

      {uploading ? (
        <UploadForm
          patientId={patientId}
          onCancel={() => setUploading(false)}
          onDone={(r) => {
            setItems((list) =>
              [r, ...(list ?? [])].sort((a, b) => b.takenOn.localeCompare(a.takenOn)),
            );
            setSelectedId(r.id);
            setMode('view');
            setFilter('all');
            setUploading(false);
            setNotice('Radiografía subida.');
          }}
        />
      ) : null}

      {items === null && !error ? <p className="muted">Cargando…</p> : null}
      {items !== null && items.length === 0 && !uploading ? (
        <p className="muted">Este paciente aún no tiene radiografías.</p>
      ) : null}

      {items !== null && items.length > 0 ? (
        <>
          <div className="rx-filter">
            <label htmlFor={filterId}>Tipo de radiografía</label>
            <select
              id={filterId}
              value={filter}
              onChange={(e) => setFilter(e.target.value as RadiographKind | 'all')}
            >
              <option value="all">Todas</option>
              {RADIOGRAPH_KINDS.map((k) => (
                <option key={k} value={k}>
                  {RADIOGRAPH_KIND_LABELS[k]}
                </option>
              ))}
            </select>
          </div>

          <div className="rx-layout">
            <ul className="rx-grid" aria-label="Radiografías del paciente">
              {visible.length === 0 ? (
                <li className="muted">No hay radiografías de este tipo.</li>
              ) : null}
              {visible.map((r) => (
                <li key={r.id}>
                  <button
                    type="button"
                    className="rx-thumb"
                    aria-pressed={r.id === selectedId}
                    onClick={() => select(r.id)}
                  >
                    <span className="rx-img">
                      <Preview r={r} />
                    </span>
                    <span className="rx-meta">
                      <span className="rx-title">{RADIOGRAPH_KIND_LABELS[r.kind]}</span>
                      <span className="rx-date">{formatTakenOn(r.takenOn)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>

            {selected ? (
              <div className="rx-viewer" aria-live="polite">
                {mode === 'compare' && other ? (
                  <div className="rx-compare">
                    {[selected, other].map((r) => (
                      <figure key={r.id}>
                        <span className="rx-img rx-img-large">
                          <Preview r={r} large />
                        </span>
                        <figcaption>
                          {RADIOGRAPH_KIND_LABELS[r.kind]} · {formatTakenOn(r.takenOn)}
                        </figcaption>
                      </figure>
                    ))}
                  </div>
                ) : (
                  <span className="rx-img rx-img-large">
                    <Preview r={selected} large />
                  </span>
                )}

                <div className="rx-body">
                  <div className="rx-body-head">
                    <h3>{RADIOGRAPH_KIND_LABELS[selected.kind]}</h3>
                  </div>

                  {mode === 'edit' ? (
                    <EditForm
                      r={selected}
                      onCancel={() => setMode('view')}
                      onDone={(updated) => {
                        replace(updated);
                        setMode('view');
                        setNotice('Datos de la radiografía guardados.');
                      }}
                    />
                  ) : (
                    <>
                      <dl className="rx-dl">
                        <dt>Fecha</dt>
                        <dd>{formatTakenOn(selected.takenOn)}</dd>
                        <dt>Descripción</dt>
                        <dd>
                          {selected.description ?? <span className="muted">Sin descripción</span>}
                        </dd>
                      </dl>

                      {mode === 'compare' ? (
                        <div className="field">
                          <label htmlFor={compareId}>Comparar con</label>
                          <select
                            id={compareId}
                            value={compareWith}
                            onChange={(e) => setCompareWith(e.target.value)}
                          >
                            <option value="">Elige otra radiografía</option>
                            {items
                              .filter((r) => r.id !== selected.id)
                              .map((r) => (
                                <option key={r.id} value={r.id}>
                                  {RADIOGRAPH_KIND_LABELS[r.kind]} · {formatTakenOn(r.takenOn)}
                                </option>
                              ))}
                          </select>
                        </div>
                      ) : null}

                      <div className="btn-row">
                        <a
                          className="btn btn-secondary"
                          href={radiographFilePath(selected.patientId, selected.id, true)}
                        >
                          Descargar
                        </a>
                        <button
                          className="btn btn-secondary"
                          type="button"
                          onClick={() => setMode('edit')}
                        >
                          Editar
                        </button>
                        {mode !== 'compare' || other ? (
                          <button
                            className="btn btn-secondary"
                            type="button"
                            onClick={() => setFullscreen(true)}
                          >
                            Pantalla completa
                          </button>
                        ) : null}
                        {items.length > 1 ? (
                          <button
                            className="btn btn-secondary"
                            type="button"
                            aria-pressed={mode === 'compare'}
                            onClick={() => {
                              setMode(mode === 'compare' ? 'view' : 'compare');
                              setCompareWith('');
                            }}
                          >
                            {mode === 'compare' ? 'Dejar de comparar' : 'Comparar'}
                          </button>
                        ) : null}
                      </div>
                    </>
                  )}
                </div>
              </div>
            ) : null}
          </div>
        </>
      ) : null}
      {fullscreen && selected ? (
        <RadiographFullscreen
          items={mode === 'compare' && other ? [selected, other] : [selected]}
          onClose={() => setFullscreen(false)}
        />
      ) : null}
    </section>
  );
}
