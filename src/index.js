import express from 'express';
import authStub from './api/auth-stub.js';
import ticketsRoutes from './api/tickets-routes.js';
import { apiErrorMiddleware } from './api/error-middleware.js';

const app = express();
const PORT = Number(process.env.PORT ?? 3000);

app.use(express.json());

// Liveness requerido por Docker, Nginx y el monitor (CONTRATO.md .
app.get('/health', (_req, res) => {
  res.status(200).json({
    status: 'ok',
    uptime: Number(process.uptime().toFixed(3)),
  });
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
