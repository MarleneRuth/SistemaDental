# DECISIONS — ADR iniciales / propuestas

**Regla:** `Propuesta` no significa `Aceptada`. Las decisiones del dueño o cliente se registran aquí o en un ADR dedicado, con fecha y evidencia. Cambios a ADR aceptado requieren nuevo ADR.

## ADR-001 — Persistencia PostgreSQL
- **Status:** ACEPTADA (motor) por el cliente, 2026-11-20 (V-13 de `docs/VALIDACION-REQUISITOS.md`); TypeORM/migraciones pendiente de aprobación del propietario. **Date:** 2026-11-20.
- **Context:** franja fija de 45 min (V-20), reserva que aparta la franja 8 min (V-21), confirmación de pago concurrente y RNF-07 de no solapes.
- **Decision:** considerar PostgreSQL como motor inicial; TypeORM 0.3 con migraciones y `synchronize=false`.
- **Reasoning:** transacciones y restricciones de exclusión robustas para franjas concurrentes.
- **Consequences:** operar PostgreSQL/backup y test de integración real; no asumir servicios existentes.
- **Affected:** API, DB, CI, operaciones. **Aprobar:** propietario.
- **Implementación (B-02, 2026-11-25):** PostgreSQL 17 (`postgres:17-bookworm`) en Docker Compose para desarrollo y como servicio en la CI; TypeORM 0.3.31 + `pg` 8.23.1; tabla de control `schema_migrations`; conexión en UTC; extensión `btree_gist` en la primera migración.

## ADR-002 — Identificadores UUID y valores monetarios
- **Status:** Propuesta; **Date:** 2026-11-20.
- **Decision:** UUID como PK; `amount_cents` entero + `currency='BOB'` en importes monetarios; instantes en UTC, vistas en `America/La_Paz`.
- **Reasoning:** consistencia técnica, no exponer IDs incrementales, evitar errores decimales.
- **Consequences:** tipos/contracts y migraciones compartidas. **Aprobar:** propietario.

## ADR-003 — Identidad del paciente sin cuenta
- **Status:** ACEPTADA por el cliente, 2026-11-20 (V-01, V-02). **Date:** 2026-11-20.
- **Context:** CU-03 permite ver citas usando nombre y celular, con rate limit, pero no verifica posesión.
- **Decision:** identificación solo con nombre + celular, **sin OTP ni código**. El paciente ve únicamente sus consultas, nunca historial clínico. Al agendar se pregunta si ya está registrado; si no, registra datos con fecha de nacimiento; menor de edad ⇒ celular de padre/madre obligatorio. Mismo celular con distinto nombre = pacientes distintos.
- **Reasoning:** decisión del cliente; prioriza simplicidad sobre verificación de posesión.
- **Consequences:** riesgo residual de que un tercero que conozca nombre y celular vea consultas ajenas (aceptado); mitigación por rate limit RF-09 y respuestas mínimas. Menores (V-18): etiqueta de menor y consulta con el celular del apoderado.
- **Nota (2026-11-27, PROPUESTA, V-27):** la identificación sigue siendo nombre + celular, sin código, pero con **primer nombre (o todos los nombres) + primer apellido + país + celular**, comparando nombres sin tildes, mayúsculas, espacios ni puntos. El CI (V-26) se registra pero **no** identifica. Implementado; falta confirmación del propietario.

## ADR-004 — Una clínica, un dentista y web como único cliente MVP
- **Status:** ACEPTADA por el cliente, 2026-11-20 (V-13: sistema web, una sola clínica, «Renovando Sonrisas»).
- **Context:** v4.2 excluye segundo profesional, recepcionista y cuentas.
- **Decision:** web responsiva Next.js + API NestJS; no crear app Expo en MVP. Permisos del único dentista y rutas públicas para pacientes.
- **Reasoning:** respetar alcance, evitar arquitectura sobredimensionada.
- **Consequences:** paso de selección de especialidad de la demo se elimina/adapta. **Aprobar:** cliente.

