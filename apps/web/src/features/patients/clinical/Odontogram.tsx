'use client';

import {
  clinicalChartError,
  emptyClinicalChart,
  planFindings,
  TOOTH_FACES,
  TOOTH_STATES,
  toothState,
  type ToothFace,
  type ToothFinding,
} from '@sistema-dental/contracts';
import { useState } from 'react';
import styles from './clinical.module.css';

/**
 * Odontograma por caras (T-16). Cuadrantes como en la hoja del consultorio: arriba 1 y 2 (con
 * temporales 5 y 6 debajo), abajo 8 y 7 (temporales) sobre 4 y 3. Mesial siempre hacia la línea
 * media; vestibular hacia afuera de la boca.
 */
const QUADRANTS: { key: string; rows: string[][]; side: 'right' | 'left'; upper: boolean }[] = [
  { key: 'sup-der', side: 'right', upper: true, rows: [teeth(1, 8, true), teeth(5, 5, true)] },
  { key: 'sup-izq', side: 'left', upper: true, rows: [teeth(2, 8, false), teeth(6, 5, false)] },
  { key: 'inf-der', side: 'right', upper: false, rows: [teeth(8, 5, true), teeth(4, 8, true)] },
  { key: 'inf-izq', side: 'left', upper: false, rows: [teeth(7, 5, false), teeth(3, 8, false)] },
];

function teeth(quadrant: number, count: number, reversed: boolean): string[] {
  const list = Array.from({ length: count }, (_, i) => `${quadrant}${i + 1}`);
  return reversed ? list.reverse() : list;
}

const KIND_CLASS = {
  hallazgo: styles.kindFinding,
  tratado: styles.kindTreated,
  ausente: styles.kindAbsent,
  sano: styles.kindHealthy,
} as const;

function kindClass(code: string | undefined): string {
  const kind = code ? toothState(code)?.kind : undefined;
  return (kind ? KIND_CLASS[kind] : styles.kindNone) ?? '';
}

const FACE_SHORT = Object.fromEntries(TOOTH_FACES.map((f) => [f.code, f.short])) as Record<
  ToothFace,
  string
>;

export function describeFinding(finding: ToothFinding): string {
  const name = toothState(finding.code)?.name ?? finding.code;
  const faces = finding.faces.length
    ? finding.faces.map((f) => FACE_SHORT[f]).join(', ')
    : 'pieza completa';
  return `${finding.code} ${name} (${faces})`;
}

/** Cuadro de 5 caras. Qué triángulo es cada cara depende del cuadrante. */
function ToothDrawing({
  findings,
  side,
  upper,
}: {
  findings: ToothFinding[];
  side: 'right' | 'left';
  upper: boolean;
}) {
  const whole = findings.find((f) => f.faces.length === 0);
  const codeFor = (face: ToothFace) =>
    findings.find((f) => f.faces.includes(face))?.code ?? whole?.code;
  // En la mitad derecha del paciente (izquierda del dibujo) mesial queda a la derecha.
  const zones: { face: ToothFace; points: string }[] = [
    { face: upper ? 'V' : 'PL', points: '0,0 40,0 28,12 12,12' },
    { face: upper ? 'PL' : 'V', points: '0,40 40,40 28,28 12,28' },
    { face: side === 'right' ? 'D' : 'M', points: '0,0 12,12 12,28 0,40' },
    { face: side === 'right' ? 'M' : 'D', points: '40,0 28,12 28,28 40,40' },
    { face: 'O', points: '12,12 28,12 28,28 12,28' },
  ];
  return (
    <svg viewBox="0 0 40 40" className={styles.drawing} aria-hidden="true" focusable="false">
      {zones.map((zone) => (
        <polygon
          key={zone.face}
          points={zone.points}
          className={`${styles.face} ${kindClass(codeFor(zone.face))}`}
        />
      ))}
      {whole?.code === 'Y' ? <path d="M4 4 L36 36 M36 4 L4 36" className={styles.cross} /> : null}
    </svg>
  );
}

function toothLabel(tooth: string, findings: ToothFinding[]): string {
  return findings.length
    ? `Pieza ${tooth}: ${findings.map(describeFinding).join('; ')}`
    : `Pieza ${tooth}, sin marcas`;
}

