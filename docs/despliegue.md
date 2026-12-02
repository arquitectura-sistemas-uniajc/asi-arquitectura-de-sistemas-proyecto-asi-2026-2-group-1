# Despliegue en AWS — SoporteYa

**Región:** us-east-2 (Ohio)
**Lanzamiento de la instancia:** 2026-11-24
**Verificación del servicio:** 2026-12-01 (hora de Colombia)
**Estado actual:** detenida, no terminada
**Instancia:** `soporteya-web` — `i-091078256dccc846f` — `t3.micro`, Ubuntu 24.04
**VPC:** predeterminada — `vpc-0d9c5194409d875a7`, CIDR `172.31.0.0/16`
**Subred de la instancia:** `subnet-04f8edb5384ee6a38`, CIDR `172.31.32.0/20`, AZ `us-east-2c`
**Grupo de seguridad:** `soporteya-web-sg` — `sg-0f3c1e56d81d0be8b`
**Volumen raíz:** 10 GiB, gp3
**IP pública usada en las pruebas:** `3.134.111.3` (temporal; puede cambiar al iniciar la instancia).

## 1. Arquitectura desplegada

Una instancia EC2 ejecuta el stack de Docker Compose. NGINX publica HTTP por el puerto 80 y distribuye las solicitudes `/api/` entre dos réplicas de la API. PostgreSQL y Redis se comunican con los contenedores por la red interna de Docker.

Compose también inicia Prometheus y un contenedor `worker`. En la captura de `docker compose ps`, las API, PostgreSQL y Redis aparecen saludables; NGINX y Prometheus están en ejecución. El `worker` aparece en estado `health: starting`; no se confirma que su función esté operativa.

El Compose no tiene un servicio `web` para el frontend. La verificación realizada confirma la ruta de salud de la API, `/api/health`, no una interfaz web.

El VPC utilizado por la instancia es el VPC predeterminado de AWS. PostgreSQL no publica el puerto 5432 en el host y el grupo de seguridad no permite tráfico entrante por ese puerto.

Diagrama de despliegue: `docs/arquitectura/despliegue-aws.png`
Fuente editable: `docs/arquitectura/despliegue-aws.png`

> **Alinear documentación:** los diagramas y el plan de red deben reflejar el VPC predeterminado `172.31.0.0/16` y la subred real de la instancia. No usar como evidencia de esta EC2 el mapa de la otra VPC `10.0.0.0/16`.

## 2. Requisitos y seguridad

- Ubuntu 24.04, Docker y Docker Compose en la EC2.
- La llave privada `soporteya-kp.pem` permanece fuera del repositorio.
- `.env` no se versiona; `.gitignore` excluye `.env` y archivos `.pem`.
- El grupo de seguridad tiene estas reglas de entrada:

| Tipo | Puerto | Origen | Justificación |
|---|---:|---|---|
| SSH | 22 | IP pública del administrador, limitada a `/32` | Administración de la instancia |
| HTTP | 80 | `0.0.0.0/0` | Acceso público a NGINX |

No hay reglas de entrada para 3000, 3001, 5432, 6379 ni 9090. Las pruebas externas confirmaron que 3000 y 5432 no responden desde Internet.

**Secretos:** se verificó en la instancia que `JWT_SECRET`, `POSTGRES_PASSWORD` y `DATABASE_URL` están configurados y no conservan los valores de ejemplo comprobados. `.env` no está versionado y está excluido por `.gitignore`.

## 3. Pasos realizados

1. Se lanzó la instancia Ubuntu `t3.micro` en `us-east-2`.
2. Se conectó por SSH con el usuario `ubuntu` y la llave del par `soporteya-kp`.
3. Se clonó el repositorio y se creó `.env` a partir de `.env.example`.
4. Se estableció `NODE_ENV=production`.
5. Se inició el stack con `docker compose up -d --build`.
6. Se corrigió la configuración de NGINX para cargar `infra/nginx/nginx.conf`, enrutar `/api/` a las API y retirar la referencia a `web:80`, que no correspondía a un servicio existente.
7. Se validó `/api/health` desde la instancia y desde un equipo externo.
8. Se detuvo la instancia desde AWS. La captura muestra el estado **Detenida**.

## 4. Verificación posterior

| Prueba | Resultado esperado | Resultado observado |
|---|---|---|
| `curl -i http://3.134.111.3/api/health` | HTTP 200 | HTTP 200, `{"status":"ok",...}` |
| `curl -i http://localhost:3000/health` en EC2 | HTTP 200 | HTTP 200 |
| `curl -i http://localhost:3001/health` en EC2 | HTTP 200 | HTTP 200 |
| `curl --max-time 5 -i http://3.134.111.3:3000/health` | Timeout | `curl: (28) Connection timed out` |
| `Test-NetConnection 3.134.111.3 -Port 5432` | `TcpTestSucceeded: False` | `False` |

