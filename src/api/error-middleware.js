import { TransicionInvalidaError } from '../domain/ticket-state-machine.js';

/**
 * Traduce la Barrera 1 (error de dominio) y la Barrera 2 (error SQL) al mismo
 * contrato HTTP 409: { error: 'TRANSICION_INVALIDA', from, to } (CONTRATO.md §6.2).
 * Los demás errores usan la forma uniforme de §8.
 */
export function apiErrorMiddleware(err, _req, res, _next) {
  if (err instanceof TransicionInvalidaError || err?.code === 'TRANSICION_INVALIDA') {
    return res.status(409).json({
      error: 'TRANSICION_INVALIDA',
      from: err.from ?? null,
      to: err.to ?? null,
    });
  }

  // Barrera 2: P0001 es el SQLSTATE elegido en 002_trigger_transiciones.sql.
  // Se acepta 23514 como salvaguarda si el trigger se redefine con check_violation.
  if (err?.code === 'P0001' || err?.code === '23514') {
    const mensaje = err.message ?? '';
    const partido = /Transición inválida: (.+) -> (.+)$/.exec(mensaje);
    if (partido) {
      return res.status(409).json({
        error: 'TRANSICION_INVALIDA',
        from: partido[1],
        to: partido[2],
      });
    }
    if (mensaje.startsWith('Estado inicial inválido')) {
      return res.status(400).json({
        error: 'VALIDACION_INVALIDA',
        message: mensaje,
        details: {},
      });
    }
    if (err.code === '23514') {
      return res.status(400).json({
        error: 'VALIDACION_INVALIDA',
        message: mensaje,
        details: {},
      });
    }
  }

  if (err?.code === '22P02') {
    return res.status(400).json({
      error: 'VALIDACION_INVALIDA',
      message: 'UUID inválido',
      details: {},
    });
  }

  console.error('[soporteYa-api] error no manejado:', err);
  return res.status(500).json({
    error: 'ERROR_INTERNO',
    message: 'Error interno',
    details: {},
  });
}
