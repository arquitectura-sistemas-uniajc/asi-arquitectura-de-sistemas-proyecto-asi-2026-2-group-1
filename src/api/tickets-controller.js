import { pool } from './db.js';
import {
  ESTADO_INICIAL,
  ESTADOS,
  validarTransicion,
} from '../domain/ticket-state-machine.js';

const COLUMNAS =
  'id, titulo, descripcion, prioridad, estado, asignado_a, ' +
  'motivo_resolucion, creado_en, actualizado_en, sla_vence_en';

const PRIORIDADES = new Set(['baja', 'media', 'alta', 'critica']);

function noEncontrado(res) {
  return res.status(404).json({
    error: 'NOT_FOUND',
    message: 'Ticket no encontrado',
    details: {},
  });
}

function actorDe(req) {
  // El actor real vendrá del JWT del Integrante C (/src/auth).
  // Hoy se acepta por header/body con default 'sistema' para no invadir su módulo.
  return req.body?.actor ?? req.get('x-actor') ?? 'sistema';
}

/** Transición atómica: bloquea la fila, valida en dominio, escribe y audita. */
async function transicionar(id, destino, motivo, actor) {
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
      return null;
    }

    // Barrera 1: lanza TransicionInvalidaError -> el middleware responde 409.
    validarTransicion(ticket.estado, destino);

    await client.query(
      'UPDATE tickets SET estado = $2, motivo_resolucion = COALESCE($3, motivo_resolucion) WHERE id = $1',
      [id, destino, motivo ?? null],
    );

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
    return actualizado.rows[0];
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

  const total = await pool.query(`SELECT count(*)::int AS total FROM tickets ${where}`, valores.slice(0, -2));

  res.status(200).json({
    data: datos.rows,
    meta: { page: pagina, limit: porPagina, total: total.rows[0].total },
  });
}

export async function crearTicket(req, res) {
  const { titulo, descripcion, prioridad = 'media', slaVenceEn } = req.body ?? {};

  if (typeof titulo !== 'string' || titulo.trim() === '') {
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

  // El estado inicial NO viene del cliente: es el canónico de AGENTS.md §6.2.
  // La Barrera 2 (trigger BEFORE INSERT) lo vuelve a exigir en la BD.
  const resultado = await pool.query(
    `INSERT INTO tickets (titulo, descripcion, prioridad, estado, sla_vence_en)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id, estado`,
    [titulo, descripcion ?? null, prioridad, ESTADO_INICIAL, slaVenceEn ?? null],
  );

  return res.status(201).json(resultado.rows[0]);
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
  if (typeof asignadoA !== 'string' || asignadoA.trim() === '') {
    return res.status(400).json({
      error: 'VALIDACION_INVALIDA',
      message: 'asignadoA es obligatorio',
      details: {},
    });
  }

  const id = req.params.id;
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
      return noEncontrado(res);
    }

    validarTransicion(ticket.estado, 'Asignado');

    await client.query(
      'UPDATE tickets SET estado = $2, asignado_a = $3 WHERE id = $1',
      [id, 'Asignado', asignadoA],
    );
    await client.query(
      `INSERT INTO ticket_historial
         (ticket_id, estado_origen, estado_destino, actor, motivo)
       VALUES ($1, $2, $3, $4, $5)`,
      [id, ticket.estado, 'Asignado', actorDe(req), null],
    );
    await client.query('COMMIT');

    const actualizado = await pool.query(
      `SELECT ${COLUMNAS} FROM tickets WHERE id = $1`,
      [id],
    );
    return res.status(200).json(actualizado.rows[0]);
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function cambiarEstado(req, res) {
  const { estado, motivo } = req.body ?? {};
  if (!ESTADOS.includes(estado)) {
    return res.status(400).json({
      error: 'VALIDACION_INVALIDA',
      message: `estado debe ser uno de: ${ESTADOS.join(', ')}`,
      details: {},
    });
  }
  // AGENTS.md §7: resolver requiere motivo.
  if (estado === 'Resuelto' && (typeof motivo !== 'string' || motivo.trim() === '')) {
    return res.status(400).json({
      error: 'VALIDACION_INVALIDA',
      message: 'motivo es obligatorio al resolver',
      details: {},
    });
  }

  const ticket = await transicionar(req.params.id, estado, motivo, actorDe(req));
  if (!ticket) return noEncontrado(res);
  return res.status(200).json(ticket);
}

export async function escalarTicket(req, res) {
  const motivo = req.body?.motivo ?? 'Escalamiento por SLA';
  const ticket = await transicionar(req.params.id, 'Escalado', motivo, actorDe(req));
  if (!ticket) return noEncontrado(res);

  // La publicación del evento `ticket.escalado` a Redis es responsabilidad de B
  // (/src/worker + /src/integrations). Este endpoint solo garantiza la transición.
  return res.status(200).json(ticket);
}
