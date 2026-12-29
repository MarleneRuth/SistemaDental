# Módulo `patients` (T-05)

Pacientes de la clínica. Los crea la doctora desde el panel (origen `dentist`); el portal público los creará en T-06 (origen `web`).

## Rutas (`admin/patients`, requieren sesión)

- `GET ?q=` busca por nombre (sin tildes ni mayúsculas), por celular (también el del apoderado) o por CI exacto. Máx. 50.
- `GET :id`, `POST`, `PATCH :id`. No hay `DELETE`: los pacientes no se borran.

## Reglas

- Nombre por partes (V-27): `givenNames`, `firstSurname`, `secondSurname?`. `fullName` se arma con las partes (solo lectura). Claves `first_given_name_key`, `given_names_key`, `first_surname_key`, `second_surname_key`: sin tildes, minúsculas, solo a–z («De la Roca» → `delaroca`).
- Identidad: índice único `patient_identity_uq` = claves de nombres y apellidos + país + celular (409 si se repite). Mismo celular con otro nombre = otro paciente + aviso `SHARED_PHONE_WARNING`.
- Celular con país (`phoneCountryCode`: 591, 54, 55, 56, 51, 595, 1, 34): se guarda el número nacional; Bolivia exactamente 8 dígitos, los demás 6–14; si pegan el prefijo del país se quita.
- CI (V-26): opcional en el panel; mayúsculas, sin espacios ni puntos, `^[0-9A-Z-]{4,20}$`; único si existe (`patient_ci_uq` → 409 «Ese CI ya pertenece a otro paciente.»). Nunca en la auditoría (solo `ciChanged: true`).
- Menores (V-28, PROPUESTA): si hay `birthDate`, ella decide `isMinor` (la casilla `isMinor` se ignora); sin fecha, vale la casilla. Todo menor exige celular del apoderado; además, en el **panel** (`create`/`update`) exige `guardianName` y `guardianCi` (400 «Un paciente menor de edad necesita el nombre y el CI de su apoderado.»). La reserva web no los pide. `guardianCi` se normaliza como el CI y en la auditoría solo queda `guardianCiChanged: true`.
- Búsqueda pública (`patient-lookup.ts`): primer nombre o todos los nombres + primer apellido + país + celular propio o del apoderado. La usan «Mis consultas» y la reserva de quien vuelve.
- Menor de 18 (hora de La Paz): exige `guardianPhone` (CHECK en base + 400 en servicio).
- `is_minor` se guarda y se recalcula al editar; puede quedar desactualizado cuando cumple 18 hasta la próxima edición (supuesto documentado).
- Auditoría: `patient_created` (solo origen y esMenor) y `patient_updated` (solo campos cambiados); sin datos de contacto en la creación.

## Ficha del paciente (T-14)

- `GET /api/v1/admin/patients/:id/record` (requiere sesión, solo lectura): `PatientRecord` = datos del paciente + sus consultas (las más recientes primero, máx. 200) con estado, anticipo, comprobante (número y si está confirmado), diagnóstico, costo y motivo de cancelación. 404 si el paciente no existe.
- Cada apertura registra `patient_record_opened` (actor dentista) **sin copiar contenido**: ni contacto, ni diagnóstico. No se audita si el paciente no existe o no hay sesión.
- La historia clínica por versiones se suma en T-15 (la pantalla ya tiene el lugar).
- Web: `/panel/pacientes/[id]`, con el enlace «Ver ficha» en la lista de pacientes.

## Historia clínica por versiones (T-15)

- Tablas `clinical_record` (una por paciente) y `clinical_version` (numeradas, inmutables: un disparador rechaza UPDATE/DELETE con 23514). Migración `1765100000000`.
- `GET admin/patients/:id/clinical-history` (vigente + lista sin contenido), `GET .../versions/:n` (una versión), `PUT .../clinical-history` (guarda).
- Guardar compara el contenido normalizado (espacios, saltos de línea) con la versión vigente: sin cambios, o todo vacío, no crea versión (`saved: false`). Bloquea la fila de `clinical_record` (`FOR UPDATE`) para numerar bien aunque haya guardados simultáneos.
- Auditoría sin copiar contenido: `clinical_history_read`, `clinical_version_read`, `clinical_version_created`.

## Ficha y odontograma (T-16)

