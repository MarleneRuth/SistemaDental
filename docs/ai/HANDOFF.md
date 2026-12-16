# HANDOFF — continuidad

**as_of_sha:** `309f653` (rama `feat/portal-anticipo-avisos-telegram`, igual a `origin`) · **Fecha:** 2026-12-16 16:23 (America/La_Paz); antes 2026-12-14 sobre `51a4d97` y 2026-12-02 18:40 sobre `8ce8aa8` · **Procedencia:** Claude Code, repositorio local y `git ls-remote` de `origin`/`upstream` el 2026-12-16; validaciones según `STATUS.md` (no repetidas el 2026-12-16); estado del PR y CI NO VERIFICADO (`gh` no instalado).

## Resumen de continuidad (≤25 líneas)

- Proyecto: Renovando Sonrisas / Sistema Dental.
- `upstream/main`: `eb742bf` = PR #1 fusionado con squash (`8cd6eeb`: T-01…T-18, V-26/V-27/V-28, pago en `/reserva/[id]`, paleta, T-16) + 3 commits F7 de seguridad. `origin/main` sigue en `8402a8f`.
- **`309f653`** en `feat/portal-anticipo-avisos-telegram` (subida a `origin` el 2026-12-16): portal rediseñado, anticipo 10–30 Bs (V-32) y aviso por Telegram al reservar (V-33). Parte de `51a4d97`, no de `upstream/main`: rebasar antes de abrir PR. Sin PR abierto.
- V-26/V-27/V-28/V-32/V-33 son **PROPUESTA** hasta que el propietario confirme (`VALIDACION-REQUISITOS.md`).
- Pendientes: lista Sí/No de la anamnesis (V-31), proveedor de correo, confirmar V-32/V-33, `pnpm build` del web e integración/E2E completas tras el aviso por Telegram, regenerar el token del bot antes de producción.
- Commit y push de `309f653`: hechos con autorización. Commit/push de esta actualización de STATUS/HANDOFF, rebase, PR y DEPLOY: pendientes de autorización.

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
