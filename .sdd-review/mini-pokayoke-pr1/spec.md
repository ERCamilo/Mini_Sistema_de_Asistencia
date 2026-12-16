# Mini Poka-yoke PR1: cabecera, barra guía y Conexiones unificadas

## Propuesta
Implementar el primer paso del roadmap de la guía Poka-yoke sin romper los flujos existentes:
- Cabecera con 3 accesos permanentes: Conexiones de la obra, Avisos con contador y Cuenta.
- Barra guía (`#mini-guidance`) debajo de la cabecera con estado de la obra, selector rápido si hay más de una obra autorizada y chips de acción que abren el flujo correspondiente sin ejecutar envíos automáticos.
- Conexiones con lenguaje de obra: tarjeta de obra por internet (Supabase) y tarjeta de otro teléfono (conexión directa), manteniendo los flujos nativos actuales.

## Requisitos
- R1: `src/mini-worksite-header.ts` (UMD `MiniWorksiteHeader`) con `describeWorksiteHeader` puro, `collectWorksiteHeaderInput` y `mount`.
- R2: Estados de barra guía: sin conexión, en este teléfono, sin obra asignada, en línea, pendientes por revisar. `aria-live="polite"` en el estado.
- R3: Multi-obra: si `#supabase-mini-project` tiene más de una opción, la barra muestra un `<select>` que cambia la obra seleccionada del panel de obra.
- R4: Avisos: botón con contador (`#worksite-notices-count`) y `<dialog>` (`#worksite-notices-dialog`) que lista personal recibido, cambios de asistencia y envíos locales pendientes.
- R5: Sin `style="..."` generado por JS; usar clases y CSS con tokens de los 5 temas; controles táctiles ≥ 44 px; `prefers-reduced-motion: reduce`.
- R6: Vocabulario visible de obra en panel de obra (`#supabase-mini-panel`), `src/supabase-mini.ts`, `src/connection-menu.ts` y `src/connection-presentation.ts`: sin `Supabase`, `Revisiones`, `SA`, `P2P`, `roster` en lo visible.
- R7: Conexiones (Mini): tarjeta de obra por internet con obras autorizadas y QR con fallback si no hay `BarcodeDetector`; tarjeta de otro teléfono (conexión directa).
- R8: Registrar `mini-worksite-header.js` en `index.html`, `sw.js` y actualizar versión/changelog.

## Diseño
- Los chips y avisos se derivan de estado observable del DOM: `#firebase-link-status` (cuenta), `#supabase-mini-project` (obras autorizadas), `#cloud-field-updates` (eventos y pendientes locales) y `window.MiniP2PActivityUi.stagedList()` (personal recibido).
- `mount` refresca ante eventos `online`, `offline`, `connection-updates`, `connection-data-applied`, `p2p-staged-roster-change`, `change` del selector de obra y mutaciones de atributos del panel.
- Los chips abren `openP2PTransferModal()` y enfocan el control correspondiente (`#supabase-mini-date`, `#supabase-mini-roster`, `#supabase-mini-login`/`#supabase-mini-invite-input`); nunca envían ni reciben solos.

## Tareas
1. Crear `src/mini-worksite-header.ts` y tests en `tests/mini-worksite-header.test.js`.
2. Editar `index.html`: cabecera de 3 iconos, barra guía, `<dialog>` de avisos, CSS y montaje; dejar de ocultar `#btn-attendance-link` fuera de asistencia.
3. Actualizar `sw.js`, `p2p-roster-ui.js` (subtítulo y etiquetas de cabecera) y tests de wiring.
4. Aplicar vocabulario en `#supabase-mini-panel`, `src/supabase-mini.ts`, `src/connection-menu.ts` y `src/connection-presentation.ts` con tests.
5. Subir versión a `2.21.0` en `src/app-version.ts`, ejecutar `npm run build` y correr los tests afectados.
