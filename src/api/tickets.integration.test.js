import { describe, it, expect, vi, beforeAll, afterAll, beforeEach } from 'vitest';
import express from 'express';
import jwt from 'jsonwebtoken';
import { readFileSync } from 'node:fs';

/** URL canónica pedida en el CONTRATO. Se reescribe el puerto al publicado para tests. */
const URL_POR_DEFECTO = 'postgresql://soporteya:dev-only@localhost:5432/soporteya';
const PUERTO_TEST = process.env.POSTGRES_TEST_PORT ?? '55432';

function databaseUrlPorDefecto() {
  let valor = process.env.DATABASE_URL;

  if (!valor) {
    try {
      const texto = readFileSync(new URL('../../.env', import.meta.url), 'utf8');
      const linea = texto.split(/\r?\n/).find((l) => /^DATABASE_URL\s*=/.test(l));
      if (linea) valor = linea.slice(linea.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '');
    } catch {
      // Sin .env: se usa la URL canónica.
    }
  }

  if (!valor) valor = URL_POR_DEFECTO;

  // En .env el host es el nombre del servicio de compose; desde el host es localhost.
  valor = valor.replace('@postgres:', '@localhost:').replace('@postgres/', '@localhost/');

  // compose publica POSTGRES_TEST_PORT (55432) para este test (ver docker-compose.yml):
  // así evitamos que un PostgreSQL nativo en 5432 capture la conexión del host.
  try {
    const url = new URL(valor);
    if (url.hostname === 'localhost' && url.port === '5432') url.port = PUERTO_TEST;
    return url.toString();
  } catch {
    return valor;
  }
}

// db.js crea el Pool en tiempo de importación, así que la URL se fija ANTES
// de importar dinámicamente cualquier módulo que dependa de él.
process.env.DATABASE_URL = databaseUrlPorDefecto();

const [{ pool }, { default: authStub }, { default: ticketsRoutes }, { apiErrorMiddleware }] =
  await Promise.all([
    import('./db.js'),
    import('./auth-stub.js'),
    import('./tickets-routes.js'),
    import('./error-middleware.js'),
  ]);

const app = express();
app.use(express.json());
app.use(authStub);
app.use('/tickets', ticketsRoutes);
app.use(apiErrorMiddleware);

let servidor;
let baseUrl;

const JWT_SECRET = process.env.JWT_SECRET || 'super-secret-soporteya';
const TOKEN = jwt.sign({ id: 'dev', rol: 'agente' }, JWT_SECRET, {
  expiresIn: '1h',
});

const HEADERS = {
  'Content-Type': 'application/json',
  // C integró JWT real: el Bearer debe estar firmado, no ser un texto cualquiera.
  Authorization: `Bearer ${TOKEN}`,
};

beforeAll(async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});

  try {
    await pool.query('SELECT 1');
  } catch (error) {
    throw new Error(
      'Levanta `docker compose up -d` antes de `npm run test:integration`',
      { cause: error },
    );
  }

  servidor = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  baseUrl = `http://127.0.0.1:${servidor.address().port}`;
});

afterAll(async () => {
  if (servidor) await new Promise((resolve) => servidor.close(resolve));
  await pool.end();
  vi.restoreAllMocks();
});

beforeEach(async () => {
  // ticket_transiciones NO se toca: es de solo lectura para el test.
  await pool.query('TRUNCATE tickets, ticket_historial RESTART IDENTITY CASCADE;');
});

async function crearTicket(prioridad = 'media') {
  const respuesta = await fetch(`${baseUrl}/tickets`, {
    method: 'POST',
    headers: HEADERS,
    body: JSON.stringify({ titulo: 'Ticket de integración', prioridad }),
  });
  expect(respuesta.status).toBe(201);
  return respuesta.json();
}

async function parchear(ruta, cuerpo) {
  const respuesta = await fetch(`${baseUrl}${ruta}`, {
    method: 'PATCH',
    headers: HEADERS,
    body: JSON.stringify(cuerpo),
  });
  return { status: respuesta.status, cuerpo: await respuesta.json() };
}

async function cerrarTicket(id) {
  for (const [estado, motivo] of [
    ['Asignado', null],
    ['En proceso', null],
    ['Resuelto', 'solucionado'],
    ['Cerrado', null],
  ]) {
    const ruta = estado === 'Asignado' ? `/tickets/${id}/asignacion` : `/tickets/${id}/estado`;
    const cuerpo = estado === 'Asignado' ? { asignadoA: 'dev' } : { estado, ...(motivo ? { motivo } : {}) };
    const resultado = await parchear(ruta, cuerpo);
    expect(resultado.status).toBe(200);
  }
}

describe('integración contra PostgreSQL real (CONTRATO.md §6 doble barrera)', () => {
  it('1. POST /tickets crea en Abierto con sla_vence_en no nulo', async () => {
    const ticket = await crearTicket();
    expect(ticket.estado).toBe('Abierto');
    expect(ticket.sla_vence_en).not.toBeNull();
  });

  it('2. flujo completo y historial con actor real', async () => {
    const ticket = await crearTicket();
    await cerrarTicket(ticket.id);

    const historial = await pool.query(
      `SELECT estado_origen, estado_destino, actor
         FROM ticket_historial WHERE ticket_id = $1 ORDER BY creado_en ASC`,
      [ticket.id],
    );

    expect(historial.rows).toHaveLength(4);
    expect(historial.rows.map((f) => f.estado_destino)).toEqual([
      'Asignado',
      'En proceso',
      'Resuelto',
      'Cerrado',
    ]);
    expect(historial.rows.every((f) => f.actor === 'dev')).toBe(true);
  });

  it('3. Cerrado -> Abierto por API responde 409 con body exacto', async () => {
    const ticket = await crearTicket();
    await cerrarTicket(ticket.id);

    const { status, cuerpo } = await parchear(`/tickets/${ticket.id}/estado`, {
      estado: 'Abierto',
    });

    expect(status).toBe(409);
    expect(cuerpo).toEqual({
      error: 'TRANSICION_INVALIDA',
      from: 'Cerrado',
      to: 'Abierto',
    });
  });

  it('4. UPDATE directo Cerrado -> Abierto falla con P0001', async () => {
    const ticket = await crearTicket();
    await cerrarTicket(ticket.id);

    let errorSql;
    try {
      await pool.query("UPDATE tickets SET estado = 'Abierto' WHERE estado = 'Cerrado'");
    } catch (error) {
      errorSql = error;
    }

    expect(errorSql).toBeDefined();
    expect(errorSql.code).toBe('P0001');
    expect(errorSql.message).toContain('Transición inválida');
    expect(ticket.id).toBeDefined();
  });

  it('5. prioridad critica calcula sla_vence_en ~= now() + 2h (±1 min)', async () => {
    const antes = Date.now();
    const ticket = await crearTicket('critica');
    const despues = Date.now();

    const vence = new Date(ticket.sla_vence_en).getTime();
    expect(vence).toBeGreaterThanOrEqual(antes + 2 * 3_600_000 - 60_000);
    expect(vence).toBeLessThanOrEqual(despues + 2 * 3_600_000 + 60_000);
  });
});
