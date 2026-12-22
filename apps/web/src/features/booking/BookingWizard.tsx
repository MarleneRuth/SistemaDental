'use client';

import {
  DEPOSIT_NOT_REFUNDED,
  PATIENT_GIVEN_NAMES_MAX_LENGTH,
  PATIENT_SURNAME_MAX_LENGTH,
  isMinorOn,
  todayInClinicTimeZone,
  type AvailableSlot,
  type BookingPatientRequest,
  type BookingPrefill,
  type PhoneDialCode,
  type PublicTreatment,
} from '@sistema-dental/contracts';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import styles from '@/app/portal.module.css';
import { PhoneInput } from '@/components/PhoneInput';
import { ApiError } from '@/lib/api-client';
import { bookingApi } from './api';
import { newIdempotencyKey } from './idempotency';
import { DayPicker } from './DayPicker';
import { BookingStepper } from './BookingStepper';
import { BOOKING_STEPS, stepForBookingError, type BookingStep } from './steps';

type Registered = 'si' | 'no' | null;

const messagesOf = (error: unknown): string[] =>
  error instanceof ApiError ? error.messages : ['Ocurrió un error inesperado.'];

/** Mensajes cuando lo que se eligió en el chat (V-34) ya no se puede usar. */
export const PREFILL_TREATMENT_GONE =
  'El tratamiento que elegiste en el chat ya no está disponible. Elige otro.';
export const PREFILL_SLOT_GONE = 'El horario que elegiste en el chat ya no está libre. Elige otro.';

/**
 * Reserva paso a paso: servicio → ¿ya te atendiste? → tus datos → fecha y hora; el pago sigue en
 * /reserva/[id].
 * Un solo formulario: los pasos se ocultan (no se desmontan), así lo escrito no se pierde al ir
 * y volver. La reserva (`POST /appointments`) se hace al confirmar el horario; ahí se aparta la
 * franja 8 minutos. La API valida todo; esta pantalla solo ayuda.
 *
 * `prefill` (enlace del asistente del chat, V-34) solo es una sugerencia: el tratamiento se usa si
 * sigue activo y el horario si sigue en la lista de horarios libres al llegar a ese paso. Los datos
 * del paciente, el pago y el comprobante siguen igual.
 */
