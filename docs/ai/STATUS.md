# STATUS — Estado vigente

## Actualización 2026-12-21 15:30 (America/La_Paz) — DEPLOY de `f60dd3e` en el VPS (TASK-606, sin SSL)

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

## Actualización 2026-12-21 11:25 (America/La_Paz) — preparación del despliegue: HOST, TRUST_PROXY y PostgreSQL 16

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

## Actualización 2026-12-14 (America/La_Paz) — R-1 versionado y F7 unida a `main`

**Procedencia:** Claude Code en `C:\dev\sistema-dental` (Windows 11).
**as_of_sha:** base `be8a880` + commit de R-1 en `fix/f7-limites-seguridad`, unida a `main` por *fast-forward* (`main` no tenía commits propios) y subida a `origin/main`. Sin PR ni CI: el propietario pidió unir directo a `main`.

- **Validaciones antes de la unión (2026-12-14):** lint, typecheck, build PASS; prettier PASS salvo `.impeccable/hook.cache.json` (excluido de Git); `pnpm test` contracts 49 y api 39 PASS; `pnpm test:integration` **318/318** PASS (23 suites, incluye la migración nueva).
- **E2E completa (`pnpm test:e2e`, 13,2 min):** 98 passed, 3 failed, 1 skipped. Fallaron en escritorio `booking.e2e.ts:50`, `patient-record.e2e.ts:7` y `payment.e2e.ts` («Ver detalle», 30 s), todas por espera de UI («Cargando…» más de 5 s), la clase de fallo ya abierta por la compilación en frío de `next dev`. Al repetir los 3 archivos: 37/38 (volvió a fallar `patient-record.e2e.ts:7` [escritorio]); `patient-record.e2e.ts` solo: pasó en ambos proyectos (la repetición con `--repeat-each` choca con sus propios datos y no cuenta). Que no se deban a R-1: **NO VERIFICADO del todo** (no se corrió la línea base completa); R-1 solo toca el login y en las capturas la sesión estaba iniciada.
- **Sin versionar a propósito:** `apps/web/src/types/images.d.ts` (decisión del propietario).
- **Autorizaciones:** STAGE, COMMIT, merge a `main` y PUSH: **autorizados y hechos** el 2026-12-14. DEPLOY: no autorizado.

---

## Actualización 2026-12-07 (America/La_Paz) — R-1 implementado, SIN VERSIONAR

**as_of_sha:** `be8a880` en `fix/f7-limites-seguridad` (= origin, verificado con `git ls-remote`). Los commits `28e0c89` y `be8a880` ya están subidos.

- **R-1 (decidido por el propietario):** límite por origen en el login (10 fallos en 15 min, sea cual sea la cuenta) y bloqueo de la cuenta que no se aplica desde orígenes donde el dentista entró con éxito en los últimos 30 días. Migración `1765800000000-LoginOriginProtection`; `auth.service.ts`; 4 pruebas nuevas y 1 ajustada en `auth.int-spec.ts`.
- **Validaciones:** prettier, lint, typecheck, build PASS; `pnpm test` api 39, web 42 PASS; `pnpm test:integration` **318/318** PASS; E2E `login.e2e.ts` + `csp.e2e.ts` 10/10 PASS. E2E completa: NO EJECUTADA para este cambio.
- **Autorizaciones:** STAGE / COMMIT / PUSH de R-1: **pendientes**. DEPLOY: no autorizado.

---

## Actualización 2026-12-07 00:10 (America/La_Paz) — F7 parcial cerrada (resto de hallazgos)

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

## Actualización 2026-12-06 15:36 (America/La_Paz) — F7 parcial: dos arreglos de seguridad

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
**as_of_sha (HEAD local):** `8ce8aa8` en `feat/reservas-agenda-historia-clinica`, **con cambios sin versionar** (pago en `/reserva/[id]`, paleta/logo/animaciones y T-16, ver abajo).

## Git observado (2026-11-30)

| Referencia | SHA |
|---|---|
| HEAD local = `origin/feat/reservas-agenda-historia-clinica` | `8ce8aa8` |
| `upstream` `refs/pull/1/head` (PR #1) | `8ce8aa8` |
| `origin/main` = `upstream/main` = `main` local | `8402a8f` |

- Remotos: `origin` → fork `MarleneRuth/SistemaDental`; `upstream` → `acallecoymbra-cpu/SistemaDental` (**público**, ADR-008).
- `05308de` (V-26/V-27 y correcciones) sobre `bbb34c7` (T-01…T-18 salvo T-16): versionados y subidos al fork por la desarrolladora el 2026-11-27; **PR #1** abierto hacia `upstream/main` apunta a `05308de`. Estado del PR y de su CI: NO VERIFICADO. Revisión del commit: sin datos reales ni secretos.

## Estado

- Base B-01…B-06 en `main`. T-01…T-18 salvo T-16, V-26/V-27 y correcciones en PR #1.
- **Nuevo, sin versionar (2026-12-02): T-16, historia clínica con odontograma por caras** (diseño «Historia clínica – Odontograma interactivo» de la desarrolladora, aprobado según ella; `VALIDACION-REQUISITOS.md` §6.5). Secciones Anamnesis (motivo, antecedentes familiares, signos vitales; preguntas Sí/No **pendientes de la lista del consultorio**), Estado bucal, Índice de caries dental (52 piezas FDI, 5 caras, 31 códigos) y Diagnóstico y plan de tratamiento (se llena con las piezas marcadas; sin costos). Migración `1765500000000-AddClinicalChart` (`clinical_version.chart jsonb`), aplicada a la base de desarrollo. Validación compartida en `packages/contracts/src/odontogram.ts`. CPO-D no se calcula.
- **Nuevo, sin versionar (2026-12-02): paleta de la marca medida sobre el logo (solo modo claro), logo en la cabecera e ícono del sitio, y animaciones suaves en `/reservar`.** Azul marino `#053D5A` (primario), turquesa `#039C9C` (acento; `#027878` para texto blanco y enlaces; `#03B8B6` decorativo), fondo `#F5F6F6`, texto negro; tokens en `apps/web/src/app/globals.css` (panel) y `portal.module.css` (portal); estados de consulta con colores propios (No asistió en naranja, ya no igual a Cancelada); «Reservar cita» con el acento; fuente Inter con respaldo del sistema. Todos los pares texto/fondo ≥ 4,5:1 y bordes/foco ≥ 3:1 (calculados). Lint, typecheck, build y E2E (97 + 1 omitida) en verde.
- **Nuevo, sin versionar (2026-11-30 tarde): el pago vive en `/reserva/[id]`.** Al confirmar el horario, el asistente lleva a la página de la reserva, que muestra el paso de pago (QR, contador con el plazo del servidor, número de comprobante) mientras la reserva espera el pago. Si el teléfono cierra o recarga la pestaña, el enlace sigue llevando al pago con el tiempo que queda. `GET /appointments/:id` agrega `payment` solo en ese estado. Sin cambios de base de datos.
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
