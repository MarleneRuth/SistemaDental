# F7 · Revisión de seguridad (parcial) — OWASP API Security Top 10 (2023)

**Fecha:** 2026-12-06 · **Base:** `8cd6eeb` + rama `fix/f7-limites-seguridad` · **Método:** checklist de la skill `devsure-demo-backend` (F7), revisando el código abierto. Cada punto termina en **verificado** (con la prueba que lo demuestra), **arreglado** (con prueba de regresión), **riesgo residual** o **NO EJECUTADO**.

Revisión **parcial**. Antes de desplegar falta la completa: escaneo ZAP, Nginx/HTTPS y una revisión final del despliegue (C-02, C-04).

## Inventario de rutas

- Prefijo único `/api/v1`. Guard global con denegación por defecto: toda ruta exige sesión salvo `@Public()`.
- Rutas públicas, exactamente **10**, fijadas por `test/integration/route-coverage.int-spec.ts`:
  - `GET`: `/appointments/:id`, `/availability/days`, `/availability/slots`, `/clinic`, `/health` y `/treatments`;
  - `POST`: `/appointments`, `/appointments/:id/payment-proof`, `/appointments/lookup` y `/auth/login`.
- Todo lo demás es del panel (`/admin/...`, `/auth/...`).

## Checklist

| Riesgo | Estado | Evidencia |
|---|---|---|
| API1 BOLA | Verificado | Un solo dentista (ADR-004): no hay alcances `.own`. Lo público se consulta por UUID v4 (`ParseUUIDPipe`), responde solo lo mínimo y da 404 genérico. «Mis consultas» exige nombre + celular y tiene límite de intentos |
| API2 Autenticación | **Arreglado** + residual | Argon2id. Hash ficticio para el usuario inexistente. Bloqueo por cuenta. Sesión opaca con solo su hash en la base, expiración absoluta y por inactividad. **Arreglado:** el cambio de contraseña no tenía tope (prueba en `auth.int-spec.ts`). **Residual R-1**, abajo |
| API3 Propiedades | Verificado | `whitelist` + `forbidNonWhitelisted`; el DTO anidado del paciente lleva `@ValidateNested` + `@Type`; las respuestas se arman a mano (`security.spec.ts`) |
| API4 Recursos | **Arreglado** | Cuerpo de **100 kB** como máximo (valor por defecto de Express); listas con `LIMIT` de **50**. **Arreglado:** las sesiones vencidas o cerradas se borran a los **30 días**, y las tablas nuevas también se limpian solas (idempotencia **24 h**, origen de reservas **48 h**). Intentos de «Mis consultas»: **24 h** |
| API5 Función | **Verificado con prueba nueva** | `route-coverage.int-spec.ts`: recorre todos los controladores. Lista exacta de rutas públicas y **401** sin sesión en todas las demás |
| API6 Flujos | **Arreglado** | **Arreglado:** límite por origen en la reserva (**3** sin pagar a la vez, **10** por día; `public-booking-limits.int-spec.ts`) e idempotencia en `POST /appointments` (`idempotency.int-spec.ts`). Ya existían: tope de **3** pendientes por paciente, espera de **8 min** y límite de «Mis consultas» |
| API7 SSRF | No aplica | La API no descarga URLs. El QR de pago solo se muestra como imagen si es `http(s)://` o una ruta; si no, se muestra como texto |
| API8 Configuración | **Arreglado** + residual | helmet, CORS con lista, CSRF por `Origin`/`Referer`, errores sin trazas, sin Swagger. **Arreglado:** el log de errores 500 guardaba la ruta con el UUID de la reserva, que es la llave de su página (prueba en `security.spec.ts`). Residual R-3 |
| API9 Inventario | Residual R-4 | Una sola versión `/api/v1`; no hay contrato OpenAPI que se compare en CI |
| API10 Terceros | No aplica | Sin integraciones: el correo no tiene proveedor y WhatsApp funciona por enlace |
| Web: CSP | **Arreglado** | `src/middleware.ts` + `src/lib/csp.ts`: nonce por respuesta, `strict-dynamic`, sin `unsafe-inline` ni `unsafe-eval` en scripts (salvo `eval` en `next dev`), `object-src 'none'`, `frame-ancestors 'none'`. Pruebas: `test/csp.test.mjs` y `e2e/csp.e2e.ts` (nonce distinto por respuesta, cero violaciones con la página hidratada, `onerror` inyectado que no corre) |

## Riesgos residuales

| Id | Riesgo | Motivo / propuesta | Lo retoma |
|---|---|---|---|
| R-1 | ~~Bloqueo de la cuenta del dentista por terceros~~ **Arreglado (2026-12-07, decisión del propietario).** Ahora hay límite por origen en el login (**10** fallos en **15 min** bloquean ese origen, sea cual sea la cuenta), y el bloqueo de la cuenta no se aplica desde orígenes donde el dentista entró con éxito en los últimos **30 días** (tabla `dentist_known_origin`). Si la cuenta se bloquea desde el cambio de contraseña (sesión robada), se olvidan los orígenes conocidos | 4 pruebas nuevas en `auth.int-spec.ts` (migración `1765800000000`) | Cerrado (sin versionar) |
| R-2 | CGNAT: varias personas detrás de una misma IP comparten el límite de reservas (**3**/**10**) | Valores confirmados por el propietario. Vigilar los 429 en producción | Operación |
| R-3 | `TRUST_PROXY` y las cabeceras de Nginx (y el log de acceso de Nginx con `/reserva/:id`) | **Avance (2026-12-21):** `TRUST_PROXY=loopback` y `HOST` (127.0.0.1 por defecto en producción), con pruebas en `trust-proxy.spec.ts` y `env.validation.spec.ts`. El Nginx del usuario en el VPS (leído el 2026-12-21) toma la IP real con `set_real_ip_from 127.0.0.1` y la reemplaza en `X-Forwarded-For` con `$remote_addr`. Falta verificarlo con tráfico real en el VPS, y el log de acceso de Nginx sigue guardando `/reserva/:id` | C-04 / TASK-606 |
| R-4 | Sin contrato OpenAPI versionado y comparado en CI | Agregarlo junto con el despliegue | F7 completa |
| R-5 | La idempotencia es **opcional** en la API (la web siempre manda la clave) | **Decidido por el propietario (2026-12-07): queda opcional.** Hacerla obligatoria rompería clientes y pruebas que reservan directo; el límite por origen cubre a los scripts | Cerrado |

## NO EJECUTADO

- Escaneo OWASP ZAP (base y con sesión).
- Pruebas en Firefox, Safari y WebKit.
- Revisión del despliegue (Nginx, HTTPS, cabeceras reales, logs del servidor).
- CI en GitHub de esta rama.