## ADR-005 — Estado y reserva de consulta
- **Status:** ACEPTADA por el cliente (V-05…V-09, V-15, V-17, V-20…V-23; última ronda registrada 2026-11-23). **Supera** al Word v4.2 en estados y en el momento del bloqueo.
- **Decision:** **cinco estados**: `por_pagar`, `confirmada`, `completada`, `cancelada`, `no_asistio` (se elimina `pago_en_revision`). **Reserva tipo butaca:** la `por_pagar` aparta la franja desde su creación durante 8 min; sin comprobante en ese plazo se cancela; con comprobante sigue apartada hasta que el dentista confirme. Ocupan franja: `por_pagar` vigente, `confirmada`, `completada`, `no_asistio`. Franja fija de **45 min**, inicios cada 45 min, desde el día siguiente. Nunca rechazar pago en UI. Anticipo único 10–30 Bs (antes 10–20; V-32, PROPUESTA) sobre consulta de 30 Bs, sin devolución; saldo en el consultorio.
- **Reasoning:** respuestas del cliente; RF-17/18 y RNF-07.
- **Consequences:** la restricción de exclusión actúa al **crear** la reserva; las reservas vencidas se cancelan dentro de la misma transacción antes de insertar y por un job cada minuto. Un paciente que pague tarde (pasados 8 min) pierde la reserva y lo resuelve por WhatsApp.

## ADR-006 — Stack, Node.js 24 y contratos
- **Status:** Propuesta tomada del brief.
- **Decision:** Node 24 LTS, pnpm/Turborepo, Next.js 15/React 19, NestJS 11, TypeORM 0.3, TS estricto, contracts/DTO compartidos, test unit/integration/E2E.
- **Reasoning:** reutilizar patrones probados por DevSure.
- **Consequences:** fijar versiones y verificar compatibilidad real en instalación. **Aprobar:** propietario.
- **Versiones fijadas en TASK-002 (2026-11-23):** Node 24.22.3 (`engines` 24.x), pnpm 12.18.0, Turborepo 2.11.13, TypeScript 5.9.3, NestJS 11.2.11, Next.js 15.5.29, React 19.1.10, Jest 30.5.2 + ts-jest 29.4.15 + supertest 7.3.2, Vitest 5.1.1, ESLint 9.39.5 + typescript-eslint 8.73.0, Prettier 3.10.1. Desvíos frente a lo más reciente, para respetar el brief: NestJS 12 y TypeScript 7 existen pero no se usan; ESLint 9 figura como deprecado frente a 10, pero se mantiene por compatibilidad con Next 15; typescript-eslint 8.74.0 se descartó por la política de antigüedad mínima de pnpm (publicado el mismo día).

## ADR-007 — Memoria Git y responsabilidades de IA
- **Status:** Propuesta tomada del brief.
- **Decision:** ChatGPT planifica, Claude Code implementa, Codex audita cuando aporta valor; memoria en `AGENTS.md` y `docs/ai/*`, snapshot SHA y autorizaciones de Git independientes.
- **Reasoning:** continuidad auditable sin contexto privado de una IA.
- **Consequences:** cada entrega versionada actualiza STATUS/HANDOFF. **Aprobar:** propietario.

## ADR-008 — Repositorios y visibilidad
- **Status:** PARCIALMENTE ACEPTADA (2026-11-20). Visibilidad **pública**: ACEPTADA y **ratificada** por el propietario tras la respuesta V-13 del cliente (que pedía espejo privado); prevalece la decisión del propietario. Forgejo principal + GitHub espejo: ACEPTADO por el cliente (V-13), configuración pendiente.
- **Context:** brief indica Forgejo canónico + GitHub mirror privado, pero GitHub observado es público, rama main, con commit inicial. Forgejo no configurado como remoto.
- **Decision (aceptada por el propietario, 2026-11-20, instrucción directa en sesión de Claude Code):** el repositorio GitHub `acallecoymbra-cpu/SistemaDental` **permanece público**. El documento de requisitos `Doc_Dentista_v4.2.docx` **no se versiona** en el repositorio. Esto se desvía del brief §10.4 («mirror privado»).
- **Pendiente:** configurar Forgejo como canónico. No cambiar remotos ni visibilidad sin orden expresa.
- **Reasoning:** decisión del propietario; la documentación de planificación no contiene datos de pacientes.
- **Consequences:** todo lo versionado es público. Prohibido en Git: datos reales de pacientes, archivos clínicos, secretos, credenciales y el documento de requisitos del cliente. Revisar cada STAGE con este criterio. **Aprobar (pendiente):** propietario.

