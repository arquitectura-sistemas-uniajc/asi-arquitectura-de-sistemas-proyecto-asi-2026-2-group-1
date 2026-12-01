# Requisitos No Funcionales (RNF) — SoporteYa

> **Proyecto:** SoporteYa — mesa de ayuda con tickets y SLA
> **Grupo:** 10
> **Integrantes:** Monica Ortiz, Natalia Solís, Valentina Paz
>
> Cada RNF incluye: **atributo**, **métrica**, **umbral numérico**, **condición de carga** y **cómo se verifica**. Los umbrales son supuestos del equipo (S) o decisiones del cliente (D) según el taller de estimación; se validan en el Hito 2.

---

## RNF-01 · Rendimiento (latencia de la API)

| Campo | Valor |
|---|---|
| **Atributo** | Rendimiento |
| **Métrica** | Latencia p95 de los endpoints de tickets (`GET /tickets`, `POST /tickets`, `PATCH /tickets/:id/estado`) |
| **Umbral** | **p95 < 500 ms** |
| **Condición de carga** | 50 usuarios concurrentes sostenidos durante 10 minutos, con mezcla 70% lecturas / 30% escrituras, sobre el stack del `docker-compose.yml` (2 réplicas de API + Postgres + Redis) |
| **Verificación** | Script k6 en `infra/k6/` con umbral `http_req_duration{scenario:tickets} p(95) < 500`. Se corre contra `http://localhost:3000` antes de cada entrega. Evidencia: salida de k6 en `docs/despliegue.md` o en el README. |

**Justificación:** el pico estimado es 4.85 pet/s. Con 50 usuarios concurrentes y p95 < 500 ms, el sistema cumple el RNF de rendimiento. La máquina de estados es pura (sin I/O) y el 409 se genera antes de tocar la BD, lo que ayuda a mantener la latencia baja.

---

## RNF-02 · Disponibilidad

| Campo | Valor |
|---|---|
| **Atributo** | Disponibilidad |
| **Métrica** | Porcentaje de tiempo con `GET /health` respondiendo 200 en al menos una réplica de la API |
| **Umbral** | **≥ 99.5% mensual** en horario laboral (8:00–18:00, lunes a viernes) |
| **Condición de carga** | Operación normal + caída simulada de una réplica (`docker stop soporteya-api-1`) |
| **Verificación** | Healthcheck de Docker en cada réplica (`HEALTHCHECK` del `Dockerfile`). Monitor externo (Postman Monitor o `curl` programado) que consulte `/health` cada 5 min. Prueba de tolerancia a fallos: detener `api-1` y verificar que `api-2` sigue respondiendo. Evidencia: `docker compose ps` mostrando ambas réplicas `healthy`. |

**Justificación:** el briefing exige 99.5% en horario laboral y tolerancia a fallos. Con 2 réplicas y Nginx como balanceador, el sistema sobrevive a la caída de una réplica.

---

## RNF-03 · Concurrencia (capacidad de usuarios)

| Campo | Valor |
|---|---|
| **Atributo** | Escalabilidad / Concurrencia |
| **Métrica** | Número de usuarios concurrentes sostenidos sin degradar el p95 por encima del umbral del RNF-01 |
| **Umbral** | **≥ 50 usuarios concurrentes**; degradación aceptable hasta **100** (duplicar la carga base) |
| **Condición de carga** | Prueba de carga con k6 simulando 50 VUs (usuarios virtuales) durante 10 min; luego 100 VUs durante 5 min para verificar que el sistema no colapsa |
| **Verificación** | k6 con escenarios `ramp-up` a 50 VUs, `steady` 10 min y `ramp-up` a 100 VUs. Se mide p95 y tasa de error. Evidencia: reporte de k6. |

**Justificación:** el briefing exige "capacidad de duplicar la carga base sin degradar el servicio". El pico estimado es 4.85 pet/s con 50 concurrentes; el sistema está dimensionado para 50 y debe tolerar 100 sin caerse (aunque el p95 puede subir).

---

## RNF-04 · Seguridad (transporte y autenticación)

