# ADR-0003: Forma propia del 409 de transición inválida

- **Estado:** Aceptado
- **Fecha:** 2026-11-28
- **Decidido por:** Integrante A
- **Relacionado:** AGENTS.md §6.2, §8

## Contexto

AGENTS.md §8 define errores uniformes `{ error, message, details }`. Sin embargo, §6.2 muestra literalmente el cuerpo del 409 de transición como `{ "error": "TRANSICION_INVALIDA", "from": "Resuelto", "to": "Abierto" }`. Además, el orden de validación importa: si se valida el `motivo` antes que la transición, `Abierto → Resuelto` con motivo vacío responde 400 en lugar de 409.

## Decisión

1. El 409 de transición usa **exactamente** tres claves: `error`, `from`, `to`. No incluye `message` ni `details`. Es la única excepción a la forma uniforme.
2. En `PATCH /tickets/:id/estado` el orden es: leer ticket (404) → `validarTransicion` (409) → motivo obligatorio (400) → `UPDATE`/auditoría (200). La transición **siempre gana** a las reglas de negocio del destino.
3. Barrera 1 y Barrera 2 convergen en el mismo middleware: `TransicionInvalidaError` y SQLSTATE `P0001`/`23514` con texto `Transición inválida: X -> Y` producen el mismo cuerpo 409.

## Consecuencias

- `Abierto → Resuelto` con o sin motivo → **409**.
- `En proceso → Resuelto` sin motivo → **400 `VALIDACION_INVALIDA`**.
- Los clientes pueden confiar en `from`/`to` sin parsear mensajes en español.
- Cualquier nuevo error de transición debe respetar esta forma; agregar `message` rompe el contrato documentado.
