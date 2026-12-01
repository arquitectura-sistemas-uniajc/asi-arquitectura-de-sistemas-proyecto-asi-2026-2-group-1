import { describe, it, expect } from 'vitest';
import {
  ESTADO_INICIAL,
  ESTADOS,
  TRANSICIONES_VALIDAS,
  puedeTransicionar,
  validarTransicion,
  TransicionInvalidaError,
} from './ticket-state-machine.js';

/** Los 8 pares canónicos de CONTRATO.md §7, escritos aquí de forma independiente. */
const PARES_VALIDOS = [
  ['Abierto', 'Asignado'],
  ['Asignado', 'En proceso'],
  ['En proceso', 'Escalado'],
  ['En proceso', 'Resuelto'],
  ['Escalado', 'En proceso'],
  ['Escalado', 'Resuelto'],
  ['Resuelto', 'Cerrado'],
  ['Resuelto', 'En proceso'],
];

describe('máquina de estados (CONTRATO.md §7)', () => {
  it('tiene exactamente los 6 estados canónicos y el inicial es Abierto', () => {
    expect(ESTADOS).toEqual([
      'Abierto',
      'Asignado',
      'En proceso',
      'Escalado',
      'Resuelto',
      'Cerrado',
    ]);
    expect(ESTADO_INICIAL).toBe('Abierto');
  });

  it('las 36 combinaciones 6x6 dan exactamente 8 válidas y 28 inválidas', () => {
    const encontradas = [];

    for (const origen of ESTADOS) {
      for (const destino of ESTADOS) {
        const esperadaValida = PARES_VALIDOS.some(
          ([o, d]) => o === origen && d === destino,
        );

        // puedeTransicionar NUNCA lanza.
        expect(() => puedeTransicionar(origen, destino)).not.toThrow();
        expect(puedeTransicionar(origen, destino)).toBe(esperadaValida);

        if (esperadaValida) {
          expect(validarTransicion(origen, destino)).toBeUndefined();
          encontradas.push([origen, destino]);
        } else {
          expect(() => validarTransicion(origen, destino)).toThrow(
            TransicionInvalidaError,
          );
        }
      }
    }

    const clave = (par) => par.join(' -> ');
    expect(encontradas.map(clave).sort()).toEqual(PARES_VALIDOS.map(clave).sort());
    expect(encontradas).toHaveLength(8);
    expect(ESTADOS.length ** 2 - encontradas.length).toBe(28);
  });

  it('TRANSICIONES_VALIDAS coincide con los 8 pares y Cerrado está vacío', () => {
    expect(Object.keys(TRANSICIONES_VALIDAS)).toEqual(ESTADOS);
    expect(TRANSICIONES_VALIDAS.Cerrado).toEqual([]);
    for (const origen of ESTADOS) {
      expect(TRANSICIONES_VALIDAS[origen]).toEqual(
        PARES_VALIDOS.filter(([o]) => o === origen).map(([, d]) => d),
      );
    }
  });

  // Casos explícitos obligatorios: regla de oro + transiciones prohibidas típicas.
  it('Cerrado no tiene NINGUNA transición de salida (incluida Cerrado -> Cerrado)', () => {
    for (const destino of ESTADOS) {
      expect(puedeTransicionar('Cerrado', destino)).toBe(false);
      expect(() => validarTransicion('Cerrado', destino)).toThrow(
        TransicionInvalidaError,
      );
    }
  });

  it('rechaza Cerrado -> Abierto y Cerrado -> Asignado', () => {
    expect(puedeTransicionar('Cerrado', 'Abierto')).toBe(false);
    expect(puedeTransicionar('Cerrado', 'Asignado')).toBe(false);
    expect(() => validarTransicion('Cerrado', 'Abierto')).toThrow(
      TransicionInvalidaError,
    );
    expect(() => validarTransicion('Cerrado', 'Asignado')).toThrow(
      TransicionInvalidaError,
    );
  });

  it('rechaza Cerrado -> En proceso, Cerrado -> Escalado y Cerrado -> Resuelto', () => {
    for (const destino of ['En proceso', 'Escalado', 'Resuelto']) {
      expect(() => validarTransicion('Cerrado', destino)).toThrow(
        TransicionInvalidaError,
      );
    }
  });

  it('rechaza Cerrado -> Cerrado', () => {
    expect(() => validarTransicion('Cerrado', 'Cerrado')).toThrow(
      TransicionInvalidaError,
    );
  });

  it('rechaza Abierto -> Resuelto, Abierto -> Cerrado y Asignado -> Escalado', () => {
    for (const [origen, destino] of [
      ['Abierto', 'Resuelto'],
      ['Abierto', 'Cerrado'],
      ['Asignado', 'Escalado'],
    ]) {
      expect(puedeTransicionar(origen, destino)).toBe(false);
      expect(() => validarTransicion(origen, destino)).toThrow(
        TransicionInvalidaError,
      );
    }
  });

  it('TransicionInvalidaError expone name, code, from y to', () => {
    try {
      validarTransicion('Resuelto', 'Abierto');
      throw new Error('La transición debería haber lanzado');
    } catch (error) {
      expect(error).toBeInstanceOf(TransicionInvalidaError);
      expect(error.name).toBe('TransicionInvalidaError');
      expect(error.code).toBe('TRANSICION_INVALIDA');
      expect(error.from).toBe('Resuelto');
      expect(error.to).toBe('Abierto');
      expect(error.message).toBe('Transición inválida: Resuelto -> Abierto');
    }
  });

  it('ESTADOS y TRANSICIONES_VALIDAS son inmutables', () => {
    expect(Object.isFrozen(ESTADOS)).toBe(true);
    expect(Object.isFrozen(TRANSICIONES_VALIDAS)).toBe(true);
    for (const origen of ESTADOS) {
      expect(Object.isFrozen(TRANSICIONES_VALIDAS[origen])).toBe(true);
    }

    expect(() => {
      ESTADOS[0] = 'Cerrado';
    }).toThrow(TypeError);
    expect(() => {
      TRANSICIONES_VALIDAS.Abierto = [];
    }).toThrow(TypeError);
    expect(() => {
      TRANSICIONES_VALIDAS.Abierto.push('Cerrado');
    }).toThrow(TypeError);

    expect(ESTADOS[0]).toBe('Abierto');
    expect(TRANSICIONES_VALIDAS.Abierto).toEqual(['Asignado']);
  });
});
