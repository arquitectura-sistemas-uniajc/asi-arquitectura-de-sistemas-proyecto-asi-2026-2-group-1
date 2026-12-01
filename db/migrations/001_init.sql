-- SoporteYa - Migración 001: esquema inicial
-- Contrato: CONTRATO.md §6.1 (estados), §7 (transiciones), §8 (endpoints)
-- Pensada para ejecutarse en initdb (directorio de datos limpio).
-- Idempotente en lo posible: IF NOT EXISTS / ON CONFLICT DO NOTHING.

-- UUID (gen_random_uuid(), nativo en PostgreSQL 13+):
--   - evita colisiones cuando las 2 réplicas de la API y el worker crean IDs sin coordinarse;
--   - evita contención de secuencias con 50 usuarios concurrentes (RNF §3);
--   - es seguro exponerlo en la URL /tickets/:id sin revelar volumen.
CREATE TABLE IF NOT EXISTS tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  titulo text NOT NULL,
  descripcion text,
  prioridad text NOT NULL DEFAULT 'media',
  estado text NOT NULL DEFAULT 'Abierto',
  -- Texto nullable: aún no existe tabla de usuarios (propiedad del Integrante C, /src/auth).
  -- Se tipará como FK cuando C entregue el esquema de auth (requiere ADR, §5).
  asignado_a text,
  motivo_resolucion text,
  creado_en timestamptz NOT NULL DEFAULT now(),
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  sla_vence_en timestamptz,
  CONSTRAINT tickets_prioridad_check
    CHECK (prioridad IN ('baja', 'media', 'alta', 'critica')),
  CONSTRAINT tickets_estado_check
    CHECK (estado IN ('Abierto', 'Asignado', 'En proceso', 'Escalado', 'Resuelto', 'Cerrado'))
);

COMMENT ON TABLE tickets IS 'Ticket de la mesa de ayuda. Estado gobernado por la doble barrera (CONTRATO.md §6).';
COMMENT ON COLUMN tickets.estado IS 'Uno de los 6 estados canónicos de CONTRATO.md §6.1. Cerrado es final.';

CREATE TABLE IF NOT EXISTS ticket_historial (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id uuid NOT NULL REFERENCES tickets (id) ON DELETE CASCADE,
  estado_origen text NOT NULL,
  estado_destino text NOT NULL,
  actor text NOT NULL DEFAULT 'sistema',
  motivo text,
  creado_en timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE ticket_historial IS 'Auditoría de cambios de estado (GET /tickets/:id/historial).';

-- Fuente única de la tabla canónica de CONTRATO.md §7.
-- CHECK extra: Cerrado NUNCA puede ser origen, ni por error de siembra (regla de oro §6.1).
CREATE TABLE IF NOT EXISTS ticket_transiciones (
  origen text NOT NULL,
  destino text NOT NULL,
  PRIMARY KEY (origen, destino),
  CONSTRAINT ticket_transiciones_origen_no_cerrado CHECK (origen <> 'Cerrado'),
  CONSTRAINT ticket_transiciones_estados_check CHECK (
    origen IN ('Abierto', 'Asignado', 'En proceso', 'Escalado', 'Resuelto', 'Cerrado')
    AND destino IN ('Abierto', 'Asignado', 'En proceso', 'Escalado', 'Resuelto', 'Cerrado')
  )
);

-- Exactamente los 8 pares válidos de CONTRATO.md §7. Cerrado no aparece como origen.
INSERT INTO ticket_transiciones (origen, destino) VALUES
  ('Abierto',    'Asignado'),
  ('Asignado',   'En proceso'),
  ('En proceso', 'Escalado'),
  ('En proceso', 'Resuelto'),
  ('Escalado',   'En proceso'),
  ('Escalado',   'Resuelto'),
  ('Resuelto',   'Cerrado'),
  ('Resuelto',   'En proceso')
ON CONFLICT (origen, destino) DO NOTHING;

-- Índices para los filtros de GET /tickets y el RNF de latencia p95 < 0.5s (§3).
CREATE INDEX IF NOT EXISTS idx_tickets_estado ON tickets (estado);
CREATE INDEX IF NOT EXISTS idx_tickets_prioridad ON tickets (prioridad);
CREATE INDEX IF NOT EXISTS idx_tickets_asignado_a ON tickets (asignado_a);
CREATE INDEX IF NOT EXISTS idx_tickets_creado_en ON tickets (creado_en DESC);
CREATE INDEX IF NOT EXISTS idx_ticket_historial_ticket_id
  ON ticket_historial (ticket_id, creado_en);
