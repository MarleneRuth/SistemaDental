# HANDOFF — continuidad

**as_of_sha:** `2152295` (`main` = `upstream/main`) + `feat/radiografias` sin versionar · **Fecha:** 2026-12-29 (America/La_Paz) · **Procedencia:** Claude Code, repositorio local; validaciones en `STATUS.md`; PR y CI NO VERIFICADO.

## Resumen de continuidad (≤25 líneas)

- **2026-12-29:** PR #2 (WhatsApp, marca, panel) y PR #3 (auditoría) ya están en `upstream/main`. Nueva rama `feat/radiografias` con V-38 (radiografías en la ficha) **sin versionar**; migración `1766400000000` aplicada en local. Pendientes de autorización separada: stage, commit, push y PR. Ver `STATUS.md`.
- Proyecto: Renovando Sonrisas / Sistema Dental.
- `upstream/main`: `eb742bf` = PR #1 fusionado con squash (`8cd6eeb`: T-01…T-18, V-26/V-27/V-28, pago en `/reserva/[id]`, paleta, T-16) + 3 commits F7 de seguridad. `origin/main` sigue en `8402a8f`.
- **`309f653`** en `feat/portal-anticipo-avisos-telegram` (subida a `origin` el 2026-12-16): portal rediseñado, anticipo 10–30 Bs (V-32) y aviso por Telegram al reservar (V-33). Parte de `51a4d97`, no de `upstream/main`: rebasar antes de abrir PR. Sin PR abierto.
- **Asistente con IA en el chat (V-34, PROPUESTA)** en `feat/asistente-ia-prototipo`, **sin versionar** (nada en stage): apagado por defecto, herramientas de solo lectura, tarjetas del servidor, prefill de `/reservar` revalidado. Ver `apps/api/src/assistant/MODULE.md`, ADR-013 y §6.8. Validaciones completas en verde (ver `STATUS.md`); sin llamadas reales al proveedor.
- **Bot de WhatsApp (V-35, PROPUESTA)** en `feat/whatsapp-bot`, **sin versionar**: apagado por defecto, webhook firmado, mismo asistente, enlaces a `/reservar`. Ver `apps/api/src/assistant/whatsapp/MODULE.md`. `4ba447d` (asistente) sigue sin push (falló por credenciales; empujar desde la terminal de la propietaria).
- V-36 (reservar desde WhatsApp, pago con QR y captura a la doctora) está en `c1e7f7c`. Sin versionar (2026-12-21): fuente Inter con `next/font`, tarjeta del anticipo con el estilo de la tarjeta destacada y **marca del portal configurable (V-37)**: eslogan, redes, portada, logo e ícono desde Configuración, imágenes en la tabla `clinic_image` (migración `1766100000000`, aplicada en la base local). Ver `STATUS.md` y ADR-016.
- Panel rediseñado en `934be0f`. Merge de `upstream/main` hecho con migraciones renumeradas (17659–17661); falta `git push origin feat/whatsapp-bot` para actualizar el PR #2. Ver `STATUS.md`.
- V-26/V-27/V-28/V-32/V-33/V-34/V-35/V-36/V-37 son **PROPUESTA** hasta que el propietario confirme (`VALIDACION-REQUISITOS.md`).
- Pendientes: lista Sí/No de la anamnesis (V-31), proveedor de correo, confirmar V-32/V-33, `pnpm build` del web e integración/E2E completas tras el aviso por Telegram, regenerar el token del bot antes de producción.
- Commit y push de `309f653` y commit de `0137d20` (STATUS/HANDOFF): hechos con autorización; `0137d20` sin push. Pendientes de autorización separada: stage, commit y push del asistente; push de `0137d20`; rebase sobre `upstream/main`; PR; DEPLOY.
- Para el cliente (V-34): activar o no, texto del aviso de privacidad, uso de Anthropic como proveedor externo, tope de gasto diario y si RF-10 debe mencionarlo.

## Sesión 2026-12-22

