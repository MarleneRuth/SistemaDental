# Marca del portal configurable desde el panel (V-37, PROPUESTA) — diseño corto

**Pedido de la propietaria (2026-12-21):** que la doctora cambie desde Configuración la foto de
portada (`.cover` del hero), el ícono del sitio, el logo, el eslogan, las redes sociales, el
anticipo y el número de teléfono. El anticipo y el WhatsApp ya eran configurables (T-01, V-32).

## Decisiones de la propietaria

- Las imágenes se guardan **en la base** (no en una carpeta ni como enlace).
- Redes: **Facebook, Instagram y TikTok**. Cada una aparece solo si tiene enlace.

## Enfoques considerados

1. **Base de datos (elegido):** tabla `clinic_image` con los bytes; sin dependencias nuevas, entra
   en los respaldos de la base. Costo: pocas imágenes chicas, con tope de tamaño.
2. Carpeta en el servidor: base más liviana, pero exige volumen y respaldo propio.
3. Enlace pegado: sin subida, pero los enlaces se rompen y Next debe permitir esos dominios.

## Diseño

- **Tabla `clinic_image`** (`kind` PK ∈ `hero|logo|icon`, `mime_type` ∈ PNG/JPEG/WebP, `bytes`
  `bytea`, `sha256`, `size_bytes` con CHECK de tope, `updated_at`, `updated_by`). Fila ausente =
  imagen por defecto del repositorio.
- **`clinic_settings`** suma `slogan` (≤120), `slogan_highlight` (≤60), `facebook_url`,
  `instagram_url`, `tiktok_url` (≤200, `https://` del dominio de cada red; vacío → null).
- **API:** `GET /api/v1/clinic` suma `slogan`, `sloganHighlight`, `socials` e `images` (versión =
  primeros 16 hex del sha256, o null). `GET /api/v1/clinic/images/:kind` público (bytes, `ETag`,
  `nosniff`, caché larga si la URL trae versión). Panel: `PUT` (multipart, campo `file`) y
  `DELETE /api/v1/admin/clinic-settings/images/:kind`. El tipo se decide por los **bytes
  mágicos**, no por lo que diga el navegador. Topes: portada 2 MB, logo 1 MB, ícono 512 KB.
  Auditoría `clinic_image_updated` / `clinic_image_removed` con tipo, tamaño y sha256 (nunca los
  bytes).
- **Web:** el portal usa `/api/v1/clinic/images/<kind>?v=<versión>` (mismo origen por el rewrite
  existente) o la imagen del repositorio si no hay versión. Si la portada es propia, no lleva el
  rótulo «IMAGEN ILUSTRATIVA». El ícono se arma en `generateMetadata` del layout raíz. Eslogan
  como texto plano (React escapa); la parte destacada va en cursiva turquesa como hoy.
- **Panel:** Configuración suma «Marca del portal» (eslogan y redes, en el mismo formulario) e
  «Imágenes del portal» (subir / quitar cada una, con vista previa).

## Queda al constructor

Textos de ayuda, estilos de los íconos de redes, orden de los campos.
