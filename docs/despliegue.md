# Despliegue en AWS — SoporteYa

> TODO(B): completar con la evidencia real del despliegue (capturas, identificadores y fechas).
> Este documento es el soporte de los RNF-01, RNF-07 y RNF-08 definidos en `docs/rnf.md`.

## 1. Arquitectura desplegada
> TODO(B): describir la topología real: VPC y subredes, instancias EC2, PostgreSQL, Redis,
> Nginx, worker y Prometheus. Enlazar el diagrama de `docs/arquitectura/despliegue.drawio`.

## 2. Requisitos previos
- Cuenta de AWS con permisos para EC2, VPC y almacenamiento.
- Docker y Docker Compose en la instancia (o el mecanismo de despliegue elegido).
- Secretos cargados fuera del repositorio (`.env` no versionado o gestor de secretos).

## 3. Pasos del despliegue
> TODO(B): lista numerada de comandos y decisiones reales (creación de la VPC, grupos de
> seguridad, provisión de la base de datos, carga de variables y arranque del stack).

## 4. Verificación posterior
> TODO(B): comandos y salidas esperadas. Como mínimo:
> - `curl https://<dominio>/health` → `200 { "status": "ok" }`.
> - Ambas réplicas de la API responden.
> - Prometheus marca los targets como `UP`.

## 5. Evidencia de los RNF
| RNF | Evidencia solicitada | Resultado |
|---|---|---|
| RNF-01 (latencia p95 < 500 ms) | Salida de k6 desde `infra/k6/` | TODO(B) |
| RNF-07 (costo < $60 USD/mes) | Cotización de AWS Calculator y revisión en Billing | TODO(B) |
| RNF-08 (RTO ≤ 2 h, RPO ≤ 24 h) | Tiempo medido de restauración | TODO(B) |

## 6. Costos
> TODO(B): incluir la cotización (región `us-east-1`) con la infraestructura encendida y detenida,
> y compararla con el objetivo de `docs/rnf.md`.

## 7. Rollback
> TODO(B): describir cómo volver a la versión anterior y cómo restaurar la base de datos.
