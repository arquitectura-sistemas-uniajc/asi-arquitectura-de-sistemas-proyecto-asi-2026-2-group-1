# ADR-0002 · Estado inicial y creación de tickets

- **Estado:** aceptado
- **Fecha:** 2026-11-24
- **Decidido por:** Mónica Ortiz

**Contexto:** El sistema debe garantizar que un ticket nunca nazca en un estado inválido (ej. "Cerrado"). Sin embargo, la máquina de estados definida en el ADR-0001 (y en el §6.1 del contrato) solo modela transiciones entre estados existentes (`A -> B`), no la creación (`null -> A`). Si la API permitía enviar el estado inicial en el `POST`, un error de la interfaz podría crear tickets cerrados.
**Decisión:** La creación de un ticket no se modela como una transición. La API ignora cualquier `estado` enviado en el body del `POST /tickets`. El ticket nace siempre en `Abierto`.
**Alternativas descartadas:**
- *Agregar un estado "Nuevo" a la máquina:* Se descartó porque añade un estado extra innecesario al flujo de negocio y obliga a hacer una transición artificial `Nuevo -> Abierto` en todos los casos.
- *Validar el estado inicial solo en la API:* Se descartó porque no cumple con el principio de "doble barrera" del proyecto; un script o acceso directo a la BD podría insertar un estado inválido.
**Criterio:** RNF-05 (Integridad) y RNF-04 (Seguridad). La base de datos no debe permitir datos inconsistentes.
**Consecuencias aceptadas:** El trigger `BEFORE INSERT` en la base de datos rechaza cualquier `INSERT` que no sea con `estado = 'Abierto'`. Si en el futuro se requiere que un ticket nazca en otro estado, habrá que modificar el trigger y este ADR.
**Reversión:** Si el negocio requiere crear tickets en estado "Asignado" directamente (ej. vía integración automática de WhatsApp), se deberá crear una transición explícita `null -> Asignado` en el trigger SQL y en la máquina de estados.