## ADR-009 — Historial clínico
- **Status:** Propuesta alineada con v4.2. Nomenclatura **FDI** e índice **CPO-D** ACEPTADOS por el cliente (V-19, 2026-11-20); catálogo de estados de pieza pendiente.
- **Decision:** versiones append-only de anamnesis/odontograma/índice/diagnóstico; dentista único autor; lectura de versiones anteriores.
- **Reasoning:** RF-24/25 y RD-01.
- **Consequences:** requiere reglas de comparación de versiones, nomenclatura y catálogo de piezas/estados aprobados. **Aprobar:** dentista.
- **Nota 2026-12-02 (T-16):** odontograma por superficie (5 caras) y ficha estructurada guardados como `jsonb` (`clinical_version.chart`) dentro de la versión inmutable, en lugar de la tabla `tooth_state`; validación de forma en `packages/contracts` (V-29/V-30/V-31, aprobado según la desarrolladora). CPO-D no se calcula hasta tener su definición clínica.

## ADR-010 — Retención, correo y backups
- **Status:** ACEPTADA (valores RNF) por el cliente, 2026-11-20 (V-12). Plazo concreto de retención clínica: pendiente de asesoría local.
- **Decision:** preparar outbox de cancelación e infraestructura de backups restaurables; definir retención con validación de cliente y asesor local.
- **Reasoning:** disponibilidad y trazabilidad de datos de salud.
- **Consequences:** costos/operación según proveedor de email, almacenamiento y VPS.

## ADR-011 — Protección CSRF y forma de los errores de la API
- **Status:** ACEPTADA por el propietario (2026-11-25); implementada en B-03.
- **Context:** el panel del dentista usará sesión por cookie (ADR del brief); una cookie se envía sola desde cualquier sitio, lo que habilita CSRF. Los errores no deben filtrar detalles internos ni datos personales.
- **Decision:** (1) toda petición que modifica datos (POST/PUT/PATCH/DELETE) debe traer `Origin` (o `Referer`) de la lista `WEB_ORIGINS`; si no, 403. Se complementa en B-04 con cookies `httpOnly`, `Secure` y `SameSite=Lax`. (2) CORS solo para `WEB_ORIGINS`, con credenciales. (3) Toda respuesta de error usa `ApiErrorResponse` (`statusCode`, `error`, `message`, `requestId`); los 5xx responden un mensaje genérico y el detalle va solo al log, sin cuerpo ni cabeceras. (4) DTOs con `ValidationPipe` en lista blanca estricta (`forbidNonWhitelisted`).
- **Reasoning:** la verificación de origen es simple, no requiere token en cada formulario y los navegadores actuales siempre envían `Origin` en peticiones que modifican datos; el `requestId` permite al dentista reportar un error sin exponer nada.
- **Consequences:** clientes sin navegador (scripts, Postman) deben enviar `Origin`; si en el futuro hay app móvil con token Bearer, se revisa esta ADR. Nuevas variables obligatorias: `WEB_ORIGINS` (y opcional `TRUST_PROXY`).