La IP pública anterior es la utilizada al realizar las pruebas; al detener e iniciar la instancia puede cambiar. Los puertos API y PostgreSQL no resultaron accesibles desde Internet durante la verificación.

### Prometheus

Prometheus está ejecutándose en la instancia EC2 y consulta las métricas de ambas réplicas de la API. La verificación se realizó después del despliegue del commit `d2eb848`.

| Objetivo | Endpoint | Estado |
|---|---|---|
| API 1 | `api-1:3000/metrics` | UP |
| API 2 | `api-2:3000/metrics` | UP |

Las dos APIs respondieron en `/metrics` y Prometheus reportó `health: up` para ambos objetivos. El worker y Nginx no forman parte de este monitoreo.

![Objetivos Prometheus en estado UP](despliegue/prometheus-targets.png)

## 5. Evidencias

- Mapa de recursos del VPC utilizado: ![Mapa de recursos](despliegue/resource-map.png)
- Estado de los contenedores: ![docker compose ps](despliegue/compose-ps.png)
- Salud de la API desde Internet: ![Prueba de salud](despliegue/prueba-health.png)
- Aislamiento del puerto 3000: ![Prueba del puerto 3000](despliegue/prueba-3000.png)
- Aislamiento de PostgreSQL: ![Prueba del puerto 5432](despliegue/prueba-5432.png)
- Instancia detenida: ![Estado detenido](despliegue/stopped.png)
- Resultados de k6 para RNF-01: ![Resultados de k6](despliegue/k6-rnf01.png)

## 6. Evidencia de los RNF

| RNF | Evidencia | Resultado |
|---|---|---|
| RNF-01 (latencia p95 < 500 ms) | `docs/despliegue/k6-rnf01.png`; prueba k6 sobre `/api/health` mediante NGINX, con hasta 5 usuarios durante 60 s | Cumple en esta prueba: p95 = 89,26 ms; 130/130 respuestas HTTP 200. |
| RNF-07 — Costo ≤ US$60/mes | Estimación base y Billing de dic 2026 | Gasto observado: US$0,17. Es un acumulado parcial; por sí solo no demuestra el costo mensual proyectado. |
| RNF-08 — RTO ≤ 2 h, RPO ≤ 24 h | Política DLM `policy-067a112522398d73f` y restauración manual aislada con `pg_dump`/`pg_restore` | Parcial: política diaria habilitada, pero el primer snapshot está pendiente de verificación. La restauración de prueba tardó 0,321 s; conteos: 0 tickets, 0 historial y 8 transiciones. No había tickets para verificar ni se midió la recuperación completa del servicio; RTO y RPO siguen pendientes. |

## 7. Costos

Estimación mensual de referencia para 730 horas, una instancia `t3.micro`, un volumen gp3 de 10 GiB y una IPv4 pública automática mientras la instancia está encendida:

| Concepto | Encendida todo el mes | Detenida todo el mes |
|---|---:|---:|
| EC2 `t3.micro` — referencia US$0.0104/h | US$7.59 | US$0.00 |
| EBS gp3 — 10 GiB | US$0.80 | US$0.80 |
| IPv4 pública en uso — US$0.005/h | US$3.65 | US$0.00 |
| **Total base aproximado** | **US$12.04** | **US$0.80** |


Esta estimación no incluye impuestos, transferencia de datos, instantáneas, créditos de cuenta ni posibles cargos adicionales por CPU ilimitada. El volumen gp3 permanece facturable mientras exista, aunque la instancia esté detenida.


### Gasto observado en AWS

Periodo consultado: dic 2026 (según AWS Billing).

| Servicio | Importe |
|---|---:|
| EC2 - Compute | 0,10 US$ |
| Virtual Private Cloud | 0,06 US$ |
| EC2 - Other | 0,01 US$ |
| **Total observado** | **0,17 US$** |

Este total corresponde al gasto registrado hasta la fecha de consulta. No representa el costo mensual estimado con la instancia encendida.


## 8. Rollback y recuperación

Se probó la restauración de PostgreSQL en una base separada; duró 0,321 s y coincidieron los conteos con la base original. No se probó la recuperación completa del servicio ni la restauración desde un snapshot DLM. El primer snapshot de la política diaria sigue pendiente de verificación. No usar `docker compose down -v` en la instancia desplegada.