# SoporteYa - Mesa de ayuda con tickets y SLA

SoporteYa es una plataforma web para centralizar las solicitudes de soporte técnico que actualmente se pierden entre WhatsApp, correo y solicitudes de viva voz. Permite crear tickets, asignarlos a agentes, gestionar su ciclo de vida mediante una estricta máquina de estados y automatizar el escalamiento cuando se vencen los Acuerdos de Nivel de Servicio (SLA).

## Integrantes y Reparto de Responsabilidades

El proyecto se dividió en tres áreas (A, B y C) para garantizar la separación de responsabilidades y el trabajo equitativo. **Cada letra corresponde a una integrante del equipo**:

| Rol | Integrante | Responsabilidad Principal | Carpetas / Archivos Clave |
| :---: | :--- | :--- | :--- |
| **A** | **Monica Ortiz** | **Máquina de estados, API y Base de Datos.** Diseñó el flujo de tickets (Abierto → Cerrado), la doble barrera de validación (JS puro + Trigger SQL) y los endpoints REST. | `src/domain/`, `src/api/`, `db/migrations/`, `docs/rnf.md`, `docs/adr/` |
| **B** | **Valentina Paz** | **Worker de SLA, Integraciones y Despliegue AWS.** Implementa el proceso automático de escalamiento, las notificaciones (Correo/WhatsApp) y la infraestructura en la nube. | `src/worker/`, `src/integrations/`, `infra/nube/`, `docs/despliegue.md`, `MANUAL.md` |
| **C** | **Natalia Solís** | **Autenticación (JWT), Frontend e Infraestructura.** Implementa el login real, los diagramas C4, la configuración de Nginx y Prometheus. | `src/auth/`, `frontend/`, `infra/nginx/`, `infra/prometheus/`, `docs/arquitectura/` |

> **Nota para el revisor:** Los nombres de las carpetas y los ADRs (ej. `ADR-0003`) hacen referencia a estas áreas (A, B, C) para mantener la trazabilidad del trabajo en el repositorio.

## Integrantes del equipo
- Monica Ortiz 
- Natalia Solís 
- Valentina Paz 



## Documentación y Diseño

**Requisitos y Contrato:**
- Requisitos No Funcionales (RNF): `docs/rnf.md`
- Contrato del equipo y reglas de negocio: `CONTRATO.md`
- Evidencia de Despliegue en AWS: `docs/despliegue.md`

**Diagramas de Arquitectura:**

- C1 — Contexto: `docs/arquitectura/c1-contexto.png` (fuente: `docs/arquitectura/c1-contexto.drawio`)
- C2 — Contenedores: `docs/arquitectura/c2-contenedores.png` (fuente: `docs/arquitectura/c2-contenedores.drawio`)
- C3 — Componentes: `docs/arquitectura/c3-componentes.png` (fuente: `docs/arquitectura/c3-componentes.drawio`)
- Red: `docs/arquitectura/red.png` (fuente: `docs/arquitectura/red.drawio`)
- Despliegue: `docs/arquitectura/despliegue-aws.png` (fuente: `docs/arquitectura/despliegue-aws.drawio`)

**Evidencia en PDF:** `docs/arquitectura/DiagramaC4_Nivel1.pdf` y `docs/arquitectura/DiagramaC4_Nivel2.pdf`.


**Decisiones de Arquitectura (ADRs):**
- `docs/adr/ADR-0002-estado-inicial-y-creacion.md`
- `docs/adr/ADR-0003-409-transicion-invalida.md`
- `docs/adr/ADR-0004-auditoria-api-only.md`
- `docs/adr/ADR-0005-sla-por-prioridad.md`
- `docs/adr/ADR-0006-motivo-al-escalar.md`

## Cómo ejecutar el proyecto localmente

Para levantar el entorno de desarrollo, asegúrate de tener Docker instalado y ejecuta:

1. Copiar las variables de entorno de ejemplo:
   `cp .env.example .env`

2. Levantar los contenedores (API, PostgreSQL, Redis, Nginx):
   `docker compose up -d --build`

3. Verificar que las 2 réplicas de la API estén funcionando:
   `curl http://localhost:3000/health`
   `curl http://localhost:3001/health`

Para más detalles sobre cómo correr los tests y desplegar en AWS, consulta el archivo `MANUAL.md`.
