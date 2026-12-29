'use client';

import {
  RADIOGRAPH_KIND_LABELS,
  radiographFilePath,
  type Radiograph,
} from '@sistema-dental/contracts';
import { useEffect, useRef } from 'react';

/** `2026-12-12` -> `12 dic. 2026`. */
function formatTakenOn(value: string): string {
  return new Intl.DateTimeFormat('es-BO', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${value}T00:00:00Z`));
}

/**
 * Visor a pantalla completa (V-38) de una radiografía en PDF, o de dos lado a lado para comparar.
 * Usa el lector de PDF del navegador: acercar y alejar, páginas e imprimir. Se cierra con «Cerrar»
 * o con Escape.
 */
export function RadiographFullscreen({
  items,
  onClose,
}: {
  items: Radiograph[];
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  // Al desmontarse, el elemento sale de la página y el modal termina solo. No se llama a
  // close() aquí: en desarrollo React repite los efectos y cerraría el visor recién abierto.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  const title = items.length > 1 ? 'Comparar radiografías' : RADIOGRAPH_KIND_LABELS[items[0]!.kind];

  return (
    <dialog ref={dialogRef} className="rxz" aria-label={title} onClose={onClose} onCancel={onClose}>
      <div className="rxz-bar">
        <h2>{title}</h2>
        <button type="button" className="rxz-close" onClick={onClose}>
          Cerrar
        </button>
      </div>
      <p className="rxz-hint">
        Usa los controles del lector para acercar, alejar o cambiar de página.
      </p>
      <div className={items.length > 1 ? 'rxz-grid rxz-grid-2' : 'rxz-grid'}>
        {items.map((r) => {
          const label = `${RADIOGRAPH_KIND_LABELS[r.kind]} · ${formatTakenOn(r.takenOn)}`;
          return (
            <figure key={r.id} className="rxz-pane">
              <iframe
                className="rxz-frame"
                src={`${radiographFilePath(r.patientId, r.id)}#navpanes=0&view=FitH`}
                title={`Radiografía ${label}`}
              />
              <figcaption>{label}</figcaption>
            </figure>
          );
        })}
      </div>
    </dialog>
  );
}
