/**
 * SoporteYa - Máquina de estados del ticket (Barrera 1, CONTRATO.md §6.2).
 *
 * MÓDULO PURO: sin express, sin pg, sin I/O, sin Date.now().
 * Tabla canónica: CONTRATO.md §7. La migración 001_init.sql siembra los mismos 8 pares.
 * Si este archivo y la migración difieren, gana CONTRATO.md §7 (§6.2).
 */

export const ESTADO_INICIAL = 'Abierto';

export const ESTADOS = Object.freeze([
  'Abierto',
  'Asignado',
  'En proceso',
  'Escalado',
  'Resuelto',
  'Cerrado',
]);

const TRANSICIONES = {
  Abierto: ['Asignado'],
  Asignado: ['En proceso'],
  'En proceso': ['Escalado', 'Resuelto'],
  Escalado: ['En proceso', 'Resuelto'],
  Resuelto: ['Cerrado', 'En proceso'],
  // Regla de oro (§6.1): estado final, sin transiciones de salida.
  Cerrado: [],
};

/** Mapa { origen: [destinos...] }, congelado en ambos niveles. */
export const TRANSICIONES_VALIDAS = Object.freeze(
  Object.fromEntries(
    Object.entries(TRANSICIONES).map(([origen, destinos]) => [
      origen,
      Object.freeze([...destinos]),
    ]),
  ),
);

export class TransicionInvalidaError extends Error {
  constructor(from, to) {
    super(`Transición inválida: ${from} -> ${to}`);
    this.name = 'TransicionInvalidaError';
    this.code = 'TRANSICION_INVALIDA';
    this.from = from;
    this.to = to;
  }
}

/** Nunca lanza: devuelve true solo si el par está en la tabla canónica. */
export function puedeTransicionar(origen, destino) {
  return Boolean(TRANSICIONES_VALIDAS[origen]?.includes(destino));
}

/** No devuelve nada si es válida; lanza TransicionInvalidaError si no. */
export function validarTransicion(origen, destino) {
  if (!puedeTransicionar(origen, destino)) {
    throw new TransicionInvalidaError(origen, destino);
  }
}
