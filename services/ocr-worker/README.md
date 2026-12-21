# API OCR para Mini y SA

Worker independiente: `https://ocr-api.erlin.do/v1/employees/ocr`.
Conserva el flujo existente de n8n que devuelve las fichas, sin publicar su clave en el cliente.

## Aprovisionamiento (antes de fusionar Mini)
1. Autenticar Wrangler con una cuenta Cloudflare que administre la zona erlin.do.
2. Preparar un webhook independiente de n8n (`asistencia-empleados-ocr-worker`) con autenticación Header Auth nativa (`X-API-Key`), credencial nueva y sin guardar ejecuciones exitosas, fallidas, manuales ni progreso. No reutilizar ni copiar la clave anterior. Publicar y probar la copia sin desactivar el webhook antiguo hasta completar la migración; comprobar la retención del proveedor.
3. Desde este directorio:
   - `npm ci`
   - `npm test`
   - `npm run dry-run`
   - `npx wrangler secret put OCR_UPSTREAM_KEY` (introducir la nueva clave directamente en la terminal; no en chat, ni en Git)
   - `npm run deploy`
4. Comprobar la zona y dominio personalizado, el bloqueo de llamadas sin token/origen permitido y el flujo completo con Google y una foto de prueba sin información real. Confirmar la rotación del webhook y eliminar la autorización antigua. Configurar orígenes preview exactos y dominios Firebase autorizados sólo si se hará QA desde ellos; no se permite wildcard.
5. Fusionar Mini sólo después de probar; sin secreto o proveedor disponible el OCR retorna error y el registro manual continúa.

## Contrato
POST JSON `{"imageBase64":"..."}` con JPEG comprimido y `Authorization: Bearer <Firebase ID token>`. La respuesta 200 es `{"ok":true,"employees":[{"name":"","number":"","position":"","sueldo":""}]}`.
Sin autenticación, no hay llamada al proveedor. Respuestas 400/401/403/413/429/502/503 con código estable y ningún error upstream ni credencial.

Cuota configurable inicial: 3 lecturas por minuto fijo y 10 por día UTC por UID; 100 globales por día UTC. Cada intento admitido consume cuota aun si el proveedor falla, para evitar abuso. El Durable Object registra sólo hash de UID y contadores del día activo; no imágenes, textos, tokens ni datos de empleados. Fallo de cuota o secreto implica fallo cerrado. La validación criptográfica comprueba firma, expiración, emisor, audiencia y Google; no consulta lista de revocación de Firebase, por lo que un ID token revocado podría seguir siendo válido hasta su expiración. Aplicar también control de uso a nivel del proveedor. No usar observabilidad que almacene payloads.

El Worker no garantiza que el proveedor n8n o sus servicios downstream no retengan información: revisar esa configuración antes de producción. La cuota no sustituye los límites del plan de Cloudflare ni del proveedor. No se ha medido la latencia/CPU real del plan gratuito.
