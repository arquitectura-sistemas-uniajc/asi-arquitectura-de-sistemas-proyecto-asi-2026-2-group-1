# ADR-0006: Motivo obligatorio al escalar

- **Estado:** Aceptado
- **Fecha:** 2026-11-28
- **Decidido por:** Integrante A (Opción A confirmada por el equipo)
- **Relacionado:** AGENTS.md §7, ADR-0003

## Contexto

`AGENTS.md §7` exigía `motivo` solo para `Resuelto`, pero la API ya lo exigía también para `Escalado` desde el PASO 3 (`ESTADOS_CON_MOTIVO_OBLIGATORIO = { 'Resuelto', 'Escalado' }`). Había dos fuentes de verdad en conflicto: el contrato escrito y el código testeado.

## Decisión

Toda transición que saca al ticket del flujo normal exige `motivo`:

- `En proceso → Resuelto`
- `En proceso → Escalado`
- `Escalado → Resuelto`

Se actualizó `AGENTS.md §7` (una sola línea, fila `En proceso → Escalado`) para reflejarlo. El código no cambió.

## Consecuencias

- El worker de B escribirá `motivo = 'SLA vencido'` (o similar) al escalar automáticamente a través de `POST /tickets/:id/escalar` o del `UPDATE` equivalente.
- La API responde **400 `VALIDACION_INVALIDA`** si falta el motivo en una transición que lo requiere. Esto es distinto del **409** de transición inválida (ADR-0003), cuyo cuerpo es exactamente `{ error, from, to }`.
- El orden de validación queda: **(1)** ¿transición válida? → 409; **(2)** ¿motivo presente si aplica? → 400. Este orden está implementado y testeado en `src/api/tickets-api.test.js` y `src/api/tickets.integration.test.js`.
- La reapertura `Resuelto → En proceso` sigue sin exigir motivo: no saca al ticket del flujo, lo devuelve a él.