## ADR-012 — Sesiones y acceso del dentista
- **Status:** ACEPTADA por el propietario (2026-11-25), incluidos sesión máxima de 12 h y contraseña mínima de 12 caracteres; implementada en B-04.
- **Context:** RF-13 fija 5 intentos ⇒ 15 min de bloqueo e inactividad de 30 min; el brief pide sesión opaca revocable, Argon2 y primer usuario por consola.
- **Decision:** (1) contraseña con Argon2id (`@node-rs/argon2`, sin scripts de instalación); (2) token opaco `<id>.<secreto de 32 bytes>` en cookie `sd_session` `httpOnly`, `SameSite=Lax`, `Path=/api`, `Secure` en producción; en la BD solo el SHA-256 del secreto; (3) guard global: **toda ruta exige sesión** salvo `@Public()`; (4) inactividad 30 min y **duración máxima de 12 h** (valor propuesto, no figura en los requisitos); (5) tras 5 fallos, 429 por 15 min aunque la clave sea correcta; usuario inexistente y clave incorrecta dan el mismo 401 y el mismo tiempo de respuesta; (6) contraseña mínima de **12 caracteres** (propuesto); (7) el primer dentista se crea con `pnpm --filter @sistema-dental/api dentist:create` con clave temporal que debe cambiarse; al cambiarla se cierran las demás sesiones; (8) la BD garantiza un solo dentista activo.
- **Reasoning:** deny-by-default evita olvidar proteger un endpoint; guardar solo el hash del secreto impide reutilizar sesiones si se filtra la tabla.
- **Consequences:** nuevas variables opcionales `COOKIE_SECURE` y `AUDIT_IP_SALT` (obligatoria en producción). Los valores 12 h y 12 caracteres deben confirmarse.
- **Cambio (2026-12-23, auditoría AUD-10, AUD-11 y AUD-12; ACEPTADA por el propietario el 2026-12-24):** los 5 fallos ⇒ 15 min de RF-13 se cuentan por usuario **y conexión**, no por toda la cuenta: un tercero ya no puede dejar fuera al dentista en una red nueva. Se cuenta igual para usuarios inexistentes. Como freno a intentos repartidos entre muchas IP, 100 fallos en 15 min sobre un usuario lo bloquean para las conexiones no conocidas. Cambiar la contraseña olvida las demás conexiones conocidas.

## ADR-013 — Asistente con IA en el chat del portal
- **Status:** PROPUESTA (2026-12-16; V-34). Implementado como prototipo apagado por defecto; falta aprobación del cliente.
- **Context:** el chat por reglas (RF-10) solo reconoce palabras clave. Se pidió un asistente que entienda preguntas libres y ayude a reservar, sin tocar datos de pacientes ni la lógica de reserva.
- **Decision:** (1) módulo `assistant` registrado solo con `ASSISTANT_ENABLED=true` (`ConditionalModule`); apagado, sus rutas dan 404 y no se pide clave. (2) Proveedor detrás de la interfaz `LlmProvider`: Anthropic (`@anthropic-ai/sdk` 1.21.0 exacto, modelo `claude-haiku-5-5`, esfuerzo bajo) y uno guionado para pruebas y desarrollo sin red. (3) El modelo solo tiene herramientas de lectura: tratamientos activos, datos del consultorio, días y horarios libres, y dos que piden tarjetas; las tarjetas y enlaces los arma y valida el servidor (solo `/reservar` o `https://wa.me`); el texto del modelo se muestra como texto plano. (4) Reglas antes del modelo para urgencias y diagnóstico/medicamentos; redacción de correos, teléfonos y CI antes de enviar. (5) Límites: por IP 10/min y 100/día, 500 caracteres por mensaje, 20 turnos por conversación, 20 s por turno, 4 rondas y 3 llamadas por ronda, 2048 tokens de salida y 300 000 tokens al día; ante falla, demora o presupuesto agotado responde el chat por reglas. (6) Conversaciones, límites y presupuesto en memoria del proceso.
- **Reasoning:** sin migraciones y reversible con una variable; el modelo no puede escribir nada ni inventar enlaces porque no tiene herramientas para eso y el servidor filtra todo. Un limitador propio, pequeño y probado evita sumar `@nestjs/throttler` para dos rutas con límites por minuto y por día.
- **Consequences:** el texto del paciente sale a un proveedor externo; los límites y el presupuesto se reinician al reiniciar el proceso y no se comparten entre instancias; detrás de un proxy hace falta `TRUST_PROXY` para que el límite sea por IP real. Nuevas variables `ASSISTANT_*` (la clave, solo en `.env`).

