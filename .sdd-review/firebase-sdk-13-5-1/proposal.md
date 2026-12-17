# Firebase Auth 13.5.1

## Objetivo y alcance
Actualizar juntos los dos archivos oficiales Compat desde npm, sin CDN, bundler, nuevos servicios Firebase, cambios de proyecto ni migración de datos. Conservar `mini-field`, persistencia local, Google y la API de tokens usada por los servicios existentes.

## Especificación y diseño
- Verificar integridad de ambos archivos con SHA-256 y registrar su procedencia; seguir incluyéndolos en el precache y generar una nueva versión de Mini.
- La persistencia se prepara al inicializar; si falla temporalmente, permitir que un intento posterior vuelva a prepararla, sin degradarla a sesión temporal ni abrir OAuth si falla.
- Probar el SDK real en Chromium con respuestas sintéticas aisladas: persistencia al recargar, restauración offline, renovación de ID token, cambio de cuenta y cierre de sesión. Ningún uso de cuentas o backends reales.
- No migrar a modular en este PR: Mini no tiene bundler, y cambiar la API multiplicaría los riesgos. Evaluar tamaño y coste de migración en una tarea separada.

## Validación
- Pruebas focalizadas (integridad, persistencia y reintento, navegador) y suite completa.
- Build, manifiesto, precache e inspección de diff.
- PR en borrador. Pendiente antes de fusionar: Google OAuth real en preview y comprobación de Revisiones/Supabase con cuenta de prueba, sin enviar datos productivos.

## Resultado local
- Rojo: dos regresiones nuevas (archivos no actualizados y persistencia fallida sin posibilidad de reintentar).
- Verde: 22/22 pruebas focalizadas; 1358/1358 pruebas unitarias y de integración (incluyendo compilación del servidor TURN de pruebas como en CI).
- Chromium: 1/1 contrato con SDK real y respuestas simuladas; sesión y foto, recarga, indisponibilidad del servicio de Auth, renovación, cambio de cuenta, cierre y recarga; datos locales de control intactos.
- Build y manifiesto de release 2.24.1 correctos.
- Tamaño sin comprimir de ambos archivos: 172.655 → 191.559 bytes (+18.904 bytes, +10,95 %). No se añade ninguna dependencia de ejecución.
