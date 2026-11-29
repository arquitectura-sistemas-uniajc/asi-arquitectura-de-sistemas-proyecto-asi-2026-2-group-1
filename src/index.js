import express from 'express';

const app = express();
const PORT = Number(process.env.PORT ?? 3000);

app.use(express.json());

// Liveness requerido por Docker, Nginx y el monitor (AGENTS.md §8).
app.get('/health', (_req, res) => {
  res.status(200).json({
    status: 'ok',
    uptime: Number(process.uptime().toFixed(3)),
  });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`[soporteYa-api] escuchando en 0.0.0.0:${PORT}`);
});
