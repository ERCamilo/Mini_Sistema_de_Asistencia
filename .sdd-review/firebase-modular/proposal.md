# Firebase modular 13.5.1
- Depende del PR #64: no fusionar hasta que la actualización Compat esté aprobada.
- Empaquetar sólo App + Auth modular, con funciones explícitas, en un único script local generado y minificado. Ningún bundler global, CDN ni dependencia de runtime; herramienta aislada, lock y fuente reproducible.
- Compartir la instancia nombrada mini-field con invitaciones, Revisiones/Supabase, TURN y respaldos; no inicializar nuevas cuentas, no cambiar API key, dominio ni mecanismos de token.
- Mantener persistencia durable IndexedDB preferente, localStorage como respaldo, permitir reintento de errores sin iniciar una sesión temporal. Preservar claves Firebase y registros Mini.
- Comparar bytes crudos/gzip/Brotli y probar migración de sesión desde Compat real, recarga sin red de Auth, foto, token, cambio de cuenta, cierre y actualización PWA. OAuth vivo queda pendiente, sin usar cuentas reales.

## Medición
| Formato | Compat 13.5.1 (2 archivos) | Modular (1 archivo) | Cambio |
|---|---:|---:|---:|
| Bytes sin comprimir | 191559 | 225720 | +17,8 % |
| gzip | 55150 | 42260 | -23,4 % |
| Brotli | 47260 | 35132 | -25,7 % |

Valores de Node zlib (valores de referencia, no medición de Cloudflare ni de tiempo de inicio). El tamaño en caché sin comprimir aumenta, aunque el peso comprimido y la cantidad de archivos disminuyen. El módulo generado es reproducible desde el lock aislado. Firebase App 0.16.8 conserva su constante upstream SDK_VERSION 13.5.0; la distribución instalada es 13.5.1.

## Resultados
- 4 fallos TDD iniciales; 1359/1359 pruebas generales aprobadas.
- Chromium: migración de sesión Compat 12.19.0 a modular con IndexedDB y localStorage sin IndexedDB, incluyendo bloqueo de almacenamiento, recarga, foto, token, cambio de cuenta, logout y datos locales. También se comprobó la restauración desde Compat 13.5.1.
- 18/18 escenarios focalizados Chromium (cuenta, Google popup simulado, cabecera V7, Supabase y conexión).
- TypeScript estricto, build, release manifest, regeneración byte a byte y diff correctos. Laboratorios cruzados SA/Mini adaptados, no ejecutados contra servicios reales.
- Pendiente OAuth real, integración real y CI. PR dependiente del #64.
