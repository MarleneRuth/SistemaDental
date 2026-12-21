# Reservar desde WhatsApp (V-36) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A patient books a consultation and sends the receipt number entirely inside WhatsApp, giving only their name (plus the guardian's number for a minor).

**Architecture:** A server-driven state machine (`WhatsappBookingFlow`) sits in front of the assistant in `WhatsappService`. It uses `TreatmentsService`, `AvailabilityService` and a new WhatsApp entry point on `AppointmentsService` that reuses the web booking transaction. A migration allows `origin = 'whatsapp'`.

**Tech Stack:** NestJS 11, TypeORM (raw SQL), PostgreSQL, Jest, WhatsApp Cloud API (interactive list/button messages) via `fetch`.

**Spec:** `docs/superpowers/specs/2026-12-21-whatsapp-booking-design.md`

## Global Constraints

- Off by default: `WHATSAPP_BOOKING_ENABLED=false`; valid only with `WHATSAPP_ENABLED=true`.
- The AI model never sees flow messages and never creates appointments.
- Same booking rules as `POST /appointments`: offered slot, max 3 pending, 8-minute hold (`BOOKING_HOLD_MINUTES`), exclusion constraint, receipt rules of `submitPaymentProof`.
- New patients from WhatsApp: `origin='whatsapp'`, `ci`/`email`/`birth_date` NULL.
- Logs never contain phone numbers, names or message text.
- No new dependencies. `synchronize:false`; schema changes only by migration with a test.
- No stage/commit/push without the owner's separate authorization (overrides the "Commit" step of the template).
- WhatsApp limits: list ≤10 rows, row title ≤24 chars, row description ≤72, list button ≤20, reply buttons ≤3 with title ≤20, body ≤1024.

## Review Focus

- Hold expires while the patient is still typing the receipt → the booking service's "venció" message is relayed and the flow ends.
- Slot taken between listing and choosing → `BOOKING_SLOT_UNAVAILABLE`, times re-listed for the same day.
- Free text where a list choice is expected (or a stale list tap after restart) → re-prompt the current step, no crash.
- Sender's country not in `PHONE_COUNTRIES` → message pointing to the website, no booking.
- Name+number matching two patients → "escríbenos" message, flow ends.

---

### Task 1: Migration — allow `whatsapp` origin

**Files:**
- Create: `apps/api/src/database/migrations/1766000000000-AllowWhatsappOrigin.ts`
- Modify: `apps/api/src/patients/patient.entity.ts` (`origin: 'web' | 'dentist' | 'whatsapp'`)
- Test: `apps/api/test/integration/whatsapp-origin-migration.int-spec.ts`

- [ ] Test: after migrations, inserting patient/appointment with `origin='whatsapp'` works and `'otro'` fails (23514); `down` turns `whatsapp` rows into `web` and then `'whatsapp'` fails; `up` again accepts it.
- [ ] Migration: drop/re-add `patient_origin_check` and `appointment_origin_check` with `IN ('web','dentist','whatsapp')`; `down` runs `UPDATE … SET origin='web' WHERE origin='whatsapp'` first.
- [ ] Run `pnpm --filter @sistema-dental/api test:integration -- whatsapp-origin-migration` → PASS.

### Task 2: Patients + appointments — WhatsApp booking entry point

**Files:**
- Modify: `apps/api/src/patients/patients.service.ts` — add `findOrCreateForWhatsapp(manager, input: WhatsappBookingPatient): Promise<Patient>`
- Modify: `apps/api/src/appointments/appointments.service.ts` — add `createWhatsappBooking(input: WhatsappBookingRequest, ctx): Promise<PublicBooking>`; `book()` takes the patient resolver and origin
- Modify: `apps/api/src/appointments/appointments.module.ts` — `exports: [AppointmentsService]`
- Test: `apps/api/test/integration/whatsapp-booking.int-spec.ts`

