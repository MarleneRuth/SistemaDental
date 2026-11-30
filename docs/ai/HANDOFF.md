# HANDOFF — continuidad

**as_of_sha:** `05308dec71fc28cab52a4f0eaf185ce0728bf9f4` (rama `feat/reservas-agenda-historia-clinica`, igual en el fork; cambios sin versionar) · **Fecha:** 2026-11-30 09:15 (America/La_Paz) · **Procedencia:** Claude Code, repositorio local y `git ls-remote` de `origin`/`upstream`; validaciones completas ejecutadas localmente (ver `STATUS.md`); estado del PR y CI NO VERIFICADO (`gh` no instalado).

## Resumen de continuidad (≤25 líneas)

- Proyecto: Renovando Sonrisas / Sistema Dental.
- `main` (`origin` y `upstream`): `8402a8f`. **PR #1** hacia `upstream/main` apunta a `05308de` (T-01…T-18 salvo T-16, V-26/V-27, límite RF-09 compartido y corrección de la confirmación concurrente).
- **Sin versionar:** (1) dirección del consultorio (`clinic_settings.address`, migración `1765300000000`), en Configuración y en el chat; (2) reserva paso a paso en `/reservar` con selector de días (`GET /availability/days`) y página `/reserva/[id]` (`GET /appointments/:id`, calendario, llamar, cómo llegar). Diseño en `docs/superpowers/specs/2026-11-30-reserva-asistente-design.md`. (3) casilla «Es menor de edad» y nombre + CI del apoderado en el panel (V-28, PROPUESTA, migración `1765400000000`). Integración 290/290, E2E 95 + 1 omitida, unitarias (contracts 38, api 38, web 38), lint, typecheck, prettier y build en verde.
- V-26/V-27/V-28 son **PROPUESTA** hasta que el propietario confirme (`VALIDACION-REQUISITOS.md` §6.4).
- Bloqueadores: estados de pieza (T-16), proveedor de correo, confirmación de V-26/V-27 y revisión del PR #1.
- STAGE/COMMIT/PUSH de la dirección, la reserva paso a paso y V-28: pendientes de autorización. DEPLOY: no autorizado.

## Última sesión (2026-11-30)

1. Re-verificado Git: `05308de` versionado y subido por la desarrolladora; PR #1 existe en `upstream`.
2. Dirección del consultorio con TDD: migración, contratos, API (pública y panel, auditada), Configuración, regla del chat; pruebas unitarias, de integración y E2E.
3. Base de desarrollo migrada y dirección real cargada solo en local.
4. STATUS, HANDOFF, `DATA-MODEL.md` y `MODULE.md` de clínica actualizados.
5. Reserva paso a paso (por partes revisables): ruta de días + selector; asistente; ruta `GET /appointments/:id` + página `/reserva/[id]` con `.ics`, Google Calendar, Llamar y Cómo llegar; pruebas (integración, unitarias web y E2E de reserva, pago y página). `MODULE.md` de citas y disponibilidad actualizados. Sin cambios de base de datos.
6. V-28: casilla «Es menor de edad» y datos del apoderado en el panel, con pruebas de integración y E2E; base de desarrollo migrada.

## Notas de entorno

- `nvm use 24` antes de cualquier comando; `pnpm` vía `corepack pnpm`. Tras reiniciar: `pnpm db:up`, `pnpm db:migrate`, `pnpm dev`.
- E2E usa puertos 3100/3101 y la base `sistema_dental_e2e` (se recrea en cada corrida).
- Los archivos `.env*` no los lee Claude Code.
- Repositorio público: nunca datos reales (QR bancario, WhatsApp o dirección reales, pacientes), secretos ni el Word de requisitos en código o pruebas. El QR local vive en `apps/web/public/local/` (ignorado).

## Punto exacto de reanudación

1. Re-verificar Git y el estado del PR #1 (CI y revisión) en GitHub.
2. Con autorización: STAGE, COMMIT y PUSH de la dirección del consultorio y de la reserva paso a paso (se suman al PR #1).
3. Esperar las respuestas de T-16 (`docs/ODONTOGRAMA-T16.md` §9), el proveedor de correo y la confirmación de V-26/V-27.