| Campo | Valor |
|---|---|
| **Atributo** | Seguridad |
| **Métrica** | (a) Porcentaje de endpoints que exigen HTTPS; (b) porcentaje de endpoints que exigen `Authorization: Bearer <JWT>`; (c) contraseñas hasheadas con bcrypt/argon2 |
| **Umbral** | **(a) 100%** de endpoints públicos vía HTTPS; **(b) 100%** de endpoints salvo `/health` y `/auth/login`; **(c) 100%** de contraseñas hasheadas |
| **Condición de carga** | Operación normal; intento de acceso sin token a `GET /tickets` debe dar 401 |
| **Verificación** | (a) Nginx configurado con TLS (Let's Encrypt o certificado autofirmado en dev); (b) test de integración que hace `GET /tickets` sin `Authorization` y espera 401 en `NODE_ENV=production`; (c) revisar que la tabla `usuarios` (de C) tenga `password_hash` y no `password`. Evidencia: test en `src/api/tickets-api.test.js`. |

**Justificación:** el briefing exige HTTPS, autenticación obligatoria, contraseñas encriptadas y BD aislada. El middleware JWT falla cerrado en producción (401 sin Bearer).

---

## RNF-05 · Integridad del flujo (reto arquitectónico)

| Campo | Valor |
|---|---|
| **Atributo** | Integridad / Consistencia |
| **Métrica** | Porcentaje de transiciones inválidas que son rechazadas por **ambas** barreras (dominio y base de datos) |
| **Umbral** | **100%** de transiciones inválidas rechazadas con **409** (API) y con **P0001** (SQL directo). **0** transiciones inválidas persistidas |
| **Condición de carga** | Operación normal + intento de `UPDATE` directo a la BD con una transición inválida (p. ej. `Cerrado → Abierto`) |
| **Verificación** | (a) Tests unitarios de la máquina de estados: 36 combinaciones, 8 válidas, 28 inválidas; (b) test de integración contra Postgres real: `UPDATE tickets SET estado='Abierto' WHERE estado='Cerrado'` debe lanzar `P0001`; (c) curl `PATCH /tickets/:id/estado` con `Cerrado → Abierto` debe dar 409. Evidencia: `npm run test:all` (24/24) + los 5 curl + 1 psql del README. |

**Justificación:** es el reto arquitectónico del proyecto. La doble barrera (JS puro + trigger SQL) garantiza que **ni siquiera un `UPDATE` manual** pueda violar el flujo. `Cerrado` es estado final en JS, en SQL y en tests.

---

## RNF-06 · Observabilidad (métricas y alertas)

| Campo | Valor |
|---|---|
| **Atributo** | Observabilidad |
| **Métrica** | (a) Disponibilidad del endpoint `/metrics`; (b) tiempo de detección de fallo del worker de escalamiento; (c) tiempo de detección de latencia > 2 s |
| **Umbral** | **(a) 100%** de disponibilidad de `/metrics`; **(b) alerta en < 5 min** si el worker falla; **(c) alerta en < 5 min** si p95 > 2 s |
| **Condición de carga** | Operación normal; simulación de caída del worker (`docker stop soporteya-worker`) y de latencia alta (inyección de `sleep` en la API) |
| **Verificación** | `/metrics` expone contadores de transiciones, escalamientos y errores 409 (pendiente de C). Prometheus scrapea cada 15 s. Reglas de alerta en `infra/prometheus/` (pendiente de C). Evidencia: dashboard de Prometheus con las métricas. |

**Justificación:** el briefing exige métricas con Prometheus y alertas si el escalamiento falla o si la latencia supera 2 s.

---

## RNF-07 · Costo (infraestructura en AWS)

| Campo | Valor |
|---|---|
| **Atributo** | Costo |
| **Métrica** | Gasto mensual de infraestructura en AWS (EC2 + VPC + almacenamiento + transferencia) |
| **Umbral** | **≤ $60 USD/mes** (techo del briefing). Cotización real: **~$65 USD/mes** con la Opción B (servicios gestionados) del taller de estimación |
| **Condición de carga** | Instancia EC2 t3.micro encendida 24/7 + VPC + 20 GB de disco + transferencia mínima |
| **Verificación** | Cotización en AWS Calculator (región `us-east-1`, fecha 2026-11-24) + revisión mensual en Billing → Bills. Evidencia: `docs/despliegue.md` con el costo estimado encendida y detenida, comparado con el RNF. |

**Justificación:** el briefing exige ≤ $60 USD/mes. La cotización del taller de estimación da ~$65 USD/mes para la Opción B (2 réplicas + Postgres gestionado + Redis). **Hay una discrepancia de $5** entre el briefing y la cotización; el equipo decide **priorizar la disponibilidad (Opción B) y documentar la diferencia en un ADR** (ver ADR-0005 y ADR-0007 si se crea). Si el profesor exige ≤ $60, se puede optar por la Opción A (~$33/mes) pero se pierde la tolerancia a fallos.

---

## RNF-08 · Recuperación ante desastres (RTO / RPO)

| Campo | Valor |
|---|---|
| **Atributo** | Recuperación |
| **Métrica** | (a) **RTO** (Recovery Time Objective): tiempo máximo para restaurar el servicio tras un desastre; (b) **RPO** (Recovery Point Objective): pérdida máxima de datos aceptable |
| **Umbral** | **RTO ≤ 2 horas**; **RPO ≤ 24 horas** |
| **Condición de carga** | Simulación de desastre: borrar el volumen de Postgres (`docker compose down -v`) y restaurar desde el respaldo diario |
| **Verificación** | (a) Backup automático de Postgres (snapshot diario en AWS RDS o `pg_dump` programado); (b) procedimiento documentado en `MANUAL.md` para restaurar; (c) prueba de restauración: `docker compose down -v`, restaurar el dump, `docker compose up -d --build`, verificar `/health` y que los tickets siguen ahí. Evidencia: `docs/despliegue.md` con el tiempo medido de restauración. |

**Justificación:** el briefing exige RTO < 2 h y RPO < 24 h. El trigger SQL garantiza la integridad de los datos incluso en restauración; el `pg_dump` diario cumple el RPO de 24 h. La auditoría API-only (ADR-0004) permite reconstruir el historial si se pierde el backup más reciente.

---

## Resumen de umbrales

| RNF | Atributo | Umbral | Verificación |
|---|---|---|---|
| RNF-01 | Rendimiento | p95 < 500 ms con 50 VUs | k6 |
| RNF-02 | Disponibilidad | ≥ 99.5% mensual en horario laboral | Healthcheck + monitor |
| RNF-03 | Concurrencia | ≥ 50 VUs sostenidos; tolera 100 | k6 |
| RNF-04 | Seguridad | 100% HTTPS + JWT; contraseñas hasheadas | Nginx + tests |
| RNF-05 | Integridad | 100% transiciones inválidas rechazadas (409 + P0001) | Tests + curl + psql |
| RNF-06 | Observabilidad | `/metrics` 100%; alertas < 5 min | Prometheus |
| RNF-07 | Costo | ≤ $60 USD/mes (cotización ~$65) | AWS Calculator + Billing |
| RNF-08 | Recuperación | RTO ≤ 2 h; RPO ≤ 24 h | Backup + restauración |

---

## Trazabilidad RNF → ADR

| RNF | ADR relacionado | Cómo lo justifica |
|---|---|---|
| RNF-01 (Rendimiento) | ADR-0003 (409 antes que 400) | La transición inválida se detecta en dominio (sin I/O) antes de tocar la BD, lo que reduce latencia. |
| RNF-02 (Disponibilidad) | — (decisión de 2 réplicas en `CONTRATO.md`) | 2 réplicas de API toleran la caída de una. |
| RNF-03 (Concurrencia) | ADR-0005 (SLA por prioridad) | El SLA se calcula en la creación, no en cada request; reduce carga. |
| RNF-04 (Seguridad) | ADR-0003 (409 con forma propia) | El middleware JWT falla cerrado en prod |
| RNF-05 (Integridad) | ADR-0002 (Estado inicial) + ADR-0004 (Auditoría API-only) + ADR-0006 (Motivo al escalar) | La doble barrera y el estado inicial en `Abierto` garantizan integridad. |
| RNF-06 (Observabilidad) | — (pendiente de C) | `/metrics` y Prometheus. |
| RNF-07 (Costo) | ADR-0005 (SLA por prioridad) + ADR-0007 (si se crea) | La cotización de ~$65/mes prioriza disponibilidad sobre costo; se documenta la diferencia con el briefing. |
| RNF-08 (Recuperación) | ADR-0004 (Auditoría API-only) | El historial en `ticket_historial` permite reconstruir el estado tras una restauración. |