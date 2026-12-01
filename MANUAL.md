# Manual de operación — SoporteYa

> TODO(B): completar con los pasos reales del despliegue en AWS.

## Requisitos
- Docker y Docker Compose.
- Node.js >= 20.

## Levantar el stack local
```bash
cp .env.example .env
docker compose up -d --build
curl http://localhost:3000/health
```

El compose base levanta `api-1`, `api-2`, `nginx`, `postgres`, `redis`, `worker` y `prometheus`.
Nginx publica el puerto 80 y redirige a las dos réplicas de la API.

Verificar las dos réplicas:
```bash
curl http://localhost:3000/health
curl http://localhost:3001/health
```

> TODO(B): confirmar los puertos reales y el comando de arranque tras el despliegue en AWS.

## Variables de entorno
Copia `.env.example` a `.env` y ajusta:
- `JWT_SECRET`: cadena larga y aleatoria (obligatoria en producción).
- `DATABASE_URL`: cadena de conexión a PostgreSQL.
- `SMTP_*` y `WHATSAPP_*`: credenciales de integraciones (B).

> TODO(B): indicar la fuente real de los secretos (p. ej. AWS Secrets Manager / SSM).

## Migraciones y base de datos
Las migraciones en `db/migrations/` se aplican **solo al crear el volumen**.
Para re-aplicarlas:
```bash
docker compose down -v
docker compose up -d --build
```

> TODO(B): advertir que `down -v` elimina los datos del volumen y documentar el procedimiento
> de migración en el entorno desplegado.

## Ejecutar los tests
```bash
npm test                # dominio + API (sin base de datos)
npm run test:integration # contra PostgreSQL real
npm run test:all        # ambas suites
```

`test:integration` levanta PostgreSQL con el override `docker-compose.test.yml`, que publica
`${POSTGRES_TEST_PORT:-55432}` en el host. El compose base **no** publica PostgreSQL.

> TODO(B): añadir el comando de k6 (`infra/k6/`) usado para verificar el p95.

## Despliegue en AWS
> TODO(B): enlazar a la guía `despliegue-paso-a-paso-aws` y a `docs/despliegue.md`.

## Backup y restauración (RNF-08)
- **RTO:** ≤ 2 horas.
- **RPO:** ≤ 24 horas.
- Backup diario con `pg_dump`.
- La restauración se documenta en el `TODO(B)` de `docs/despliegue.md`.

## Observabilidad
- Métricas en `GET /metrics` (C).
- Prometheus en `http://localhost:9090`.
- Alertas configuradas en `infra/prometheus/` (C).

## Problemas comunes
- **Error 401 en producción:** falta el header `Authorization: Bearer <JWT>`.
- **Postgres no arranca:** `docker compose down -v` para recrear el volumen.
- **Tests de integración fallan:** correr `npm run test:integration` (ya incluye el override del compose).