**Interfaces (produces):**
```ts
interface WhatsappBookingPatient { givenNames: string; firstSurname: string; secondSurname: string | null;
  phoneCountryCode: PhoneDialCode; phone: string; isMinor: boolean;
  guardianPhoneCountryCode: PhoneDialCode | null; guardianPhone: string | null; }
interface WhatsappBookingRequest { treatmentId: string; startsAt: string; patient: WhatsappBookingPatient }
```
- [ ] Tests: new patient created with origin `whatsapp`, NULL ci/email/birth_date, appointment origin `whatsapp`, hold 8 min; existing patient (same name + phone) reused, no new row; minor without guardian phone → 400; two matches → 409 `RETURNING_AMBIGUOUS`; taken slot → 409 `BOOKING_SLOT_UNAVAILABLE`; 4th pending → 409; no lookup attempt rows recorded.
- [ ] Implement: lookup with `patientLookupSql` (1 → lock + reuse, >1 → `ConflictException(RETURNING_AMBIGUOUS)`, 0 → create via `applyRules`, `origin='whatsapp'`, same advisory lock + clash rule as `createFromWeb`). Booking reuses the same transaction steps with `origin` param in INSERT and audit.
- [ ] Run integration test → PASS; run `booking.int-spec.ts` → still PASS.

### Task 3: WhatsApp client — lists, reply buttons, image; inbound replies

**Files:**
- Modify: `apps/api/src/assistant/whatsapp/whatsapp.client.ts` — `sendList(to, body, button, rows: {id,title,description?}[])`, `sendButtons(to, body, buttons: {id,title}[])`, `sendImage(to, link, caption?)`; clip to the limits above
- Modify: `apps/api/src/assistant/whatsapp/whatsapp.service.ts` — `Inbound` accepts `type:'interactive'` with `button_reply.id` / `list_reply.id` (id ≤200)
- Test: `apps/api/src/assistant/whatsapp/whatsapp.spec.ts`

- [ ] Tests: request bodies for list (`type:'interactive', interactive.type:'list'`, `action.button`, `sections[0].rows`), buttons (`interactive.type:'button'`, `action.buttons[].reply`), image (`type:'image', image.link`); titles clipped.

### Task 4: Booking flow state machine

**Files:**
- Create: `apps/api/src/assistant/whatsapp/whatsapp.booking.ts` — `WhatsappBookingFlow`
- Modify: `whatsapp.service.ts` (route to flow first), `whatsapp.format.ts` (cards → "Reservar aquí" reply button `book:<treatmentId>` when booking is on), `whatsapp.module.ts`, `config/env.validation.ts` (+ spec), `.env.example`
- Test: `apps/api/src/assistant/whatsapp/whatsapp.booking.spec.ts`

**Interfaces:**
```ts
type FlowInput = { kind: 'text'; text: string } | { kind: 'choice'; id: string };
class WhatsappBookingFlow {
  constructor(deps: { treatments: Pick<TreatmentsService,'listPublic'>; availability: Pick<AvailabilityService,'listDays'|'listSlots'>;
    appointments: Pick<AppointmentsService,'createWhatsappBooking'|'submitPaymentProof'>; client: WhatsappClient;
    publicWebUrl: string; now?: () => number });
  /** true if the flow handled the message (the assistant must not see it). */
  handle(from: string, input: FlowInput): Promise<boolean>;
}
```
- [ ] Tests (fake deps): "reservar" → treatment list; full happy path to receipt (names → surnames → No → day → time → booking called with parsed phone `591`/`75384109` → summary + image + link → receipt submitted); minor "Es este mismo número" and typed number; "cancelar" anywhere; free text on list step re-prompts; slot conflict re-lists times; expired hold message on receipt; unsupported country → web link; >9 rows → "Ver más"; idle 30 min forgets state; when flag off, `book:` ids and "reservar" go to the assistant.

### Task 5: Integration + docs

**Files:**
- Modify: `apps/api/test/integration/whatsapp.int-spec.ts` (booking on: signed webhooks walk the flow against real Postgres and the fake Meta server)
- Modify: `apps/api/src/assistant/whatsapp/MODULE.md`, `apps/api/src/appointments/MODULE.md`, `apps/api/src/patients/MODULE.md`, `docs/ai/DATA-MODEL.md` (origin), `docs/VALIDACION-REQUISITOS.md` (V-36), `docs/ai/DECISIONS.md` (ADR-015), `docs/ai/STATUS.md`, `docs/ai/HANDOFF.md`
- [ ] Full validation: `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:integration`, API build.
