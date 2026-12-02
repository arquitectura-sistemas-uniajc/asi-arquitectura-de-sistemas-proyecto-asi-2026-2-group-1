# CONTRATO.md — Contrato del Proyecto SoporteYa

> **Fuente de verdad del repositorio.** Este documento es obligatorio para todo integrante y para cualquier agente de IA que trabaje en el repo.
> Si el código contradice este documento, **el código está equivocado**. Todo cambio a estas decisiones debe hacerse primero aquí y registrarse como ADR en `/docs/adr/`.
> Idioma del proyecto: **español**. Convención de código: `kebab-case` para archivos, `camelCase` para funciones/variables.

---

## 1. Contexto del Proyecto

**SoporteYa** es una mesa de ayuda (help desk) para la gestión de incidentes y solicitudes mediante **tickets** con control de **SLA** (tiempos de respuesta y resolución por prioridad).

- Un usuario abre un ticket → un agente de soporte lo toma → se trabaja → puede escalarse → se resuelve → se cierra.
- El incumplimiento de SLA dispara el **Worker de escalamiento**, que notifica por **correo** y **WhatsApp**.
- Todo cambio de estado es **validado dos veces** (dominio + base de datos) para garantizar la integridad del flujo, incluso si un cliente llama a la API directamente o alguien hace `UPDATE` a la tabla a mano.

---

## 2. Arquitectura (C4 Nivel 2)

```
                    ┌──────────────┐
   Usuario/Agente ─▶ │  Frontend    │  React (SPA)
                    │  (React)     │
                    └──────┬───────┘
                           │ HTTPS
                    ┌──────▼───────┐
                    │    Nginx     │  Reverse proxy / TLS / static files / rate limit
                    └──────┬───────┘
                           │
              ┌────────────┴────────────┐
              │      API (2 réplicas)    │  Node.js — /src/api + /src/domain + /src/auth
              └───┬─────────────────┬───┘
                  │                 │
          ┌───────▼──────┐   ┌──────▼───────┐
          │  PostgreSQL  │   │    Redis     │  sesiones/cache JWT + cola de trabajos
          └───────┬──────┘   └──────┬───────┘
                  │                 │
                  │         ┌───────▼──────────┐
                  │         │ Worker escalado  │  /src/worker (consume eventos SLA)
                  │         └───┬──────────┬───┘
                  │             │          │
                  │      ┌──────▼───┐ ┌────▼──────┐
                  │      │  Correo  │ │ WhatsApp │  /src/integrations
                  │      └──────────┘ └───────────┘
                  │
          ┌───────▼────────┐
          │  Prometheus    │  scraping /metrics de API + Nginx + Worker
          └────────────────┘
```

| Componente | Tecnología | Responsabilidad |
|---|---|---|
| Frontend | React | UI de agentes y usuarios; consume la API con JWT |
| Nginx | nginx:alpine | Reverse proxy, TLS, estáticos, límite de reqs |
| API | Node.js, **2 réplicas** | Endpoints REST, validación de dominio, JWT, métricas |
| PostgreSQL | Postgres | Persistencia de tickets, usuarios, historial **y trigger de transiciones** |
| Redis | Redis | Cache/sesiones, cola de escalamientos, rate limiting |
| Worker | Node.js (proceso separado) | Detecta SLA vencido y publica escalamiento |
| Correo | SMTP / proveedor de email | Notificación de escalamiento y cierre |
| WhatsApp | API de WhatsApp Business | Notificación de escalamiento al agente |

> Evidencia del diagrama: `docs/arquitectura/DiagramaC4_Nivel2.pdf`.

---

## 3. Requisitos No Funcionales Críticos (RNF)

| RNF | Objetivo | Verificación |
|---|---|---|
| **Disponibilidad** | **99.5%** mensual | Healthcheck `/health`; 2 réplicas de API; monitor Postman + alerta |
| **Latencia** | **p95 < 0.5 s** en endpoints de tickets | k6 en `/infra/k6/` con umbral `http_req_duration p(95) < 500` |
| **Concurrencia** | **50 usuarios concurrentes** | Prueba de carga k6 con 50 VUs sostenidos |
| **Costo** | **< $60 USD / mes** (infraestructura total) | Revisión mensual; compose local para desarrollo; sin servicios premium |
| **Observabilidad** | **Métricas con Prometheus** | `GET /metrics` expone contadores de transiciones, escalamientos y errores 409; dashboard/alertas |

