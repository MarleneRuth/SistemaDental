'use client';

import {
  ANAMNESIS_QUESTIONS,
  CHART_LIMITS,
  CLINICAL_ANAMNESIS_MAX_LENGTH,
  CLINICAL_DIAGNOSIS_MAX_LENGTH,
  emptyClinicalChart,
  normalizeClinicalContent,
  sameClinicalContent,
  type AnamnesisAnswer,
  type ClinicalChart,
  type ClinicalContent,
  type ClinicalHistory,
  type ClinicalVersion,
  type ToothFinding,
} from '@sistema-dental/contracts';
import { Fragment, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { ErrorAlert } from '@/components/ErrorAlert';
import { formatShortDate, formatTime, localDate } from '@/features/agenda/dates';
import { patientsApi } from './api';
import { OdontogramLegend, OdontogramMap, ToothEditor, TreatmentPlan } from './clinical/Odontogram';
import styles from './clinical/clinical.module.css';

const EMPTY: ClinicalContent = {
  anamnesis: '',
  dentalIndexType: '',
  dentalIndexValue: '',
  diagnosis: '',
  chart: emptyClinicalChart(),
};

function when(iso: string): string {
  return `${formatShortDate(localDate(iso))} ${formatTime(iso)}`;
}

function toContent(version: ClinicalVersion | null): ClinicalContent {
  return version
    ? {
        anamnesis: version.anamnesis,
        dentalIndexType: version.dentalIndexType,
        dentalIndexValue: version.dentalIndexValue,
        diagnosis: version.diagnosis,
        chart: version.chart,
      }
    : EMPTY;
}

function TextField({
  id,
  label,
  value,
  max,
  onChange,
  rows,
}: {
  id: string;
  label: string;
  value: string;
  max: number;
  onChange: (value: string) => void;
  rows?: number;
}) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {rows ? (
        <textarea
          id={id}
          rows={rows}
          maxLength={max}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      ) : (
        <input id={id} maxLength={max} value={value} onChange={(e) => onChange(e.target.value)} />
      )}
    </div>
  );
}

function Block({
  id,
  title,
  intro,
  children,
}: {
  id: string;
  title: string;
  intro?: string;
  children: ReactNode;
}) {
  return (
    <section className={styles.sectionBlock} aria-labelledby={id}>
      <h3 id={id}>{title}</h3>
      {intro ? <p className="muted">{intro}</p> : null}
      {children}
    </section>
  );
}

/**
 * Historia clínica por versiones (T-15) con ficha y odontograma por caras (T-16): anamnesis,
 * estado bucal, odontograma y plan de tratamiento (sin costos). Las versiones anteriores se ven
 * en solo lectura.
 */