- `clinical_version.chart` (`jsonb`, migración `1765500000000`): motivo de consulta, respuestas Sí/No (`ANAMNESIS_QUESTIONS`, vacío hasta recibir la lista), antecedentes familiares, signos vitales, estado bucal y `teeth[]` con pieza FDI, código del índice (31), caras V/PL/M/D/O (vacío = pieza completa) y tratamiento. Sin costos.
- El DTO valida la ficha completa con `clinicalChartError` (contratos): pieza FDI, código del índice, caras válidas sin repetir, mismo código no repetido en una pieza, una cara con un solo código, largos máximos y sin claves extra. Mensajes en español (400).
- La comparación «sin cambios» usa `normalizeClinicalContent` (incluye la ficha ordenada); las versiones viejas (`{}`) se leen como ficha vacía.
- La auditoría sigue sin copiar contenido clínico.

## Pacientes desde WhatsApp (V-36, PROPUESTA)

- `findOrCreateForWhatsapp(manager, input)`: nombres, apellidos, celular = número de WhatsApp, `isMinor` y, si es menor, el celular del apoderado. Busca con la regla de `patient-lookup.ts` (todos los nombres + primer apellido) **solo con el número que escribe**, que Meta autentica (como celular propio o del apoderado de la ficha); el celular de apoderado que se escribe no prueba nada (AUD-09). Mismo candado por (apellido, celular) que la web. 1 coincidencia → se usa, salvo que sea otra persona (otro segundo apellido, o uno menor y el otro no) → 409; varias → 409 `RETURNING_AMBIGUOUS`; ninguna → si se confundiría con otro paciente, 409 `NEW_ALREADY_EXISTS`, igual que en la web (AUD-02); si no, se crea con origen `whatsapp`, sin CI, correo ni fecha de nacimiento (la doctora los completa en el panel).
- Origen `whatsapp` en la base desde la migración `1766000000000-AllowWhatsappOrigin`. En el panel se muestra «Por WhatsApp» / «Reserva por WhatsApp».

## Radiografías (V-38, PROPUESTA)

- Tabla `patient_radiograph` (migración `1766400000000-CreatePatientRadiographs`): tipo (`periapical`, `panoramica`, `bitewing`, `oclusal`, `otra`), fecha de la toma, descripción (≤500) y el archivo en `bytea` (decisión de la propietaria: en la base, como las imágenes del portal).
- **Solo PDF** (decisión de la propietaria, 2026-12-29; primero eran PNG o PDF), decidido por los primeros bytes; hasta 10 MB (multer corta con 413; la base lo vuelve a exigir). Nombre del archivo saneado y con la extensión del tipo real.
- Rutas (solo panel, con sesión y `Origin`):
  - `GET /admin/patients/:id/radiographs`: datos, sin el archivo, de la más reciente a la más antigua.
  - `POST /admin/patients/:id/radiographs`: multipart, campo `file` + `kind`, `takenOn`, `description`. Fecha no posterior a hoy (La Paz).
  - `PATCH /admin/patients/:id/radiographs/:radiographId`: tipo, fecha y descripción. **El archivo no se reemplaza.**
  - `GET …/:radiographId/file`: el archivo `inline` (para el visor del panel: CSP `frame-ancestors 'self'` y `X-Frame-Options: SAMEORIGIN`, porque una CSP más estricta deja en blanco el lector de PDF del navegador); con `?download=1`, adjunto con CSP `default-src 'none'`. Siempre `Cache-Control: private, no-store` y `nosniff`.
- **Sin DELETE:** son datos clínicos (AGENTS.md, inmutabilidad clínica). Una radiografía de otro paciente da 404.
- Auditoría: `radiograph_uploaded`, `radiograph_updated` (antes y después) y `radiograph_downloaded`; nunca los bytes. Verla en la ficha no se audita aparte: abrir la ficha ya se audita.
- Web: `RadiographsPanel` en la ficha (`/panel/pacientes/[id]`, sección «Radiografías»): filtro por tipo, visor con fecha y descripción, Descargar, Editar, Comparar (dos lado a lado) y Pantalla completa (`RadiographFullscreen`: uno o dos PDF lado a lado con el lector del navegador para acercar, páginas e imprimir; Escape cierra). En la tarjeta, ícono del PDF con su nombre; en el visor, el PDF en un marco. Los enlaces de arriba de la ficha saltan a cada sección; todo queda montado para no perder lo que se escribe en la historia clínica.
- Pruebas: `radiographs.int-spec.ts`, `radiographs-migration.int-spec.ts`, E2E `radiographs.e2e.ts`. Solo archivos sintéticos: nunca radiografías reales en Git, logs ni pruebas.
