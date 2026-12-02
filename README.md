# SoporteYa - Mesa de ayuda con tickets y SLA

SoporteYa es una plataforma web para centralizar las solicitudes de soporte técnico que actualmente se pierden entre WhatsApp, correo y solicitudes de viva voz. Permite crear tickets, asignarlos a agentes, gestionar su ciclo de vida mediante una estricta máquina de estados y automatizar el escalamiento cuando se vencen los Acuerdos de Nivel de Servicio (SLA).

## Integrantes y Reparto de Responsabilidades

El proyecto se dividió en tres áreas (A, B y C) para garantizar la separación de responsabilidades y el trabajo equitativo. **Cada letra corresponde a una integrante del equipo**:

| Rol | Integrante | GitHub | Responsabilidad Principal |
| :---: | :--- | :--- | :--- |
| **A** | **Monica Ortiz** | [@Monica1997-7](https://github.com/Monica1997-7) | **Máquina de estados, API y Base de Datos.** Diseñó el flujo de tickets, la doble barrera de validación y los endpoints REST. |
| **B** | **Valentina Paz** | [@ValenPaz](https://github.com/Valenpaz) | **Worker de SLA, Integraciones y Despliegue AWS.** Proceso automático de escalamiento, notificaciones e infraestructura. |
| **C** | **Natalia Solís** | [@NataliaSolis08](https://github.com/NataliaSolis08) | **Autenticación (JWT), Frontend e Infraestructura.** Login real, diagramas C4, configuración de Nginx y Prometheus. |


## Documentación y Diseño

**Requisitos y Contrato:**

- [Requisitos No Funcionales (RNF)](docs/rnf.md)
- [Contrato del equipo y reglas de negocio](CONTRATO.md)
- [Evidencia de Despliegue en AWS](docs/despliegue.md)

**Diagramas de Arquitectura:**

- [C1 — Contexto](docs/arquitectura/c1-contexto.png) (fuente: [c1-contexto.drawio](docs/arquitectura/c1-contexto.drawio))
- [C2 — Contenedores](docs/arquitectura/c2-contenedores.png) (fuente: [c2-contenedores.drawio](docs/arquitectura/c2-contenedores.drawio))
- [C3 — Componentes](docs/arquitectura/c3-componentes.png) (fuente: [c3-componentes.drawio](docs/arquitectura/c3-componentes.drawio))
- [Red](docs/arquitectura/red.png) (fuente: [red.drawio](docs/arquitectura/red.drawio)) — [Plan de Red](docs/arquitectura/red.md)
- [Diseño de despliegue](docs/arquitectura/despliegue.png) (fuente: [despliegue.drawio](docs/arquitectura/despliegue.drawio))
- [Despliegue real en AWS](docs/arquitectura/despliegue-aws.png) (fuente: [despliegue-aws.drawio](docs/arquitectura/despliegue-aws.drawio))

**Evidencia en PDF:** `docs/arquitectura/DiagramaC4_Nivel1.pdf` y `docs/arquitectura/DiagramaC4_Nivel2.pdf`.

**Decisiones de Arquitectura (ADRs):**

- [Carpeta de ADRs](docs/adr/)
- [ADR-0002: Estado inicial y creación](docs/adr/ADR-0002-estado-inicial-y-creacion.md)
- [ADR-0003: 409 Transición inválida](docs/adr/ADR-0003-409-transicion-invalida.md)
- [ADR-0004: Auditoría API-only](docs/adr/ADR-0004-auditoria-api-only.md)
- [ADR-0005: SLA por prioridad](docs/adr/ADR-0005-sla-por-prioridad.md)
- [ADR-0006: Motivo al escalar](docs/adr/ADR-0006-motivo-al-escalar.md)

**Decisiones de Arquitectura (ADRs):**
- [Carpeta de ADRs](docs/adr/)
- [ADR-0002: Estado inicial y creación](docs/adr/ADR-0002-estado-inicial-y-creacion.md)
- [ADR-0003: 409 Transición inválida](docs/adr/ADR-0003-409-transicion-invalida.md)
- [ADR-0004: Auditoría API-only](docs/adr/ADR-0004-auditoria-api-only.md)
- [ADR-0005: SLA por prioridad](docs/adr/ADR-0005-sla-por-prioridad.md)
- [ADR-0006: Motivo al escalar](docs/adr/ADR-0006-motivo-al-escalar.md)

## Cómo ejecutar el proyecto localmente

Para levantar el entorno de desarrollo, asegúrate de tener Docker instalado y ejecuta:

1. Copiar las variables 
   cp .env.example .env

2. Levantar los contenedores (API, PostgreSQL, Redis, Nginx):
   docker compose up -d --build

curl http://localhost:3000/health
curl http://localhost:3001/health