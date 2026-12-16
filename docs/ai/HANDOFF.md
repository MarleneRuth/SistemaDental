# HANDOFF — continuidad

**as_of_sha:** `51a4d97` (rama `feat/reservas-agenda-historia-clinica`; cambios sin versionar del 2026-12-14) · **Fecha:** 2026-12-14 (America/La_Paz); antes 2026-12-02 18:40 sobre `8ce8aa8` · **Procedencia:** Claude Code, repositorio local y `git ls-remote` de `origin`/`upstream`; validaciones completas ejecutadas localmente (ver `STATUS.md`); estado del PR y CI NO VERIFICADO (`gh` no instalado).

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

## Sesión 2026-12-14

1. Portada con tarjeta tipo boleto (solo anticipo) e ícono de WhatsApp; ver `STATUS.md`.
2. Anticipo 10–30 Bs (V-32, PROPUESTA): contratos, servicio, migración `1765600000000`, pruebas de integración y E2E ajustadas; docs (VALIDACION §6.6, DECISIONS, DATA-MODEL, MASTER, ROADMAP, PLAN, PLAN-IMPLEMENTACION).
3. Rediseño del portal público con la referencia Lúmina (fotos de stock rotuladas, fuente Inter); E2E 97 + 1 omitida.
3b. Aviso por Telegram al reservar (V-33, PROPUESTA): `apps/api/src/notifications/`; token y chat solo en el `.env` local (ignorado por Git). El token se pegó en el chat de la sesión: conviene regenerarlo con @BotFather antes de producción.
4. Pendiente: confirmar V-32 con el cliente; decidir el texto del saldo cuando el anticipo = consulta; `pnpm build` del web; reemplazar las fotos de stock por fotos propias del consultorio cuando existan.
5. STAGE/COMMIT/PUSH: pendientes de autorización. DEPLOY: no autorizado.
6. Cuidado: `pnpm build` con `pnpm dev` corriendo pisa `.next` y la portada da 500; reiniciar `pnpm dev`.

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
