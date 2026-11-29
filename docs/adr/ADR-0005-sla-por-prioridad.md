# ADR-0005: SLA por prioridad

- **Estado:** Aceptado (supuesto pendiente de confirmación con B)
- **Fecha:** 2026-11-28
- **Decidido por:** Integrante A
- **Relacionado:** AGENTS.md §1, §3, §8; `SLA_HORAS_POR_PRIORIDAD` en `src/api/tickets-controller.js`

## Contexto

`POST /tickets` dejaba `sla_vence_en` siempre `null`, por lo que el worker de escalamiento (Integrante B) no tenía fecha contra la que medir el vencimiento. El contrato no fija valores numéricos de SLA por prioridad.

## Decisión

Se adopta como **supuesto explícito** el siguiente mapa, calculado en el `INSERT` con `now() + make_interval(hours => $n::int)`:

| Prioridad | Horas hasta vencimiento |
|---|---|
| `critica` | 2 |
| `alta` | 8 |
| `media` | 24 |
| `baja` | 72 |

`POST /tickets` devuelve `sla_vence_en` en la respuesta para que el cliente pueda mostrarlo.

## Consecuencias

- B **necesita** este campo: su worker debe consumir `sla_vence_en` para disparar `ticket.sla.alerta` y `ticket.escalado`. Ya no debe calcularlo por su cuenta.
- Los valores son un supuesto de A, no una decisión de negocio validada. Si el negocio define otros tiempos, se cambia `SLA_HORAS_POR_PRIORIDAD` y **se revisa este ADR**; no se hardcodea en el worker.
- El cálculo ocurre en PostgreSQL (`now()`), no en JS, para que las 2 réplicas de la API compartan la misma referencia de reloj.
