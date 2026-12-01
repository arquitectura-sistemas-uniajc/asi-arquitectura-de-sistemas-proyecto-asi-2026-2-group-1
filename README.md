# SoporteYa

Mesa de ayuda con tickets, SLA y doble barrera de validación de estados.
Contrato fuente de verdad: [`AGENTS.md`](./AGENTS.md).

## Estado del entregable (Integrante A)

### 1. Endpoints implementados

| Método | Ruta | Descripción |
|---|---|---|
| `GET` | `/tickets` | Lista paginada; filtros `estado`, `prioridad`, `asignadoA`, `page`, `limit` |
| `POST` | `/tickets` | Crea en `Abierto`; calcula `sla_vence_en` por prioridad (ADR-0005) |
| `GET` | `/tickets/:id` | Detalle del ticket (`404` si no existe) |
| `GET` | `/tickets/:id/historial` | Auditoría escrita por la API (ADR-0004) |
| `PATCH` | `/tickets/:id/asignacion` | `Abierto → Asignado` |
| `PATCH` | `/tickets/:id/estado` | Transición validada dos veces; `409` antes que `400` (ADR-0003) |
| `POST` | `/tickets/:id/escalar` | Atajo por SLA usando la misma máquina de estados |

`GET /health` es bootstrap compartido; `/metrics` y `/auth/*` son del Integrante C.

### 2. Doble barrera — evidencia reproducible

Preparación (el header es necesario con `NODE_ENV=production`, valor por defecto del compose):

```bash
BASE=http://localhost:3000
JSON='Content-Type: application/json'
AUTH='Authorization: Bearer verificacion'

ID=$(curl -s -X POST $BASE/tickets -H "$JSON" -H "$AUTH" \
  -d '{"titulo":"Evidencia A","prioridad":"critica"}' \
  | node -pe "JSON.parse(require('fs').readFileSync(0,'utf8')).id")
```

**Curl 1 — `Abierto → Resuelto` CON motivo → 409 (la transición gana, ADR-0003):**

```bash
curl -s -X PATCH $BASE/tickets/$ID/estado -H "$JSON" -H "$AUTH" \
  -d '{"estado":"Resuelto","motivo":"motivo de prueba"}' -w '\nHTTP %{http_code}\n'
# HTTP 409
# {"error":"TRANSICION_INVALIDA","from":"Abierto","to":"Resuelto"}
```

**Curl 2 — `En proceso → Resuelto` SIN motivo → 400 (ADR-0006):**

```bash
ID2=$(curl -s -X POST $BASE/tickets -H "$JSON" -H "$AUTH" \
  -d '{"titulo":"Evidencia B","prioridad":"alta"}' \
  | node -pe "JSON.parse(require('fs').readFileSync(0,'utf8')).id")
curl -s -X PATCH $BASE/tickets/$ID2/asignacion -H "$JSON" -H "$AUTH" \
  -d '{"asignadoA":"dev"}' > /dev/null
curl -s -X PATCH $BASE/tickets/$ID2/estado -H "$JSON" -H "$AUTH" \
  -d '{"estado":"En proceso"}' > /dev/null
curl -s -X PATCH $BASE/tickets/$ID2/estado -H "$JSON" -H "$AUTH" \
  -d '{"estado":"Resuelto"}' -w '\nHTTP %{http_code}\n'
# HTTP 400
# {"error":"VALIDACION_INVALIDA","message":"motivo es obligatorio al resolver o escalar","details":{}}
```

**Curl 3 — `Cerrado → Abierto` vía API → 409:**

```bash
curl -s -X PATCH $BASE/tickets/$ID2/estado -H "$JSON" -H "$AUTH" \
  -d '{"estado":"Resuelto","motivo":"listo"}' > /dev/null
curl -s -X PATCH $BASE/tickets/$ID2/estado -H "$JSON" -H "$AUTH" \
  -d '{"estado":"Cerrado","motivo":"cierre"}' > /dev/null
curl -s -X PATCH $BASE/tickets/$ID2/estado -H "$JSON" -H "$AUTH" \
  -d '{"estado":"Abierto"}' -w '\nHTTP %{http_code}\n'
# HTTP 409
# {"error":"TRANSICION_INVALIDA","from":"Cerrado","to":"Abierto"}
```

**Curl 4 — `POST /tickets` con prioridad `critica` → `sla_vence_en` no nulo (~`now() + 2h`):**

```bash
curl -s -X POST $BASE/tickets -H "$JSON" -H "$AUTH" \
  -d '{"titulo":"Incidente crítico","prioridad":"critica"}'
# {"id":"...","estado":"Abierto","sla_vence_en":"2026-11-29T06:27:00.000Z"}
```

**Curl 5 — historial con `actor` real (no `"sistema"`):**

```bash
curl -s $BASE/tickets/$ID2/historial -H "$AUTH"
# [{"estado_origen":"Abierto","estado_destino":"Asignado","actor":"dev",...},
#  {"estado_origen":"Asignado","estado_destino":"En proceso","actor":"dev",...},
#  {"estado_origen":"En proceso","estado_destino":"Resuelto","actor":"dev","motivo":"listo",...},
#  {"estado_origen":"Resuelto","estado_destino":"Cerrado","actor":"dev","motivo":"cierre",...}]
```

