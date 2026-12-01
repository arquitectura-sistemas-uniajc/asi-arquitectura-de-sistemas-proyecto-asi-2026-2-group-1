-- SoporteYa - Migración 002: Barrera 2 de la doble barrera (CONTRATO.md §6.2)
-- Se ejecuta después de 001_init.sql en /docker-entrypoint-initdb.d (orden alfabético).
--
-- SQLSTATE elegido: P0001 (raise_exception), NO 23514.
-- Razón: 23514 también lo usan tickets_prioridad_check / tickets_estado_check, y eso
-- son errores de validación de entrada (400), no de transición (409). Con P0001 la API
-- distingue sin ambigüedad un rechazo de la máquina de estados y responde 409.
-- De todos modos, el middleware de la API también reconoce el texto
-- 'Transición inválida: X -> Y' si llegara como 23514.

CREATE OR REPLACE FUNCTION fn_validar_transicion() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    -- Estado inicial canónico (CONTRATO.md §6.2). El default de la columna ya es 'Abierto',
    -- pero un INSERT explícito con otro valor debe fallar igual.
    IF NEW.estado IS DISTINCT FROM 'Abierto' THEN
      RAISE EXCEPTION 'Estado inicial inválido: % (debe ser Abierto)', NEW.estado
        USING ERRCODE = 'P0001';
    END IF;

  ELSIF TG_OP = 'UPDATE' THEN
    -- Refuerzo explícito de la regla de oro (§6.1): Cerrado no tiene salida.
    -- La tabla ticket_transiciones ya lo impide por el CHECK (origen <> 'Cerrado'),
    -- pero se duplica aquí para que ninguna futura siembra pueda abrirlo.
    IF OLD.estado = 'Cerrado' AND NEW.estado IS DISTINCT FROM OLD.estado THEN
      RAISE EXCEPTION 'Transición inválida: % -> %', OLD.estado, NEW.estado
        USING ERRCODE = 'P0001';
    END IF;

    -- Cambio real de estado: debe existir el par en la tabla canónica (§7).
    IF NEW.estado IS DISTINCT FROM OLD.estado THEN
      IF NOT EXISTS (
        SELECT 1
        FROM ticket_transiciones
        WHERE origen = OLD.estado
          AND destino = NEW.estado
      ) THEN
        RAISE EXCEPTION 'Transición inválida: % -> %', OLD.estado, NEW.estado
          USING ERRCODE = 'P0001';
      END IF;
    END IF;
  END IF;

  NEW.actualizado_en := now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

COMMENT ON FUNCTION fn_validar_transicion() IS
  'Barrera 2: rechaza INSERT con estado != Abierto y UPDATE con pares ausentes en ticket_transiciones (CONTRATO.md §6.2).';

DROP TRIGGER IF EXISTS trg_validar_transicion ON tickets;
CREATE TRIGGER trg_validar_transicion
  BEFORE INSERT OR UPDATE OF estado ON tickets
  FOR EACH ROW
  EXECUTE FUNCTION fn_validar_transicion();
