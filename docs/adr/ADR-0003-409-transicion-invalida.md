# ADR-0003 · Forma propia del 409 de transición inválida

- **Estado:** aceptado
- **Fecha:** 2026-11-24
- **Decidido por:** Mónica Ortiz

**Contexto:** El contrato del proyecto (`CONTRATO.md`) define un formato uniforme de errores (`{ error, message, details }`). Sin embargo, cuando el frontend intenta una transición inválida (ej. un botón mal programado que intenta abrir un ticket cerrado), el cliente necesita saber exactamente *qué* transición falló para mostrar un mensaje útil o corregir la UI, sin tener que parsear un string.
**Decisión:** El error HTTP 409 (Conflict) por transición inválida usará un cuerpo exacto y específico: `{ "error": "TRANSICION_INVALIDA", "from": "<origen>", "to": "<destino>" }`. Esta es la única excepción al formato uniforme de errores del contrato.
**Alternativas descartadas:**
- *Usar el formato uniforme (`message` con string concatenado):* Se descartó porque obliga al frontend a usar expresiones regulares para extraer el origen y destino del string, lo cual es frágil y propenso a errores si cambia el idioma o el texto.
- *Responder 400 Bad Request en lugar de 409:* Se descartó porque la semántica HTTP indica que 400 es para sintaxis inválida de la petición. El 409 (Conflict) es el estándar para indicar que la petición choca con el estado actual del recurso.
**Criterio:** RNF-01 (Rendimiento) y RNF-04 (Seguridad). La validación en el dominio (Barrera 1) es rápida y no toca la BD, reduciendo la latencia. La estructura clara ayuda al frontend a fallar de forma segura.
**Consecuencias aceptadas:** El middleware de errores de la API tiene una excepción explícita para este caso. Los errores 400 (como falta de "motivo") sí usan el formato uniforme.
**Reversión:** Si el equipo decide estandarizar todos los errores en un formato JSON API (ej. `{"errors": [{"status": "409", "source": {...}}]}`), este ADR se reemplazaría y se tendría que actualizar el frontend.