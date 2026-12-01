# ADR-0006 · Motivo obligatorio al escalar

- **Estado:** aceptado
- **Fecha:** 2026-11-24
- **Decidido por:** Mónica Ortiz

**Contexto:** El contrato original (`CONTRATO.md`)  exigía un motivo solo cuando el ticket se marcaba como "Resuelto". Sin embargo, la implementación de la API exigía motivo tanto para "Resuelto" como para "Escalado". Esto creó una discrepancia entre el contrato escrito y el código, la cual debía resolverse antes del Hito 1.
**Decisión:** Se actualizó el contrato para exigir `motivo` obligatorio tanto en `Resuelto` como en `Escalado`. La regla de negocio es: "Toda transición que saca al ticket del flujo normal (resolución o escalamiento) debe dejar registro del porqué".
**Alternativas descartadas:**
- *Quitar la obligación de motivo al escalar en el código (Opción B):* Se descartó porque el worker escala automáticamente y, si no deja motivo, el historial de auditoría (ADR-0004) perdería trazabilidad sobre por qué un ticket se estancó.
- *Obligar motivo solo cuando escala un humano y no cuando escala el worker:* Se descartó porque complica la máquina de estados (tendría que saber *quién* hace la transición) y el contrato debe ser uniforme para todos los actores.
**Criterio:** RNF-05 (Integridad) y RNF-08 (Recuperación). El historial de auditoría es fundamental para entender el ciclo de vida de un ticket.
**Consecuencias aceptadas:** El worker ahora debe pasar un `motivo` (ej. "SLA vencido") cuando llama al endpoint `POST /tickets/:id/escalar`. Si no lo hace, la API responde HTTP 400 (Validación).
**Reversión:** Si se decide que el escalamiento automático no debe requerir motivo (para simplificar el worker), se deberá quitar `Escalado` del set de estados que requieren motivo en el controlador y actualizar este ADR.