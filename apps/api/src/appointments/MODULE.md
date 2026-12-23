# Módulo `appointments` (T-06)

Citas. Por ahora solo la reserva pública; la agenda del dentista (T-10) y los cambios de estado (T-11 a T-13) se agregan aquí.

## Ruta pública

- `POST /api/v1/appointments` (sin sesión, con `Origin` permitido): `{ treatmentId, startsAt, patient }` con `patient` = `{ kind: 'returning', firstName, firstSurname, phoneCountryCode, phone, email }` o `{ kind: 'new', givenNames, firstSurname, secondSurname?, ci?, phoneCountryCode, phone, email, birthDate, guardianPhoneCountryCode?, guardianPhone? }` → 201 `PublicBooking` (`id`, `startsAt`, `endsAt`, `holdExpiresAt`, `treatmentName`, `depositCents`).

## Reglas (todo en una transacción)

1. Tratamiento activo (404 si no).
2. `startsAt` debe ser una franja de las que ofrece `GET /availability/slots` (409 si no, incluido hoy y el pasado).
3. Paciente: `returning` se reconoce con la regla de `patients/patient-lookup.ts` y se bloquea su fila (0 coincidencias → 400; varias → 409, escribir por WhatsApp). `new` se crea con origen `web`: `birthDate` obligatoria, CI obligatorio para adultos, un menor exige `guardianPhone`; si la regla de consulta lo confundiría con alguien que ya existe → 409 (debe elegir «Sí, ya estoy registrado»); CI repetido → 400 genérico (no revela que el CI existe). A un paciente existente no se le cambian datos desde el portal ; el correo que escribe al volver se guarda en la cita (`contact_email`, solo si la ficha no tiene) para sus avisos, no en la ficha (AUD-13).
4. Máximo 3 pendientes por paciente (`por_pagar` con reserva vigente) → 409.
5. Se cancelan las `por_pagar` vencidas que chocan con la franja (`appointment_hold_expired`, actor sistema) y se inserta con `hold_expires_at = now() + 8 min` y el anticipo vigente como copia (`deposit_cents`). Si dos reservan la misma franja a la vez, la restricción de exclusión deja pasar a uno y el otro recibe 409.

- Si algo falla, no queda ni la cita ni el paciente nuevo. Una carrera al crear el mismo paciente se reintenta una vez.
- Auditoría `appointment_created` (actor anónimo): solo origen, estado y tratamiento, sin datos de contacto.
- Aviso a la doctora (V-33): tras confirmar, `BookingNotifier` (Telegram si hay `TELEGRAM_BOT_TOKEN` y `TELEGRAM_CHAT_ID`) se llama sin esperarlo; si falla, la reserva sigue. Mensaje sin CI, celular ni correo.

## Vencimiento automático (T-08)

- `HoldExpirationJob`: cada minuto cancela las `por_pagar` con plazo vencido (`appointment_hold_expired`, actor sistema). Un temporizador dentro de la API, sin dependencias nuevas.
- Segura con varias instancias (candado de PostgreSQL), idempotente, y un fallo se registra sin detener las siguientes pasadas.
- `HOLD_EXPIRATION_JOB=false` la apaga; en pruebas (`NODE_ENV=test`) no arranca sola.
- La regla vive en un solo lugar, `AppointmentHoldsService.releaseExpired`, que también usa la reserva pública.

## Agenda del dentista (T-10)

- `GET /api/v1/admin/appointments?from=&to=&status=&patient=` (requiere sesión, solo lectura): consultas entre dos fechas `AAAA-MM-DD` de La Paz, ambas inclusive (por defecto hoy). Máximo 62 días; fecha, rango o estado inválidos → 400.
- `patient` busca por nombre normalizado; solo busca por celular (propio o del apoderado) si el texto parece un teléfono. Orden por hora de inicio, tope de 500.
- `GET /api/v1/admin/appointments/:id` → detalle (404 si no existe). Cada ítem es `AdminAppointment` (contrato `admin-appointments.ts`).
- `paymentProof` trae el comprobante enviado (número, fecha y si ya fue confirmado) o `null`.
- Web: `/panel/agenda` (vista Día/Semana, filtros de estado y paciente, detalle desplegable).

## Comprobante de pago (T-07)

