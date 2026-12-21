# HANDOFF — continuidad

**as_of_sha:** `c1e7f7c` (`feat/whatsapp-bot`, commit de la propietaria con V-36; referencia local de `origin` en el mismo SHA) + cambios sin versionar del portal (Inter, tarjeta del anticipo, marca configurable V-37) · **Fecha:** 2026-12-21 (tarde, America/La_Paz) · **Procedencia:** Claude Code, repositorio local; validaciones en `STATUS.md`; PR y CI NO VERIFICADO.

## Resumen de continuidad (≤25 líneas)

- Proyecto: Renovando Sonrisas / Sistema Dental.
- `upstream/main`: `eb742bf` = PR #1 fusionado con squash (`8cd6eeb`: T-01…T-18, V-26/V-27/V-28, pago en `/reserva/[id]`, paleta, T-16) + 3 commits F7 de seguridad. `origin/main` sigue en `8402a8f`.
- **`309f653`** en `feat/portal-anticipo-avisos-telegram` (subida a `origin` el 2026-12-16): portal rediseñado, anticipo 10–30 Bs (V-32) y aviso por Telegram al reservar (V-33). Parte de `51a4d97`, no de `upstream/main`: rebasar antes de abrir PR. Sin PR abierto.
- **Asistente con IA en el chat (V-34, PROPUESTA)** en `feat/asistente-ia-prototipo`, **sin versionar** (nada en stage): apagado por defecto, herramientas de solo lectura, tarjetas del servidor, prefill de `/reservar` revalidado. Ver `apps/api/src/assistant/MODULE.md`, ADR-013 y §6.8. Validaciones completas en verde (ver `STATUS.md`); sin llamadas reales al proveedor.
- **Bot de WhatsApp (V-35, PROPUESTA)** en `feat/whatsapp-bot`, **sin versionar**: apagado por defecto, webhook firmado, mismo asistente, enlaces a `/reservar`. Ver `apps/api/src/assistant/whatsapp/MODULE.md`. `4ba447d` (asistente) sigue sin push (falló por credenciales; empujar desde la terminal de la propietaria).
- V-36 (reservar desde WhatsApp, pago con QR y captura a la doctora) está en `c1e7f7c`. Sin versionar (2026-12-21): fuente Inter con `next/font`, tarjeta del anticipo con el estilo de la tarjeta destacada y **marca del portal configurable (V-37)**: eslogan, redes, portada, logo e ícono desde Configuración, imágenes en la tabla `clinic_image` (migración `1765800000000`, aplicada en la base local). Ver `STATUS.md` y ADR-016.
- V-26/V-27/V-28/V-32/V-33/V-34/V-35/V-36/V-37 son **PROPUESTA** hasta que el propietario confirme (`VALIDACION-REQUISITOS.md`).
- Pendientes: lista Sí/No de la anamnesis (V-31), proveedor de correo, confirmar V-32/V-33, `pnpm build` del web e integración/E2E completas tras el aviso por Telegram, regenerar el token del bot antes de producción.
- Commit y push de `309f653` y commit de `0137d20` (STATUS/HANDOFF): hechos con autorización; `0137d20` sin push. Pendientes de autorización separada: stage, commit y push del asistente; push de `0137d20`; rebase sobre `upstream/main`; PR; DEPLOY.
- Para el cliente (V-34): activar o no, texto del aviso de privacidad, uso de Anthropic como proveedor externo, tope de gasto diario y si RF-10 debe mencionarlo.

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

