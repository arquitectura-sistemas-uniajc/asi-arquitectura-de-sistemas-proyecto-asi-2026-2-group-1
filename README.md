# SoporteYa - Mesa de ayuda con tickets y SLA

SoporteYa es una plataforma web para centralizar las solicitudes de soporte técnico que actualmente se pierden entre WhatsApp, correo y solicitudes de viva voz. Permite crear tickets, asignarlos a agentes, gestionar su ciclo de vida mediante una estricta máquina de estados y automatizar el escalamiento cuando se vencen los Acuerdos de Nivel de Servicio (SLA).

## Integrantes del equipo
- Monica Ortiz (Usuario GitHub: @Monica1997-7)
- Natalia Solís (Usuario GitHub: @natalia-solis)
- Valentina Paz (Usuario GitHub: @valentina-paz)

*(Nota: Reemplazar los usuarios de GitHub por los reales).*

## Documentación y Diseño

**Requisitos y Contrato:**
- Requisitos No Funcionales (RNF): `docs/rnf.md`
- Contrato del equipo y reglas de negocio: `AGENTS.md`
- Evidencia de Despliegue en AWS: `docs/despliegue.md`

**Diagramas de Arquitectura:**

- Diagrama C4 Nivel 1: `docs/arquitectura/DiagramaC4_Nivel2.pdf`
- Diagrama C4 Nivel 2: `docs/arquitectura/DiagramaC4_Nivel1`


**Decisiones de Arquitectura (ADRs):**
- `docs/adr/0002-estado-inicial-y-creacion.md`
- `docs/adr/0003-409-transicion-invalida.md`
- `docs/adr/0004-auditoria-api-only.md`
- `docs/adr/0005-sla-por-prioridad.md`
- `docs/adr/0006-motivo-al-escalar.md`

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