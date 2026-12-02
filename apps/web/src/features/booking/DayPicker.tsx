'use client';

import { todayInClinicTimeZone } from '@sistema-dental/contracts';
import { useEffect, useId, useState } from 'react';
import styles from '@/app/portal.module.css';
import { bookingApi } from './api';
import { monthGrid, monthRange, shiftMonth } from './calendar';

const WEEKDAYS = ['Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sá', 'Do'];
const WEEKDAY_NAMES = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];

function tomorrow(): string {
  const [y, m, d] = todayInClinicTimeZone().split('-').map(Number);
  return new Date(Date.UTC(y!, m! - 1, d! + 1)).toISOString().slice(0, 10);
}

/** `diciembre de 2026` → `Diciembre de 2026`. */
const monthTitle = (year: number, month: number) => {
  const text = new Intl.DateTimeFormat('es-BO', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(year, month - 1, 1)));
  return text.charAt(0).toUpperCase() + text.slice(1);
};

function dayLabel(iso: string, available: boolean): string {
  const date = new Date(`${iso}T12:00:00Z`);
  const text = new Intl.DateTimeFormat('es-BO', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(date);
  return available ? `${text}, con horarios libres` : `${text}, sin horarios`;
}

/**
 * Calendario de un mes (lunes a domingo). Solo se pueden elegir los días que devuelve
 * `GET /availability/days` (al menos una franja libre, desde mañana). `refreshKey` vuelve a
 * pedir los días (por ejemplo, cuando una franja se ocupó).
 */
export function DayPicker({
  value,
  onChange,
  refreshKey,
}: {
  value: string;
  onChange: (day: string) => void;
  refreshKey: number;
}) {
  const id = useId();
  const first = tomorrow();
  const [view, setView] = useState(() => {
    const [y, m] = (value || first).split('-').map(Number);
    return { year: y!, month: m! };
  });
  const [available, setAvailable] = useState<Set<string> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [firstYear, firstMonth] = first.split('-').map(Number);
  const atFirstMonth = view.year === firstYear && view.month === firstMonth;

  useEffect(() => {
    let active = true;
    setAvailable(null);
    setError(null);
    const { from, to } = monthRange(view.year, view.month);
    bookingApi
      .days(from < first ? first : from, to)
      .then((res) => active && setAvailable(new Set(res.days)))
      .catch(() => active && setError('No pudimos cargar los días disponibles. Intenta de nuevo.'));
    return () => {
      active = false;
    };
  }, [view.year, view.month, refreshKey, first]);

  const weeks = monthGrid(view.year, view.month);
  const none = available !== null && available.size === 0;

  return (
    <div className={styles.calendar}>
      <div className={styles.calendarHead}>
        <button
          type="button"
          className={styles.calendarNav}
          onClick={() => setView(shiftMonth(view.year, view.month, -1))}
          disabled={atFirstMonth}
          aria-label="Mes anterior"
        >
          ‹
        </button>
        <p id={`${id}-month`} className={styles.calendarTitle} aria-live="polite">
          {monthTitle(view.year, view.month)}
        </p>
        <button
          type="button"
          className={styles.calendarNav}
          onClick={() => setView(shiftMonth(view.year, view.month, 1))}
          aria-label="Mes siguiente"
        >
          ›
        </button>
      </div>
      <div
        key={`${view.year}-${view.month}`}
        className={styles.calendarGrid}
        role="group"
        aria-labelledby={`${id}-month`}
      >
        {WEEKDAYS.map((name, index) => (
          <span
            key={name}
            className={styles.weekday}
            aria-hidden="true"
            title={WEEKDAY_NAMES[index]}
          >
            {name}
          </span>
        ))}
        {weeks.flat().map((day, index) =>
          day ? (
            <button
              key={day}
              type="button"
              data-day={day}
              className={styles.dayButton}
              disabled={!available?.has(day)}
              aria-pressed={value === day}
              aria-label={dayLabel(day, Boolean(available?.has(day)))}
              onClick={() => onChange(day)}
            >
              {Number(day.slice(8))}
            </button>
          ) : (
            <span key={`blank-${index}`} aria-hidden="true" />
          ),
        )}
      </div>
      <p className={styles.hint} aria-live="polite">
        {error ??
          (available === null
            ? 'Buscando días con horarios…'
            : none
              ? 'No hay días con horarios libres este mes. Prueba el mes siguiente.'
              : 'Los días resaltados tienen horarios libres.')}
      </p>
    </div>
  );
}
