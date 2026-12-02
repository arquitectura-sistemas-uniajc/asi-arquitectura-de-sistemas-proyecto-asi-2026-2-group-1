import express from 'express';
import authStub from './api/auth-stub.js';
import ticketsRoutes from './api/tickets-routes.js';
import { apiErrorMiddleware } from './api/error-middleware.js';

import { Registry, collectDefaultMetrics } from '@prometheus-io/client';

const app = express();
const PORT = Number(process.env.PORT ?? 3000);

const metricsRegistry = new Registry();
collectDefaultMetrics({ register: metricsRegistry });

app.use(express.json());

// Liveness requerido por Docker, Nginx y el monitor (CONTRATO.md .
app.get('/health', (_req, res) => {
  res.status(200).json({
    status: 'ok',
    uptime: Number(process.uptime().toFixed(3)),
  });
});

app.get('/metrics', async (_req, res, next) => {
  try {
    res.set('Content-Type', metricsRegistry.contentType);
    res.end(await metricsRegistry.metrics());
  } catch (error) {
    next(error);
  }
});

// TODO(C): reemplazar authStub por el middleware JWT de /src/auth/.
// /health se mantiene público (CONTRATO.md).

app.use(authStub);

// Endpoints de tickets (CONTRATO.md). El middleware de error va al final.
app.use('/tickets', ticketsRoutes);
app.use(apiErrorMiddleware);

app.listen(PORT, '0.0.0.0', () => {
  console.log(`[soporteYa-api] escuchando en 0.0.0.0:${PORT}`);
});
