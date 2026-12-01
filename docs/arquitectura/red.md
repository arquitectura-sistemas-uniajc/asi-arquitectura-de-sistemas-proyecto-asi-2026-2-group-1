# Plan de Red — SoporteYa

## VPC y Subredes
- **VPC:** 10.0.0.0/16
- **Subred Pública:** 10.0.1.0/24 (us-east-1a) -> Aloja la EC2.
- **Subred Privada:** 10.0.2.0/24 (us-east-1a) -> Aloja la Base de Datos (PostgreSQL).

## Rutas
- **Pública:** 0.0.0.0/0 -> Internet Gateway (IGW).
- **Privada:** Sin ruta a Internet (sin NAT Gateway para aislar totalmente la DB).

## Reglas de Security Group (Justificadas)
| Tipo | Puerto | Origen | Justificación |
|---|---|---|---|
| HTTP | 80 | 0.0.0.0/0 | Sirve la app web al público a través de Nginx. |
| SSH | 22 | IP del administrador | Acceso administrativo exclusivo para despliegue. |
| PostgreSQL | 5432 | sg-web | Solo la API (dentro de la EC2) accede a la DB. |
| Node API | 3000 | sg-web | Solo Nginx balancea el tráfico hacia la API. No expuesto a internet. |

## Aislamiento
La base de datos no tiene IP pública ni ruta desde Internet Gateway. Su puerto 5432 está cerrado al exterior y solo responde a peticiones internas de la subred privada.