export function ClinicalHistoryPanel({ patientId }: { patientId: string }) {
  const [history, setHistory] = useState<ClinicalHistory | null>(null);
  const [form, setForm] = useState<ClinicalContent>(EMPTY);
  const [error, setError] = useState<unknown>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [viewing, setViewing] = useState<ClinicalVersion | null>(null);
  const [tooth, setTooth] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    patientsApi
      .clinicalHistory(patientId)
      .then((result) => {
        if (active) {
          setHistory(result);
          setForm(toContent(result.current));
        }
      })
      .catch((err: unknown) => active && setError(err));
    return () => {
      active = false;
    };
  }, [patientId]);

  function change(field: 'anamnesis' | 'diagnosis', value: string) {
    setForm((previous) => ({ ...previous, [field]: value }));
    setNotice(null);
  }

  function changeChart(update: (chart: ClinicalChart) => ClinicalChart) {
    setForm((previous) => ({ ...previous, chart: update(previous.chart) }));
    setNotice(null);
  }

  function answer(key: string, value: AnamnesisAnswer) {
    changeChart((chart) => {
      const answers = { ...chart.answers };
      // Tocar otra vez la misma respuesta la borra
      if (answers[key] === value) delete answers[key];
      else answers[key] = value;
      return { ...chart, answers };
    });
  }

  function setTreatment(finding: ToothFinding, treatment: string) {
    changeChart((chart) => ({
      ...chart,
      teeth: chart.teeth.map((t) =>
        t.tooth === finding.tooth && t.code === finding.code ? { ...t, treatment } : t,
      ),
    }));
  }

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      const result = await patientsApi.saveClinicalHistory(patientId, form);
      setError(null);
      if (result.saved && result.current) {
        setNotice(`Se guardó la versión ${result.current.versionNumber}.`);
        setHistory(await patientsApi.clinicalHistory(patientId));
        setForm(toContent(result.current));
      } else {
        setNotice('No hay cambios: no se creó una versión nueva.');
      }
    } catch (err) {
      setError(err);
    } finally {
      setSaving(false);
    }
  }

  async function handleView(versionNumber: number) {
    try {
      setViewing(await patientsApi.clinicalVersion(patientId, versionNumber));
      setError(null);
    } catch (err) {
      setError(err);
    }
  }

  const older = history?.versions.slice(1) ?? [];
  const chart = form.chart;
  const dirty = !sameClinicalContent(form, toContent(history?.current ?? null));

  return (
    <section className="section card" aria-labelledby="historia">
      <h2 id="historia">Historia clínica</h2>
      <p className="muted">
        Anamnesis, estado bucal, odontograma y plan de tratamiento. Cada guardado crea una versión
        nueva.
      </p>
      <ErrorAlert error={error} />
      {history === null && !error ? <p className="muted">Cargando…</p> : null}
      {history ? (
        <>
          <p className="muted">
            {history.current
              ? `Versión vigente: ${history.current.versionNumber} · ${when(history.current.createdAt)} · ${history.current.createdByName}`
              : 'Todavía no hay historia clínica. Al guardar se crea la versión 1.'}{' '}
            {dirty ? <span className="badge badge-warn">Versión nueva sin guardar</span> : null}
          </p>
          <form className="form" onSubmit={(event) => void handleSave(event)}>
            <Block
              id="hc-anamnesis-title"
              title="Anamnesis"
              intro="Toca Sí o No. Toca otra vez para borrar la respuesta."
            >
              <TextField
                id="hc-reason"
                label="Motivo de consulta"
                rows={2}
                max={CHART_LIMITS.consultationReason}
                value={chart.consultationReason}
                onChange={(v) => changeChart((c) => ({ ...c, consultationReason: v }))}
              />
              {ANAMNESIS_QUESTIONS.length ? (
                <ul className={styles.questions}>
                  {ANAMNESIS_QUESTIONS.map((q) => (
                    <li key={q.key} className={styles.question}>
                      <span id={`hc-q-${q.key}`}>{q.label}</span>
                      <span className={styles.yesNo} role="group" aria-labelledby={`hc-q-${q.key}`}>
                        {(['si', 'no'] as const).map((value) => (
                          <button
                            key={value}
                            type="button"
                            aria-pressed={chart.answers[q.key] === value}
                            onClick={() => answer(q.key, value)}
                          >
                            {value === 'si' ? 'Sí' : 'No'}
                          </button>
                        ))}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted">
                  Las preguntas Sí/No se agregarán cuando el consultorio envíe la lista.
                </p>
              )}
              <TextField
                id="hc-anamnesis"
                label="Otros antecedentes (texto libre)"
                rows={3}
                max={CLINICAL_ANAMNESIS_MAX_LENGTH}
                value={form.anamnesis}
                onChange={(v) => change('anamnesis', v)}
              />
              <h4>Antecedentes familiares</h4>
              <div className={styles.threeCols}>
                {(
                  [
                    ['father', 'Padre'],
                    ['mother', 'Madre'],
                    ['others', 'Otros'],
                  ] as const
                ).map(([key, label]) => (
                  <TextField
                    key={key}
                    id={`hc-family-${key}`}
                    label={label}
                    max={CHART_LIMITS.family}
                    value={chart.familyHistory[key]}
                    onChange={(v) =>
                      changeChart((c) => ({
                        ...c,
                        familyHistory: { ...c.familyHistory, [key]: v },
                      }))
                    }
                  />
                ))}
              </div>
              <h4>Signos vitales</h4>
              <div className={styles.threeCols}>
                {(
                  [
                    ['bloodPressure', 'P/A'],
                    ['pulse', 'Pulso (lat/min)'],
                    ['temperature', 'T° (°C)'],
                  ] as const
                ).map(([key, label]) => (
                  <TextField
                    key={key}
                    id={`hc-vital-${key}`}
                    label={label}
                    max={CHART_LIMITS.vital}
                    value={chart.vitalSigns[key]}
                    onChange={(v) =>
                      changeChart((c) => ({ ...c, vitalSigns: { ...c.vitalSigns, [key]: v } }))
                    }
                  />
                ))}
              </div>
            </Block>

            <Block id="hc-oral-title" title="Estado bucal">
              <div className={styles.twoCols}>
                <TextField
                  id="hc-brush-type"
                  label="Tipo de cepillo"
                  max={CHART_LIMITS.short}
                  value={chart.brushType}
                  onChange={(v) => changeChart((c) => ({ ...c, brushType: v }))}
                />
                <TextField
                  id="hc-brush-technique"
                  label="Cómo se cepilla"
                  max={CHART_LIMITS.short}
                  value={chart.brushingTechnique}
                  onChange={(v) => changeChart((c) => ({ ...c, brushingTechnique: v }))}
                />
              </div>
              <fieldset className="fieldset">
                <legend>Cepillado dental (veces al día)</legend>
                <div className={styles.inlineChecks}>
                  {(
                    [
                      ['morning', 'Mañana'],
                      ['afternoon', 'Tarde'],
                      ['night', 'Noche'],
                    ] as const
                  ).map(([key, label]) => (
                    <label key={key}>
                      <input
                        type="checkbox"
                        checked={chart.brushing[key]}
                        onChange={(e) =>
                          changeChart((c) => ({
                            ...c,
                            brushing: { ...c.brushing, [key]: e.target.checked },
                          }))
                        }
                      />
                      {label}
                    </label>
                  ))}
                </div>
              </fieldset>
              <TextField
                id="hc-oral-state"
                label="Estado bucal general"
                rows={2}
                max={CHART_LIMITS.oralState}
                value={chart.oralState}
                onChange={(v) => changeChart((c) => ({ ...c, oralState: v }))}
              />
            </Block>

            <Block
              id="hc-odontogram-title"
              title="Índice de caries dental"
              intro="Toca una pieza y elige su código del índice diagnóstico. Cada cuadro tiene 5 caras: V, P/L, M, D y O."
            >
              <OdontogramMap
                findings={chart.teeth}
                selected={tooth}
                onSelect={(t) => setTooth((current) => (current === t ? null : t))}
              />
              {tooth ? (
                <ToothEditor
                  key={tooth}
                  tooth={tooth}
                  findings={chart.teeth}
                  onChange={(teeth) => changeChart((c) => ({ ...c, teeth }))}
                  onClose={() => setTooth(null)}
                />
              ) : null}
              <OdontogramLegend />
            </Block>

            <Block
              id="hc-plan-title"
              title="Diagnóstico y plan de tratamiento"
              intro="Se llena sola con las piezas marcadas en el odontograma. Completa el tratamiento de cada una."
            >
              <TreatmentPlan findings={chart.teeth} onTreatment={setTreatment} />
              <TextField
                id="hc-diagnosis"
                label="Diagnóstico general / observaciones"
                rows={3}
                max={CLINICAL_DIAGNOSIS_MAX_LENGTH}
                value={form.diagnosis}
                onChange={(v) => change('diagnosis', v)}
              />
            </Block>

            {notice ? (
              <p className="alert alert-success" role="status">
                {notice}
              </p>
            ) : null}
            <div className="btn-row">
              <button className="btn" type="submit" disabled={saving}>
                {saving ? 'Guardando…' : 'Guardar versión nueva'}
              </button>
            </div>
            <span className="muted">
              Cada cambio crea una versión nueva: las anteriores no se pueden editar.
            </span>
            <details className={styles.json}>
              <summary>Ver los datos que se guardarían (JSON)</summary>
              <p className="muted">
                Es la estructura sugerida para guardar dentro de cada versión de la historia
                clínica.
              </p>
              <pre>{JSON.stringify(normalizeClinicalContent(form), null, 2)}</pre>
            </details>
          </form>

          {older.length > 0 ? (
            <div>
              <h3>Versiones anteriores</h3>
              <ul>
                {older.map((version) => (
                  <li key={version.versionNumber}>
                    Versión {version.versionNumber} · {when(version.createdAt)} ·{' '}
                    {version.createdByName}{' '}
                    <button
                      className="btn btn-secondary"
                      type="button"
                      onClick={() => void handleView(version.versionNumber)}
                    >
                      Ver versión {version.versionNumber}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {viewing ? <VersionView version={viewing} onClose={() => setViewing(null)} /> : null}
        </>
      ) : null}
    </section>
  );
}

/** Una versión anterior, en solo lectura (sin campos editables). */
function VersionView({ version, onClose }: { version: ClinicalVersion; onClose: () => void }) {
  const c = version.chart;
  const or = (value: string) => value || '—';
  const brushing = [
    c.brushing.morning && 'Mañana',
    c.brushing.afternoon && 'Tarde',
    c.brushing.night && 'Noche',
  ].filter(Boolean);
  const answered = ANAMNESIS_QUESTIONS.filter((q) => c.answers[q.key]);
  return (
    <div className="card" role="region" aria-label={`Versión ${version.versionNumber}`}>
      <h3>
        Versión {version.versionNumber} (solo lectura) · {when(version.createdAt)}
      </h3>
      <dl className={styles.readOnly}>
        <dt>Motivo de consulta</dt>
        <dd>{or(c.consultationReason)}</dd>
        {answered.map((q) => (
          <Fragment key={q.key}>
            <dt>{q.label}</dt>
            <dd>{c.answers[q.key] === 'si' ? 'Sí' : 'No'}</dd>
          </Fragment>
        ))}
        <dt>Otros antecedentes</dt>
        <dd>{or(version.anamnesis)}</dd>
        <dt>Antecedentes familiares</dt>
        <dd>
          Padre: {or(c.familyHistory.father)} · Madre: {or(c.familyHistory.mother)} · Otros:{' '}
          {or(c.familyHistory.others)}
        </dd>
        <dt>Signos vitales</dt>
        <dd>
          P/A: {or(c.vitalSigns.bloodPressure)} · Pulso: {or(c.vitalSigns.pulse)} · T°:{' '}
          {or(c.vitalSigns.temperature)}
        </dd>
        <dt>Estado bucal</dt>
        <dd>
          Cepillo: {or(c.brushType)} · Cómo se cepilla: {or(c.brushingTechnique)} · Cepillado:{' '}
          {brushing.length ? brushing.join(', ') : '—'}
          {'\n'}
          {or(c.oralState)}
        </dd>
        {version.dentalIndexType || version.dentalIndexValue ? (
          <>
            <dt>Índice (registro anterior)</dt>
            <dd>
              {version.dentalIndexType}: {version.dentalIndexValue}
            </dd>
          </>
        ) : null}
        <dt>Diagnóstico general / observaciones</dt>
        <dd>{or(version.diagnosis)}</dd>
      </dl>
      <OdontogramMap findings={c.teeth} />
      <TreatmentPlan findings={c.teeth} />
      <div className="btn-row">
        <button className="btn btn-secondary" type="button" onClick={onClose}>
          Cerrar versión
        </button>
      </div>
    </div>
  );
}