export function BookingWizard({
  treatments,
  prefill,
}: {
  treatments: PublicTreatment[];
  prefill?: BookingPrefill;
}) {
  const id = useId();
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const prefilledTreatment = prefill?.treatmentId
    ? treatments.find((t) => t.id === prefill.treatmentId)
    : undefined;
  const prefilledStart = prefilledTreatment ? (prefill?.startsAt ?? '') : '';
  const [step, setStep] = useState<BookingStep>(prefilledTreatment ? 'registro' : 'servicio');
  const [treatmentId, setTreatmentId] = useState(prefilledTreatment?.id ?? '');
  const [registered, setRegistered] = useState<Registered>(null);
  const [birthDate, setBirthDate] = useState('');
  const [day, setDay] = useState(() =>
    prefilledStart ? todayInClinicTimeZone(new Date(prefilledStart)) : '',
  );
  const [slots, setSlots] = useState<AvailableSlot[] | null>(null);
  const [startsAt, setStartsAt] = useState(prefilledStart);
  /** true mientras el horario sugerido por el chat no se haya comprobado contra la lista libre. */
  const checkingPrefilledSlot = useRef(prefilledStart !== '');
  const [notice, setNotice] = useState(() =>
    prefill?.treatmentId && !prefilledTreatment
      ? PREFILL_TREATMENT_GONE
      : prefilledTreatment
        ? `Elegiste «${prefilledTreatment.name}» en el chat. Puedes cambiarlo con «Atrás».`
        : '',
  );
  const [refreshKey, setRefreshKey] = useState(0);
  const [errors, setErrors] = useState<string[]>([]);
  const [sending, setSending] = useState(false);
  const firstRender = useRef(true);
  /**
   * Clave de idempotencia de la reserva: se reutiliza mientras el cuerpo no cambie, así un
   * reintento (mala señal, doble envío) devuelve la misma reserva en vez de crear otra.
   */
  const idempotency = useRef<{ body: string; key: string } | null>(null);

  const showGuardian =
    registered === 'no' && birthDate !== '' && isMinorOn(birthDate, todayInClinicTimeZone());
  const treatment = treatments.find((t) => t.id === treatmentId);

  // Al cambiar de paso, el foco va al título del paso (lectores de pantalla y teclado).
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    document.getElementById(`${id}-${step}-title`)?.focus();
  }, [step, id]);

  async function loadSlots(value: string) {
    setDay(value);
    setSlots(null);
    if (!value) return;
    try {
      const res = await bookingApi.slots(value);
      setSlots(res.slots);
      if (checkingPrefilledSlot.current) {
        checkingPrefilledSlot.current = false;
        setNotice(
          res.slots.some((s) => s.startsAt === prefilledStart)
            ? 'Este es el horario que elegiste en el chat. Revísalo y confirma.'
            : PREFILL_SLOT_GONE,
        );
      }
      // Si la hora elegida ya no está, se suelta.
      setStartsAt((current) => (res.slots.some((s) => s.startsAt === current) ? current : ''));
    } catch (error) {
      setErrors(messagesOf(error));
    }
  }

  function go(next: BookingStep) {
    setErrors([]);
    if (next === 'servicio' || next === 'horario') {
      setNotice('');
    }
    setStep(next);
  }

  function back() {
    const index = BOOKING_STEPS.indexOf(step);
    if (index > 0) go(BOOKING_STEPS[index - 1]!);
  }

  /** Revisión mínima antes de seguir; las reglas completas las aplica la API al reservar. */
  function checkDetails(): string[] {
    const form = new FormData(formRef.current!);
    const text = (name: string) => String(form.get(name) ?? '').trim();
    const missing: string[] = [];
    if (registered === 'si' && !text('firstName')) missing.push('Escribe tu nombre.');
    if (registered === 'no' && !text('givenNames')) missing.push('Escribe tu nombre.');
    if (!text('firstSurname')) missing.push('Escribe tu primer apellido.');
    if (!text('phone')) missing.push('Escribe tu celular.');
    if (!text('email')) missing.push('Escribe tu correo.');
    if (registered === 'no' && !text('birthDate')) missing.push('Escribe tu fecha de nacimiento.');
    return missing;
  }

  function continueFromDetails() {
    const missing = checkDetails();
    if (missing.length > 0) {
      setErrors(missing);
      return;
    }
    go('horario');
    if (day) void loadSlots(day);
  }

  function patientFromForm(): BookingPatientRequest {
    const form = new FormData(formRef.current!);
    const text = (name: string) => String(form.get(name) ?? '').trim();
    const dial = (name: string) => (text(name) || '591') as PhoneDialCode;
    return registered === 'si'
      ? {
          kind: 'returning',
          firstName: text('firstName'),
          firstSurname: text('firstSurname'),
          phoneCountryCode: dial('phoneCountryCode'),
          phone: text('phone'),
          email: text('email'),
        }
      : {
          kind: 'new',
          givenNames: text('givenNames'),
          firstSurname: text('firstSurname'),
          secondSurname: text('secondSurname') || null,
          ci: text('ci') || null,
          phoneCountryCode: dial('phoneCountryCode'),
          phone: text('phone'),
          email: text('email'),
          birthDate: text('birthDate'),
          guardianPhoneCountryCode: showGuardian ? dial('guardianPhoneCountryCode') : null,
          guardianPhone: showGuardian ? text('guardianPhone') || null : null,
        };
  }

  async function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (step !== 'horario' || !startsAt) return;
    setSending(true);
    setErrors([]);
    try {
      const body = { treatmentId, startsAt, patient: patientFromForm() };
      const serialized = JSON.stringify(body);
      if (idempotency.current?.body !== serialized) {
        idempotency.current = { body: serialized, key: newIdempotencyKey() };
      }
      const booking = await bookingApi.book(body, idempotency.current.key);
      // El pago se hace en la página de la reserva: si el teléfono cierra o recarga la pestaña,
      // el enlace sigue llevando al QR, al contador y al comprobante.
      // El botón queda deshabilitado mientras cambia la página (evita reservar dos veces).
      router.push(`/reserva/${booking.id}`);
    } catch (error) {
      setSending(false);
      const messages = messagesOf(error);
      const target = stepForBookingError(error instanceof ApiError ? error.status : 0, messages);
      setStep(target);
      setErrors(messages);
      if (target === 'horario') {
        // Otra persona ganó la franja: se recargan los días y las horas, sin perder los datos.
        setRefreshKey((key) => key + 1);
        void loadSlots(day);
      }
    }
  }

  const title = (key: BookingStep, text: string) => (
    <h2 id={`${id}-${key}-title`} tabIndex={-1} className={styles.stepTitle}>
      {text}
    </h2>
  );

  const noticeBox = notice ? (
    <p className={styles.notice} role="status">
      {notice}
    </p>
  ) : null;

  const errorBox =
    errors.length > 0 ? (
      <div className={styles.errorBox} role="alert">
        {errors.map((message) => (
          <p key={message} style={{ margin: 0 }}>
            {message}
          </p>
        ))}
      </div>
    ) : null;

  return (
    <div className={styles.wizard}>
      <BookingStepper current={step} />

      <form ref={formRef} onSubmit={confirm} noValidate>
        <section className={styles.stepCard} hidden={step !== 'servicio'}>
          {title('servicio', '¿Qué necesitas?')}
          {step === 'servicio' ? noticeBox : null}
          {step === 'servicio' ? errorBox : null}
          <ul className={styles.serviceGrid}>
            {treatments.map((t) => (
              <li key={t.id}>
                <button
                  type="button"
                  className={styles.serviceCard}
                  aria-pressed={treatmentId === t.id}
                  onClick={() => {
                    setTreatmentId(t.id);
                    go('registro');
                  }}
                >
                  <strong>{t.name}</strong>
                  {t.description ? <span>{t.description}</span> : null}
                </button>
              </li>
            ))}
          </ul>
        </section>

        <section className={styles.stepCard} hidden={step !== 'registro'}>
          {title('registro', '¿Ya te atendiste con nosotros?')}
          {step === 'registro' ? noticeBox : null}
          <div className={styles.choiceRow}>
            {(['si', 'no'] as const).map((value) => (
              <button
                key={value}
                type="button"
                className={styles.choiceButton}
                aria-pressed={registered === value}
                onClick={() => {
                  setRegistered(value);
                  go('datos');
                }}
              >
                {value === 'si' ? 'Sí' : 'No'}
              </button>
            ))}
          </div>
        </section>

        <section className={styles.stepCard} hidden={step !== 'datos'}>
          {title('datos', 'Tus datos')}
          {step === 'datos' ? errorBox : null}
          {registered === 'si' ? (
            <div className={styles.fieldGroup}>
              <label htmlFor={`${id}-first-name`}>Nombre</label>
              <input
                id={`${id}-first-name`}
                name="firstName"
                autoComplete="given-name"
                maxLength={PATIENT_GIVEN_NAMES_MAX_LENGTH}
              />
            </div>
          ) : (
            <div className={styles.fieldGroup}>
              <label htmlFor={`${id}-given`}>Nombre(s)</label>
              <input
                id={`${id}-given`}
                name="givenNames"
                autoComplete="given-name"
                maxLength={PATIENT_GIVEN_NAMES_MAX_LENGTH}
              />
            </div>
          )}
          <div className={styles.fieldGroup}>
            <label htmlFor={`${id}-surname`}>Primer apellido</label>
            <input
              id={`${id}-surname`}
              name="firstSurname"
              autoComplete="family-name"
              maxLength={PATIENT_SURNAME_MAX_LENGTH}
            />
          </div>
          {registered === 'no' ? (
            <>
              <div className={styles.fieldGroup}>
                <label htmlFor={`${id}-surname2`}>Segundo apellido (opcional)</label>
                <input
                  id={`${id}-surname2`}
                  name="secondSurname"
                  maxLength={PATIENT_SURNAME_MAX_LENGTH}
                />
              </div>
              <div className={styles.fieldGroup}>
                <label htmlFor={`${id}-ci`}>CI</label>
                <input id={`${id}-ci`} name="ci" maxLength={30} autoComplete="off" />
              </div>
            </>
          ) : null}
          <PhoneInput
            id={`${id}-phone`}
            name="phone"
            label="Celular"
            fieldClassName={styles.fieldGroup}
            hintClassName={styles.hint}
          />
          <div className={styles.fieldGroup}>
            <label htmlFor={`${id}-email`}>Correo</label>
            <input id={`${id}-email`} name="email" type="email" autoComplete="email" />
          </div>
          {registered === 'no' ? (
            <>
              <div className={styles.fieldGroup}>
                <label htmlFor={`${id}-birth`}>Fecha de nacimiento</label>
                <input
                  id={`${id}-birth`}
                  name="birthDate"
                  type="date"
                  value={birthDate}
                  onChange={(event) => setBirthDate(event.target.value)}
                />
              </div>
              {showGuardian ? (
                <PhoneInput
                  id={`${id}-guardian`}
                  name="guardianPhone"
                  label="Celular del apoderado"
                  countryLabel="Código del país del apoderado"
                  autoComplete="off"
                  fieldClassName={styles.fieldGroup}
                  hintClassName={styles.hint}
                />
              ) : null}
            </>
          ) : null}
          <div className={styles.wizardNav}>
            <button type="button" className={styles.buttonOutline} onClick={back}>
              Atrás
            </button>
            <button type="button" className={styles.button} onClick={continueFromDetails}>
              Continuar
            </button>
          </div>
        </section>

        <section className={styles.stepCard} hidden={step !== 'horario'}>
          {title('horario', 'Elige fecha y hora')}
          {step === 'horario' ? noticeBox : null}
          {step === 'horario' ? errorBox : null}
          {treatment ? (
            <p className={styles.hint}>{treatment.name} · consulta de 45 minutos · desde mañana</p>
          ) : null}
          {step === 'horario' || day ? (
            <DayPicker
              value={day}
              onChange={(value) => void loadSlots(value)}
              refreshKey={refreshKey}
            />
          ) : null}
          {day ? (
            <div aria-live="polite">
              {slots === null ? (
                <p className={styles.hint}>Buscando horarios…</p>
              ) : slots.length === 0 ? (
                <p>Ya no quedan horarios libres ese día. Elige otro.</p>
              ) : (
                <ul className={styles.slots} aria-label="Horarios libres">
                  {slots.map((slot, index) => (
                    <li key={slot.startsAt} style={{ '--i': index } as CSSProperties}>
                      <button
                        type="button"
                        className={styles.slot}
                        aria-pressed={startsAt === slot.startsAt}
                        onClick={() => setStartsAt(slot.startsAt)}
                      >
                        {slot.startsLocal}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : null}
          <p className={styles.hint}>
            Al confirmar tendrás 8 minutos para pagar el anticipo. {DEPOSIT_NOT_REFUNDED}
          </p>
          <div className={styles.wizardNav}>
            <button type="button" className={styles.buttonOutline} onClick={back}>
              Atrás
            </button>
            <button type="submit" className={styles.button} disabled={!startsAt || sending}>
              {sending ? 'Apartando…' : 'Confirmar horario'}
            </button>
          </div>
        </section>

        {step === 'registro' ? (
          <div className={styles.wizardNav}>
            <button type="button" className={styles.buttonOutline} onClick={back}>
              Atrás
            </button>
          </div>
        ) : null}
      </form>
    </div>
  );
}
