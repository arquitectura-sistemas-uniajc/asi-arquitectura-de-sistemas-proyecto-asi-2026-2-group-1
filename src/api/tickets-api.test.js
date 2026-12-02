import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import express from 'express';
import jwt from 'jsonwebtoken';
import { pool } from './db.js';
import authStub from './auth-stub.js';
import ticketsRoutes from './tickets-routes.js';
import { apiErrorMiddleware } from './error-middleware.js';

vi.mock('./db.js', () => ({
  pool: { connect: vi.fn(), query: vi.fn() },
}));

const app = express();
app.use(express.json());
app.use(authStub);
// Ruta de prueba para observar req.user sin depender de /src/auth/ (C).
app.get('/whoami', (req, res) => res.status(200).json(req.user));
app.use('/tickets', ticketsRoutes);
app.use(apiErrorMiddleware);

let servidor;
let baseUrl;
const entornoOriginal = process.env.NODE_ENV;

beforeAll(async () => {
  servidor = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  baseUrl = `http://127.0.0.1:${servidor.address().port}`;
});

afterAll(async () => {
  await new Promise((resolve) => servidor.close(resolve));
  process.env.NODE_ENV = entornoOriginal;
  vi.restoreAllMocks();
});

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  process.env.NODE_ENV = 'development';
  pool.connect.mockReset();
  pool.query.mockReset();
});

async function llamar(ruta, opciones = {}) {
  const respuesta = await fetch(`${baseUrl}${ruta}`, opciones);
  return { status: respuesta.status, cuerpo: await respuesta.json() };
}

function json(methoda, cuerpo) {
  return {
    method: methoda,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(cuerpo),
  };
}

/** Doble de la BD: simula la fila bloqueada y captura el INSERT de historial. */
function configurarDb({ estadoTicket = 'Abierto', estadoFinal = 'Abierto' } = {}) {
  const historial = [];
  const sentencias = [];
  const consultas = [];

  const client = {
    query: vi.fn(async (sql, params = []) => {
      const s = String(sql).replace(/\s+/g, ' ').trim();
      sentencias.push({ sql: s, params });

      if (s === 'BEGIN' || s === 'COMMIT' || s === 'ROLLBACK') {
        return { rows: [], rowCount: 0 };
      }
      if (s.includes('SELECT estado FROM tickets')) {
        return { rows: [{ estado: estadoTicket }] };
      }
      if (s.includes('set_config')) return { rows: [] };
      if (s.includes('UPDATE tickets')) return { rows: [], rowCount: 1 };
      if (s.includes('INSERT INTO ticket_historial')) {
        historial.push(params);
        return { rows: [], rowCount: 1 };
      }
      return { rows: [], rowCount: 0 };
    }),
    release: vi.fn(),
  };
  pool.connect.mockResolvedValue(client);

  pool.query.mockImplementation(async (sql, params = []) => {
    const s = String(sql).replace(/\s+/g, ' ').trim();
    consultas.push({ sql: s, params });

    if (s.startsWith('INSERT INTO tickets')) {
      const horas = Number(params[4]);
      return {
        rows: [{
          id: '11111111-1111-1111-1111-111111111111',
          estado: 'Abierto',
          sla_vence_en: new Date(Date.now() + horas * 3_600_000).toISOString(),
        }],
      };
    }
    if (s.startsWith('SELECT id, titulo')) {
      return { rows: [{ id: params[0], estado: estadoFinal, sla_vence_en: null }] };
    }
    if (s.startsWith('SELECT 1 FROM tickets')) return { rows: [{}] };
    if (s.startsWith('SELECT id, estado_origen')) {
      return {
        rows: historial.map((h) => ({
          estado_origen: h[1],
          estado_destino: h[2],
          actor: h[3],
          motivo: h[4],
        })),
      };
    }
    if (s.startsWith('SELECT count')) return { rows: [{ total: 0 }] };
    return { rows: [] };
  });

  return { client, historial, sentencias, consultas };
}

describe('auth-stub (CONTRATO.md §8)', () => {
  it('NODE_ENV=production sin Authorization responde 401', async () => {
    process.env.NODE_ENV = 'production';
    const { status, cuerpo } = await llamar('/whoami');
    expect(status).toBe(401);
    expect(cuerpo).toEqual({ error: 'NO_AUTENTICADO' });
  });

  it('NODE_ENV=development inyecta req.user.id = dev y responde 200', async () => {
    process.env.NODE_ENV = 'development';
    const { status, cuerpo } = await llamar('/whoami');
    expect(status).toBe(200);
    expect(cuerpo.id).toBe('dev');
    expect(cuerpo.rol).toBe('agente');
  });

  it('production con JWT firmado inyecta req.user y GET /tickets responde 200', async () => {
    process.env.NODE_ENV = 'production';
    const secreto = process.env.JWT_SECRET || 'super-secret-soporteya';
    const token = jwt.sign({ id: 'dev', rol: 'agente' }, secreto, {
      expiresIn: '1h',
    });
    const autorizacion = { Authorization: `Bearer ${token}` };

    try {
      // El middleware JWT real de C debe aceptar la firma y dejar pasar /tickets.
      configurarDb();
      const tickets = await llamar('/tickets', { headers: autorizacion });
      expect(tickets.status).toBe(200);

      // /whoami (ruta de prueba) expone req.user para verificar el payload.
      const quien = await llamar('/whoami', { headers: autorizacion });
      expect(quien.status).toBe(200);
      expect(quien.cuerpo.id).toBe('dev');
      expect(quien.cuerpo.rol).toBe('agente');
    } finally {
      process.env.NODE_ENV = 'test';
    }
  });
});

