import pg from 'pg';

const { Pool } = pg;

/**
 * Pool compartido por los controladores de tickets.
 * La URL llega desde docker-compose.yml (DATABASE_URL). Si no está definida,
 * el driver pg usa sus variables PGHOST/PGUSER/... estándar.
 */
export const pool = new Pool({
  ...(process.env.DATABASE_URL ? { connectionString: process.env.DATABASE_URL } : {}),
  max: 10,
  idleTimeoutMillis: 30_000,
});