- `POST /api/v1/appointments/:id/payment-proof` (sin sesión): `{ receiptNumber }` → 201 `{ appointmentId, submittedAt }`. El `id` de la reserva (UUID v4, solo lo recibe quien reservó) hace de llave.
- Formato: letras, números y guiones, 4 a 30 caracteres; se guarda en mayúsculas. La cita sigue `por_pagar` hasta que la doctora confirme (T-11).
- 409 si: el número ya existe en cualquier otra cita (restricción única en la base), la cita ya tiene comprobante, ya no está pendiente, o el plazo de 8 minutos pasó / la reserva fue cancelada por vencimiento (mensaje que indica escribir por WhatsApp). 404 genérico si el id no existe.
- Se bloquea la fila de la cita y se quita su plazo (`hold_expires_at = NULL`): si el vencimiento y el comprobante coinciden, gana uno solo y la cita con comprobante aceptado nunca se cancela (AUD-14).
- Una `por_pagar` con comprobante **no vence**, sigue ocupando su franja (`listSlots`) y cuenta para el máximo de 3 pendientes.
- La reserva (`PublicBooking`) devuelve `paymentQrRef` y `whatsappPhone` para mostrar el QR y el botón de ayuda. La imagen del QR no se guarda en el repositorio: es un enlace o ruta.
- Auditoría `payment_proof_submitted` (actor anónimo), sin el número de comprobante.

## Página de la reserva (/reserva/[id])

- `GET /api/v1/appointments/:id` (sin sesión, `PublicBookingDetail`): el `id` (UUID v4, solo lo recibe quien reservó) hace de llave, igual que el comprobante. Devuelve solo `treatmentName`, `startsAt`, `endsAt`, `status`, `paymentReceived`, `holdExpired` y `clinic` (`address`, `whatsappPhone`). Nada del paciente ni nada clínico. 404 genérico («No encontramos esa reserva.»); id mal formado → 400.
- `payment` (`holdExpiresAt`, `depositCents`, `paymentQrRef`) solo mientras la reserva espera el pago (`por_pagar`, sin comprobante, plazo vigente); `null` en otro caso. Así el pago vive en `/reserva/[id]`: si el teléfono cierra o recarga la pestaña, el enlace sigue mostrando el QR, el contador (calculado con el plazo del servidor) y el campo del comprobante.
- `holdExpired` es derivado, no un estado nuevo: `por_pagar` sin comprobante con plazo vencido, o `cancelada` por el vencimiento automático (sin `canceled_by` y con `cancel_reason = HOLD_EXPIRED_REASON`, el texto que escribe `AppointmentHoldsService`).
- La web (`apps/web/src/app/reserva/[id]`) muestra el estado («Comprobante recibido, pendiente de confirmación», «Confirmada», cancelada o vencida), y los botones Agregar al calendario (`.ics` armado en el navegador, en UTC, 45 min), Google Calendar, Llamar (`tel:`) y Cómo llegar (búsqueda de Google Maps, sin API ni claves). Sin dirección o sin teléfono, el botón correspondiente no aparece.
- La reserva web (`/reservar`) es un asistente paso a paso (servicio → ¿ya te atendiste? → datos → fecha y hora → pago) que usa `GET /availability/days`, `GET /availability/slots`, `POST /appointments` y `POST /appointments/:id/payment-proof`; al confirmar el horario lleva a `/reserva/[id]`, donde se paga y se envía el comprobante. Los mensajes `BOOKING_SLOT_UNAVAILABLE` y `BOOKING_NO_TREATMENT` viven en `contracts` para que la web vuelva al paso correcto.

## Mis consultas (T-09)