1. as_of_sha `43adb2b`. Corregidas en local las dos causas de fallo del CI del PR #2 (tipos de imágenes y menú plegado en las E2E de celular); detalle y validaciones en `STATUS.md`.
2. STAGE, COMMIT y PUSH a `feat/whatsapp-bot` del fork: autorizados el 2026-12-22. Subido `8d0ca7f`; el arreglo posterior de `pnpm test` (`config/feature-flags.ts`) también está autorizado. CI del PR #2 en verde en `ac6281e`; falta su revisión.
3. Auditoría de seguridad del código en `ac6281e`: 0 críticos, 0 altos, 4 medios, 11 bajos. Corregidos en local AUD-01, AUD-07 y el aviso del anticipo (rama `fix/auditoria-grupo-1`; ver `STATUS.md`). STAGE, COMMIT y PUSH a `feat/whatsapp-bot` autorizados el 2026-12-22. Pendiente: confirmar el CI.
4. No encender la reserva por WhatsApp hasta corregir AUD-02, AUD-05 y AUD-09 y los hallazgos de la revisión del PR.

## Sesión 2026-12-23

1. as_of_sha `1b89993`. Corregidos en local los nueve fallos pendientes (AUD-02, 05, 06, 09, 13, 14, chat web y textos del bot), cada uno con prueba; detalle y validaciones en `STATUS.md`.
2. STAGE, COMMIT y PUSH a `feat/whatsapp-bot` del fork: autorizados el 2026-12-23. Pendiente: confirmar el CI y, con autorización separada, aprobar el PR #2 y fusionarlo (squash) en `main`. DEPLOY aparte: exige 4 migraciones (17659…17662).
3. Quedan de la auditoría: AUD-03, 08, 10, 11, 12, 15 y los textos legales de AUD-04.

## Sesión 2026-12-23 (segunda parte)

1. PR #2 aprobado y fusionado con squash en `main` (`d0a059d`), autorizado por el propietario; CI de `main` 3/3 en verde. Sustituye a los pendientes de la sesión anterior.
2. Corregidos en local AUD-03, 08, 10, 11, 12 y 15 en `fix/auditoria-grupo-2` (ver `STATUS.md`). STAGE, COMMIT, PUSH y PR hacia `main` autorizados el 2026-12-24. Pendiente: CI, aprobación de otra persona con permiso de escritura y autorización para fusionar.
3. Bloqueo por usuario y conexión (ADR-012): confirmado por el propietario el 2026-12-24. De la auditoría quedan los textos legales de AUD-04.
4. DEPLOY: exige 5 migraciones (17659…17663) y `NODE_ENV=production` en el servidor.

## Sesión 2026-12-24

1. PR #3 fusionado con squash en `main` (`2152295`). No quedan PR abiertos.
2. Next.js 15.5.31 y cabeceras de la web en la rama local `fix/next-15.5.31` (ver `STATUS.md`). STAGE, COMMIT, PUSH, PR, fusión, respaldo de la base y DEPLOY autorizados el 2026-12-28. La fusión necesita la aprobación de otra persona.
3. Antes del DEPLOY: respaldo de la base (no hay ninguno) y las 5 migraciones (17659…17663). El SSL y `NODE_ENV=production` ya están en el servidor.
4. Falta para operar: restablecer la contraseña del dentista (no existe ni en el panel ni por consola), envío real de correos (`UnconfiguredMailer`) y crear citas desde el panel. Necesitan decisión del propietario.

## Última sesión (2026-11-30)

1. Re-verificado Git: `05308de` versionado y subido por la desarrolladora; PR #1 existe en `upstream`.
2. Dirección del consultorio con TDD: migración, contratos, API (pública y panel, auditada), Configuración, regla del chat; pruebas unitarias, de integración y E2E.
3. Base de desarrollo migrada y dirección real cargada solo en local.
4. STATUS, HANDOFF, `DATA-MODEL.md` y `MODULE.md` de clínica actualizados.
5. Reserva paso a paso (por partes revisables): ruta de días + selector; asistente; ruta `GET /appointments/:id` + página `/reserva/[id]` con `.ics`, Google Calendar, Llamar y Cómo llegar; pruebas (integración, unitarias web y E2E de reserva, pago y página). `MODULE.md` de citas y disponibilidad actualizados. Sin cambios de base de datos.
6. V-28: casilla «Es menor de edad» y datos del apoderado en el panel, con pruebas de integración y E2E; base de desarrollo migrada.
7. Pago en `/reserva/[id]` para que una pestaña cerrada o recargada no pierda la reserva (prueba E2E de recarga).

