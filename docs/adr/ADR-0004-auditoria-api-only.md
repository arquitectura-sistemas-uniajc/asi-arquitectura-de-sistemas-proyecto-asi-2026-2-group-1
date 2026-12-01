# ADR-0004: Auditoría API-only (el trigger valida, no audita)

- **Estado:** Aceptado
- **Fecha:** 2026-11-28
- **Decidido por:** Integrante A
- **Relacionado:** AGENTS.md §6.2, §8

## Contexto

La doble barrera garantiza que ninguna transición inválida persista, incluso con `UPDATE` directo en `psql`. Surge la pregunta de si el trigger de validación debe además insertar la fila en `ticket_historial`. Hacerlo mezclaría dos responsabilidades y duplicaría la escritura cuando la API ya audita.

## Decisión

**El trigger solo valida. La API escribe `ticket_historial`.**

- `fn_validar_transicion()` comprueba el par contra `ticket_transiciones`, actualiza `actualizado_en` y hace `RAISE EXCEPTION` si corresponde. No inserta en historial.
- Los controladores de `/src/api/` insertan la fila de historial en la **misma transacción** que el `UPDATE`, con `actor = req.user?.id ?? 'desconocido'` y `motivo` del body.
- Antes del `UPDATE` se ejecuta `SELECT set_config('app.actor', $1, true), set_config('app.motivo', $2, true)` para exponer el contexto en la sesión SQL (equivalente a `SET LOCAL ...`, que no acepta parámetros `$1`).

## Consecuencias

- Un `UPDATE` SQL directo **válido** cambia el estado y `actualizado_en`, pero **no genera historial**. Es una consecuencia aceptada y documentada.
- Un `UPDATE` SQL directo **inválido** sigue siendo rechazado por la Barrera 2.
- La trazabilidad completa depende de que las mutaciones pasen por la API. Si en el futuro se necesita auditoría de SQL directo, se añadirá un trigger de auditoría separado y se revisará este ADR.
- El actor ya no es `"sistema"`: con el stub de desarrollo es `"dev"`; con JWT real de C será el `id` del usuario.
