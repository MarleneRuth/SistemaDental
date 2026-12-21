# Módulo `assistant` — asistente con IA del chat (V-34, PROPUESTA)

**Estado:** prototipo **apagado por defecto**, pendiente de aprobación del cliente (`docs/VALIDACION-REQUISITOS.md` §6.8, ADR-013). RF-10 (chat por reglas) sigue vigente y es lo que funciona con el asistente apagado.
**Tablas:** ninguna. Sin migraciones.

## Encendido y apagado

- Solo existe con `ASSISTANT_ENABLED=true` (`ConditionalModule` en `app.module.ts`). Apagado, `/api/v1/assistant*` da 404, no se pide clave y el chat de la web responde por reglas como siempre.
- Proveedor (`ASSISTANT_LLM_PROVIDER`): `anthropic` (por defecto; en producción, el único permitido) o `scripted` (guionado, sin red ni costo; para desarrollo y E2E). El SDK de Anthropic (`@anthropic-ai/sdk` 1.21.0 exacto) se carga con `import()` solo si se usa.
- Modelo por defecto `claude-haiku-5-5`, esfuerzo `low`, razonamiento adaptativo; la clave `ASSISTANT_LLM_API_KEY` es obligatoria solo en producción con el asistente encendido, y va solo en `.env`. Si la clave no pertenece a un workspace de Anthropic, `ASSISTANT_LLM_WORKSPACE_ID` envía la cabecera `anthropic-workspace-id` (sin ella, Anthropic responde 400). El bot de WhatsApp (V-35) usa este mismo servicio: ver `whatsapp/MODULE.md`.

## Endpoints

| Método y ruta                     | Acceso                       | Respuesta                                                     |
| --------------------------------- | ---------------------------- | ------------------------------------------------------------- |
| `GET /api/v1/assistant`           | Público                      | `AssistantStatus` (aviso y largo máximo), `no-store`          |
| `POST /api/v1/assistant/messages` | Público, `Origin` verificado | `AssistantReply` (`mode`: `ai`, `rules` o `handoff`), `no-store` |

Cuerpo: `{ sessionId?: uuid v4, text: 1–500 caracteres }`, en lista blanca estricta. Errores con la forma de siempre (`statusCode`, `error`, `message`, `requestId`); 429 con mensaje en español al pasar el límite.

## Cómo responde un mensaje (`AssistantService.handle`)

1. **Reglas primero**, con el contexto del servidor (`buildChatContext` de contracts): urgencias y preguntas de diagnóstico o medicamentos se responden por reglas y **nunca** llegan al modelo.
2. Al llegar a 20 turnos, la conversación pasa a WhatsApp y `/reservar` (`handoff`).
3. Sin presupuesto del día → reglas.
4. Se reemplazan correos, teléfonos, CI y números sueltos probables (`redact.ts`) y se neutralizan marcas que imiten al sistema; luego el bucle con el modelo: hasta 4 rondas, 3 llamadas por ronda, 20 s en total.
5. Herramientas (`assistant.tools.ts`), **todas de lectura**: `listar_tratamientos`, `datos_consultorio`, `consultar_dias` (máx. 31 días, desde mañana), `consultar_horarios`, `mostrar_tratamientos` (máx. 3) y `mostrar_horario`. Validan cada argumento (claves permitidas, fechas reales, UUID, instantes ISO) y nunca lanzan: devuelven un error que el modelo lee.
6. Las tarjetas las arma el servidor con `bookingPrefillHref`; `mostrar_horario` comprueba que el tratamiento esté activo y el horario siga libre. Máximo 4 tarjetas. El texto del modelo pasa por `sanitizeModelText` (sin caracteres de control ni de dirección, máx. 2000) y la web lo muestra como texto plano; la web también descarta enlaces que no sean `/reservar…` o `https://wa.me/…` (`isSafeAssistantHref`).
7. Si el proveedor falla, se demora, rechaza o se pasa de rondas, se descarta el turno y responde el chat por reglas (`mode: 'rules'`).

## Límites

| Límite                     | Valor por defecto | Variable                       |
| -------------------------- | ----------------- | ------------------------------ |
| Mensajes por IP y minuto   | 10                | `ASSISTANT_RATE_PER_MINUTE`    |
| Mensajes por IP y día      | 100               | `ASSISTANT_RATE_PER_DAY`       |
| Turnos por conversación    | 20                | `ASSISTANT_MAX_TURNS`          |
| Tiempo por turno           | 20 s              | `ASSISTANT_TURN_TIMEOUT_MS`    |
| Tokens de salida por pedido | 2048             | `ASSISTANT_MAX_OUTPUT_TOKENS`  |
| Tokens por día (todo el sitio) | 300 000       | `ASSISTANT_DAILY_TOKEN_BUDGET` |
| Rondas / llamadas por ronda | 4 / 3            | fijo (`ASSISTANT_FIXED_LIMITS`) |
| Conversaciones guardadas   | 500, 30 min sin uso | fijo                         |

**Por qué no `@nestjs/throttler`:** son dos rutas con límite por minuto y por día y un 429 con mensaje propio; `rate-limit.ts` lo hace en ~100 líneas probadas, sin sumar una dependencia ni un guard global.

## Limitaciones conocidas

- **Todo en memoria del proceso:** conversaciones, límites por IP y presupuesto diario se pierden al reiniciar y no se comparten entre instancias. Aceptable con una sola instancia; con varias habría que moverlos a Redis o a la base.
- **IP real:** el límite usa `req.ip`. Detrás de un proxy (incluido el de Next en `/api`), sin `TRUST_PROXY` todos los pacientes comparten la IP del proxy; con CGNAT de operadoras móviles, varios pacientes comparten IP real.
- La redacción es heurística: puede dejar pasar un dato raro o tapar un número que no era personal.

## Registros

Solo tipos y cantidades (tipo de error, rondas, llamadas, redacciones). **Nunca** el texto de la conversación, datos personales ni claves; probado en `assistant.service.spec.ts`.

## Pruebas

- Unitarias: `assistant.service.spec.ts` (reglas antes del modelo, herramientas inválidas, inyección, HTML, fallas, demora, presupuesto, registros, modo de prueba), `assistant.limits.spec.ts`, `redact.spec.ts`, `llm/anthropic.provider.spec.ts` (sin red).
- Integración: `test/integration/assistant.int-spec.ts`, `assistant-off.int-spec.ts`, `assistant-rate-limit.int-spec.ts`.
- E2E: `apps/web/e2e/assistant.e2e.ts` (segunda API con el proveedor guionado; 1280 px y 360 px, teclado).

## Probarlo en local

En `.env`: `ASSISTANT_ENABLED=true` y `ASSISTANT_LLM_PROVIDER=scripted`; luego `pnpm dev`. El proveedor guionado responde «Modo de prueba…» usando las herramientas reales: pregunta por «horarios», «tratamientos» o «precio».