## Sesión 2026-12-02

1. Paleta medida del logo (solo modo claro), logo en la cabecera, ícono y animaciones en `/reservar`.
2. T-16: contratos (`odontogram.ts`, pruebas), migración con prueba, DTO/servicio, pantalla nueva (`ClinicalHistoryPanel.tsx`, `clinical/Odontogram.tsx`, `clinical.module.css`) y E2E reescrita; docs (§6.5 de validación, ODONTOGRAMA-T16, DATA-MODEL, ADR-009, plan, MODULE).
3. Cuando llegue la lista Sí/No: completar `ANAMNESIS_QUESTIONS` en `packages/contracts/src/odontogram.ts` con claves estables (no cambiar claves ya usadas) y agregar pruebas.

## Sesión 2026-12-14

1. Portada con tarjeta tipo boleto (solo anticipo) e ícono de WhatsApp; ver `STATUS.md`.
2. Anticipo 10–30 Bs (V-32, PROPUESTA): contratos, servicio, migración `1765900000000`, pruebas de integración y E2E ajustadas; docs (VALIDACION §6.6, DECISIONS, DATA-MODEL, MASTER, ROADMAP, PLAN, PLAN-IMPLEMENTACION).
3. Rediseño del portal público con la referencia Lúmina (fotos de stock rotuladas, fuente Inter); E2E 97 + 1 omitida.
3b. Aviso por Telegram al reservar (V-33, PROPUESTA): `apps/api/src/notifications/`; token y chat solo en el `.env` local (ignorado por Git). El token se pegó en el chat de la sesión: conviene regenerarlo con @BotFather antes de producción.
4. Pendiente: confirmar V-32 con el cliente; decidir el texto del saldo cuando el anticipo = consulta; `pnpm build` del web; reemplazar las fotos de stock por fotos propias del consultorio cuando existan.
5. STAGE/COMMIT/PUSH: hechos el 2026-12-16 (ver abajo). DEPLOY: no autorizado.
6. Cuidado: `pnpm build` con `pnpm dev` corriendo pisa `.next` y la portada da 500; reiniciar `pnpm dev`.

## Sesión 2026-12-16

1. Rama nueva `feat/portal-anticipo-avisos-telegram` desde `51a4d97` con los cambios del 2026-12-14.
2. Revisión antes del commit: `.env` ignorado, `.env.example` sin valores, token de pruebas ficticio, fotos de stock.
3. COMMIT `309f653` (autorizado) y PUSH a `origin` (hecho; verificado con `git ls-remote`).
4. Observado: PR #1 fusionado con squash en `upstream/main` (`8cd6eeb`), que ya tiene 3 commits F7 más (`eb742bf`).
5. No ejecutado: pruebas ni build en esta sesión.

## Notas de entorno

- `nvm use 24` antes de cualquier comando; `pnpm` vía `corepack pnpm`. Tras reiniciar: `pnpm db:up`, `pnpm db:migrate`, `pnpm dev`.
- E2E usa puertos 3100/3101 y la base `sistema_dental_e2e` (se recrea en cada corrida).
- Los archivos `.env*` no los lee Claude Code.
- Repositorio público: nunca datos reales (QR bancario, WhatsApp o dirección reales, pacientes), secretos ni el Word de requisitos en código o pruebas. El QR local vive en `apps/web/public/local/` (ignorado).

## Punto exacto de reanudación

