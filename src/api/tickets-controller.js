import { pool } from './db.js';
import {
  ESTADO_INICIAL,
  validarTransicion,
} from '../domain/ticket-state-machine.js';

const COLUMNAS =
  'id, titulo, descripcion, prioridad, estado, asignado_a, ' +
  'motivo_resolucion, creado_en, actualizado_en, sla_vence_en';

const PRIORIDADES = new Set(['baja', 'media', 'alta', 'critica']);

/** ADR-0005: supuesto de negocio pendiente de confirmación con el Integrante B. */
export const SLA_HORAS_POR_PRIORIDAD = Object.freeze({
  critica: 2,
  alta: 8,
  media: 24,
  baja: 72,
});

/** CONTRATO.md §7: resolver y escalar requieren motivo. */
const ESTADOS_CON_MOTIVO_OBLIGATORIO = new Set(['Resuelto', 'Escalado']);

function noEncontrado(res) {
  return res.status(404).json({
    error: 'NOT_FOUND',
    message: 'Ticket no encontrado',
    details: {},
  });
}

/** Nunca más 'sistema': el actor es la identidad inyectada por authStub/JWT (C). */
function actorDe(req) {
  return req.user?.id ?? 'desconocido';
}

function textoValido(valor) {
  return typeof valor === 'string' && valor.trim() !== '';
}

/**
 * Transición atómica. Orden obligatorio (PASO 3.1):
 *   1) leer ticket (404), 2) validarTransicion (409), 3) motivo (400),
 *   4) set_config LOCAL de actor/motivo, 5) UPDATE, 6) INSERT en historial.
 *
 * Nota: `SET LOCAL app.actor = $1` no acepta parámetros en PostgreSQL.
 * Se usa el equivalente exacto dentro de la transacción:
 * `SELECT set_config('app.actor', $1, true)` (true = LOCAL a la transacción).
 */
async function transicionar(id, destino, { motivo = null, actor, asignadoA } = {}) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const resultado = await client.query(
      'SELECT estado FROM tickets WHERE id = $1 FOR UPDATE',
      [id],
    );
    const ticket = resultado.rows[0];
    if (!ticket) {
      await client.query('ROLLBACK');
      return { estado: 'no_encontrado' };
    }

    // Paso 2: la transición se valida ANTES de mirar el motivo -> 409 gana.
    validarTransicion(ticket.estado, destino);

    // Paso 3: reglas de negocio del estado destino -> 400.
    if (ESTADOS_CON_MOTIVO_OBLIGATORIO.has(destino) && !textoValido(motivo)) {
      await client.query('ROLLBACK');
      return { estado: 'motivo_requerido' };
    }

    // Paso 4: variables LOCAL de la transacción (no persistentes).
    await client.query(
      "SELECT set_config('app.actor', $1, true), set_config('app.motivo', $2, true)",
      [actor, motivo ?? ''],
    );

    await client.query(
      `UPDATE tickets
          SET estado = $2,
              motivo_resolucion = CASE WHEN $3::text IS NULL THEN motivo_resolucion ELSE $3 END,
              asignado_a = CASE WHEN $4::text IS NULL THEN asignado_a ELSE $4 END
        WHERE id = $1`,
      [id, destino, motivo ?? null, asignadoA ?? null],
    );

    // Paso 5 (auditoría API-only, ADR-0004): el trigger NO escribe aquí.
    await client.query(
      `INSERT INTO ticket_historial
         (ticket_id, estado_origen, estado_destino, actor, motivo)
       VALUES ($1, $2, $3, $4, $5)`,
      [id, ticket.estado, destino, actor, motivo ?? null],
    );

    await client.query('COMMIT');

    const actualizado = await pool.query(
      `SELECT ${COLUMNAS} FROM tickets WHERE id = $1`,
      [id],
    );
    return { estado: 'ok', ticket: actualizado.rows[0] };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function listarTickets(req, res) {
  const { estado, prioridad, asignadoA, page = '1', limit = '20' } = req.query;
  const pagina = Math.max(1, Number.parseInt(page, 10) || 1);
  const porPagina = Math.min(100, Math.max(1, Number.parseInt(limit, 10) || 20));
  const condiciones = [];
  const valores = [];

  const agregar = (columna, valor) => {
    if (valor === undefined || valor === '') return;
    valores.push(valor);
    condiciones.push(`${columna} = $${valores.length}`);
  };

  agregar('estado', estado);
  agregar('prioridad', prioridad);
  agregar('asignado_a', asignadoA);

  const where = condiciones.length ? `WHERE ${condiciones.join(' AND ')}` : '';
  valores.push(porPagina, (pagina - 1) * porPagina);
  const offsetIndex = valores.length;
  const limitIndex = offsetIndex - 1;

  const datos = await pool.query(
    `SELECT ${COLUMNAS} FROM tickets ${where}
     ORDER BY creado_en DESC LIMIT $${limitIndex} OFFSET $${offsetIndex}`,
    valores,
  );

  const total = await pool.query(
    `SELECT count(*)::int AS total FROM tickets ${where}`,
    valores.slice(0, -2),
  );

  res.status(200).json({
    data: datos.rows,
    meta: { page: pagina, limit: porPagina, total: total.rows[0].total },
  });
}