Reglas derivadas:
- **Ninguna transición inválida puede persistir**, pase por la API o por SQL directo (doble barrera, ver §6).
- El ticket `Cerrado` es **inmutable**; cualquier intento de modificar su estado responde **409**.
- Los secretos (JWT secret, credenciales SMTP/WhatsApp, DB) **nunca** se commitean: van en variables de entorno / `.env` ignorado.

---

## 4. Estructura de Carpetas (Obligatoria)

```
/
├── CONTRATO.md               ← este contrato
├── package.json              ← Node.js, scripts start/dev/test
├── package-lock.json         ← generado con npm install (obligatorio: Dockerfile usa npm ci)
├── Dockerfile                ← renombrado desde Dockerfile.v0
├── docker-compose.yml        ← api x2 + nginx + postgres + redis + worker + prometheus
├── .env.example              ← plantilla de variables (sin valores reales)
├── .gitignore
├── src/
│   ├── api/                  ← (A) endpoints de tickets, controladores, rutas
│   ├── domain/               ← (A) máquina de estados pura (ticket-state-machine.js)
│   ├── auth/                 ← (C) JWT, middleware de roles, login
│   ├── worker/               ← (B) consumidor de escalamientos por SLA
│   ├── integrations/         ← (B) email.js, whatsapp.js
│   └── index.js              ← bootstrap Express: /health, /metrics, rutas
├── db/
│   └── migrations/           ← (A) SQL: tablas, datos semilla, trigger de transiciones
├── frontend/                 ← (C) app React (Vite), pantallas de tickets
├── infra/
│   ├── nginx/                ← (C) nginx.conf
│   ├── compose/              ← (C) compose específico por entorno
│   ├── ci/                   ← (C) pipeline: lint → test → build → k6 → publish
│   ├── k6/                   ← (C) scripts de carga (50 VUs, p95 < 0.5s)
│   └── prometheus/           ← (C) prometheus.yml y reglas de alerta
└── docs/
    ├── arquitectura/         ← C4 Nivel 2 (evidencia existente)
    └── adr/                  ← Decisiones Architecture Record (formato ADR-000X)
```

**Regla:** no se crean módulos nuevos fuera de estas carpetas sin actualizar este archivo y añadir un ADR.

---

## 5. Reparto de Trabajo

| Integrante | Responsabilidad | Carpetas que posee |
|---|---|---|
| **A** | Flujo del Agente de Soporte y **Máquina de Estados** (API + Domain + DB) | `/src/api/`, `/src/domain/`, `/db/migrations/` |
| **B** | **Worker de escalamiento** e integraciones (Email/WhatsApp) | `/src/worker/`, `/src/integrations/` |
| **C** | **Auth**, **Frontend** e **Infraestructura** | `/src/auth/`, `/frontend/`, `/infra/` |

A = Monica Ortiz, B = Valentina Paz, C = Natalia Solís

- Todo cambio que cruces dos áreas (p. ej. nuevo estado que dispare email) requiere **review explícito de ambos integrantes** y un ADR.
- La máquina de estados es propiedad de **A**; B y C la consumen, **no la duplican**.

---

## 6. Contrato de la Máquina de Estados (Reto Arquitectónico)

### 6.1 Estados

`Abierto` → `Asignado` → `En proceso` → `Escalado` → `Resuelto` → `Cerrado`

**Regla de oro:** `Cerrado` es **estado final**. No tiene **ninguna** transición de salida, en ninguna capa (JS, API ni SQL). Para un nuevo requerimiento se crea un ticket nuevo; **nunca** se reabre un ticket cerrado.

### 6.2 Doble barrera (obligatoria)

> **Creación:** `POST /tickets` no es una transición (no hay par `origen → destino`). El ticket nace en `Abierto` porque el trigger `BEFORE INSERT` lo exige; el dominio exporta `ESTADO_INICIAL` para que la API no invente otro estado.

