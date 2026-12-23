# Módulo `whatsapp` — bot de WhatsApp del asistente (V-35, PROPUESTA)

**Estado:** prototipo **apagado por defecto**, pendiente de aprobación del cliente (`docs/VALIDACION-REQUISITOS.md` §6.9, ADR-014). Fase 1: el bot responde con el asistente y manda enlaces a `/reservar`. **Fase 2 (V-36, PROPUESTA, `WHATSAPP_BOOKING_ENABLED=true`):** el paciente reserva y manda el comprobante en el chat (ver «Reservar desde WhatsApp»). No manda recordatorios ni plantillas a pacientes.
**Tablas:** ninguna propia. La fase 2 usa `patient` y `appointment` con origen `whatsapp` (migración `1766000000000`).

## Encendido y apagado

- Solo existe con `WHATSAPP_ENABLED=true` **y** `ASSISTANT_ENABLED=true` (`isWhatsappEnabled` en `app.module.ts`). Apagado, el webhook da 404 y no se pide ningún dato de Meta.
- Encendido, `env.validation.ts` exige `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN` y `PUBLIC_WEB_URL`; sin ellos la API no arranca. Los tres secretos van solo en `.env`.

## Ruta

| Método y ruta                   | Acceso                     | Qué hace                                                                 |
| ------------------------------- | -------------------------- | ------------------------------------------------------------------------ |
| `GET /api/v1/whatsapp/webhook`  | Público, verify token      | Meta verifica la URL: devuelve `hub.challenge` si el token coincide; si no, 403 |
| `POST /api/v1/whatsapp/webhook` | Público, firma HMAC de Meta | Mensajes entrantes: sin firma válida 401; con firma, 200 enseguida        |

El POST está exceptuado de la verificación de `Origin` (`common/origin-check.ts`): Meta no manda Origin ni cookies, y lo autentica la firma `X-Hub-Signature-256` (HMAC-SHA256 del cuerpo **crudo** con el App Secret, comparada en tiempo constante). Por eso `main.ts` crea la app con `rawBody: true`.

## Cómo atiende un mensaje (`WhatsappService`)

1. Descarta lo que no es para `WHATSAPP_PHONE_NUMBER_ID`, los avisos de entregado/leído y los mensajes repetidos (Meta reintenta).
2. Límite por número: 20/min y 150/día (`WHATSAPP_RATE_*`), con un solo aviso. Una reserva usa ~9 mensajes; el gasto en IA tiene además sus propios límites (`ASSISTANT_RATE_*`, presupuesto diario).
3. Marca el mensaje como leído. Si no es texto, o pasa de 500 caracteres, lo dice sin llamar al asistente.
4. Pasa el texto al **mismo** `AssistantService` del chat web, con una conversación por número: urgencias y diagnóstico/medicamentos por reglas antes del modelo, redacción de correos/teléfonos/CI, herramientas de solo lectura, límites y presupuesto diario.
5. Responde con la Graph API: el texto, con los enlaces sueltos al final, y cada tarjeta como mensaje con un botón (`cta_url`) que abre `PUBLIC_WEB_URL/reservar?...`. Solo enlaces `/reservar…` o `https://wa.me/…` (`isSafeAssistantHref`); el modelo nunca escribe enlaces.
   - **Varias tarjetas** (p. ej. la lista de tratamientos): un solo mensaje con el texto y la lista numerada («1. Exodoncia», «2. Limpieza»…) y el botón «Ver opciones» (hasta 10; con más, la lista va en texto). Al tocar una opción o escribir su número («2»), llega solo esa tarjeta con su botón. Se recuerda el último menú de cada número (en memoria); un número que no está en el menú va al asistente.
6. Cola por número: dos mensajes seguidos se contestan en orden. Todo en memoria del proceso.

**Registros:** solo el tipo de error, el estado HTTP y el código numérico de Meta. Nunca el número, el texto ni el token (probado en `whatsapp.spec.ts`).

## Reservar desde WhatsApp (V-36, PROPUESTA)

Encendido con `WHATSAPP_BOOKING_ENABLED=true` (necesita `WHATSAPP_ENABLED=true`). `WhatsappBookingFlow` (`whatsapp.booking.ts`) corre **antes** del asistente: lo que es del flujo nunca llega al modelo. Excepción: un texto de urgencia (`isEmergency`, contracts) se contesta primero con la regla de urgencias, también a mitad de una reserva, que sigue abierta.

