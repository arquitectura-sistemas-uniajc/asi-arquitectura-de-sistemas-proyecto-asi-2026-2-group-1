# ADR-0005 · SLA por prioridad calculado en la creación

- **Estado:** aceptado
- **Fecha:** 2026-11-24
- **Decidido por:** Mónica Ortiz

**Contexto:** El worker de escalamiento (Integrante B) necesita saber cuándo un ticket ha vencido su tiempo de atención para escalarlo. Si el worker calcula este tiempo en cada iteración, consumiría CPU innecesariamente y podría haber discrepancias si el algoritmo cambia. El negocio define SLAs diferentes según la prioridad (crítica, alta, media, baja).
**Decisión:** La API calcula el campo `sla_vence_en` en el momento de la creación del ticket (`POST /tickets`) usando la fórmula `now() + (horas según prioridad)`. El worker solo consulta este campo en la BD y lo compara con `now()`.
**Alternativas descartadas:**
- *Calcular el SLA en el worker (B):* Se descartó porque el worker tendría que conocer la lógica de negocio del SLA y repetir el cálculo en cada iteración, acoplando su funcionamiento al de la API.
- *Calcular el SLA "on the fly" en la consulta SQL del worker:* Se descartó porque si la regla de negocio del SLA cambia (ej. de 2h a 3h), los tickets antiguos cambiarían su fecha de vencimiento, lo cual es incorrecto. El SLA debe ser inmutable al momento de crear el ticket.
**Criterio:** RNF-03 (Concurrencia) y RNF-06 (Observabilidad). Un cálculo único en la creación ahorra procesamiento al worker y garantiza consistencia.
**Consecuencias aceptadas:** El campo `sla_vence_en` queda grabado en la BD y no se recalcula. Si la regla del SLA cambia, los tickets nuevos usarán la nueva regla, pero los antiguos conservarán la fecha original.
**Reversión:** Si el negocio decide que el SLA se debe pausar cuando el ticket está en estado "En espera de usuario" (lo cual requiere una lógica compleja de tiempo transcurrido vs. tiempo hábil), se deberá cambiar a un modelo de "cronómetro" en el worker y descartar el cálculo estático de la API.