- `POST /api/v1/appointments/lookup` (sin sesión): `{ firstName, firstSurname, phoneCountryCode, phone }` → 200 con la lista `PublicAppointmentSummary` (`startsAt`, `endsAt`, `treatmentName`, `status`, `depositCents`, `paymentReceived`). Nada clínico, sin ids y sin datos de otras personas.
- Identidad (V-27): primer nombre (o todos los nombres) + primer apellido, sin tildes, mayúsculas, espacios ni puntos, + país y celular del paciente **o** de su apoderado (un menor se consulta con su nombre y el celular del apoderado). Si varios pacientes coinciden, se listan las consultas de todos. Máx. 50 consultas, las más recientes primero.
- Un solo mensaje 404 para «nombre inexistente», «celular equivocado» y «sin consultas»: no revela qué falló.
- **Idempotencia de la reserva (F5/F7 · API6, 2026-12-06):** `POST /appointments` acepta la cabecera `Idempotency-Key` (8 a 128 caracteres `[A-Za-z0-9_.:-]`), y la web siempre la manda (`BookingWizard`: la misma clave mientras el cuerpo no cambie). La misma clave con el mismo cuerpo devuelve la misma reserva (201) sin crear otra; con otro cuerpo da 409; mal formada, 400; si la otra petición aún se procesa, 409. Sin clave funciona como antes (opcional; ver R-5 en `docs/F7-REVISION-SEGURIDAD.md`). `common/idempotency.service.ts` y tabla `idempotency_key`. Prueba: `idempotency.int-spec.ts`.
- **Límite por origen de la reserva web (F7 · API6, 2026-12-06, valores confirmados por el propietario el 2026-12-06):** `PublicBookingLimitsService`, antes de crear al paciente y con el mismo candado por origen: máximo 3 reservas a la vez sin confirmar (con plazo vigente, o con un comprobante que la doctora aún no confirma: AUD-06, 2026-12-23) y 10 en 24 h desde el mismo origen (hash de la IP) → 429 «Hiciste varias reservas seguidas…». Cierra el abuso de apartar toda la agenda cada 8 min con un celular distinto por reserva (el tope de pendientes es por paciente). Tabla `public_booking_origin` (retención 48 h). Variables `PUBLIC_BOOKING_MAX_ACTIVE_HOLDS_PER_ORIGIN` / `PUBLIC_BOOKING_MAX_PER_DAY_PER_ORIGIN`; las pruebas de integración (`test/integration/setup-env.ts`) y la E2E (`playwright.config.ts`) las suben; `public-booking-limits.int-spec.ts` las baja y prueba topes, vencimiento, concurrencia y retención.
- **Límite compartido (RF-09):** toda la reserva web comparte el límite de «Mis consultas». Cuentan como intento fallido del mismo origen: «ya estoy registrado» sin coincidencias, un paciente nuevo cuyo nombre y celular ya existen (409) y un CI ya registrado (400 genérico) (auditoría 2026-12-22, AUD-01 y AUD-07). 5 fallos en 10 min bloquean «Mis consultas» y la reserva, también la de pacientes nuevos, 15 min (429). Usa el mismo candado por origen y registra el fallo antes de responder. Varias coincidencias al volver (409) no cuentan.
- **Franja ocupada:** se comprueba antes de mirar al paciente; responde siempre 409 `BOOKING_SLOT_UNAVAILABLE`, exista o no la persona o el CI. Si no, serviría para probar datos sin gastar intentos.
- Límite (`public_lookup_attempt`): 5 intentos sin resultado en 10 minutos desde el mismo origen → 429 por 15 minutos (no se consulta nada mientras dure, y no se extiende). El origen es un hash de la IP (`AUDIT_IP_SALT`), nunca la IP; un candado por origen impide saltarse el límite con peticiones simultáneas. Los aciertos no cuentan. Las filas de más de 24 h se borran al registrar nuevos intentos.
- El intento fallido se confirma **antes** de lanzar el 404 (si el error se lanzara dentro de la transacción, se desharía el registro).
- Auditoría `public_lookup_blocked` (actor anónimo) cuando un origen se bloquea, sin datos personales.
- Los errores de formato (400) no cuentan como intento.
- Detrás de un proxy, `TRUST_PROXY` debe estar bien configurado: si no, todos los visitantes compartirían un mismo origen. Con Nginx en el mismo servidor, `TRUST_PROXY=loopback`. Las llamadas que la web hace desde su servidor (`fetchPublic`: `/clinic`, `/treatments`, `GET /appointments/:id`) no traen la IP del visitante, pero ninguna usa límites por origen.

## Confirmar pago (T-11)

- `POST /api/v1/admin/appointments/:id/confirm-payment` (requiere sesión) → 200 `AdminAppointment`. `por_pagar` con comprobante → `confirmada`; se limpia el plazo de reserva y `payment_proof` guarda `confirmed_at` y `confirmed_by` (quién y cuándo). Auditoría `appointment_payment_confirmed` (actor dentista, antes/después del estado).
- 409 si no está `por_pagar` o si aún no tiene comprobante. Se puede confirmar aunque el plazo de 8 minutos haya pasado (tiene comprobante).
- **No existe rechazar** (V-17): no hay ruta ni botón. Si algo está mal, la doctora coordina por WhatsApp y cancela (T-13).
- Concurrencia: la fila de la cita se bloquea; con confirmaciones simultáneas gana una y las demás reciben el mismo resultado (200), sin duplicar la auditoría.
- `GET /admin/appointments?review=true`: solo las `por_pagar` con comprobante sin confirmar. En la web, la casilla «Solo por confirmar» mira los próximos 2 meses.

## Cancelar y avisar (T-13)

