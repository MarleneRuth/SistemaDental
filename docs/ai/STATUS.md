# STATUS — Estado vigente

**Fecha de captura:** 2026-12-29 (America/La_Paz, -04:00); antes 2026-12-21.
**Procedencia:** Claude Code en el repositorio local (Linux, Node 24.22.1): `git status`, `git ls-remote origin` el 2026-12-21, lectura de código y validaciones de esta sesión. `gh` no instalado: PR y CI **NO VERIFICADO**.
**as_of_sha (HEAD local):** rama `feat/radiografias` = `upstream/main` (`598c1b1`, con los PR #2, #3 y #4) + 2 commits de V-38 (radiografías) y de la prueba del chat. Commit autorizado por la propietaria el 2026-12-29; push pendiente desde su terminal (esta no tiene credenciales de GitHub).

## Git observado (2026-12-16)

| Referencia | SHA |
|---|---|
| HEAD local = `origin/feat/portal-anticipo-avisos-telegram` | `309f653` |
| `origin/feat/reservas-agenda-historia-clinica` = `upstream` `refs/pull/1/head` (PR #1) | `51a4d97` |
| `main` local (PR #1 fusionado con squash) | `8cd6eeb` |
| `upstream/main` (`8cd6eeb` + 3 commits F7 de seguridad) | `eb742bf` |
| `origin/main` | `8402a8f` |

- Remotos: `origin` → fork `MarleneRuth/SistemaDental`; `upstream` → `acallecoymbra-cpu/SistemaDental` (**público**, ADR-008).
- `309f653` (portal rediseñado, anticipo 10–30 Bs V-32, aviso por Telegram V-33): versionado y subido a `origin` el 2026-12-16 con autorización del propietario. Revisado antes del commit: `.env` ignorado, `.env.example` sin valores, token de pruebas ficticio, fotos de stock; sin datos reales.
- PR #1 (`51a4d97`) ya está en `upstream/main` como `8cd6eeb` (squash). `feat/portal-anticipo-avisos-telegram` parte de `51a4d97`, no de `upstream/main`: antes de abrir un PR conviene rebasarla sobre `upstream/main` (puede haber conflictos con los commits F7). Sin PR abierto para `309f653` (observado en `refs/pull/*`).

## Estado

- **Radiografías en la ficha del paciente (V-38, PROPUESTA; commits en `feat/radiografias` sobre `598c1b1`, 2026-12-29, pedido de la propietaria):**
  - Sección «Radiografías» en `/panel/pacientes/[id]` como el mockup aprobado: subir solo PDF (≤10 MB) con tipo, fecha y descripción; filtro por tipo; visor con el PDF dentro del panel, fecha, descripción, Descargar, Editar, Comparar y Pantalla completa (uno o dos PDF con el lector del navegador; la lupa propia se quitó al pasar a solo PDF). Enlaces de sección arriba de la ficha (Datos y consultas, Historia clínica, Radiografías).
  - API solo panel; archivos en `patient_radiograph` (`bytea`); sin DELETE; auditoría sin bytes. Migración `1766400000000-CreatePatientRadiographs`, **aplicada en la base local** el 2026-12-29. Al pasar a solo PDF se cambió la migración (no estaba versionada) y, en la base local, se borraron 3 PNG de prueba (copias del mockup) y el CHECK de `mime_type` quedó como en la migración. ADR-017, §6.12, `apps/api/src/patients/MODULE.md`.
  - **Validaciones (2026-12-29):** format, lint, typecheck PASS; API 203/203, web 43/43; integración **408/408** (37 suites; nuevas `radiographs` 8 y `radiographs-migration` 1); E2E `radiographs`, `patient-record` y `patients` 12/12 (escritorio y celular-360). Capturas del componente real con dibujos inventados (no radiografías).
  - **No ejecutado:** E2E completo, build del web. Integración y E2E corridos con `WHATSAPP_ENABLED=false` porque el `.env` local tiene `WHATSAPP_VERIFY_TOKEN` vacío (la línea solo tiene un comentario).
- **Next.js 15.5.31 y cabeceras de la web (2026-12-24, Claude Code en Windows; as_of_sha base `2152295` = `main` con los PR #2 y #3 fusionados; rama `fix/next-15.5.31`; stage, commit, push, PR, fusión, respaldo y DEPLOY autorizados por el propietario el 2026-12-28):**
  - `next` y `@next/eslint-plugin-next` pasan de 15.5.29 a 15.5.31 (actualización de seguridad del 2026-12-15, 8 vulnerabilidades).
  - Las páginas envían `Strict-Transport-Security`, `X-Content-Type-Options` y `Referrer-Policy: same-origin` (`next.config.ts`); `/api` conserva las de helmet. Prueba nueva en `csp.e2e.ts`.
  - **Validaciones ejecutadas:** build, lint, typecheck y prettier PASS; unitarias API 203/203 y web 43/43; integración completa 399/399; E2E: con `next start`, celular 62/62; escritorio 60 + 1 omitida y 1 fallo por tiempo en `patients.e2e.ts` con el procesador al 99 %. Repetida con las dos mitades en paralelo falló 1 de cada 4 en cada tamaño; en solitario pasó 6/6 (3 por tamaño, 16–20 s de un límite de 30 s).
  - **No ejecutado:** E2E con `next dev` (el modo de CI); CI; despliegue.
- **Servidor, revisado en solo lectura el 2026-12-24 (autorizado por el propietario):** corre `f60dd3e`; servicios activos, base conectada y `NODE_ENV=production` en las dos unidades. **El SSL ya funciona** en `https://sonrisas.devsure.dev` (sustituye a las notas «sin SSL»). No se encontró ningún respaldo de la base. Migraciones aplicadas: no comprobadas en la base.
- **Seis hallazgos restantes de la auditoría (2026-12-23, Claude Code en Windows; as_of_sha base `d0a059d` = `main` con el PR #2 fusionado con squash y CI 3/3 en verde; rama `fix/auditoria-grupo-2`; stage, commit, push y PR hacia `main` autorizados el 2026-12-24):**
  - AUD-10 y AUD-12: el bloqueo de 5 fallos se cuenta por usuario y conexión, igual si el usuario no existe; tope de 100 fallos por usuario entre todas las conexiones. Cambia ADR-012, confirmado por el propietario el 2026-12-24.
  - AUD-11: cambiar la contraseña olvida las demás conexiones conocidas.
  - AUD-03: los límites por origen agrupan IPv6 por /64; 30 intentos fallidos por hora sobre un mismo nombre lo frenan. **No se hizo** el tope global de reservas sin pagar que sugería el informe: un atacante podría llenarlo y cerrar la reserva a todos.
  - AUD-08: 75 000 tokens al día por visitante (`ASSISTANT_VISITOR_TOKEN_BUDGET`) y reserva del gasto antes de llamar a la IA.
  - AUD-15: `NODE_ENV` es obligatoria; sin ella la API no arranca. **Comprobar el `.env` de cada equipo y del VPS antes de actualizar.**
  - Migración nueva `1766300000000` (`AddAttemptScopes`).
  - **Validaciones ejecutadas:** build, lint, typecheck y prettier PASS; unitarias API 203/203 y web 43/43; integración completa 399/399. E2E con `next start`: escritorio 60 + 1 omitida; celular 60 y 1 fallo intermitente ya existente en `assistant.e2e.ts` (clic antes de que la página responda), corregido en la prueba y repetido 5 veces en cada tamaño.
  - **No ejecutado:** la E2E completa otra vez tras ese ajuste; E2E con `next dev`; CI de esta rama; IPv6 y `NODE_ENV` en el VPS. En el VPS faltan 5 migraciones (17659…17663).
- **Nueve fallos de la auditoría y de la revisión del PR (2026-12-23, Claude Code en Windows; as_of_sha base `1b89993`; rama local `fix/auditoria-grupo-1` en `C:\dev\sistema-dental-auditoria`; stage, commit y push a `feat/whatsapp-bot` autorizados el 2026-12-23):**
  - Chat web: cerrarlo mientras carga ya no lo deja bloqueado.
  - AUD-14: el comprobante aceptado quita el plazo de la cita; el vencimiento simultáneo ya no la cancela.
  - AUD-06: un comprobante sin confirmar cuenta en el tope de 3 reservas por origen (cambia el conteo confirmado el 2026-12-06; el número sigue en 3). El horario sigue ocupado hasta que la doctora confirme o cancele.
  - AUD-13: el correo escrito al volver a reservar va a `appointment.contact_email` (**migración nueva `1766200000000`**), no a la ficha.
  - WhatsApp: AUD-09 y AUD-02 (solo el número que escribe identifica a un paciente; no se crean fichas que se confundan con otra), AUD-05 (topes e intentos por número), urgencias antes que la reserva, «sí» con tilde, y solo frases claras cuentan como comprobante enviado.
  - **Validaciones ejecutadas:** build, lint, typecheck y prettier PASS; `pnpm test` PASS (API 194/194, web 43/43). Integración completa en 3 partes: 389/391; los 2 fallos eran franjas fijas corridas por una prueba nueva, se movió al final y su archivo quedó 17/17. E2E con `next start`, escritorio y celular por separado: 119 + 1 omitida; falló solo la prueba nueva del chat (esperaba deshabilitado el campo y no el botón), corregida: `chat.e2e.ts` 14/14. Las pruebas de AUD-14 y del chat fallan si se quita su corrección.
  - **No ejecutado:** la integración y la E2E completas otra vez después de esos ajustes de pruebas; E2E con `next dev` (el modo de CI); CI; WhatsApp real con Meta. En el VPS faltan 4 migraciones (17659…17662).
- **Primer grupo de la auditoría (2026-12-22, Claude Code en Windows; as_of_sha base `ac6281e`; rama local `fix/auditoria-grupo-1` en el worktree `C:\dev\sistema-dental-auditoria`; stage, commit y push a `feat/whatsapp-bot` autorizados el 2026-12-22):**
  - AUD-01 y AUD-07: la reserva web de pacientes nuevos comparte el límite de «Mis consultas» (antes no se bloqueaba, a propósito). Cuentan como intento un nombre y celular ya registrados y un CI repetido; 5 en 10 min bloquean 15 min. La franja ocupada se comprueba antes de mirar al paciente y responde siempre igual. Ver `appointments/MODULE.md`.
  - AUD-04 (solo el aviso): «El anticipo no se devuelve.» (V-15) antes de confirmar el horario, junto al QR y en el resumen de WhatsApp. Faltan política de privacidad, términos y aceptación.
  - CI del PR #2 en `ac6281e`: 3/3 en verde (observado con `gh`).
  - **Validaciones ejecutadas:** build, lint, typecheck y prettier PASS; `pnpm test` PASS (API 165/165). Integración completa en 3 partes: 381/383; los 2 fallos eran pruebas de datos inválidos que usaban una franja ya ocupada (ahora 409 antes que 400), se pasaron a una libre y su archivo quedó en verde junto con `idempotency` (51/51). E2E completa con `next start` y base desechable: 119 + 1 omitida.
  - **No ejecutado:** la integración completa otra vez después de ese ajuste de pruebas; E2E con `next dev` (el modo de CI); CI.
- **CI del PR #2 (2026-12-22, Claude Code en Windows, Node 24.22.3; as_of_sha `43adb2b`; commit y push autorizados el 2026-12-22):**
  - Observado con `gh`: en `43adb2b` fallan `typecheck` (8 `TS2307` de imágenes: `next-env.d.ts` está ignorado y CI no lo tiene) y E2E (13 fallos en `celular-360`: el menú del panel queda plegado tras «Menú» desde `934be0f`). Integración PASS. `main` falla por el mismo `typecheck`.
  - Arreglo: `apps/web/src/types/images.d.ts` (tipos de imágenes de Next) y ayudantes `openPanelMenu` / `goToPanelSection` en `apps/web/e2e/helpers.ts`, usados en 11 archivos E2E. Sin cambios en el código de la aplicación.
  - **Validaciones ejecutadas:** `pnpm build`, lint y typecheck de la web y prettier PASS; `pnpm test` PASS (API 165/165). E2E con `next start` en una copia temporal y base desechable: `celular-360` 60/60; `escritorio` 59 + 1 omitida.
  - **E2E con `next dev` (el modo de CI) en esta PC: no en verde** (9 fallos en celular y 4 en escritorio, en su mayoría esperas agotadas al cargar una ruta). En CI sí: E2E e integración PASS en `8d0ca7f`.
  - En `8d0ca7f` CI falló en `pnpm test`: `assistant.limits.spec.ts` importaba `app.module.ts`, que exige `DATABASE_URL` y `WEB_ORIGINS` (en local las da el `.env`). `isAssistantEnabled` e `isWhatsappEnabled` pasan a `apps/api/src/config/feature-flags.ts`, sin cambio de comportamiento. API 165/165 sin `.env`; lint, typecheck y prettier PASS. CI con este arreglo: **NO VERIFICADO**.
  - **No ejecutado:** integración en local.
- **Merge de `upstream/main` (2026-12-21, autorizado por la propietaria):**
  - `8cd6eeb` (squash del PR #1) tiene el mismo árbol que `51a4d97`: se mezcló con estrategia `ours` + los cambios reales `8cd6eeb..upstream/main` aplicados en 3 vías (F7: CSP con nonce, idempotencia de la reserva, límite por origen, login por origen; `HOST`/`TRUST_PROXY` del despliegue; notas del VPS). 7 conflictos reales resueltos conservando ambos lados.
  - Reserva web: límite por origen e `Idempotency-Key` de upstream + `insertBooking` compartido con WhatsApp y aviso por Telegram. La respuesta guardada para repetir no incluye el nombre del paciente.
  - **Migraciones renumeradas** (chocaban con las de upstream, ya aplicadas en el VPS): `WidenDepositRangeToThirty` 1765600000000 → **1765900000000**, `AllowWhatsappOrigin` 1765700000000 → **1766000000000**, `AddPortalBranding` 1765800000000 → **1766100000000**. Base local: filas de `schema_migrations` renombradas y migraciones de upstream aplicadas (21 en total).
  - `route-coverage`: fija la ruta pública de imágenes; las 4 del asistente y del webhook se fijan en `route-coverage-assistant.int-spec.ts` (con las banderas encendidas).
  - **Validaciones:** format, lint, typecheck PASS; API 165/165, contracts y web 42/42; integración **379/379** (35 suites). Servidores de desarrollo: portada 200 con CSP, chat cargado, `/api/v1/health` con base `up`.
  - **No ejecutado:** E2E, build del web, prueba en el VPS. Antes de desplegar en el VPS: correr las 3 migraciones nuevas (17659…17661).
- **Panel del dentista rediseñado (sin versionar, 2026-12-21, pedido de la propietaria):** barra lateral blanca con logo, íconos (`features/panel/PanelIcon.tsx`) y sección actual resaltada (`aria-current`); en el celular, barra superior con «Menú» que abre el menú deslizante (se cierra al elegir, con «Cerrar» o Escape). Tarjetas, botones (redondeados), campos, grupos, avisos y tablas renovados en `globals.css`; login con logo en una tarjeta. Mismos textos de los enlaces y de «Cerrar sesión» (los usan las E2E). Validación: web format, lint, typecheck PASS; web 38/38; captura del login real y vista previa estática del menú con `globals.css` (escritorio y celular, menú abierto). **No ejecutado:** ver el panel con sesión (la sesión temporal para capturas fue bloqueada por permisos; falta revisión de la propietaria), E2E, build del web.
- **Marca del portal configurable (V-37, PROPUESTA; sin versionar, 2026-12-21, pedido de la propietaria):**
  - En Configuración: eslogan y parte destacada, Facebook/Instagram/TikTok, y foto de portada, logo e ícono subidos a la base (decisión de la propietaria). Sin valor propio, el portal usa lo del sitio. El anticipo y el WhatsApp ya eran configurables. Diseño `docs/superpowers/specs/2026-12-21-portal-branding-design.md`, ADR-016, §6.11, `apps/api/src/clinic/MODULE.md`.
  - Migración `1766100000000-AddPortalBranding` (columnas en `clinic_settings` + tabla `clinic_image`), **aplicada en la base local** el 2026-12-21. Íconos por defecto movidos de `apps/web/src/app/` a `apps/web/public/` (sin stage).
  - **Validaciones ejecutadas (2026-12-21):** `pnpm format:check`, `pnpm lint`, `pnpm typecheck` PASS; `pnpm test`: API 153/153, contracts 61/61, web 38/38; `pnpm test:integration` **355/355** (31 suites; nuevas `clinic-branding` 13 y `portal-branding-migration`). Prueba en el servidor de desarrollo con datos temporales en la base local (portada, logo, ícono, eslogan y redes de prueba): portada y eslogan en la portada sin rótulo de ilustrativa, logo y redes en el pie, `<link rel="icon">` con la imagen propia; datos temporales borrados después.
  - **No ejecutado:** la pantalla de Configuración en el navegador (sin credenciales de la doctora en esta sesión; typecheck y lint sí), build del web, E2E.
- **Reservar desde WhatsApp (V-36, PROPUESTA; en `c1e7f7c`, 2026-12-21):**
  - Apagado por defecto (`WHATSAPP_BOOKING_ENABLED=false`). Flujo conducido por el servidor (`whatsapp.booking.ts`): tratamiento → nombres → apellidos → ¿menor? → celular del apoderado → día → hora → reserva de 8 min → QR → comprobante. El modelo no reserva ni ve esos datos. Diseño en `docs/superpowers/specs/2026-12-21-whatsapp-booking-design.md`, plan en `docs/superpowers/plans/2026-12-21-whatsapp-booking.md`, ADR-015, `VALIDACION-REQUISITOS.md` §6.10.
  - `AppointmentsService.createWhatsappBooking` comparte la transacción de la web (`insertBooking`); `PatientsService.findOrCreateForWhatsapp` (sin CI, correo ni nacimiento). Migración `1766000000000-AllowWhatsappOrigin` (`origin` acepta `whatsapp`), **aplicada en la base local** el 2026-12-21. Panel: «Reserva por WhatsApp» / «Por WhatsApp». Límite del bot: 20 mensajes/min por número (antes 10; una reserva usa ~9).
  - **Validaciones ejecutadas (2026-12-21):** `pnpm format:check` PASS; `pnpm lint` PASS; `pnpm typecheck` PASS; `pnpm test`: API 144/144 (13 suites), contracts 58/58, web 38/38; `pnpm test:integration` **340/340** (29 suites; nuevas: `whatsapp-booking-flow`, `whatsapp-booking`, `whatsapp-origin-migration`); build de la API PASS. En una corrida, `appointments-slots` falló una vez por tiempo de espera de `ConditionalModule` con la suite completa; pasó solo (23/23) y en la corrida completa siguiente.
  - Arreglo de aislamiento: `assistant-off.int-spec.ts` ahora apaga también el bot (fallaba porque el `.env` local tiene `WHATSAPP_ENABLED=true`).
  - **Cambios del 2026-12-21 (tarde, pedidos de la propietaria):** varias tarjetas del asistente → un mensaje con lista numerada y «Ver opciones» (se elige tocando o escribiendo el número); pago: el bot sube el QR a WhatsApp (sirve con localhost), botón al WhatsApp de la doctora para la captura y «Ya lo envié» → comprobante con referencia `WA`+id; reintento único ante cortes de red de la Graph API; cada mensaje del pago por separado. Diagnóstico: a las 15:22 un corte de red (`TypeError` de `fetch`, también en Telegram) cortó el resumen tras crear la reserva. Validación posterior: format, lint, typecheck PASS; API 153/153; integración 341/341 (29 suites). `whatsapp.int-spec` y `whatsapp-off.int-spec` fijan `WHATSAPP_BOOKING_ENABLED` (el `.env` local lo tiene encendido). Prueba real en el celular de la propietaria: reserva creada (origen `whatsapp`) y comprobante registrado.
  - Datos de prueba en la base local (2026-12-21): intervalos del 22, 23, 24, 26 y 28 de diciembre (08:00–12:00 y 14:30–18:30) creados con `AvailabilityService` como Dra.Marlene, a pedido de la propietaria; una reserva de prueba por WhatsApp (23 dic 16:00, por_pagar con comprobante).
  - **Portal (2026-12-21, pedidos de la propietaria):** fuente Inter cargada con `next/font/google` (`layout.tsx`, variable `--font-inter` usada en `globals.css` y `portal.module.css`) para que no cambie al cargar; `structure.test.mjs` acepta `<html lang="es" className=…>`. Tarjeta del anticipo de la portada (`DepositTicket`, estilos `.ticket*` en `portal.module.css`) rediseñada con el estilo de la tarjeta destacada de tratamientos: fondo azul marino, esquina inferior izquierda redondeada, aro turquesa decorativo, título «Aparta tu horario» y botón turquesa claro; el monto sigue saliendo de `clinic_settings`. Validación: web format (archivos tocados), lint, typecheck PASS; web 38/38; capturas en Chrome sin interfaz a 1440 y 390 px revisadas.
  - **No ejecutado:** prueba real con Meta del flujo de reserva (requiere `WHATSAPP_BOOKING_ENABLED=true`, token vigente y túnel); build del web (servidor `pnpm dev` corriendo; typecheck del web PASS); E2E.

- **Bot de WhatsApp (V-35, PROPUESTA; sin versionar, rama `feat/whatsapp-bot`, 2026-12-18):**
  - Fase 1, **apagada por defecto** (`WHATSAPP_ENABLED=false`; necesita `ASSISTANT_ENABLED=true`). Módulo `apps/api/src/assistant/whatsapp/` (ver su `MODULE.md`, con la configuración en Meta y Pinggy), ADR-014, `VALIDACION-REQUISITOS.md` §6.9. Pedido explícito de la propietaria, como excepción a «sin WhatsApp API» de `AGENTS.md`.
  - Webhook `GET/POST /api/v1/whatsapp/webhook`: verify token y firma HMAC del cuerpo crudo (`main.ts` con `rawBody: true`); única ruta exenta de la verificación de `Origin`. Reutiliza `AssistantService`; una conversación y un límite por número; sin duplicados; respuestas por la Graph API con `fetch` (sin dependencias nuevas): texto y botones `cta_url` a `PUBLIC_WEB_URL/reservar?...`. No reserva, no manda recordatorios. Sin migraciones.
  - Consola `whatsapp:cli apps|subscribe|send`. Nueva variable opcional `ASSISTANT_LLM_WORKSPACE_ID` (cabecera `anthropic-workspace-id`): soluciona el 400 «API key is not scoped to a workspace» visto el 2026-12-16 con la clave del `.env` local.
  - Referencia leída (solo lectura): `~/Downloads/asistente-inteligente(1)/…/1-archivos-nuevos/apps/api/src/assistant/whatsapp/`; adaptada, nada copiado. `2-archivos-modificados/apps/api` es de otro proyecto (spa) y no se usó.
  - **Validaciones ejecutadas (2026-12-18):** `prettier --check .` PASS; `pnpm lint` PASS (0 avisos); `pnpm typecheck` PASS; `pnpm test`: API 121/121 (12 suites), web 38/38; `pnpm test:integration` **328/328** (26 suites; nuevas `whatsapp.int-spec.ts` con servidor falso de Meta y `whatsapp-off.int-spec.ts`); build de la API PASS; `whatsapp:cli` sin token responde «Falta WHATSAPP_ACCESS_TOKEN».
  - **No ejecutado:** ninguna llamada real a Meta ni a Anthropic (la propietaria aún no pudo verificar su número en Meta: error temporal de SMS); build del web y E2E (sin cambios en la web; `pnpm dev` corriendo); prueba con el túnel Pinggy.

- **Asistente con IA en el chat (V-34, PROPUESTA; sin versionar, rama `feat/asistente-ia-prototipo`, 2026-12-16):**
  - Prototipo **apagado por defecto** (`ASSISTANT_ENABLED=false`): apagado, `/api/v1/assistant*` da 404, no pide clave y el chat sigue por reglas como hoy. Módulo `apps/api/src/assistant/` (ver su `MODULE.md`), ADR-013 y `VALIDACION-REQUISITOS.md` §6.8. RF-10 no se reescribió.
  - Proveedor detrás de `LlmProvider`: Anthropic (`@anthropic-ai/sdk` **1.21.0** exacto, nueva dependencia de la API con 7 transitivas; modelo `claude-haiku-5-5`, esfuerzo bajo) y guionado (sin red, para desarrollo y E2E). 1.22.0 se descartó porque pnpm pedía una excepción a su edad mínima de publicación.
  - Herramientas de solo lectura (tratamientos activos, datos del consultorio, días y horarios libres) y tarjetas armadas y validadas por el servidor; urgencias y diagnóstico/medicamentos por reglas antes del modelo; redacción de correos/teléfonos/CI; texto del modelo como texto plano; límites por IP, por conversación, por turno y presupuesto diario, todo en memoria; si falla el proveedor, responde el chat por reglas.
  - Web: `ChatWidget` con aviso visible de IA, tarjetas con botones e indicador «Escribiendo…»; `/reservar?tratamiento=&inicio=` preselecciona y **vuelve a validar** (tratamiento inactivo o franja ocupada → aviso). Reglas del chat, `buildChatContext` y `whatsappLink` movidos a `packages/contracts/src/chat-rules.ts` (la web los reexporta). La reserva, el pago y el comprobante no cambian. Sin migraciones ni roles nuevos.
  - **Validaciones ejecutadas (2026-12-16, con `pnpm dev` detenido):** `prettier --check .` PASS; `pnpm lint` PASS; `pnpm typecheck` PASS; `pnpm test`: contracts 58/58, API 105/105 (11 suites), web 38/38; `pnpm test:integration` **319/319** (24 suites); `pnpm build` (contracts, API, web) PASS; `pnpm test:e2e` **115 pasadas + 1 omitida** (la omisión ya existía: `lookup.e2e.ts:78`), incluido `assistant.e2e.ts` 18/18 en 1280 px y 360 px. Las cifras de unitarias y E2E se tomaron tras el último cambio de código (guion del modo de prueba); integración y build se corrieron justo antes de ese cambio, que solo toca `scripted.provider.ts` y su prueba.
  - **No ejecutado:** ninguna llamada real a Anthropic (sin clave, sin costo); prueba manual en navegador con `pnpm dev`; pruebas en Windows/macOS.
  - Riesgos: detrás de un proxy, sin `TRUST_PROXY` el límite por IP lo comparten todos; límites y presupuesto se reinician con el proceso; los 3 commits F7 de `upstream/main` (CSP con nonce, prueba que fija 10 rutas públicas, migración con el mismo número `1765600000000`) pueden chocar al rebasar (las 2 rutas públicas nuevas del asistente, con el asistente encendido).

- **En `309f653` (2026-12-14, versionado el 2026-12-16), sobre `51a4d97`:**
  - **Portada:** la tarjeta de precios en arco se reemplaza por una tarjeta tipo boleto con solo el anticipo (`DepositTicket.tsx`, monto desde `clinic_settings`) y su botón «Reservar cita»; ya no muestra el precio de la consulta ni la nota de 45 min. Botones de la portada: «Ver tratamientos» y «Escribir por WhatsApp» (con ícono, también en la cabecera). Diseño entregado como captura en la sesión.
  - **Anticipo 10–30 Bs (V-32, PROPUESTA; antes 10–20, V-06):** `DEPOSIT_MAX_CENTS = 3000`, mensaje «entre 10 y 30 Bs», migración `1765900000000-WidenDepositRangeToThirty` (solo cambia el CHECK; el valor lo fija el dentista). Aplicada a la base de desarrollo; en esa base el anticipo se puso en 30 Bs con SQL directo (sin auditoría, solo local). Abierto: el mensaje de `/reserva/[id]` y Configuración sobre el saldo en el consultorio, que con 30 Bs ya no aplica.
  - **Portal público rediseñado** con la referencia visual Lúmina (pedido del propietario; fuente actual Inter, fotos de stock): portada en secciones (`features/portal/HomeSections.tsx`, `app/home.module.css`): foto en arco con el boleto del anticipo, cinta con íconos, tratamientos (el primero destacado sobre foto, el resto en lista numerada), «Reserva tu cita en cinco pasos» (pasos reales del asistente), «Cómo atendemos» con foto y contacto/ubicación con la dirección real y foto. Cabecera fija con enlace «Cómo reservar»; pie común (`PortalFooter.tsx`) y etiqueta sobre el título en `/reservar`, `/mis-consultas` y `/reserva/[id]`. Cinco fotos Pexels de `docs/referencia/lumina-dental/imagenes` copiadas a `apps/web/src/assets/portal/`, rotuladas «IMAGEN ILUSTRATIVA» y aclaradas en el pie. Sin datos inventados (sin especialidades, horarios ni cupos).
  - **Aviso por Telegram al reservar (V-33, PROPUESTA):** `apps/api/src/notifications/booking-notifier.ts` (puerto `BookingNotifier` + `TelegramBookingNotifier` con `fetch`, tiempo máx. 10 s). Se envía después de confirmar la reserva web y sin esperarlo; un fallo solo deja un aviso en el log (sin token ni contenido). Mensaje sin CI/celular/correo. Se activa con `TELEGRAM_BOT_TOKEN` y `TELEGRAM_CHAT_ID` en `.env` (validados por `env.validation.ts`); apagado en pruebas salvo `TELEGRAM_NOTIFICATIONS=true`. Pruebas: 4 unitarias (`booking-notifier.spec.ts`) y 1 de integración en `booking.int-spec.ts` (avisa solo al crear, sin datos de contacto, un fallo no deshace la reserva); `booking.int-spec.ts` 33/33, lint y typecheck en verde. Probado en local: chat configurado en `.env`, la API arranca con «Avisos de reservas por Telegram activos» y una reserva de prueba (datos inventados, 2026-12-15 08:45, queda vencer sola a los 8 min) envió el aviso sin errores en el log. **No ejecutado:** integración completa y E2E tras este cambio.
  - Se quitó la frase del saldo en el consultorio de `/reserva/[id]` («Te esperamos el día de tu consulta.») y de Configuración.
  - Base revisada tras la migración: CHECK `deposit_cents BETWEEN 1000 AND 3000` y `deposit_cents <= consultation_price_cents` vigentes; las citas existentes conservan su anticipo de 10 Bs (se copia al reservar). Pruebas nuevas: `deposit-range-migration.int-spec.ts` (rango, tope por precio, revertir con 30 Bs → 20 Bs, revertir sin tocar 15 Bs) y en `booking.int-spec.ts` una reserva con anticipo de 30 Bs que se guarda y se pide en el paso de pago. Integración **300/300**.
  - E2E completa **97 pasadas + 1 omitida** (tras el rediseño, con `pnpm dev` detenido durante la corrida).
  - Validaciones ejecutadas: lint, typecheck, unitarias (`pnpm test`), integración de la API 295/295, prettier. **No ejecutado:** `pnpm build` final del web (el build de esta sesión se corrió antes del rediseño).

- Base B-01…B-06 en `main`. T-01…T-18, V-26/V-27/V-28, pago en `/reserva/[id]`, paleta y T-16 en PR #1 (`51a4d97`, fusionado en `upstream/main` como `8cd6eeb`).
- **En `51a4d97` (2026-12-02): T-16, historia clínica con odontograma por caras** (diseño «Historia clínica – Odontograma interactivo» de la desarrolladora, aprobado según ella; `VALIDACION-REQUISITOS.md` §6.5). Secciones Anamnesis (motivo, antecedentes familiares, signos vitales; preguntas Sí/No **pendientes de la lista del consultorio**), Estado bucal, Índice de caries dental (52 piezas FDI, 5 caras, 31 códigos) y Diagnóstico y plan de tratamiento (se llena con las piezas marcadas; sin costos). Migración `1765500000000-AddClinicalChart` (`clinical_version.chart jsonb`), aplicada a la base de desarrollo. Validación compartida en `packages/contracts/src/odontogram.ts`. CPO-D no se calcula.
- **En `51a4d97` (2026-12-02): paleta de la marca medida sobre el logo (solo modo claro), logo en la cabecera e ícono del sitio, y animaciones suaves en `/reservar`.** Azul marino `#053D5A` (primario), turquesa `#039C9C` (acento; `#027878` para texto blanco y enlaces; `#03B8B6` decorativo), fondo `#F5F6F6`, texto negro; tokens en `apps/web/src/app/globals.css` (panel) y `portal.module.css` (portal); estados de consulta con colores propios (No asistió en naranja, ya no igual a Cancelada); «Reservar cita» con el acento; fuente Inter con respaldo del sistema. Todos los pares texto/fondo ≥ 4,5:1 y bordes/foco ≥ 3:1 (calculados). Lint, typecheck, build y E2E (97 + 1 omitida) en verde.
- **En `51a4d97` (2026-11-30 tarde): el pago vive en `/reserva/[id]`.** Al confirmar el horario, el asistente lleva a la página de la reserva, que muestra el paso de pago (QR, contador con el plazo del servidor, número de comprobante) mientras la reserva espera el pago. Si el teléfono cierra o recarga la pestaña, el enlace sigue llevando al pago con el tiempo que queda. `GET /appointments/:id` agrega `payment` solo en ese estado. Sin cambios de base de datos.
- **Versionado por la desarrolladora en `8ce8aa8` (en PR #1): casilla «Es menor de edad» y datos del apoderado** (V-28, PROPUESTA): en `/panel/pacientes`, con fecha de nacimiento la casilla se marca sola; sin ella, la marca el dentista. Un menor exige nombre completo, CI y celular del apoderado en el panel (la web solo el celular). Migración `1765400000000-AddPatientGuardianIdentity` (dos columnas opcionales), aplicada a la base de desarrollo.
- **En `8ce8aa8`: reserva paso a paso y página de la reserva** (diseño `docs/superpowers/specs/2026-11-30-reserva-asistente-design.md`):
  - `/reservar` es un asistente (servicio en tarjetas → ¿ya te atendiste? Sí/No → tus datos → fecha y hora → pago) con indicador de progreso, botón Atrás y sin perder lo escrito. La franja se aparta al confirmar el horario; 409 por franja ocupada recarga días y horas; los errores de datos (incluido «no encontramos tus datos») vuelven a «Tus datos» con el mensaje.
  - Selector de días con `GET /api/v1/availability/days?from&to` (público, `AvailableDaysResponse`, máx. 62 días, desde mañana; misma consulta que las franjas).
  - Tras enviar el comprobante, redirige a `/reserva/[id]`: estado derivado («Comprobante recibido, pendiente de confirmación», «Confirmada», cancelada, vencida), tratamiento, fecha, dirección y teléfono; botones Agregar al calendario (`.ics` en el navegador), Google Calendar, Llamar y Cómo llegar (enlace de Google Maps, sin API).
  - `GET /api/v1/appointments/:id` (público, `PublicBookingDetail`): solo lo mínimo, sin datos del paciente; `holdExpired` derivado, sin estados nuevos. Sin cambios de base de datos.
- **En `8ce8aa8`:** dirección del consultorio. Campo opcional `address` en `clinic_settings` (migración `1765300000000-AddClinicAddress`), editable en Configuración y mostrado por el chat cuando el paciente pregunta por la ubicación (si no hay dirección, el chat sigue derivando a WhatsApp). El valor real solo se cargó en la base de desarrollo local.
- **En PR #1 (2026-11-27):** CI del paciente, nombre por partes y celular con código de país (V-26/V-27, **PROPUESTA** hasta que el propietario confirme). Diseño: `docs/superpowers/specs/2026-11-27-paciente-ci-nombres-celular-design.md`; plan: `docs/superpowers/plans/2026-11-27-paciente-ci-nombres-celular.md`. Estado: **VERIFIED localmente** (validaciones abajo), revisado por un revisor independiente y corregidos sus 3 hallazgos importantes.
- Desvío de proceso pendiente de decisión del propietario: `bbb34c7` reúne 17 tareas en un commit (el plan pide un PR por tarea).

## Contenido de `05308de` (en PR #1)

1. **V-26/V-27** — migración `1765200000000-PatientNamePartsCiPhoneCountry` (columnas de nombre por partes y claves, `phone_country_code`, `guardian_phone_country_code`, `ci`; datos migrados; WhatsApp de 8 dígitos → `+591…`); contratos (`phone.ts`, tipos nuevos); API de pacientes, reserva (`kind: 'new' | 'returning'`), «Mis consultas» (primer nombre + primer apellido + país + celular), WhatsApp de la clínica validado por país (E.164, máx. 15 dígitos); pantallas con selector de país (Bolivia por defecto) y CI; pruebas nuevas y adaptadas.
2. Previo a hoy: componente `PhoneInput` (filtro de caracteres), `complete()` guarda `completed_at`/`completed_by`, mensajes en español en los DTO de login (archivo de la base B-04).
3. **Límite RF-09 compartido:** la reserva «ya estoy registrado» sin coincidencias cuenta como intento fallido junto con «Mis consultas» (5 en 10 min ⇒ ambos caminos bloqueados 15 min). Antes no tenía límite y permitía probar nombre + celular sin fin.
4. Documentos: este STATUS, HANDOFF, `VALIDACION-REQUISITOS.md` §6.4, `DATA-MODEL.md` (`patient`), `DECISIONS.md` (nota ADR-003), `MODULE.md` de pacientes y citas, `docs/ODONTOGRAMA-T16.md` (propuesta de la desarrolladora), spec y plan.

## Validaciones ejecutadas (2026-11-27, Linux, Node 24.22.1, pnpm 12.18.0 vía corepack, Docker 29.10.1)

| Comando | Línea base (antes del cambio) | Final |
|---|---|---|
| `prettier --check .`, `pnpm lint`, `pnpm typecheck`, `pnpm build` | PASS | PASS |
| `pnpm test` | contracts 21, api 38, web 28 | contracts 38, api 38, web 38: PASS (2026-11-30 09:10) |
| `pnpm test:integration` | 251/251 | 290/290 PASS (2026-11-30 16:15) |
| T-16 (2026-12-02 18:30) | — | prettier, lint, typecheck PASS; `pnpm test` contracts 49 PASS; integración 295/295 PASS; E2E 97 passed, 1 skipped (segunda corrida). La primera corrida completa terminó con 65 passed y fallos cuya lista **no se conservó** (salida truncada); tardó 7,4 min contra 4,1 min de la segunda, sin cambios de código entre ambas. Causa NO VERIFICADA (posible carga del equipo o corridas paralelas). |
| `pnpm test:e2e` | 81 passed, 1 skipped | 97 passed, 1 skipped (2026-11-30 16:15, con el pago en `/reserva/[id]`; escritorio y 360 px). Una corrida intermedia falló en 2 pruebas por una suposición de la propia prueba (hoy 30/11 no aparece en el calendario, que abre en el mes de mañana); se corrigió la prueba. |

Además: capturas del asistente a 1280 y 360 px sin desborde horizontal (se corrigieron el título del mes y el estilo del botón deshabilitado). Migraciones aplicadas a la base de desarrollo `sistema_dental` (hasta `1765300000000`); capturas de `/reservar` a 1280 y 360 px sin desborde; chat del portal probado con la dirección cargada.

## Hallazgos abiertos

0. Propuesta para el propietario (no implementada): límite adicional por número de celular (además del de IP) y verificación de `TRUST_PROXY` detrás de Nginx en el VPS (C-02).

1. **Corregido (2026-11-27):** confirmación de pago concurrente daba 409 a veces (prueba intermitente). Causa: `SELECT … LEFT JOIN payment_proof … FOR UPDATE OF a`; tras esperar el bloqueo, PostgreSQL releía la cita pero no el comprobante. Ahora se bloquea la cita y se lee el comprobante en otra consulta (`appointment-actions.service.ts`). Prueba nueva: 15 rondas de 6 confirmaciones en paralelo (fallaba 3 de 3 antes; pasa 5 de 5 después).
2. Menores diferidos de la revisión: errores crudos de la migración con nombres legados muy largos o colisiones de claves (solo bases de desarrollo); los buscadores del panel/agenda solo quitan el prefijo 591; doble *cast* en `appointments.service.ts`; `PhoneInput` fija el país inicial al montar.

## Entorno de este equipo

- Node activo por defecto 22.23.5: usar `nvm use 24` (24.22.1). `pnpm` vía `corepack`. `gh` no instalado.
- Base de desarrollo local: dentista activo `dra.prueba` (el anterior `dra.ejemplo` desactivado); WhatsApp, QR (archivo en `apps/web/public/local/`, ignorado por Git) y dirección del consultorio configurados. Solo datos locales, nada de esto está en Git.
- Tras reiniciar el equipo hay que volver a levantar Docker (`pnpm db:up`) y `pnpm dev`.

## Bloqueadores

1. Lista Sí/No de la anamnesis (V-31) y preguntas abiertas de `docs/ODONTOGRAMA-T16.md` §9.2–9.7 (no bloquean: T-16 ya funciona sin ellas).
2. Proveedor de correo sin elegir (RF-21, RNF-12).
3. Confirmación del propietario de V-26/V-27/V-28 y revisión del PR #1.

## Próxima acción recomendada

1. Revisar en GitHub el estado y la CI del PR #1.
2. Autorizar STAGE, COMMIT y PUSH (por separado) de la dirección del consultorio, la reserva paso a paso y V-28; al subirse, se suman al PR #1 (o, si el propietario lo prefiere, a un PR aparte).
3. Propietario: confirmar V-26/V-27, revisar y aprobar el PR #1.

## Autorizaciones

| Acción | Estado |
|---|---|
| STAGE / COMMIT / PUSH de `05308de` | Hechos por la desarrolladora (2026-11-27) |
| STAGE / COMMIT / PUSH de la dirección, la reserva paso a paso y V-28 | Pendientes de autorización |
| STAGE / COMMIT / PUSH del pago en `/reserva/[id]`, paleta/logo/animaciones y T-16 | Pendientes de autorización (por separado) |
| Merge del PR #1 a `main` (`upstream`) | Requiere aprobación del propietario |
| DEPLOY | No autorizado |

## Historial de `upstream/main` traído en el merge (despliegue en el VPS)

### Actualización 2026-12-21 15:30 (America/La_Paz) — DEPLOY de `f60dd3e` en el VPS (TASK-606, sin SSL)

**Procedencia:** Claude Code en `C:\dev\sistema-dental`, con SSH al VPS `renovando@109.199.96.55`.
**as_of_sha:** `f60dd3e` en `main`, igual a `origin/main`. Versión desplegada: `f60dd3e`.

- **Autorización del propietario (2026-12-21):** DEPLOY en **4** pasos: subir el paquete, migrar, crear los servicios y cambiar `sitio.conf`. Hecho.
- **Subdominio:** `sonrisas.devsure.dev`, registro A a `109.199.96.55`, creado por el propietario con la API de Spaceship. Resuelve en 1.1.1.1 y 8.8.8.8.
- **Release:**
  - `git archive` de `f60dd3e`. Se compiló en `node:24-bookworm` con `pnpm build` y `API_URL=http://127.0.0.1:3001`, y se armó con `pnpm deploy --prod --legacy`.
  - `next.config.ts` se convierte a `next.config.mjs`, porque `next start` no trae TypeScript.
  - Resultado: `renovando-f60dd3e.tgz` de **101 MB**.
  - Los scripts `build.sh` y `smoke.sh` están en `C:\dev\renovando-release\`, **fuera del repositorio**.
- **Prueba de humo del paquete** (contenedor limpio con `postgres:16-bookworm`): **18** migraciones; `/api/v1/health` responde `database: up`; web `/` da **200**; el reenvío `/api/v1/*` de Next funciona; escucha solo en 127.0.0.1. RAM: API **136 MiB**, web **148 MiB**.
- **VPS:**
  - **Rutas:** código en `/srv/renovando/app/releases/f60dd3e`, con `current` apuntando ahí; secretos en `shared/api.env` (solo `AUDIT_IP_SALT`, permiso 600, generado en el servidor y nunca mostrado).
  - **Base de datos:** `DATABASE_URL` sin clave, porque `pg` la toma de `~/.pgpass`. **18** migraciones aplicadas en PG16, con `btree_gist` 1.7 y `uuid-ossp`.
  - **Servicios** `renovando-api` y `renovando-web` (systemd de usuario, `enable --now`, Node v24.24.0 con ruta completa): activos.
  - **`sitio.conf`:** `/api/` va a 3001, `/` a 3000, y `/reserva/` tiene `access_log off`. El original quedó en `nginx/sitio.conf.respaldo-20261221`; se validó con `nginx -t` y se recargó.
  - **Verificación a través de 8090:** `/`, `/reservar`, `/mis-consultas`, `/panel/login`, `/panel` y `/api/v1/treatments` responden **200**. RAM total del usuario: **299 MiB** de 1.536.
- **Pendiente:**
  - SSL y ruta 443 → 8090 en el nginx de Eduardo (requiere root): hoy responde con un certificado `CN=invalid`.
  - El propietario crea la cuenta del dentista con `dist/cli/create-dentist.js`.
  - Respaldos de la base.
  - Versionar los scripts de release.
- **NO EJECUTADO:** prueba desde internet (falta SSL), E2E y CI.
- **Riesgo:** `pg` avisa que el soporte de `~/.pgpass` desaparece en `pg@9`.

### Actualización 2026-12-21 11:25 (America/La_Paz) — preparación del despliegue: HOST, TRUST_PROXY y PostgreSQL 16

**Procedencia:** Claude Code en `C:\dev\sistema-dental` (Windows 11, Docker Desktop), retomado desde Orca.
**as_of_sha:** `eb742bf` en `main`, igual a `origin/main` (verificado con `git ls-remote` el 2026-12-21). **Cambios sin versionar:** los de esta sección, más `apps/web/src/types/` (fuera de Git por decisión del propietario).

- **HOST** (`env.validation.ts`, `main.ts`): la API escucha en `HOST`. En producción vale `127.0.0.1` por defecto; en desarrollo, sin valor, escucha en todas las interfaces, como antes.
- **TRUST_PROXY** (`security-options.ts`, `bootstrap.ts`): además de `true` (un salto, como antes) y `false`, acepta un número de saltos o `loopback` / IPs / redes CIDR. Para el VPS: `loopback`.
- **Servidor de Eduardo, leído sin cambiar nada (2026-12-21):**
  - Ofrece **PostgreSQL 16.16**: base `renovando_sonrisas`, cuyo dueño es el usuario `renovando`, con `btree_gist` disponible.
  - Tiene Node **22.22.2**; el proyecto pide 24.x.
  - El tope del usuario es de **1,5 GiB** de RAM y **512** procesos.
  - El Nginx del usuario escucha en 127.0.0.1:8090, toma la IP real con `set_real_ip_from 127.0.0.1` y la manda a Node en `X-Forwarded-For` con `$remote_addr`.
  - Con eso, migrar a MySQL deja de ser necesario.
- **Validaciones (2026-12-21):**
  - `pnpm lint` y `pnpm typecheck`: PASS. Prettier: PASS en los archivos tocados.
  - `pnpm test`: api **50** (39 + 11 nuevas), web **42** y contracts: PASS.
  - `pnpm test:integration` contra un contenedor `postgres:16-bookworm` (16.16, puerto 55416, ya borrado): **318/318** PASS, con 18 migraciones, `btree_gist` 1.7, 2 exclusiones y 4 triggers.
  - Prueba de humo de `dist/main.js` con `HOST=127.0.0.1`: escucha solo en 127.0.0.1, `/health` responde `database: up` y desde la IP de la red local no responde.
- **NO EJECUTADO:** la integración contra PostgreSQL 17 después de este cambio (no toca SQL), la E2E y la CI. Tampoco se probó la app sobre Node 22.
- **Decisión del propietario (2026-12-21):** en el VPS se usa **Node 24**, instalado con nvm en el usuario `renovando`, no el Node 22 del sistema.
- **Autorizaciones (2026-12-21):** STAGE, COMMIT (`dcd6f80`) y PUSH a `origin/main` autorizados y hechos; `git ls-remote` confirma `dcd6f80`. También se autorizó y se hizo la instalación de nvm 0.40.3 y **Node v24.24.0** en el usuario `renovando` del VPS (`/home/renovando/.nvm/versions/node/v24.24.0/bin/node`, la ruta para systemd). El resto del DEPLOY no está autorizado.

---

### Actualización 2026-12-14 (America/La_Paz) — R-1 versionado y F7 unida a `main`

**Procedencia:** Claude Code en `C:\dev\sistema-dental` (Windows 11).
**as_of_sha:** base `be8a880` + commit de R-1 en `fix/f7-limites-seguridad`, unida a `main` por *fast-forward* (`main` no tenía commits propios) y subida a `origin/main`. Sin PR ni CI: el propietario pidió unir directo a `main`.

- **Validaciones antes de la unión (2026-12-14):** lint, typecheck, build PASS; prettier PASS salvo `.impeccable/hook.cache.json` (excluido de Git); `pnpm test` contracts 49 y api 39 PASS; `pnpm test:integration` **318/318** PASS (23 suites, incluye la migración nueva).
- **E2E completa (`pnpm test:e2e`, 13,2 min):** 98 passed, 3 failed, 1 skipped. Fallaron en escritorio `booking.e2e.ts:50`, `patient-record.e2e.ts:7` y `payment.e2e.ts` («Ver detalle», 30 s), todas por espera de UI («Cargando…» más de 5 s), la clase de fallo ya abierta por la compilación en frío de `next dev`. Al repetir los 3 archivos: 37/38 (volvió a fallar `patient-record.e2e.ts:7` [escritorio]); `patient-record.e2e.ts` solo: pasó en ambos proyectos (la repetición con `--repeat-each` choca con sus propios datos y no cuenta). Que no se deban a R-1: **NO VERIFICADO del todo** (no se corrió la línea base completa); R-1 solo toca el login y en las capturas la sesión estaba iniciada.
- **Sin versionar a propósito:** `apps/web/src/types/images.d.ts` (decisión del propietario).
- **Autorizaciones:** STAGE, COMMIT, merge a `main` y PUSH: **autorizados y hechos** el 2026-12-14. DEPLOY: no autorizado.

---

### Actualización 2026-12-07 (America/La_Paz) — R-1 implementado, SIN VERSIONAR

**as_of_sha:** `be8a880` en `fix/f7-limites-seguridad` (= origin, verificado con `git ls-remote`). Los commits `28e0c89` y `be8a880` ya están subidos.

- **R-1 (decidido por el propietario):** límite por origen en el login (10 fallos en 15 min, sea cual sea la cuenta) y bloqueo de la cuenta que no se aplica desde orígenes donde el dentista entró con éxito en los últimos 30 días. Migración `1765800000000-LoginOriginProtection`; `auth.service.ts`; 4 pruebas nuevas y 1 ajustada en `auth.int-spec.ts`.
- **Validaciones:** prettier, lint, typecheck, build PASS; `pnpm test` api 39, web 42 PASS; `pnpm test:integration` **318/318** PASS; E2E `login.e2e.ts` + `csp.e2e.ts` 10/10 PASS. E2E completa: NO EJECUTADA para este cambio.
- **Autorizaciones:** STAGE / COMMIT / PUSH de R-1: **pendientes**. DEPLOY: no autorizado.

---

### Actualización 2026-12-07 00:10 (America/La_Paz) — F7 parcial cerrada (resto de hallazgos)

**Procedencia:** Claude Code en `C:\dev\sistema-dental` (Windows 11, Node 24.22.3, Docker Desktop), skill `devsure-demo-backend`.
**as_of_sha:** `28e0c89` en `fix/f7-limites-seguridad`, igual a `origin/fix/f7-limites-seguridad` (verificado con `git ls-remote` el 2026-12-06). El push de `28e0c89` ya está **hecho** (la sección de abajo todavía dice «PUSH pendiente»). **Cambios sin versionar:** los de esta sección, más `apps/web/src/types/images.d.ts`, que el propietario pidió dejar fuera.

Hecho (informe completo en `docs/F7-REVISION-SEGURIDAD.md`):

1. **CSP con nonce en la web** (`src/middleware.ts`, `src/lib/csp.ts`, `connection()` en el layout raíz: todas las rutas pasan a render por petición). Pruebas: `test/csp.test.mjs` (3) y `e2e/csp.e2e.ts` (2), en `next dev` y también contra `next build` + `next start` (2/2).
2. **Idempotencia de `POST /appointments`** (cabecera `Idempotency-Key`, tabla `idempotency_key`, migración `1765700000000`, `common/idempotency.service.ts`). La web la manda siempre (`BookingWizard`, `features/booking/idempotency.ts`). En la API es opcional (R-5). Prueba: `idempotency.int-spec.ts` (6 casos, incluidos 5 envíos simultáneos → 1 cita).
3. **Prueba de cobertura de rutas** (`route-coverage.int-spec.ts`): exactamente 10 rutas públicas y 401 sin sesión en todas las demás.
4. **Limpieza de sesiones** vencidas o cerradas hace más de 30 días, al iniciar sesión (prueba en `auth.int-spec.ts`).
5. **Log sin UUID en la ruta** (`redactPath` en `all-exceptions.filter.ts`; prueba en `security.spec.ts`).
6. `name: sistema-dental` fijo en `docker-compose.yml` (conserva el volumen `sistema-dental_postgres-data`).

**Validaciones (2026-12-06/07):** prettier (archivos del proyecto), lint, typecheck PASS; `pnpm test`: contracts 49, api 39, web 42 PASS; `pnpm test:integration` **314/314** PASS; `pnpm build` PASS.

`pnpm test:e2e`, dos corridas completas:

| Corrida | Resultado | Fallos |
|---|---|---|
| 1.ª | 98 passed, 3 failed, 1 skipped | `cancel-appointment.e2e.ts:7` [escritorio] y `payment.e2e.ts:76` [escritorio y celular]: el clic en «Ver detalle» de la agenda agota los 30 s porque la fila se desmonta una y otra vez |
| 2.ª | 100 passed, 1 failed, 1 skipped | `reschedule.e2e.ts:8` [celular]: crear el horario dio 409. La corrida cruzó la medianoche y `futureDate(N)` cayó en un día que ya había usado el proyecto de escritorio |

- Los archivos de la 1.ª corrida, corridos aparte, pasaron 10/10.
- Que los fallos de la agenda no tengan que ver con este cambio es **NO VERIFICADO**: no se repitieron, pero tampoco se corrió la línea base completa en este equipo. La E2E de la ficha del paciente, que fallaba el 2026-12-06, pasó en ambas corridas.
- La CI en Linux de esta rama: NO EJECUTADA.

**Abierto:**

- R-1: bloqueo de la cuenta del dentista por terceros. Necesita decisión.
- R-2 a R-5: ver `docs/F7-REVISION-SEGURIDAD.md`.
- Escaneo ZAP, otros navegadores y despliegue: NO EJECUTADOS.
- F8 (k6) sin empezar.

**Decisiones del propietario (2026-12-07):** R-5: la idempotencia queda **opcional** en la API. R-1: se aprueba implementar el límite por IP en el login y que el bloqueo de la cuenta no afecte a la red desde la que el dentista ya entró.

**Autorizaciones:** STAGE, COMMIT y PUSH de esta sección autorizados por el propietario el 2026-12-07 (rama `fix/f7-limites-seguridad`). DEPLOY: no autorizado.

---

### Actualización 2026-12-06 15:36 (America/La_Paz) — F7 parcial: dos arreglos de seguridad

**Procedencia:** Claude Code en `C:\dev\sistema-dental` (Windows 11, Node 24.22.3, Docker Desktop). `git status`, `git rev-parse`, `git branch -vv` locales; remoto no consultado (`git ls-remote` NO EJECUTADO).
**as_of_sha:** `8cd6eeb` en `main` (= `origin/main` según `git branch -vv`). El PR #1 ya está fusionado en `main`: lo que la sección de abajo (2026-12-02) llama «sin versionar» o «en PR #1» está en `8cd6eeb`. **Cambios sin versionar** (este trabajo) más `apps/web/src/types/images.d.ts` (sin versionar desde antes, no tocado).

Revisión contra la skill `devsure-demo-backend` (F5/F7). El propietario eligió la opción A (2 de 7 hallazgos):

1. **Arreglado (API6, alto): `POST /appointments` no tenía límite por origen.** El tope de pendientes es por paciente, así que con un celular distinto por reserva se podía apartar toda la agenda cada 8 min y llenar `patient` de registros basura. Ahora `PublicBookingLimitsService` (antes de crear al paciente, con el candado por origen) limita **3 reservas sin pagar a la vez y 10 en 24 h por origen** → 429. Tabla `public_booking_origin` (migración `1765600000000`, hash de la IP, retención 48 h). Valores **confirmados por el propietario el 2026-12-06**, configurables (`PUBLIC_BOOKING_MAX_ACTIVE_HOLDS_PER_ORIGIN`, `PUBLIC_BOOKING_MAX_PER_DAY_PER_ORIGIN`). Prueba: `public-booking-limits.int-spec.ts` (5 casos, incluida la concurrencia: 6 a la vez → 2×201 y 4×429).
2. **Arreglado (API2): el cambio de contraseña verificaba la actual sin tope.** Ahora comparte contador y bloqueo con el login (5 fallos → 15 min); al llegar al tope bloquea la cuenta, cierra **todas** las sesiones (incluida la propia) y borra la cookie. Auditoría `password_change_failed` / `account_locked`. Prueba: 4 casos nuevos en `auth.int-spec.ts`.

Ambas pruebas se vieron fallar contra el código anterior (8 fallos) y pasar con el arreglo.

**Validaciones (2026-12-06):** prettier, lint, typecheck PASS; `pnpm test` contracts 49, api 38, web 38 PASS; `pnpm test:integration` **304/304** PASS (antes 295); `pnpm build` PASS; `pnpm test:e2e` **96 passed, 1 failed, 1 skipped** (13,2 min). La que falla: `patient-record.e2e.ts:7` [escritorio]. La reserva da 201; el clic en «Ver ficha» navega, pero `next dev` compila la ruta en frío en ~3,8 s y la ficha queda lista a los ~4,5 s, contra el `expect` de 5 s. Se repitió en 3 corridas con el cambio y pasó 2 de 2 sin él. Una corrida de la línea base (`8cd6eeb`) falló por la misma clase de causa en otro paso (`loginAsDentist`: «Tratamientos» no apareció en 5 s). Atribución a este cambio: **NO DESCARTADA del todo**; las respuestas de la API en ese recorrido fueron todas 200 y en <50 ms. La CI (Linux) no se ejecutó.

**Hallazgos de la revisión aún abiertos (no implementados):** CSP con nonce en la web; idempotencia en los POST públicos; limpieza de `auth_session` vencidas; prueba de cobertura de permisos sobre todos los controladores; k6 (RNF-01, RNF-03) = C-01; `docker-compose.yml` sin `name:` fijo; E2E sensible a la compilación en frío de `next dev` (5 s de `expect`).

**Autorizaciones:** STAGE / COMMIT / PUSH de este trabajo: pendientes (por separado). DEPLOY: no autorizado. Topes 3 y 10: confirmados por el propietario el 2026-12-06. STAGE y COMMIT autorizados el 2026-12-06 (rama aparte); PUSH pendiente.

---

**Fecha de captura (sección anterior):** 2026-12-02 18:40 (America/La_Paz, -04:00).
**Procedencia:** Claude Code en el repositorio local `/home/ruth/Documents/Dental_Clinic/SistemaDental` (Linux): `git status`, `git log`, `git ls-remote` de `origin` y `upstream` (incluidas las referencias `refs/pull/*`), lectura de código y ejecución local de todas las validaciones (ver abajo). `gh` no está instalado: estado del PR, CI y protección de `main` **NO VERIFICADO**. Forgejo: NO VERIFICADO.
**as_of_sha (HEAD local):** rama `feat/radiografias` = `upstream/main` (`598c1b1`, con los PR #2, #3 y #4) + 2 commits de V-38 (radiografías) y de la prueba del chat. Commit autorizado por la propietaria el 2026-12-29; push pendiente desde su terminal (esta no tiene credenciales de GitHub).