## ADR-014 — Bot de WhatsApp (Cloud API de Meta) con el asistente
- **Status:** PROPUESTA (2026-12-18; V-35). Prototipo apagado por defecto; falta aprobación del cliente.
- **Context:** la propietaria pidió conectar el asistente de V-34 a un bot de WhatsApp. `AGENTS.md` prohíbe la WhatsApp API sin requisito aprobado: se implementa como propuesta, apagada, para mostrarla al cliente.
- **Decision:** (1) módulo `whatsapp` registrado solo con `WHATSAPP_ENABLED=true` y el asistente encendido; encendido exige sus datos de Meta. (2) Webhook `GET/POST /api/v1/whatsapp/webhook`: verify token en la verificación y firma HMAC-SHA256 del cuerpo crudo en cada mensaje; única ruta exenta de la verificación de `Origin`. (3) Reutiliza `AssistantService` (reglas, redacción, herramientas de lectura, límites); una conversación por número, límite por número, sin duplicados, en memoria. (4) Respuestas por la Graph API (`fetch`, sin dependencias nuevas): texto y botones `cta_url` hacia `/reservar` con `PUBLIC_WEB_URL`. (5) Fase 1 no reserva ni escribe primero al paciente: sin migraciones. (6) Consola `whatsapp:cli` (apps, subscribe, send) para la configuración inicial.
- **Reasoning:** reusar el asistente evita un segundo cerebro con otras reglas; dejar la reserva en la web evita tocar la lógica de reserva, el pago y los datos del paciente por un canal nuevo.
- **Consequences:** los mensajes pasan por Meta y por el proveedor de IA; hace falta URL pública con TLS (túnel en desarrollo); el token temporal de Meta dura ~24 h. Reservar desde WhatsApp y recordatorios quedan para otra decisión.

## ADR-015 — Reservar desde WhatsApp con un flujo conducido por el servidor
- **Status:** PROPUESTA (2026-12-21; V-36). Apagado por defecto; falta aprobación del cliente.
- **Context:** la propietaria pidió que el bot de WhatsApp (ADR-014) reserve como la web, pidiendo solo el nombre completo y, si es menor, el celular del apoderado.
- **Decision:** (1) `WhatsappBookingFlow`: máquina de estados en memoria por número (30 min sin actividad la borra) con listas y botones de WhatsApp; corre ANTES del asistente y sus mensajes nunca llegan al modelo. (2) Datos antes de la hora, para no gastar los 8 minutos. (3) `AppointmentsService.createWhatsappBooking` reutiliza la transacción de la reserva web (`insertBooking`), con `origin='whatsapp'`; comprobante con `submitPaymentProof`. (4) `PatientsService.findOrCreateForWhatsapp`: nombre + número de WhatsApp reconocen al paciente (propio o del apoderado); si no existe, se crea sin CI, correo ni nacimiento; varias coincidencias → 409. No cuenta para el límite de «Mis consultas»: WhatsApp autentica el número. (5) Migración `1766000000000`: los CHECK de `origin` aceptan `whatsapp`. (6) `WHATSAPP_BOOKING_ENABLED`; las tarjetas del asistente llevan «Reservar aquí» (`book:<tratamiento>`). (7) El límite del bot sube a 20 mensajes/min por número: una reserva usa ~9 mensajes. (8) Pago (pedido de la propietaria, 2026-12-21): el bot manda el QR (lo sube a WhatsApp, sirve con localhost), un botón al WhatsApp de la doctora para enviarle la captura y «Ya lo envié»; al confirmar se registra el comprobante con la referencia `WA`+id de la reserva (no bancaria) para que no venza y quede «por confirmar». Sin WhatsApp de la doctora configurado, se pide el número de comprobante.
- **Reasoning:** el modelo no debe crear citas ni recibir datos personales; un flujo determinista ofrece solo franjas reales y valida todo con el mismo código que la web.
- **Consequences:** pacientes de WhatsApp con ficha incompleta (la doctora la completa); nombre y celular pasan por Meta; un reinicio pierde el flujo en curso, no la reserva. Recordatorios y cancelar/reprogramar por WhatsApp quedan para otra decisión.