1. Re-verificar Git; con autorización, rebasar `feat/portal-anticipo-avisos-telegram` sobre `upstream/main` (`eb742bf`) y resolver conflictos con F7.
2. Tras el rebase: lint, typecheck, unitarias, integración completa, E2E y `pnpm build` del web.
3. Con autorización separada: PUSH y PR hacia `upstream/main`.
4. Esperar la lista Sí/No de la anamnesis, las respuestas abiertas de `docs/ODONTOGRAMA-T16.md` §9, el proveedor de correo y la confirmación de V-26/V-27/V-28/V-32/V-33.

## Sesión 2026-12-16 (asistente con IA, V-34)

1. Plan aprobado por la propietaria: rama nueva desde `0137d20`, modelo Haiku, diagnóstico/medicamentos también sin modelo. Referencia `~/Downloads/asistente-inteligente` solo leída (nada copiado al repositorio).
2. Contratos (`assistant.ts`, `chat-rules.ts`), módulo `assistant` de la API con pruebas unitarias e integración, `ChatWidget` y prefill de `/reservar` con E2E; `.env.example` con la clave vacía.
3. Para probar en local: en `.env`, `ASSISTANT_ENABLED=true` y `ASSISTANT_LLM_PROVIDER=scripted`; `pnpm dev`; abrir el chat y preguntar por «horarios», «tratamientos» o «precio». Ojo: el aviso por Telegram (V-33) puede estar activo en el `.env` local y avisar con cada reserva de prueba.
4. Siguiente: decisión del cliente sobre V-34; luego, con autorización, stage/commit y rebase sobre `upstream/main` (revisar la prueba de rutas públicas y la CSP de F7).

## Sesión 2026-12-18 (bot de WhatsApp, V-35)

1. Pinggy: no requiere instalación (túnel por `ssh`, OpenSSH 10.0). Rama `feat/whatsapp-bot` creada desde `4ba447d`.
2. Fase 1 del bot (webhook, servicio, cliente de Meta, consola, pruebas, docs). Sin llamadas reales a Meta.
3. Para probar: completar en `.env` los `WHATSAPP_*`, `PUBLIC_WEB_URL` y `WHATSAPP_ENABLED=true`; si la clave de Anthropic no es de un workspace, `ASSISTANT_LLM_WORKSPACE_ID`. Reiniciar la API, abrir el túnel y seguir los pasos de `whatsapp/MODULE.md`.
4. Prueba real (2026-12-18 19:02–19:15, desde la terminal local): webhook verificado por Meta a través del túnel Pinggy; `whatsapp:cli subscribe` OK; un mensaje real llegó al bot. El modelo respondió 400 («API key is not scoped to a workspace»): falta `ASSISTANT_LLM_WORKSPACE_ID` en `.env` (o una clave creada dentro de un workspace); mientras tanto el bot responde por reglas. Servidores detenidos a pedido de la propietaria.
5. Pendientes de autorización separada: stage/commit/push de V-35; push de `4ba447d`; rebase; PR; DEPLOY.

## Sesión 2026-12-21 (reservar desde WhatsApp, V-36)

1. Commit `f9afb4c` del bot (V-35) con autorización de la propietaria. Push pendiente desde su terminal: `git push -u origin feat/whatsapp-bot` (sube también `4ba447d`).
2. V-36 construido, sin versionar: flujo de reserva en el chat, migración del origen (aplicada en la base local), docs y pruebas (ver `STATUS.md`).
3. Para probarlo: en `.env` poner `WHATSAPP_BOOKING_ENABLED=true` y un `WHATSAPP_ACCESS_TOKEN` vigente (el anterior venció: Meta respondió 401, código 190); reiniciar la API; webhook de Meta apuntando al túnel actual; escribir «reservar» al número de prueba. El QR solo llega como imagen si `payment_qr_ref` es una URL pública.
4. Pendientes de autorización separada: stage/commit de V-36; push de `feat/whatsapp-bot`; PR; DEPLOY. Aprobación del cliente para V-35 y V-36.

## Puntos de reanudación de `upstream/main` traídos en el merge (despliegue en el VPS)

### Punto de reanudación 2026-12-21 (tarde) — desplegado sin SSL

