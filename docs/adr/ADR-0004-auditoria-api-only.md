# ADR-0004 · Auditoría API-only (El trigger solo valida)

- **Estado:** aceptado
- **Fecha:** 2026-11-24
- **Decidido por:** Mónica Ortiz

**Contexto:** Tenemos una tabla `ticket_historial` para auditar quién cambió qué y cuándo. Tenemos dos capas que pueden hacer esto: la API (que conoce el `actor` real) y el trigger de la base de datos (que se dispara incluso con `UPDATE` directos). Hacer que el trigger inserte en el historial requeriría pasar variables de sesión (`SET LOCAL app.actor`), lo cual añade acoplamiento y complejidad a la base de datos.
**Decisión:** La API es la única responsable de escribir en `ticket_historial`. El trigger SQL solo valida la transición (lanza excepción si es inválida) y actualiza el campo `actualizado_en`, pero **no** inserta en el historial.
**Alternativas descartadas:**
- *Trigger-audita (pasar `app.actor` por sesión):* Se descartó porque añade fragilidad. Si un desarrollador hace un `UPDATE` manual por `psql` y olvida setear `app.actor`, el historial quedaría con un actor nulo o "sistema", perdiendo la trazabilidad real.
- *Hacer auditoría en la API y también en el trigger:* Se descartó para evitar el doble registro (duplicidad) y porque complica el mantenimiento en dos lenguajes distintos (JS y PL/pgSQL).
**Criterio:** RNF-08 (Recuperación) y RNF-05 (Integridad). El historial es clave para reconstruir el estado tras un desastre. Priorizamos que el registro lo haga el componente que tiene el contexto de negocio (la API).
**Consecuencias aceptadas:** Si alguien hace un `UPDATE` directo a la BD que sea válido (ej. de `Abierto` a `Asignado`), la transición se permitirá, pero **no** quedará registro en `ticket_historial` (solo en los logs de la BD). En producción, el acceso directo a la BD está aislado por la red (RNF-04) y prohibido por las políticas del equipo.
**Reversión:** Si una auditoría de seguridad exige registrar absolutamente todos los cambios incluso los hechos por DBAs, se deberá cambiar a la opción "trigger-audita", reescribir el trigger SQL y actualizar la API para que setee `app.actor`.