## ADR-016 — Marca del portal configurable, con imágenes en la base
- **Status:** PROPUESTA (2026-12-21; V-37). Falta aprobación del cliente.
- **Context:** la propietaria pidió que la doctora cambie desde el panel la foto de portada, el logo, el ícono, el eslogan y las redes del portal. Antes eran archivos y textos fijos del repositorio.
- **Decision:** (1) Imágenes en la tabla `clinic_image` (`bytea`), elegido por la propietaria frente a una carpeta en el servidor o un enlace pegado: sin dependencias nuevas y entra en los respaldos de la base. (2) Tipo decidido por los bytes mágicos (PNG, JPEG, WebP; sin SVG); topes 2 MB / 1 MB / 512 KB, repetidos en la base. (3) `GET /api/v1/clinic/images/:kind` público con `ETag`, `nosniff`, `Content-Security-Policy: default-src 'none'` y caché inmutable cuando la URL trae la versión (16 hex del sha256); el portal lo pide por el mismo origen (`/api` reenviado por Next), así `next/image` no necesita dominios externos (`unoptimized`). (4) Subida `PUT …/admin/clinic-settings/images/:kind` (multipart con el multer que trae `@nestjs/platform-express`) y `DELETE` para volver a la imagen del sitio; auditadas sin los bytes. (5) Eslogan y redes como columnas de `clinic_settings`; redes solo `https://` del dominio de cada red (Facebook, Instagram, TikTok). (6) El ícono sale de `generateMetadata` del layout raíz; los íconos por defecto pasan a `apps/web/public/` (en `src/app/` Next los fijaba sobre los de la configuración).
- **Reasoning:** pocas imágenes chicas en una clínica de una sola doctora; mantenerlas en la base evita volúmenes y respaldos aparte.
- **Consequences:** la base crece unos MB; las páginas del portal leen `/clinic` en cada visita (ya lo hacían). Fotos reales: no deben mostrar pacientes. **Aprobar:** cliente.

## ADR-017 — Radiografías del paciente en la base, solo PDF
- **Status:** PROPUESTA (2026-12-29; V-38). Falta aprobación del cliente.
- **Context:** la propietaria pidió una sección de radiografías en la ficha del paciente, como el mockup que aprobó.
- **Decision:** (1) Archivos en `patient_radiograph` (`bytea`), elegido por la propietaria, como las imágenes del portal. (2) Solo PDF (decisión de la propietaria; primero PNG y PDF), por los bytes mágicos (`%PDF-`); hasta 10 MB, también en la base. (3) Solo rutas del panel. Para verlo dentro del panel se sirve `inline` con CSP `frame-ancestors 'self'` y `X-Frame-Options: SAMEORIGIN` (una CSP más estricta deja en blanco el lector de PDF del navegador); la descarga va como adjunto con CSP `default-src 'none'`; siempre `Cache-Control: private, no-store` y `nosniff`. El visor usa el lector de PDF del navegador (acercar, páginas, imprimir); sin pdf.js, para no sumar dependencias (decisión de la propietaria). (4) El archivo no se reemplaza ni se borra desde la app (inmutabilidad clínica); se corrigen tipo, fecha y descripción con auditoría antes/después. (5) Subida, cambio y descarga auditados sin los bytes. (6) En la ficha, enlaces a las secciones en vez de pestañas, para no desmontar la historia clínica con cambios sin guardar.
- **Reasoning:** volúmenes chicos de una clínica de una doctora; mantenerlo en la base evita un almacenamiento aparte y entra en los respaldos.
- **Consequences:** la base crece con cada archivo (hasta 10 MB); los respaldos deben protegerse como datos clínicos. Sin borrado: una radiografía subida por error queda (pregunta abierta en §7). **Aprobar:** cliente.
## Registro de cambios

