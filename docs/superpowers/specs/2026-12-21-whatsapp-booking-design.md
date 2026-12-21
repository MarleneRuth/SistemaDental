# Reservar desde WhatsApp (V-36, PROPUESTA) — diseño

**Fecha:** 2026-12-21 · **Aprobado por:** la propietaria en la sesión de Claude Code («looks right, build it»), sobre el flujo mostrado en la conversación. Falta la aprobación del cliente (clínica): queda apagado por defecto.

## Intención

Que un paciente reserve una consulta **sin salir de WhatsApp**, como en la web: elige tratamiento, día y hora, la franja queda apartada 8 minutos, paga por QR y manda el número de comprobante. Con menos datos que la web: solo nombre completo y, si es menor, el celular del apoderado.

## Objetivos / no objetivos

- **Sí:** reservar y mandar el comprobante por WhatsApp; reconocer a quien ya es paciente (nombre + número de WhatsApp); menores con celular del apoderado.
- **No (fase 3):** recordatorios, cancelar o reprogramar por WhatsApp, plantillas fuera de la ventana de 24 h.
- **Anti-objetivos:** que el modelo de IA cree citas o vea los datos del paciente; reglas de reserva distintas a las de la web (solapes, 3 pendientes, 8 min, comprobante único).

## Decisiones

1. **El servidor conduce el flujo**, paso a paso con listas y botones de WhatsApp; el modelo no reserva ni recibe los datos del flujo (los mensajes del flujo no pasan por `AssistantService`). El asistente sigue respondiendo fuera del flujo.
2. **Pasos:** tratamiento → nombres → apellidos → ¿es menor? (Sí/No) → si Sí: celular del apoderado («Es este mismo número» o lo escribe) → día → hora → se crea la reserva (8 min) → resumen + QR + enlace a `/reserva/[id]` → número de comprobante. «cancelar» sale en cualquier paso. Los datos se piden **antes** de la hora para no gastar los 8 minutos.
3. **Entrada:** el paciente escribe «reservar», «cita», «agendar» o «turno»; o toca «Reservar aquí» en una tarjeta de tratamiento del asistente (entra con el tratamiento elegido).
4. **Paciente:** celular = número de WhatsApp (separado con `parseE164`; si el país no está en la lista, se le manda a la web). Si nombre + número coinciden con un paciente (regla de `patient-lookup.ts`), se usa ese; si coinciden varios, se le pide escribir a la clínica; si ninguno, se crea con **origen `whatsapp`**, sin CI, correo ni fecha de nacimiento (la doctora los completa en la consulta), `isMinor` según el botón y el celular del apoderado si es menor. No se cuenta como intento fallido del límite de «Mis consultas»: WhatsApp ya autentica el número, solo se puede encontrar a quien usa ese mismo número.
5. **Reserva:** la misma transacción y reglas que `POST /appointments` (`AppointmentsService`), con `origin = 'whatsapp'` en la cita y en la auditoría; mismo aviso a la doctora (V-33). Comprobante: `submitPaymentProof`, mismas reglas.
6. **Migración:** los CHECK de `patient.origin` y `appointment.origin` aceptan `'whatsapp'`. Al revertir, esas filas pasan a `'web'`.
7. **Interruptor:** `WHATSAPP_BOOKING_ENABLED` (por defecto `false`; necesita `WHATSAPP_ENABLED`). Apagado, el bot se comporta como la fase 1.
8. **Estado del flujo en memoria** por número (30 min sin actividad lo borra; tope 5000). Un reinicio lo pierde: el paciente vuelve a escribir «reservar». La reserva ya creada no se pierde (está en la base) y el enlace a `/reserva/[id]` sirve para el comprobante.
9. **Listas:** WhatsApp permite 10 filas: se muestran 9 y una fila «Ver más». Días: los próximos 31 días con horarios libres.
10. **Registros:** como la fase 1, nunca el número, el nombre ni el texto.

## Queda para quien construye

Textos exactos de los mensajes, ids de botones y filas, y el formato de fechas (español, hora de La Paz).