export async function crearTicket(req, res) {
  const { titulo, descripcion, prioridad = 'media' } = req.body ?? {};

  if (!textoValido(titulo)) {
    return res.status(400).json({
      error: 'VALIDACION_INVALIDA',
      message: 'titulo es obligatorio',
      details: {},
    });
  }
  if (!PRIORIDADES.has(prioridad)) {
    return res.status(400).json({
      error: 'VALIDACION_INVALIDA',
      message: 'prioridad debe ser baja|media|alta|critica',
      details: {},
    });
  }

  const horasSla = SLA_HORAS_POR_PRIORIDAD[prioridad];

  // El estado NO se toma del body: nace en Abierto por el trigger BEFORE INSERT
  // (CONTRATO.md §6.2 / ADR-0002). Un body con estado:'Cerrado' se ignora.
  const resultado = await pool.query(
    `INSERT INTO tickets
       (titulo, descripcion, prioridad, estado, sla_vence_en)
     VALUES ($1, $2, $3, $4, now() + make_interval(hours => $5::int))
     RETURNING id, estado, sla_vence_en`,
    [titulo, descripcion ?? null, prioridad, ESTADO_INICIAL, horasSla],
  );

  const ticket = resultado.rows[0];
  return res.status(201).json({
    id: ticket.id,
    estado: ticket.estado,
    sla_vence_en: ticket.sla_vence_en,
  });
}

export async function obtenerTicket(req, res) {
  const resultado = await pool.query(
    `SELECT ${COLUMNAS} FROM tickets WHERE id = $1`,
    [req.params.id],
  );
  if (resultado.rows.length === 0) return noEncontrado(res);
  return res.status(200).json(resultado.rows[0]);
}

export async function obtenerHistorial(req, res) {
  const existe = await pool.query('SELECT 1 FROM tickets WHERE id = $1', [req.params.id]);
  if (existe.rows.length === 0) return noEncontrado(res);

  const resultado = await pool.query(
    `SELECT id, estado_origen, estado_destino, actor, motivo, creado_en
       FROM ticket_historial WHERE ticket_id = $1 ORDER BY creado_en ASC`,
    [req.params.id],
  );
  return res.status(200).json(resultado.rows);
}

export async function asignarTicket(req, res) {
  const asignadoA = req.body?.asignadoA ?? req.body?.asignado_a;
  if (!textoValido(asignadoA)) {
    return res.status(400).json({
      error: 'VALIDACION_INVALIDA',
      message: 'asignadoA es obligatorio',
      details: {},
    });
  }

  const resultado = await transicionar(req.params.id, 'Asignado', {
    actor: actorDe(req),
    asignadoA,
  });
  if (resultado.estado === 'no_encontrado') return noEncontrado(res);
  return res.status(200).json(resultado.ticket);
}

export async function cambiarEstado(req, res) {
  const { estado, motivo } = req.body ?? {};

  const resultado = await transicionar(req.params.id, estado, {
    motivo,
    actor: actorDe(req),
  });

  if (resultado.estado === 'no_encontrado') return noEncontrado(res);
  if (resultado.estado === 'motivo_requerido') {
    return res.status(400).json({
      error: 'VALIDACION_INVALIDA',
      message: 'motivo es obligatorio al resolver o escalar',
      details: {},
    });
  }
  return res.status(200).json(resultado.ticket);
}

export async function escalarTicket(req, res) {
  const resultado = await transicionar(req.params.id, 'Escalado', {
    motivo: req.body?.motivo ?? 'Escalamiento por SLA',
    actor: actorDe(req),
  });
  if (resultado.estado === 'no_encontrado') return noEncontrado(res);
  if (resultado.estado === 'motivo_requerido') {
    return res.status(400).json({
      error: 'VALIDACION_INVALIDA',
      message: 'motivo es obligatorio al escalar',
      details: {},
    });
  }

  // La publicación de `ticket.escalado` a Redis sigue siendo responsabilidad de B.
  return res.status(200).json(resultado.ticket);
}