1. **Entrada:** «reservar», «cita», «agendar», «turno», «quiero una cita»; o el botón «Reservar aquí» de una tarjeta del asistente (`book:<tratamiento>`, entra con el tratamiento elegido).
2. **Pasos:** tratamiento (lista) → nombres → apellidos («De la Roca Pérez» → primero «De la Roca», segundo «Pérez») → ¿menor? (botones) → si es menor, celular del apoderado («Es este número» o lo escribe) → día (próximos 31 días con horarios) → hora → **reserva** → resumen + **QR** → botón **«Enviar comprobante»** (abre el WhatsApp de la doctora, `clinic_settings.whatsapp_phone`, con el mensaje escrito) → botón **«Ya lo envié»** (o una frase completa que lo diga: «listo», «ya lo envié»; «ok, ahora pago» repite la pregunta, ver `saysProofSent`) → «la doctora revisará tu comprobante» + enlace a `/reserva/[id]`.
3. Los datos se piden **antes** de la hora: los 8 minutos empiezan al elegirla.
4. **Reserva:** `AppointmentsService.createWhatsappBooking`, misma transacción y reglas que la web (franja ofrecida, 3 pendientes, 8 min, solapes), origen `whatsapp`, aviso a la doctora. **Paciente:** `PatientsService.findOrCreateForWhatsapp`, con el número de WhatsApp como celular; nombre + número que escribe reconocen al que ya existe; si no, se crea sin CI, correo ni fecha de nacimiento. Varias coincidencias, o un nombre y celular que se confundirían con otro paciente → se le pide reservar en la web o llamar. Topes por número: 3 reservas sin confirmar y 10 al día.
5. **Comprobante:** al confirmar «Ya lo envié» se registra con `submitPaymentProof` y la referencia `WA` + id de la reserva (`whatsappProofReference`, no es un número bancario): la reserva deja de vencer y aparece en «Solo por confirmar»; la doctora ve la captura en su WhatsApp y confirma el pago en el panel. Si el paciente manda la imagen al bot, se le recuerda que va a la doctora. **Sin `whatsapp_phone` configurado**, se pide el número de comprobante en el chat (repetido: puede corregirlo; vencido o ya enviado: se avisa y termina).
6. «cancelar» o «salir» terminan el flujo en cualquier paso. Texto donde se espera una opción → se repite el paso. Listas de más de 10 → 9 y «Ver más».
7. Número de un país fuera de `PHONE_COUNTRIES` → enlace a la web.
8. **Estado en memoria** por número; 30 minutos sin actividad lo borran; un reinicio lo pierde (la reserva creada no: está en la base y en `/reserva/[id]`).
9. **QR:** el servidor descarga la imagen de `clinic_settings.payment_qr_ref` (ruta del portal o URL http/https; solo PNG/JPEG ≤ 5 MB), la sube a WhatsApp (`/media`) y la manda por id: funciona aunque el portal sea `localhost`. El id se guarda un día. Cada mensaje del pago (resumen, QR, botones) sale por separado: si uno falla, los demás igual. Un corte de red en la Graph API se reintenta una vez.

## Configuración en Meta (una vez)

1. developers.facebook.com → crear app con el caso de uso de WhatsApp. En **WhatsApp → API Setup** Meta da un número de prueba gratis.
2. En «To» → _Manage phone number list_: agregar tu celular (código que llega **por WhatsApp**). Meta exige antes un teléfono verificado en tu cuenta de Facebook.
3. Copiar a `.env`: Phone Number ID → `WHATSAPP_PHONE_NUMBER_ID`; WhatsApp Business Account ID → `WHATSAPP_BUSINESS_ACCOUNT_ID`; «Generate access token» → `WHATSAPP_ACCESS_TOKEN` (dura ~24 h); App settings → Basic → App secret → `WHATSAPP_APP_SECRET`; inventar `WHATSAPP_VERIFY_TOKEN`; `PUBLIC_WEB_URL=http://localhost:3000`; `WHATSAPP_ENABLED=true`. Reiniciar la API.
4. Probar el token: `pnpm --filter @sistema-dental/api whatsapp:cli send 5917XXXXXXX` (plantilla `hello_world`).
5. Túnel (otra terminal, con la API corriendo): `ssh -p 443 -R0:localhost:3001 a.pinggy.io` y copiar la dirección `https://…`.
6. **WhatsApp → Configuration → Webhook → Edit:** Callback URL `https://<túnel>/api/v1/whatsapp/webhook` y el mismo verify token → _Verify and save_. En «Webhook fields», suscribir `messages`.
7. `pnpm --filter @sistema-dental/api whatsapp:cli subscribe` y comprobar con `whatsapp:cli apps` que aparece tu app.
8. Escribir al número de prueba desde tu celular.

**Si no llega nada:** ¿aparece `POST /api/v1/whatsapp/webhook` en el log de la API? Si no, el problema está entre Meta y el túnel (el túnel gratis cambia de URL cada 60 min: volver al paso 6; app sin publicar o cuenta sin suscribir: paso 7). Si aparece y no responde, mira la línea siguiente: código Meta `190` = token vencido; `131030` = tu número no está en la lista del paso 2; `131047` = pasaron más de 24 h desde tu último mensaje.

## Limitaciones

- Número de prueba: solo escribe a 5 números verificados. En producción: número propio del consultorio (que no esté en la app normal de WhatsApp), token permanente de usuario del sistema y servidor con dominio y TLS, sin túnel.
- Conversaciones, límites y mensajes vistos en memoria: se pierden al reiniciar y no se comparten entre instancias.
- `PUBLIC_WEB_URL=http://localhost:3000` solo abre en la misma computadora; en el celular hace falta la dirección pública del portal.
- El texto del paciente pasa por Meta y por el proveedor de IA.

## Pruebas

- Unitarias: `whatsapp.spec.ts` (firma, formato, enlaces seguros, repetidos, otro número, límite, registros sin datos, cliente, ruteo al flujo), `whatsapp.booking.spec.ts` (el flujo paso a paso) y `config/env.validation.spec.ts`.
- Integración: `test/integration/whatsapp.int-spec.ts` (servidor falso de Meta en `fake-meta.ts`, asistente guionado), `whatsapp-off.int-spec.ts`, `whatsapp-booking-flow.int-spec.ts` (reserva de punta a punta), `whatsapp-booking.int-spec.ts` (reglas de la reserva) y `whatsapp-origin-migration.int-spec.ts`.
