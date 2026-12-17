# MVP — Intercambio de información
Decisión del usuario 2026-12-16: priorizar dos puntos UI, sin rediseño general.
1. Conexiones: simplificar exclusivamente recibir personal de obra y enviar asistencia. Mantener cuenta, permisos, P2P y resto intactos.
2. Header: icono nube abre modal con dos acciones: Subir asistencia y Descargar personal (roster). Ambas entradas invocan los mismos flujos existentes; no duplicar lógica.
## Criterios
- Mostrar obra destino; si falta vínculo, explicar y dirigir a conexiones. No enviar automáticamente al pulsar nube.
- Reutilizar selector de fechas y revisión de roster existentes; conservar confirmaciones, errores y datos locales. Mostrar progreso, éxito solo con recibo válido, fallo con acción adecuada; no confundir recibido con aprobado.
- Mantener cinco temas, 44px, teclado, foco, cierre modal y movimiento reducido. Reutilizar MiniNotice.
- Pruebas: equivalencia de entradas, sin vínculo, offline, error, cancelación, éxito, doble clic, cambio obra/cuenta, regresión P2P y Comida. No modificar servidor para este MVP visual; riesgos server-audit.md siguen abiertos y no se declaran resueltos. No ampliar alcance a cola durable, conciliador nuevo o rediseño de conexiones.
- Implementado en 2.21.0 para revisión en el borrador #60. Las pruebas de navegador usan datos simulados. La nube requiere la configuración de Firebase existente en el dominio. Priorizar sobre B01 general; B02/B03/B04/B06 aportan solo lo necesario.
