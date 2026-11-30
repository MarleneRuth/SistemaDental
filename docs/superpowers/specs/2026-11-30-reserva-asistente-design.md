# Diseño: reserva paso a paso (/reservar) y página de la reserva (/reserva/[id])

**Fecha:** 2026-11-30 · **Estado:** APROBADO por la desarrolladora (especificación entregada en sesión de Claude Code el 2026-11-30). Sin cambios de requisitos: reutiliza la API y los contratos existentes y agrega dos rutas públicas de solo lectura.

## Flujo (un asistente en /reservar, con indicador de progreso, botón Atrás y sin perder lo escrito)

1. **Servicio:** tarjetas con los tratamientos activos (`GET /treatments`) en lugar del `<select>`. Elegir uno avanza.
2. **¿Ya te atendiste con nosotros?** Sí / No, sin explicar la diferencia.
3. **Datos** según la respuesta (campos ya existentes en el contrato): paciente que vuelve → nombre, primer apellido, celular con país y correo; paciente nuevo → formulario completo (nombres, apellidos, CI, celular, correo, fecha de nacimiento y celular del apoderado si es menor). Se mantienen las validaciones y los límites RF-09.
4. **Fecha y hora:** selector de días que muestra cuáles tienen horarios libres (nueva ruta pública `GET /availability/days?from&to` + contrato) y, debajo, las franjas del día elegido (`GET /availability/slots`). Solo desde mañana (V-05); franjas de 45 min.
5. **Confirmar el horario** llama `POST /appointments` con todo lo reunido; ahí se aparta la franja 8 minutos. 409 por franja ocupada → recargar franjas y conservar los datos. Error de paciente que vuelve (sin coincidencias) → volver al paso 3 con el mensaje.
6. **Pago del anticipo:** se reutiliza `PaymentStep` (QR, monto, contador, número de comprobante) con sus reglas.
7. Tras enviar el comprobante → redirigir a `/reserva/[id]`.

## Página /reserva/[id] (pública, componente de servidor)

- Saludo, tratamiento, fecha y hora, dirección y teléfono del consultorio. Estado derivado de campos existentes: «Comprobante recibido, pendiente de confirmación» (`por_pagar` con comprobante), «Confirmada», y avisos claros si está cancelada o vencida. Sin estados nuevos.
- Botones: Agregar al calendario (`.ics` generado en el cliente, UTC, 45 min, título = tratamiento, ubicación = dirección; más enlace a Google Calendar), Llamar y Cómo llegar (enlace `https://www.google.com/maps/search/?api=1&query=...`, sin API, claves ni mapa incrustado). Sin dirección o teléfono, se oculta el botón correspondiente.
- Nueva ruta pública `GET /appointments/:id` (UUID v4 como llave, igual que el comprobante): solo tratamiento, inicio, fin, estado, `paymentReceived` y dirección y WhatsApp del consultorio. Sin datos personales ni clínicos; 404 genérico.

## Restricciones

- El comprobante sigue siendo el NÚMERO (V-07); sin subir imágenes ni pagos automáticos.
- Sin cambios de base de datos salvo imprescindibles (con migración y prueba). Sin estados, roles ni integraciones nuevas.
- Sin secretos ni datos reales en Git; el QR sigue siendo una referencia.
- Responsive (1280 y 360 px), accesible (etiquetas, foco, `aria-live`), estilos existentes (`portal.module.css`).

## Decisiones de quien implementa (Claude Code)

- **Vencida vs. cancelada:** «vencida» = `por_pagar` sin comprobante con plazo pasado, o `cancelada` por el vencimiento automático (`canceled_by` nulo y `cancel_reason = 'Reserva vencida'`, que es lo que escribe `AppointmentHoldsService`). Se expone como `holdExpired: boolean` derivado, no como estado nuevo.
- **Rango de días:** `GET /availability/days` acepta como máximo 62 días por consulta (igual que la agenda); fechas inválidas, `from > to` o rango mayor → 400. `from` anterior a mañana se recorta a mañana.
- **Llamar:** usa el WhatsApp del consultorio como teléfono (es el único número configurado), con enlace `tel:`.
- **Datos que persisten entre pasos:** un solo formulario cuyos pasos se ocultan (`hidden`), así lo escrito no se pierde al ir y volver.
