# HANDOFF — continuidad

## Punto de reanudación 2026-12-21 (tarde) — desplegado sin SSL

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

## Punto de reanudación 2026-12-21 (mañana, superado)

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

## Punto de reanudación 2026-12-14

- F7 (CSP, idempotencia, cobertura de rutas, límites y R-1) está en `main` y en `origin/main` por *fast-forward*, sin PR. `apps/web/src/types/images.d.ts` sigue fuera de Git (decisión del propietario).
- Trampa: la E2E completa falla 1–3 pruebas en escritorio por la compilación en frío de `next dev` (expect de 5 s). Pendiente: subir esos tiempos o correr la E2E contra `next build` + `next start`.
- Siguiente:
  1. Mirar la CI de `main` en GitHub.
  2. Estabilizar la E2E (punto anterior).
  3. F8 (k6).

## Punto de reanudación 2026-12-07 (superado)

- Rama `fix/f7-limites-seguridad`. Subidos: `28e0c89` y `be8a880`. **Sin versionar:** R-1 (login por origen y orígenes conocidos; ver STATUS) y `apps/web/src/types/images.d.ts` (fuera por decisión del propietario).
- Siguiente:
  1. Autorizar STAGE/COMMIT/PUSH de R-1.
  2. Correr la E2E completa (lejos de la medianoche).
  3. Abrir el PR hacia `main` y mirar la CI.
  4. F8 (k6).

## Sesión 2026-12-07 00:10 (America/La_Paz) — F7 parcial cerrada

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

## Sesión 2026-12-06 15:36 (America/La_Paz) — F7 parcial (opción A)

**as_of_sha:** `8cd6eeb` (`main`, PR #1 ya fusionado) + cambios sin versionar · **Procedencia:** Claude Code en Windows (`C:\dev\sistema-dental`), skill `devsure-demo-backend`; remoto no consultado.

- **Hecho:** límite de reservas web por origen (`public-booking-limits.service.ts`, tabla `public_booking_origin`, migración `1765600000000`) y tope de intentos en el cambio de contraseña (`auth.service.ts`, `auth.controller.ts`). Pruebas de regresión: `public-booking-limits.int-spec.ts` y el bloque «tope de intentos al cambiar la contraseña» de `auth.int-spec.ts`. Docs: `DATA-MODEL.md`, `appointments/MODULE.md`, README (variables opcionales), STATUS.
- **Trampas:** todas las pruebas reservan desde 127.0.0.1. Por eso `test/integration/setup-env.ts` (`setupFiles` de jest) y `playwright.config.ts` suben los topes, y la prueba propia los baja *antes* de `startTestApp()`, porque la configuración se lee al importar `AppModule`. El candado por origen es el mismo `pg_advisory_xact_lock(hashtext(origin))` de «Mis consultas» (reentrante dentro de la transacción).
- **E2E:** 96 passed, 1 failed (`patient-record.e2e.ts:7` [escritorio], compilación en frío de `next dev` frente al `expect` de 5 s; ver STATUS). Revisarla en la CI de Linux o con `next build` antes de cerrar la tarea.
- **Siguiente paso:** topes 3 y 10 confirmados por el propietario el 2026-12-06; STAGE y COMMIT autorizados y hechos en una rama aparte; PUSH pendiente de autorización. Luego quedan los hallazgos 3 a 7 de la revisión (CSP, idempotencia, limpieza de sesiones, prueba de cobertura de permisos, k6).

---

**as_of_sha:** `8ce8aa8` (rama `feat/reservas-agenda-historia-clinica`, igual en el fork y en PR #1 al 2026-11-30; cambios sin versionar) · **Fecha:** 2026-12-02 18:40 (America/La_Paz) · **Procedencia:** Claude Code, repositorio local y `git ls-remote` de `origin`/`upstream`; validaciones completas ejecutadas localmente (ver `STATUS.md`); estado del PR y CI NO VERIFICADO (`gh` no instalado).

## Resumen de continuidad (≤25 líneas)

- Proyecto: Renovando Sonrisas / Sistema Dental.
- `main` (`origin` y `upstream`): `8402a8f`. **PR #1** hacia `upstream/main` apunta a `8ce8aa8` (T-01…T-18 salvo T-16, V-26/V-27/V-28, límite RF-09 compartido, confirmación concurrente, dirección del consultorio, reserva paso a paso y página de la reserva).
- **Sin versionar:** el pago pasa a `/reserva/[id]` (sobrevive a recargar o cerrar la pestaña; `GET /appointments/:id` agrega `payment` mientras espera el pago). Integración 290/290, E2E 97 + 1 omitida, unitarias, lint, typecheck, prettier y build en verde.
- **Sin versionar (2026-12-02):** T-16, historia clínica con odontograma por caras (`clinical_version.chart`, migración `1765500000000`), y paleta/logo/animaciones. Integración 295/295, E2E 97 + 1 omitida (2.ª corrida; la 1.ª falló sin lista conservada, ver STATUS).
- V-26/V-27/V-28 son **PROPUESTA** hasta que el propietario confirme (`VALIDACION-REQUISITOS.md` §6.4).
- Pendientes: lista Sí/No de la anamnesis (V-31), proveedor de correo, confirmación de V-26/V-27 y revisión del PR #1.
- STAGE/COMMIT/PUSH del pago en `/reserva/[id]`: pendientes de autorización. DEPLOY: no autorizado.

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

## Notas de entorno

- `nvm use 24` antes de cualquier comando; `pnpm` vía `corepack pnpm`. Tras reiniciar: `pnpm db:up`, `pnpm db:migrate`, `pnpm dev`.
- E2E usa puertos 3100/3101 y la base `sistema_dental_e2e` (se recrea en cada corrida).
- Los archivos `.env*` no los lee Claude Code.
- Repositorio público: nunca datos reales (QR bancario, WhatsApp o dirección reales, pacientes), secretos ni el Word de requisitos en código o pruebas. El QR local vive en `apps/web/public/local/` (ignorado).

## Punto exacto de reanudación

1. Re-verificar Git y el estado del PR #1 (CI y revisión) en GitHub.
2. Con autorización: STAGE, COMMIT y PUSH de la dirección del consultorio y de la reserva paso a paso (se suman al PR #1).
3. Esperar la lista Sí/No de la anamnesis, las respuestas abiertas de `docs/ODONTOGRAMA-T16.md` §9, el proveedor de correo y la confirmación de V-26/V-27/V-28.
4. Con autorización separada: STAGE, COMMIT y PUSH del trabajo sin versionar.