**Barrera 1 — Dominio (JS puro):** `src/domain/ticket-state-machine.js`
- Módulo **puro**: sin I/O, sin BD, sin `Date.now()`, sin dependencias de Express.
- Expone `ESTADOS`, `TRANSICIONES_VALIDAS`, `puedeTransicionar(origen, destino)` y `validarTransicion(origen, destino)`.
- `validarTransicion` **lanza** `TransicionInvalidaError` cuando el par `(origen, destino)` no está en la tabla.
- La API (`/src/api/`) traduce ese error a **HTTP 409 Conflict** con cuerpo:
  ```json
  { "error": "TRANSICION_INVALIDA", "from": "Resuelto", "to": "Abierto" }
  ```
- Pruebas unitarias cubren **todas** las celdas válidas e inválidas de la tabla §7, incluido `Cerrado → cualquier estado`.

**Barrera 2 — Base de datos (trigger SQL):** `db/migrations/00X_trigger_transiciones.sql`
- `BEFORE UPDATE OF estado ON tickets` (y `BEFORE INSERT` para el estado inicial):
  consulta la tabla `ticket_transiciones(origen, destino)` y, si el par no existe, ejecuta `RAISE EXCEPTION 'Transición inválida: % -> %', OLD.estado, NEW.estado` (SQLSTATE `P0001` / `23514`).
- El rollback de PostgreSQL garantiza que **ni siquiera un `UPDATE` manual** pueda violar el flujo.
- La API mapea el error SQL a **409**, con el mismo contrato de respuesta que la barrera 1.
- Ambas barreras usan **la misma tabla de transiciones** como fuente única (la tabla SQL se siembra desde la lista canónica de §7).
- La **auditoría** en `ticket_historial` la escribe **la API**, no el trigger: el trigger solo valida. Consecuencia (decisión **API-only**, ADR-0004): un `UPDATE` SQL directo válido no genera historial.

> Si ambas barreras se contradicen, **se corrige la tabla canónica de §7 y su migración** antes de tocar el código.

---

## 7. Tabla de Transiciones Válidas (explícita)

| Estado actual | Puede pasar a | Condición / actor | Observación |
|---|---|---|---|
| **Abierto** | `Asignado` | Agente toma el ticket | Vía `PATCH /tickets/:id/asignacion` |
| **Asignado** | `En proceso` | Agente inicia trabajo | — |
| **En proceso** | `Escalado` | Agente o Worker (SLA) | Requiere `motivo` de escalamiento; dispara evento → email + WhatsApp (B) |
| **En proceso** | `Resuelto` | Agente | Requiere `motivo` de resolución |
| **Escalado** | `En proceso` | Agente senior reanuda | — |
| **Escalado** | `Resuelto` | Agente senior | Requiere `motivo` de resolución |
| **Resuelto** | `Cerrado` | Agente / cierre automático | Cierre normal |
| **Resuelto** | `En proceso` | Agente | **Reapertura controlada**, solo antes de cerrar |
| **Cerrado** | **(ninguna)** | — | **Estado final. Sin transiciones de salida.** |

**Cualquier par no listado arriba es inválido** y debe ser rechazado con 409 por la API y por el trigger. En particular: `Cerrado → *`, `Abierto → Resuelto`, `Abierto → Cerrado`, `Asignado → Escalado`.

---

## 8. Lista de Endpoints Acordados

| Método | Ruta | Descripción | Dueño | Respuesta relevante |
|---|---|---|---|---|
| `GET` | `/health` | Liveness para Docker/Nginx/monitor. Sin auth | C | `200 { status: "ok", uptime }` |
| `GET` | `/metrics` | Métricas Prometheus (red interna) | C | `200 text/plain` |
| `POST` | `/auth/login` | Emite JWT con `rol` | C | `200 { token, expiresIn }` |
| `POST` | `/auth/refresh` | Renueva JWT usando refresh token en Redis | C | `200 { token }` |
| `GET` | `/auth/me` | Usuario autenticado y sus roles | C | `200 { id, nombre, rol }` |
| `GET` | `/tickets` | Lista paginada; filtros `estado`, `prioridad`, `asignadoA`, `page`, `limit` | A | `200 { data: [], meta: {} }` |
| `POST` | `/tickets` | Crea ticket en `Abierto` (validado por la máquina) | A | `201 { id, estado: "Abierto" }` |
| `GET` | `/tickets/:id` | Detalle del ticket | A | `200` / `404` |
| `GET` | `/tickets/:id/historial` | Historial de cambios de estado | A | `200 []` |
| `PATCH` | `/tickets/:id/asignacion` | Asigna agente (`Abierto → Asignado`) | A | `200` / `409` |
| `PATCH` | `/tickets/:id/estado` | **Transición de estado**. Body: `{ "estado": "Escalado", "motivo": "..." }` | A | `200` / **409 `TRANSICION_INVALIDA`** / `403` por rol |
| `POST` | `/tickets/:id/escalar` | Atajo de escalamiento por SLA (llama a la misma máquina) | A + B | `200` / `409` |

