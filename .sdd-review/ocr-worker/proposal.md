# OCR protegido detrás de Cloudflare Worker
- El proveedor existente es n8n, que devuelve empleados estructurados. Mantenerlo sin cambiar su contrato; el Worker es la única puerta de entrada desde Mini.
- Quitar la clave del HTML y nunca incluirla en Git, en compilación, logs ni navegador. Rotar la clave del webhook n8n y guardar la nueva como secreto OCR_UPSTREAM_KEY en Cloudflare.
- El Worker valida Firebase ID token de proyecto fijo (firma RS256, emisor, audiencia, expiración, iat, auth_time, UID y proveedor Google); acepta CORS de orígenes exactos, JPEG base64 limitado, y consulta una cuota atómica global y por usuario mediante Durable Object. No almacena imágenes ni resultados.
- Mini pide iniciar sesión sólo al usar OCR; si no hay configuración/conexión la entrada manual permanece disponible. Conserva el borrador si hay error y previene resultados de otra cuenta.
- Desplegar en ocr-api.erlin.do tras configurar secreto nuevo y verificar webhook; no desplegar ni fusionar hasta probar el Worker real. No cambiar n8n en esta entrega sin acceso explícito y rotación.

## Resultado
- TDD cliente: 5 fallos iniciales, 5 corregidos.
- Suite Mini: 1364/1364. Worker: 9/9 (firmas reales RSA sintéticas, límites, origen, formato, cuota, fallo cerrado). Chromium: 1/1 OCR integrado con el SDK/límites simulados, conserva borrador manual y filas OCR tras error 429.
- TypeScript estricto, build, manifiesto y empaquetado Wrangler dry-run correctos, sin publicar credencial.
- Pendiente: autenticación Cloudflare, secret nuevo en n8n y Worker, validación de OCR real, revisión de retención de datos en n8n, verificación de CPU/latencia en el plan.
