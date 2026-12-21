# Módulo `whatsapp` — bot de WhatsApp del asistente (V-35, PROPUESTA)

**Estado:** prototipo **apagado por defecto**, pendiente de aprobación del cliente (`docs/VALIDACION-REQUISITOS.md` §6.9, ADR-014). Fase 1: el bot responde con el asistente y manda enlaces a `/reservar`. **No reserva**, no manda recordatorios ni plantillas a pacientes.
**Tablas:** ninguna. Sin migraciones.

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
2. Límite por número: 10/min y 150/día (`WHATSAPP_RATE_*`), con un solo aviso.
3. Marca el mensaje como leído. Si no es texto, o pasa de 500 caracteres, lo dice sin llamar al asistente.
4. Pasa el texto al **mismo** `AssistantService` del chat web, con una conversación por número: urgencias y diagnóstico/medicamentos por reglas antes del modelo, redacción de correos/teléfonos/CI, herramientas de solo lectura, límites y presupuesto diario.
5. Responde con la Graph API: el texto, con los enlaces sueltos al final, y cada tarjeta como mensaje con un botón (`cta_url`) que abre `PUBLIC_WEB_URL/reservar?...`. Solo enlaces `/reservar…` o `https://wa.me/…` (`isSafeAssistantHref`); el modelo nunca escribe enlaces.
6. Cola por número: dos mensajes seguidos se contestan en orden. Todo en memoria del proceso.

**Registros:** solo el tipo de error, el estado HTTP y el código numérico de Meta. Nunca el número, el texto ni el token (probado en `whatsapp.spec.ts`).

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

- Unitarias: `whatsapp.spec.ts` (firma, formato, enlaces seguros, repetidos, otro número, límite, registros sin datos, cliente) y `config/env.validation.spec.ts`.
- Integración: `test/integration/whatsapp.int-spec.ts` (servidor falso de Meta, asistente guionado) y `whatsapp-off.int-spec.ts`.
