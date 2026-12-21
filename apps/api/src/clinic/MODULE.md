# Módulo `clinic` — configuración de la clínica (T-01)

**Requisitos:** RF-07 y RF-15 (precio, anticipo único, QR de pago, WhatsApp). Decisión V-06.
**Tabla:** `clinic_settings` (migración `CreateClinicSettings1764500000000`), **una sola fila** garantizada por la base.

## Endpoints

| Método y ruta                         | Acceso   | Respuesta                                                                                                     |
| ------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------- |
| `GET /api/v1/clinic`                  | Público  | `PublicClinicInfo`: precio, anticipo, WhatsApp, dirección, eslogan, redes y versiones de imágenes. **Sin el QR** |
| `GET /api/v1/admin/clinic-settings`   | Dentista | `ClinicSettings` completo, con la referencia del QR                                                           |
| `PATCH /api/v1/admin/clinic-settings` | Dentista | `ClinicSettings`; acepta `consultationPriceCents`, `depositCents`, `paymentQrRef`, `whatsappPhone`, `address` |

No hay POST ni DELETE: la fila la crea la migración.

## Reglas

- Importes en **centavos enteros** (30 Bs = 3000). El anticipo va entre 1000 y 3000 (10 a 30 Bs, V-32 PROPUESTA) y no puede ser mayor que el precio → 400.
- Fila inicial: precio 30 Bs y anticipo **10 Bs** (el mínimo permitido). El dentista lo ajusta.
- `paymentQrRef` es una referencia (enlace o nombre de archivo): **la imagen del QR no se guarda en Git ni en la base**.
- `whatsappPhone`: solo dígitos, `+` opcional al inicio, 7 a 15 dígitos. Texto vacío → `null`.
- Se valida el resultado final de un PATCH (lo guardado + lo enviado). Si nada cambia, no hay auditoría.
- Auditoría: `clinic_settings_updated` (antes y después), en la misma transacción.

## Pruebas

- Integración: `apps/api/test/integration/clinic.int-spec.ts`.
- E2E: `apps/web/e2e/clinic-settings.e2e.ts`.

## Uso por el asistente con IA (V-34, PROPUESTA)

- `ClinicModule` exporta `ClinicService`; con `ASSISTANT_ENABLED=true` el módulo `assistant` lee de aquí la dirección, el precio, el anticipo y el WhatsApp (herramienta `datos_consultorio`, solo lectura) y arma con ellos el chat por reglas del servidor. Ver `apps/api/src/assistant/MODULE.md`.

## Marca del portal (V-37, PROPUESTA)

- Columnas nuevas en `clinic_settings`: `slogan`, `slogan_highlight`, `facebook_url`, `instagram_url`, `tiktok_url` (PATCH: `slogan`, `sloganHighlight`, `facebookUrl`, `instagramUrl`, `tiktokUrl`; vacío → null). Redes: `https://` del dominio de cada red (`isValidSocialUrl` en contracts).
- Imágenes en `clinic_image` (`ClinicImagesService`): `hero`, `logo`, `icon`. PNG/JPEG/WebP decidido por los bytes; topes 2 MB / 1 MB / 512 KB (multer corta en 2 MB con 413).
  - `GET /api/v1/clinic/images/:kind` (público): bytes, `ETag`, `nosniff`, caché de un año si `?v=` coincide con la versión; 404 sin imagen propia.
  - `PUT /api/v1/admin/clinic-settings/images/:kind` (multipart, campo `file`) y `DELETE` (vuelve a la del sitio). Ambos devuelven `ClinicSettings`.
  - Auditoría `clinic_image_updated` / `clinic_image_removed` con tipo, tamaño y sha256.
- Web: cabecera y pie leen el logo y las redes (`getPublicClinic`, una llamada por visita); la portada, el eslogan y la foto; el layout raíz, el ícono. Configuración: «Portada del portal», «Redes sociales» e «Imágenes del portal».
- Pruebas: `clinic-branding.int-spec.ts`, `portal-branding-migration.int-spec.ts`, `clinic-settings.test.ts` (contracts).