**Psql 6 — Barrera 2: `UPDATE` directo `Cerrado → Abierto` → ERROR:**

```bash
docker exec soporteya-postgres psql -U soporteya -d soporteya \
  -c "UPDATE tickets SET estado = 'Abierto' WHERE estado = 'Cerrado';"
# ERROR:  Transición inválida: Cerrado -> Abierto
```

### 3. Stub de auth (temporal)

[`src/api/auth-stub.js`](./src/api/auth-stub.js) está montado en [`src/index.js`](./src/index.js) con `TODO(C): reemplazar authStub por el middleware JWT de /src/auth/`, después de `/health` (público) y antes de `/tickets`.

- `NODE_ENV=production` sin `Authorization: Bearer ...` → **401** `{"error":"NO_AUTENTICADO"}`.
- `NODE_ENV=development` (o con header Bearer) → inyecta `req.user = { rol: 'agente', id: 'dev' }` y avisa por consola.

**Cómo lo reemplaza C:** crear `/src/auth/` con verify de firma/expiración y middleware de roles (`usuario|agente|senior|admin`), y sustituir `app.use(authStub)` por ese middleware en `src/index.js`. Las rutas de A no cambian: todas leen `req.user?.id` para el historial (ADR-0004).

### 4. Qué queda para B

- El worker en `/src/worker/` debe consultar tickets **no cerrados** con `sla_vence_en` vencido y ejecutar `POST /tickets/:id/escalar` (o el `UPDATE` equivalente) con `motivo = 'SLA vencido'`. El motivo es obligatorio desde ADR-0006.
- Debe publicar/consumir `ticket.sla.alerta` y `ticket.escalado` por Redis, y en `/src/integrations/` enviar correo + WhatsApp.
- No debe recalcular el SLA: `sla_vence_en` ya viene calculado por la API (ADR-0005; valores `critica: 2h`, `alta: 8h`, `media: 24h`, `baja: 72h` son supuesto de A pendiente de confirmación de negocio).

### 5. Qué queda para C

- Reemplazar [`src/api/auth-stub.js`](./src/api/auth-stub.js) por middleware JWT real en `/src/auth/` (`/auth/login`, `/auth/refresh`, `/auth/me`, roles).
- Exponer `GET /metrics` con contadores de transiciones, escalamientos y 409; configurar Prometheus.
- Frontend React en `/frontend/` con el dashboard del agente.
- `/infra/nginx/nginx.conf` con `upstream` a `api-1:3000` y `api-2:3000`.
- `/infra/prometheus/prometheus.yml` con targets de API, Nginx y worker.

### 6. ADRs

- [ADR-0002 — Estado inicial y creación](./docs/adr/ADR-0002-estado-inicial-y-creacion.md)
- [ADR-0003 — Forma propia del 409 de transición inválida](./docs/adr/ADR-0003-409-transicion-invalida.md)
- [ADR-0004 — Auditoría API-only](./docs/adr/ADR-0004-auditoria-api-only.md)
- [ADR-0005 — SLA por prioridad](./docs/adr/ADR-0005-sla-por-prioridad.md)
- [ADR-0006 — Motivo obligatorio al escalar](./docs/adr/ADR-0006-motivo-al-escalar.md)

### 7. Cómo correr los tests

```bash
npm test               # rápido, sin BD real: 10 dominio + 9 API (19 tests)
docker compose up -d   # requisito previo SOLO para la integración
npm run test:integration  # 5 tests contra el Postgres del compose (pg real)
npm run test:all       # ambos
```

Si el compose no está levantado, la integración falla con:
`Levanta \`docker compose up -d\` antes de \`npm run test:integration\``.

La URL canónica es `postgresql://soporteya:dev-only@localhost:5432/soporteya`. Desde el host el test lee `DATABASE_URL` (o `.env`, traduciendo `@postgres:` → `@localhost:`) y usa el puerto adicional publicado por compose `POSTGRES_TEST_PORT` (default `55432`), porque en algunos equipos Windows un PostgreSQL nativo captura el puerto `5432`. El puerto `5432` sigue publicado para los comandos `psql`/`curl` habituales.

### 8. Criterios de aceptación de A (checklist para el profesor)

- [x] `ticket-state-machine.js` puro, sin I/O ni `Date.now()`.
- [x] Trigger SQL rechaza transiciones inválidas, incluido `Cerrado → *`.
- [x] API responde 409 con body exacto `{ error, from, to }`.
- [x] `Cerrado` es estado final en JS, en SQL y en tests.
- [x] Historial con `actor` real (no `"sistema"`).
- [x] SLA por prioridad calculado en `POST /tickets` (`critica: 2h`, `alta: 8h`, `media: 24h`, `baja: 72h`).
- [x] Stub de auth: 401 en prod sin header, 200 en dev.
- [x] Tests unitarios (dominio) + tests de integración (contra Postgres) en verde.