| Fecha | Estado | Autor | Resumen |
|---|---|---|---|
| 2026-11-20 | Propuestas iniciales | ChatGPT, revisión de fuentes | Documento base sin aprobación ni modificación del repositorio |
| 2026-11-20 | ADR-008 parcialmente aceptada | Propietario (registrado por Claude Code) | GitHub sigue público; `.docx` de requisitos fuera del repositorio; canónico/Forgejo pendiente |
| 2026-11-20 | ADR-001/003/004/010 aceptadas; ADR-005 parcialmente; ADR-008: Forgejo principal aceptado | Cliente (respuestas V-01…V-13, registradas por Claude Code) | Ver `docs/VALIDACION-REQUISITOS.md` §6 |
| 2026-11-20 | ADR-008 visibilidad ratificada | Propietario (instrucción directa en sesión de Claude Code) | GitHub sigue **público** por el momento pese a V-13 («espejo privado»); el cliente está informado |
| 2026-11-20 | Segunda ronda: ADR-003 menores, ADR-005 sin devolución y vencimiento, ADR-009 FDI/CPO-D; conflicto V-16 | Cliente por WhatsApp (registrado por Claude Code el 2026-11-23) | Ver `docs/VALIDACION-REQUISITOS.md` §6.2 |
| 2026-11-23 | Tercera ronda: ADR-005 aceptada (5 estados, franja 45 min, reserva de 8 min, saldo en consultorio) | Cliente por WhatsApp (registrado por Claude Code) | Ver `docs/VALIDACION-REQUISITOS.md` §6.3 |
| 2026-11-25 | Reparto de trabajo aprobado | Propietario (instrucción directa en sesión de Claude Code) | Base B-01…B-06 por propietario/Claude Code; tareas T-01…T-18 por la alumna; ver `docs/PLAN-IMPLEMENTACION.md` |
| 2026-11-25 | ADR-011 aceptada | Propietario (instrucción directa en sesión de Claude Code) | CSRF por verificación de origen + forma única de errores de la API |
| 2026-11-25 | ADR-012 aceptada | Propietario (instrucción directa en sesión de Claude Code) | Sesiones del dentista: Argon2id, cookie opaca, deny-by-default, 12 h máximo, contraseña de 12 caracteres |
| 2026-11-27 | ADR-003: nota V-27 (PROPUESTA) | Desarrolladora (registrado por Claude Code) | Consulta con primer nombre + primer apellido + país + celular; CI como dato |
| 2026-12-02 | ADR-009: nota T-16 | Desarrolladora (registrado por Claude Code) | Odontograma por caras y ficha en `clinical_version.chart` (jsonb); sin costos |
| 2026-12-14 | Aviso a la doctora por bot de Telegram al reservar (V-33, PROPUESTA) | Pedido en sesión de Claude Code (registrado por Claude Code) | Puerto `BookingNotifier`; no bloquea la reserva; sin CI/celular/correo en el mensaje; token solo en `.env` |
| 2026-12-14 | ADR-005: rango del anticipo 10–30 Bs (V-32, PROPUESTA) | Pedido en sesión de Claude Code (registrado por Claude Code) | Migración `1765900000000-WidenDepositRangeToThirty`; con 30 Bs no queda saldo en el consultorio; falta confirmación del cliente |
| 2026-12-16 | ADR-013 asistente con IA en el chat (V-34, PROPUESTA) | Pedido en sesión de Claude Code, plan aprobado por la propietaria (registrado por Claude Code) | Apagado por defecto; herramientas de solo lectura; tarjetas del servidor; reglas antes del modelo; redacción; límites y presupuesto en memoria |
| 2026-12-18 | ADR-014 bot de WhatsApp (V-35, PROPUESTA) | Pedido de la propietaria en sesión de Claude Code (registrado por Claude Code) | Apagado por defecto; webhook firmado; mismo asistente; enlaces a /reservar; sin reservas ni recordatorios; sin migraciones |
| 2026-12-21 | ADR-015 reservar desde WhatsApp (V-36, PROPUESTA) | Pedido de la propietaria en sesión de Claude Code (registrado por Claude Code) | Flujo del servidor, no del modelo; mismas reglas que la web; origen `whatsapp`; sin CI/correo/nacimiento por este canal; apagado por defecto |
| 2026-12-21 | ADR-016 marca del portal configurable (V-37, PROPUESTA) | Pedido de la propietaria en sesión de Claude Code; imágenes en la base y redes elegidas por ella (registrado por Claude Code) | Migración `1766100000000`; tabla `clinic_image`; imágenes por defecto si no hay propias |
| 2026-12-29 | ADR-017 radiografías del paciente (V-38, PROPUESTA) | Pedido de la propietaria en sesión de Claude Code; mockup, solo PDF y almacenamiento en la base elegidos por ella (registrado por Claude Code) | Migración `1766400000000`; sin DELETE; auditado sin bytes |