- **En el VPS corre `f60dd3e`** en `/srv/renovando/app/current`, con los servicios `renovando-api` (3001) y `renovando-web` (3000), detrás del Nginx del usuario (8090). Detalle en STATUS.
- **Mandar scripts al VPS:** desde Git Bash con `/c/WINDOWS/System32/OpenSSH/ssh.exe -o BatchMode=yes renovando 'bash -s' < script.sh`. Desde PowerShell, las comillas y los `\r` rompen los scripts. Alias `renovando` en `~/.ssh/config`.
- **Salud:** `/api/v1/health`, no `/api/health`. Ojo: devuelve HTTP 200 aunque la base esté `down`.
- **Release:** `C:\dev\renovando-release\build.sh <sha>` dentro de `node:24-bookworm` y `smoke.sh <sha>` con PG16. Guía: `Claude-Docs\SistemaDental\servidor-y-dominios\release-y-despliegue-sonrisas.html`.
- **No usar Orca como host SSH en el VPS:** su relay ocupa unos **730 MiB** del tope y sigue corriendo aunque se desconecte.
- **Siguiente:**
  1. Eduardo conecta `sonrisas.devsure.dev` con SSL.
  2. Probar desde internet: `https://sonrisas.devsure.dev/api/v1/health`, una reserva, y que la IP real llegue con `TRUST_PROXY=loopback`.
  3. El propietario crea la cuenta del dentista.
  4. Respaldos de la base.
  5. Versionar los scripts de release (`infra/deploy/`).

### Punto de reanudación 2026-12-21 (mañana, superado)

- Sin versionar: `HOST` y `TRUST_PROXY=loopback` (ver STATUS). Las pruebas pasan, incluida la integración contra PostgreSQL 16.
- **Acceso al VPS:** `C:\WINDOWS\System32\OpenSSH\ssh.exe -o BatchMode=yes renovando@109.199.96.55`, a través del agente SSH de Windows. La llave tiene contraseña: el propietario la carga con `ssh-add` después de cada reinicio. El `ssh` de Git Bash no usa ese agente. Para mandar scripts, usar `bash -s` por la entrada estándar; PowerShell rompe las comillas. Nunca leer `~/.pgpass`, `~/.my.cnf` ni `.env`.
- **Trampas para el despliegue:**
  - Hay que compilar fuera del VPS, porque el tope de **1,5 GiB** no alcanza para `next build`.
  - Hay que levantar Next con `next start -H 127.0.0.1`.
  - En `sitio.conf`, mandar `/api/` directo a 3001 y `/` a 3000.
  - El log de acceso de Nginx guarda `/reserva/:id`.
- **Siguiente:**
  1. Autorizar STAGE/COMMIT/PUSH.
  2. Node 24 con nvm en el VPS (decidido el 2026-12-21; instalarlo necesita autorización).
  3. Crear el subdominio.
  4. Autorizar el DEPLOY (TASK-606).

### Punto de reanudación 2026-12-14

- F7 (CSP, idempotencia, cobertura de rutas, límites y R-1) está en `main` y en `origin/main` por *fast-forward*, sin PR. `apps/web/src/types/images.d.ts` sigue fuera de Git (decisión del propietario).
- Trampa: la E2E completa falla 1–3 pruebas en escritorio por la compilación en frío de `next dev` (expect de 5 s). Pendiente: subir esos tiempos o correr la E2E contra `next build` + `next start`.
- Siguiente:
  1. Mirar la CI de `main` en GitHub.
  2. Estabilizar la E2E (punto anterior).
  3. F8 (k6).

### Punto de reanudación 2026-12-07 (superado)

- Rama `fix/f7-limites-seguridad`. Subidos: `28e0c89` y `be8a880`. **Sin versionar:** R-1 (login por origen y orígenes conocidos; ver STATUS) y `apps/web/src/types/images.d.ts` (fuera por decisión del propietario).
- Siguiente:
  1. Autorizar STAGE/COMMIT/PUSH de R-1.
  2. Correr la E2E completa (lejos de la medianoche).
  3. Abrir el PR hacia `main` y mirar la CI.
  4. F8 (k6).

