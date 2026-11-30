'use client';

import {
  PATIENT_GIVEN_NAMES_MAX_LENGTH,
  PATIENT_SURNAME_MAX_LENGTH,
  isMinorOn,
  todayInClinicTimeZone,
  type AvailableSlot,
  type BookingPatientRequest,
  type PhoneDialCode,
  type PublicBooking,
  type PublicTreatment,
} from '@sistema-dental/contracts';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import styles from '@/app/portal.module.css';
import { PhoneInput } from '@/components/PhoneInput';
import { ApiError } from '@/lib/api-client';
import { bookingApi } from './api';
import { DayPicker } from './DayPicker';
import { PaymentStep } from './PaymentStep';
import { BOOKING_STEPS, STEP_LABELS, stepForBookingError, type BookingStep } from './steps';

type Registered = 'si' | 'no' | null;

const messagesOf = (error: unknown): string[] =>
  error instanceof ApiError ? error.messages : ['Ocurrió un error inesperado.'];

/**
 * Reserva paso a paso: servicio → ¿ya te atendiste? → tus datos → fecha y hora → pago.
 * Un solo formulario: los pasos se ocultan (no se desmontan), así lo escrito no se pierde al ir
 * y volver. La reserva (`POST /appointments`) se hace al confirmar el horario; ahí se aparta la
 * franja 8 minutos. La API valida todo; esta pantalla solo ayuda.
 */
export function BookingWizard({ treatments }: { treatments: PublicTreatment[] }) {
  const id = useId();
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [step, setStep] = useState<BookingStep>('servicio');
  const [treatmentId, setTreatmentId] = useState('');
  const [registered, setRegistered] = useState<Registered>(null);
  const [birthDate, setBirthDate] = useState('');
  const [day, setDay] = useState('');
  const [slots, setSlots] = useState<AvailableSlot[] | null>(null);
  const [startsAt, setStartsAt] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const [errors, setErrors] = useState<string[]>([]);
  const [sending, setSending] = useState(false);
  const [booking, setBooking] = useState<PublicBooking | null>(null);
  const firstRender = useRef(true);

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
      // Si la hora elegida ya no está, se suelta.
      setStartsAt((current) => (res.slots.some((s) => s.startsAt === current) ? current : ''));
    } catch (error) {
      setErrors(messagesOf(error));
    }
  }

  function go(next: BookingStep) {
    setErrors([]);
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
      setBooking(await bookingApi.book({ treatmentId, startsAt, patient: patientFromForm() }));
      setStep('pago');
    } catch (error) {
      const messages = messagesOf(error);
      const target = stepForBookingError(error instanceof ApiError ? error.status : 0, messages);
      setStep(target);
      setErrors(messages);
      if (target === 'horario') {
        // Otra persona ganó la franja: se recargan los días y las horas, sin perder los datos.
        setRefreshKey((key) => key + 1);
        void loadSlots(day);
      }
    } finally {
      setSending(false);
    }
  }

  const title = (key: BookingStep, text: string) => (
    <h2 id={`${id}-${key}-title`} tabIndex={-1} className={styles.stepTitle}>
      {text}
    </h2>
  );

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

  const current = BOOKING_STEPS.indexOf(step);

  return (
    <div className={styles.wizard}>
      <ol className={styles.stepper} aria-label="Pasos de la reserva">
        {BOOKING_STEPS.map((key, index) => (
          <li
            key={key}
            className={styles.stepperItem}
            data-state={index < current ? 'done' : index === current ? 'current' : 'next'}
            aria-current={index === current ? 'step' : undefined}
          >
            <span className={styles.stepperNumber} aria-hidden="true">
              {index + 1}
            </span>
            <span className={styles.stepperLabel}>{STEP_LABELS[key]}</span>
          </li>
        ))}
      </ol>

      {step === 'pago' && booking ? (
        <PaymentStep booking={booking} onSent={() => router.push(`/reserva/${booking.id}`)} />
      ) : null}

      <form ref={formRef} onSubmit={confirm} noValidate hidden={step === 'pago'}>
        <section className={styles.stepCard} hidden={step !== 'servicio'}>
          {title('servicio', '¿Qué necesitas?')}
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
                  {slots.map((slot) => (
                    <li key={slot.startsAt}>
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