- `POST /api/v1/admin/appointments/:id/cancel` `{ reason }` (requiere sesión) → 200 `{ appointment, notice }`. Solo desde `por_pagar` o `confirmada` (409 en otro caso). El motivo es obligatorio (máx. 500) y es interno: **no se envía al paciente** ni va a la auditoría.
- Guarda motivo, quién y cuándo, y `refunded = 'no'` (el anticipo no se devuelve, V-15). La franja queda libre (la cancelada sale de la restricción de superposición). Auditoría `appointment_canceled`.
- Aviso por correo con **outbox** (`email_notification`): si el paciente (o la cita, `contact_email`) tiene correo, el aviso se guarda en la MISMA transacción que la cancelación (`notice: 'queued'`); si no tiene, `notice: 'no_email'` y la pantalla recuerda avisar por WhatsApp. Una cancelación no se deshace por un fallo de correo.
- `EmailOutboxJob` (cada 30 s; `EMAIL_OUTBOX_JOB=false` lo apaga; en `NODE_ENV=test` no arranca solo) → `EmailOutboxService.processDue`: hasta **3 intentos en total** (el primero cuenta), esperando 1 y 5 minutos entre ellos; `FOR UPDATE SKIP LOCKED` (un aviso lo toma un solo proceso); idempotente. De cada fallo solo se guarda un **código** (`last_error_code`), nunca el mensaje del proveedor. El correo no incluye el motivo.
- `AdminAppointment.cancelNotification` (solo en canceladas): `pending | sent | failed | none`.
- **Proveedor de correo: pendiente de decidir.** `Mailer` es un puerto (`src/mail/mailer.ts`). Mientras no se conecte uno real, `UnconfiguredMailer` NO finge enviar: falla con `mail_not_configured` y el aviso queda `failed` en la agenda (la doctora ve «No se pudo enviar el correo» y puede avisar por WhatsApp). Para activar el envío hay que implementar `Mailer` con el proveedor elegido (por ejemplo SMTP) y registrarlo en `AppointmentsModule`.

## Pendiente para otras tareas

## Reprogramar y «no asistió» (T-12)

- `POST admin/appointments/:id/reschedule` `{ startsAt }`: solo `por_pagar` o `confirmada`. La nueva hora debe ser una franja de los horarios publicados (grilla de 45 min), futura y distinta de la actual; una reserva vencida sin comprobante en esa franja se libera; si sigue ocupada, 409 (también ante carreras: lo decide la restricción de superposición, 23P01). Estado y comprobante no cambian. Auditoría `appointment_rescheduled` con antes/después (`startsAt`, `endsAt`).
- `GET admin/availability-slots?date=` (panel): igual que la pública, pero incluye las franjas de hoy que aún no empezaron.
- `POST admin/appointments/:id/no-show`: solo desde `confirmada` y con la hora de inicio ya pasada. Estado final, `refunded = 'no'` (anticipo retenido). Auditoría `appointment_no_show`.
- Pruebas: `test/integration/reschedule-no-show.int-spec.ts`, `e2e/reschedule.e2e.ts`.

## Cerrar consulta (T-17)

- `POST admin/appointments/:id/complete` `{ diagnosis, costCents }`: solo desde `confirmada` y con la hora de inicio ya pasada (409 si no). Diagnóstico obligatorio (hasta 2000), costo entero ≥ 0 (centavos de Bs). Pasa a `completada`, estado final: ni la API ni el disparador de la base permiten cambiarla después.
- Auditoría `appointment_completed` con el costo, sin copiar el diagnóstico.
- `AdminAppointment` ahora trae `diagnosis` y `costCents`; la ficha del paciente ya los mostraba.
- Pruebas: `test/integration/complete-appointment.int-spec.ts`, `e2e/reschedule.e2e.ts` (bloque «cerrar consulta»).

## Reserva preseleccionada desde el chat (V-34, PROPUESTA)

- `/reservar?tratamiento=<uuid>&inicio=<instante ISO UTC>` (parámetros `BOOKING_PREFILL_*`, `bookingPrefillHref` y `parseBookingPrefill` en contracts) abre el asistente de reserva con el tratamiento y, si viene, el horario ya elegidos. Parámetros inválidos se ignoran; sin tratamiento válido se ignora también el horario.
- La web **vuelve a validar**: si el tratamiento ya no está activo, muestra el aviso y vuelve a «¿Qué necesitas?»; si la franja ya no está libre al llegar a «Elige fecha y hora», lo avisa y deja elegir otra.
- La reserva no cambia: datos del paciente, reserva de 8 min, pago por QR y comprobante siguen igual y `POST /api/v1/appointments` valida todo como siempre. Pruebas en `apps/web/e2e/assistant.e2e.ts`.

## Reserva por WhatsApp (V-36, PROPUESTA)

- `createWhatsappBooking({ treatmentId, startsAt, patient }, ctx)` (sin ruta HTTP: la usa el bot de WhatsApp). Comparte con la web los pasos de `insertBooking` (tratamiento activo, franja ofrecida, 3 pendientes, liberar vencidas, insertar con 8 min, auditoría, aviso a la doctora); la cita y la auditoría llevan `origin = 'whatsapp'`.
- El paciente sale de `PatientsService.findOrCreateForWhatsapp` (ver `patients/MODULE.md`). Usa los mismos topes (3 sin confirmar, 10 al día) y el mismo límite de intentos que la web, con el número que escribe como origen (hash; AUD-05).
- `AppointmentsModule` exporta `AppointmentsService` para el módulo `whatsapp`. Pruebas: `test/integration/whatsapp-booking.int-spec.ts`.