### Sesión 2026-12-07 00:10 (America/La_Paz) — F7 parcial cerrada

**as_of_sha:** `28e0c89` (`fix/f7-limites-seguridad`, = origin) + cambios sin versionar · **Procedencia:** Claude Code en Windows.

- **Hecho:** CSP con nonce, idempotencia en `POST /appointments`, prueba de cobertura de rutas, limpieza de sesiones, log sin UUID y `name:` en el compose. Detalle y checklist OWASP en `docs/F7-REVISION-SEGURIDAD.md`; números en `STATUS.md`.
- **Trampas:**
  - Con la CSP, todo pasa a render por petición (`connection()`). `next dev` y `next start` comparten `.next`: no correrlos a la vez.
  - `crypto.randomUUID` no existe en contextos inseguros (http por IP local); por eso la clave usa `getRandomValues`.
  - Las pruebas `node --test` no resuelven el alias `@/`: las funciones puras van en archivos sin ese alias.
  - Correr la E2E cerca de la medianoche hace fallar `futureDate`.
  - El hook de diseño deja `.impeccable/hook.cache.json` (excluido de Git), que `prettier --check .` marca en local.
- **Siguiente paso:**
  1. Autorizar STAGE/COMMIT/PUSH.
  2. Abrir el PR y mirar la CI.
  3. Decidir R-1 (bloqueo de la cuenta por terceros) y R-5 (idempotencia obligatoria).
  4. Empezar F8 (k6): perfiles humo, concurrencia, carga, pico y estrés contra RNF-01 (≤3 s p95) y RNF-03 (10 concurrentes, 2000 pacientes), sobre la base `*_perf` con candado de nombre.

---

### Sesión 2026-12-06 15:36 (America/La_Paz) — F7 parcial (opción A)

**as_of_sha:** `8cd6eeb` (`main`, PR #1 ya fusionado) + cambios sin versionar · **Procedencia:** Claude Code en Windows (`C:\dev\sistema-dental`), skill `devsure-demo-backend`; remoto no consultado.

- **Hecho:** límite de reservas web por origen (`public-booking-limits.service.ts`, tabla `public_booking_origin`, migración `1765600000000`) y tope de intentos en el cambio de contraseña (`auth.service.ts`, `auth.controller.ts`). Pruebas de regresión: `public-booking-limits.int-spec.ts` y el bloque «tope de intentos al cambiar la contraseña» de `auth.int-spec.ts`. Docs: `DATA-MODEL.md`, `appointments/MODULE.md`, README (variables opcionales), STATUS.
- **Trampas:** todas las pruebas reservan desde 127.0.0.1. Por eso `test/integration/setup-env.ts` (`setupFiles` de jest) y `playwright.config.ts` suben los topes, y la prueba propia los baja *antes* de `startTestApp()`, porque la configuración se lee al importar `AppModule`. El candado por origen es el mismo `pg_advisory_xact_lock(hashtext(origin))` de «Mis consultas» (reentrante dentro de la transacción).
- **E2E:** 96 passed, 1 failed (`patient-record.e2e.ts:7` [escritorio], compilación en frío de `next dev` frente al `expect` de 5 s; ver STATUS). Revisarla en la CI de Linux o con `next build` antes de cerrar la tarea.
- **Siguiente paso:** topes 3 y 10 confirmados por el propietario el 2026-12-06; STAGE y COMMIT autorizados y hechos en una rama aparte; PUSH pendiente de autorización. Luego quedan los hallazgos 3 a 7 de la revisión (CSP, idempotencia, limpieza de sesiones, prueba de cobertura de permisos, k6).

---

**as_of_sha:** `8ce8aa8` (rama `feat/reservas-agenda-historia-clinica`, igual en el fork y en PR #1 al 2026-11-30; cambios sin versionar) · **Fecha:** 2026-12-02 18:40 (America/La_Paz) · **Procedencia:** Claude Code, repositorio local y `git ls-remote` de `origin`/`upstream`; validaciones completas ejecutadas localmente (ver `STATUS.md`); estado del PR y CI NO VERIFICADO (`gh` no instalado).