describe('POST /tickets', () => {
  it('ignora estado:"Cerrado" en el body y crea en Abierto', async () => {
    const { consultas } = configurarDb();
    const { status, cuerpo } = await llamar(
      '/tickets',
      json('POST', { titulo: 'Prueba', estado: 'Cerrado' }),
    );

    expect(status).toBe(201);
    expect(cuerpo.estado).toBe('Abierto');
    const insert = consultas.find((c) => c.sql.startsWith('INSERT INTO tickets'));
    expect(insert.params[3]).toBe('Abierto');
  });

  it('prioridad critica calcula sla_vence_en ~= now() + 2h', async () => {
    configurarDb();
    const antes = Date.now();
    const { status, cuerpo } = await llamar(
      '/tickets',
      json('POST', { titulo: 'Critico', prioridad: 'critica' }),
    );
    const despues = Date.now();

    expect(status).toBe(201);
    expect(Object.keys(cuerpo)).toEqual(['id', 'estado', 'sla_vence_en']);
    expect(cuerpo.estado).toBe('Abierto');
    expect(cuerpo.sla_vence_en).not.toBeNull();
    const vence = new Date(cuerpo.sla_vence_en).getTime();
    expect(vence).toBeGreaterThanOrEqual(antes + 2 * 3_600_000 - 5_000);
    expect(vence).toBeLessThanOrEqual(despues + 2 * 3_600_000 + 5_000);
  });
});

describe('PATCH /tickets/:id/estado (orden 409 antes que 400)', () => {
  it('Abierto -> Resuelto CON motivo devuelve 409, no 400', async () => {
    const { historial } = configurarDb({ estadoTicket: 'Abierto' });
    const { status, cuerpo } = await llamar(
      '/tickets/11111111-1111-1111-1111-111111111111/estado',
      json('PATCH', { estado: 'Resuelto', motivo: 'ya está listo' }),
    );

    expect(status).toBe(409);
    expect(cuerpo).toEqual({
      error: 'TRANSICION_INVALIDA',
      from: 'Abierto',
      to: 'Resuelto',
    });
    expect(historial).toHaveLength(0);
  });

  it('En proceso -> Resuelto SIN motivo devuelve 400', async () => {
    const { historial } = configurarDb({ estadoTicket: 'En proceso' });
    const { status, cuerpo } = await llamar(
      '/tickets/11111111-1111-1111-1111-111111111111/estado',
      json('PATCH', { estado: 'Resuelto' }),
    );

    expect(status).toBe(400);
    expect(cuerpo.error).toBe('VALIDACION_INVALIDA');
    expect(historial).toHaveLength(0);
  });

  it('En proceso -> Resuelto CON motivo devuelve 200 y audita actor=dev', async () => {
    const { historial, sentencias } = configurarDb({
      estadoTicket: 'En proceso',
      estadoFinal: 'Resuelto',
    });
    const { status } = await llamar(
      '/tickets/11111111-1111-1111-1111-111111111111/estado',
      json('PATCH', { estado: 'Resuelto', motivo: 'solucionado' }),
    );

    expect(status).toBe(200);
    expect(historial).toHaveLength(1);
    expect(historial[0][1]).toBe('En proceso');
    expect(historial[0][2]).toBe('Resuelto');
    expect(historial[0][3]).toBe('dev');
    expect(historial[0][4]).toBe('solucionado');

    const setConfig = sentencias.find((s) => s.sql.includes('set_config'));
    expect(setConfig.params).toEqual(['dev', 'solucionado']);
    expect(setConfig.sql).toContain('true'); // LOCAL a la transacción
  });

  it('Cerrado -> Abierto devuelve 409 con from=Cerrado', async () => {
    const { historial } = configurarDb({ estadoTicket: 'Cerrado' });
    const { status, cuerpo } = await llamar(
      '/tickets/11111111-1111-1111-1111-111111111111/estado',
      json('PATCH', { estado: 'Abierto' }),
    );

    expect(status).toBe(409);
    expect(cuerpo).toEqual({
      error: 'TRANSICION_INVALIDA',
      from: 'Cerrado',
      to: 'Abierto',
    });
    expect(historial).toHaveLength(0);
  });
});
