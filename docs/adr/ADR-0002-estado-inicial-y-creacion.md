# ADR-0002: Estado inicial y creación de tickets

- **Estado:** Aceptado
- **Fecha:** 2026-11-28
- **Decidido por:** Integrante A
- **Relacionado:** AGENTS.md §6.2, §7, §8

## Contexto

La máquina de estados de AGENTS.md §7 define transiciones como pares `(origen, destino)`. La creación de un ticket no tiene estado de origen: no existe un `null → Abierto` en la tabla canónica. `POST /tickets` aparece en §8 como "crea ticket en `Abierto` (validado por la máquina)", lo que podría interpretarse como una transición más.

## Decisión

**La creación no es una transición.** `POST /tickets` ignora cualquier `estado` enviado en el body y escribe siempre el estado canónico `Abierto`, exportado por el dominio como `ESTADO_INICIAL`. El trigger `BEFORE INSERT` de `002_trigger_transiciones.sql` exige `NEW.estado = 'Abierto'` y lanza `P0001` con `Estado inicial inválido` si no es así. No se añade ningún par a `ticket_transiciones`.

## Consecuencias

- `TRANSICIONES_VALIDAS` sigue teniendo exactamente 8 pares; las pruebas 6×6 siguen siendo 8 válidas / 28 inválidas.
- Un `POST` con `estado: "Cerrado"` responde `201` con `estado: "Abierto"` (comportamiento cubierto por test).
- La regla de oro se refuerza desde el primer insert: nunca se puede crear un ticket cerrado.
- Si en el futuro se quiere un borrador (`Borrador → Abierto`), hay que cambiar §7 y §6.2 en AGENTS.md primero, y añadir un ADR nuevo.
