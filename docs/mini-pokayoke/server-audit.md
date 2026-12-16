# B00 — Auditoría estática del servidor
2026-12-16. Edge mini-api v3 y acceso-api v5 activas; código y definiciones RPC inspeccionados en solo lectura. No se ejecutaron RPC de negocio.

## Confirmado
- Firebase accounts:lookup verifica identidad; UID derivado del token. Acceso exige correo Google verificado. Solicitud UUID v4, enviar=false previsualiza; estados sin_solicitud, pendiente, aprobada, rechazada, revocada. Revocación desactiva operador.
- mini_me devuelve obras activas autorizadas. mini_get_roster exige operador y devuelve unchanged=true sin employees si known_version coincide; versión hash de marcas temporales, permiso salarial y obra. No tratar unchanged como plantilla vacía.
- mini_submit_attendance exige operador y período abierto, envelope v1 y 1–2000 filas. Inserta cabecera y filas en misma transacción. Recibo submissionId, saProjectId, workDate, rowCount, estado, recibidaEn, deduplicated. Cero horas admitidas en filas; cliente prepareBatch filtra días sin presentes. Validar semántica con SA antes de cambiar.
- mini_list_submissions devuelve array con recibos, estado, rawPayload y filas; operador ve sus propios envíos, revisor autorizado ve obra. Usar rango acotado.

## Riesgos / gates
- S01 alta: deduplicación compara obra y hash pero no firebase_uid; además Edge acepta body_hash suministrado por cliente. Proponer hash calculado servidor y vincular UID; prueba aislada de dos operadores, UUID igual, payload distinto. No explotar producción.
- S02 alta: mini_submit_attendance no compara rosterVersion con versión vigente aunque API reconoce ROSTER_ANTIGUO. No prometer rechazo servidor; definir política con SA, probar cambio entre revisión y envío.
- S03 alta: período cerrado se comprueba antes de deduplicar. Si respuesta se pierde y período cierra, consultar historial antes de reintentar; no declarar pérdida ni crear otro UUID.
- S04 media: historial sin límite explícito, incluye rawPayload; acotar fechas y evitar polling agresivo. Verificar permisos SQL/RLS y límites de volumen.
- S05 alta: verificar alcance de scope.ownerUid, identificadores de empleados y restricciones de filas en entorno aislado; no inferir validación completa por autorización de obra.
- S06: mapear 401 NO_AUTORIZADO distinto de 403, CODIGO_INVALIDO 403, 409 PERIODO_CERRADO/SUBMISSION_CONFLICT, 429 y 503; no reintentar indiscriminadamente.

B01/B02 visual pueden prepararse sin cambiar servidor; B03–B06 deben respetar gates relevantes. B00 requiere revisión independiente y verificación binaria V7. No cambios de producción.