/** Mapa de piezas. Con `onSelect` cada pieza es un botón; sin él, es solo lectura. */
export function OdontogramMap({
  findings,
  selected,
  onSelect,
}: {
  findings: ToothFinding[];
  selected?: string | null;
  onSelect?: (tooth: string) => void;
}) {
  const byTooth = (tooth: string) => findings.filter((f) => f.tooth === tooth);
  return (
    <div className={styles.map}>
      {QUADRANTS.map((quadrant) => (
        <div key={quadrant.key} className={styles.quadrant}>
          {quadrant.rows.map((row) => (
            <ul key={row[0]} className={styles.row}>
              {/* Temporales del lado derecho: se alinean hacia la línea media */}
              {quadrant.side === 'right' && row.length < 8
                ? Array.from({ length: 8 - row.length }, (_, i) => (
                    <li key={`vacio-${i}`} className={styles.cell} aria-hidden="true" />
                  ))
                : null}
              {row.map((tooth) => {
                const own = byTooth(tooth);
                const content = (
                  <>
                    <span className={styles.number}>{tooth}</span>
                    <ToothDrawing findings={own} side={quadrant.side} upper={quadrant.upper} />
                    <span className={styles.codes}>{own.map((f) => f.code).join(' ')}</span>
                  </>
                );
                return (
                  <li key={tooth} className={styles.cell}>
                    {onSelect ? (
                      <button
                        type="button"
                        className={styles.tooth}
                        aria-label={toothLabel(tooth, own)}
                        aria-pressed={selected === tooth}
                        onClick={() => onSelect(tooth)}
                      >
                        {content}
                      </button>
                    ) : (
                      <span className={styles.tooth} role="img" aria-label={toothLabel(tooth, own)}>
                        {content}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          ))}
        </div>
      ))}
    </div>
  );
}

export function OdontogramLegend() {
  return (
    <details className={styles.legend}>
      <summary>Índice diagnóstico (31 códigos)</summary>
      <ul>
        {TOOTH_STATES.map((s) => (
          <li key={s.code}>
            <span className={`${styles.swatch} ${kindClass(s.code)}`} aria-hidden="true" />
            <strong>{s.code}</strong> {s.name}
          </li>
        ))}
      </ul>
    </details>
  );
}

/** Editor de una pieza: sus marcas y el formulario para agregar otra. */
export function ToothEditor({
  tooth,
  findings,
  onChange,
  onClose,
}: {
  tooth: string;
  findings: ToothFinding[];
  onChange: (next: ToothFinding[]) => void;
  onClose: () => void;
}) {
  const [code, setCode] = useState('');
  const [faces, setFaces] = useState<ToothFace[]>([]);
  const [error, setError] = useState<string | null>(null);
  const own = findings.filter((f) => f.tooth === tooth);

  function add() {
    if (!code) {
      setError('Elige un código del índice.');
      return;
    }
    // Caras siempre en el orden V, P/L, M, D, O (igual que al guardar)
    const ordered = TOOTH_FACES.map((f) => f.code).filter((f) => faces.includes(f));
    const next = [...findings, { tooth, code, faces: ordered, treatment: '' }];
    const problem = clinicalChartError({ ...emptyClinicalChart(), teeth: next });
    if (problem) {
      setError(problem);
      return;
    }
    onChange(next);
    setCode('');
    setFaces([]);
    setError(null);
  }

  function toggleFace(face: ToothFace) {
    setFaces((previous) =>
      previous.includes(face) ? previous.filter((f) => f !== face) : [...previous, face],
    );
  }

  return (
    <div className={styles.editor} role="group" aria-labelledby="tooth-editor-title">
      <h4 id="tooth-editor-title">Pieza {tooth}</h4>
      {own.length ? (
        <ul className={styles.ownList}>
          {own.map((finding) => (
            <li key={finding.code}>
              <span className={`${styles.swatch} ${kindClass(finding.code)}`} aria-hidden="true" />
              {describeFinding(finding)}{' '}
              <button
                type="button"
                className="btn btn-secondary"
                aria-label={`Quitar ${finding.code} de la pieza ${tooth}`}
                onClick={() => onChange(findings.filter((f) => f !== finding))}
              >
                Quitar
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">Sin marcas.</p>
      )}
      <div className="field">
        <label htmlFor="tooth-code">Código del índice</label>
        <select id="tooth-code" value={code} onChange={(event) => setCode(event.target.value)}>
          <option value="">Elige un código…</option>
          {TOOTH_STATES.map((s) => (
            <option key={s.code} value={s.code}>
              {s.code} — {s.name}
            </option>
          ))}
        </select>
      </div>
      <fieldset className="fieldset">
        <legend>Caras</legend>
        <span className="hint muted">Sin caras marcadas, el código va a la pieza completa.</span>
        <div className={styles.faceChoices}>
          {TOOTH_FACES.map((face) => (
            <label key={face.code} className="checkbox" title={face.name}>
              <input
                type="checkbox"
                checked={faces.includes(face.code)}
                onChange={() => toggleFace(face.code)}
                aria-label={`${face.short} ${face.name}`}
              />
              {face.short}
            </label>
          ))}
        </div>
      </fieldset>
      {error ? (
        <p className="alert alert-error" role="alert">
          {error}
        </p>
      ) : null}
      <div className="btn-row">
        <button type="button" className="btn" onClick={add}>
          Agregar marca
        </button>
        <button type="button" className="btn btn-secondary" onClick={onClose}>
          Cerrar pieza
        </button>
      </div>
    </div>
  );
}

/** Diagnóstico y plan de tratamiento: se llena con las piezas marcadas. Sin costos. */
export function TreatmentPlan({
  findings,
  onTreatment,
}: {
  findings: ToothFinding[];
  onTreatment?: (finding: ToothFinding, treatment: string) => void;
}) {
  const [showAll, setShowAll] = useState(false);
  const rows = planFindings(findings, showAll);
  return (
    <div>
      <label className={`checkbox ${styles.planToggle}`}>
        <input
          type="checkbox"
          checked={showAll}
          onChange={(event) => setShowAll(event.target.checked)}
        />
        Mostrar también piezas sanas, ausentes y tratadas
      </label>
      {rows.length === 0 ? (
        <p className="muted">Todavía no hay piezas marcadas para el plan.</p>
      ) : (
        <div className={styles.tableWrap}>
          <table className={styles.plan}>
            <thead>
              <tr>
                <th scope="col">Pieza</th>
                <th scope="col">Hallazgo</th>
                <th scope="col">Tratamiento</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((finding) => (
                <tr key={`${finding.tooth}-${finding.code}`}>
                  <th scope="row">{finding.tooth}</th>
                  <td>{describeFinding(finding)}</td>
                  <td>
                    {onTreatment ? (
                      <input
                        aria-label={`Tratamiento pieza ${finding.tooth} (${finding.code})`}
                        maxLength={200}
                        value={finding.treatment}
                        onChange={(event) => onTreatment(finding, event.target.value)}
                      />
                    ) : (
                      finding.treatment || '—'
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