**Eventos internos (no HTTP público):**
- `ticket.escalado` → Redis → `/src/worker/` → `/src/integrations/email.js` + `whatsapp.js` (B).
- `ticket.sla.alerta` → Worker → escalamiento automático antes del vencimiento.

Convenciones:
- Todas las rutas salvo `/health` y `/auth/login` exigen `Authorization: Bearer <JWT>`.
- Middleware JWT real en `src/api/auth-stub.js` (integrado por C). En `NODE_ENV=development` sin `Authorization`, inyecta `req.user = { rol: 'agente', id: 'dev' }` para no bloquear tests locales. En `NODE_ENV=production`, exige `Authorization: Bearer <JWT firmado con JWT_SECRET>` y responde 401 si falta o es inválido.
- Roles: `usuario`, `agente`, `senior`, `admin`. `PATCH /tickets/:id/estado` está restringido por rol.
- Errores uniformes: `{ "error": "CODIGO", "message": "...", "details": {} }`.
- **Excepción:** el 409 de transición usa **exactamente** `{ "error": "TRANSICION_INVALIDA", "from": "...", "to": "..." }`, sin `message` ni `details` (ver §6.2).

---

## 9. Estado Inicial del Repo (checklist de arranque)

Estado actual verificado: solo existen `README.md`, `Dockerfile.v0` y `docs/arquitectura/DiagramaC4_Nivel2.pdf`.

Antes de escribir funcionalidad, **en este orden**:

1. `mv Dockerfile.v0 Dockerfile`
   - El Dockerfile usa `npm ci`, que **falla sin lockfile**: el paso 2 es bloqueante.
2. Crear `package.json` base (nombre `soporteYa-api`, `type: module`, scripts `start`, `dev`, `test`, `lint`).
3. Ejecutar `npm install` para **generar `package-lock.json`** y commitearlo.
4. Crear `src/index.js` con el bootstrap de Express y el endpoint `GET /health` funcionando.
   - Verificar: `docker build -t soporteya . && docker run -p 3000:3000 soporteya` → `curl localhost:3000/health` → 200.
5. Crear `docker-compose.yml` con: `api-1`, `api-2`, `nginx`, `postgres`, `redis`, `worker`, `prometheus`.
6. Crear `.env.example` y `.gitignore` (incluir `.env`, `node_modules`, `dist`).
7. Crear los archivos `.gitkeep` en **todas** las carpetas obligatorias de §4 que aún no tengan contenido:
   ```
   src/api/.gitkeep
   src/domain/.gitkeep
   src/auth/.gitkeep
   src/worker/.gitkeep
   src/integrations/.gitkeep
   db/migrations/.gitkeep
   frontend/.gitkeep
   infra/nginx/.gitkeep
   infra/compose/.gitkeep
   infra/ci/.gitkeep
   infra/k6/.gitkeep
   infra/prometheus/.gitkeep
   docs/adr/.gitkeep
   ```
8. Añadir este `CONTRATO.md` al repo y confirmar que todo el equipo lo ha leído.

**Definición de "listo para empezar":** `docker compose up` levanta los 2 replicas, `/health` responde 200, y `npm test` pasa (aunque sea el test inicial de `/health`).

---

## 10. Reglas de Trabajo para Agentes de IA

- Leer este archivo **antes** de cualquier cambio; no asumir convenciones externas.
- No editar carpetas de otro integrante sin revisión (§5).
- No crear una segunda implementación de la máquina de estados: **solo** `src/domain/ticket-state-machine.js`.
- No permitir `Cerrado → *` en ningún código, migración ni test.
- Todo endpoint nuevo se añade primero a la tabla §8 de este archivo.
- Todo cambio arquitectónico se documenta como `docs/adr/ADR-000X-<titulo>.md`.
- Los secretos nunca se escriben en archivos versionados; usar `.env.example` con placeholders.
