# Plan de Red — SoporteYa

## Red utilizada en el despliegue de Hito 1

La instancia EC2 `soporteya-web` se desplegó en la región `us-east-2`, dentro de la VPC predeterminada `vpc-0d9c5194409d875a7`, con CIDR `172.31.0.0/16`.

La instancia está en la subred pública predeterminada `subnet-04f8edb5384ee6a38`, CIDR `172.31.32.0/20`, zona de disponibilidad `us-east-2c`. La tabla de rutas asociada es `rtb-0433c540111ab56eb`.

El grupo de seguridad `soporteya-web-sg` permite tráfico HTTP por el puerto 80 desde Internet y SSH por el puerto 22 desde una dirección IP administrativa. Los puertos 3000 y 5432 no están expuestos públicamente: la comprobación externa del puerto 3000 expiró y la conexión externa al 5432 falló.

Esta configuración describe el despliegue realizado para Hito 1. El diagrama de arquitectura objetivo puede mostrar una VPC y subredes diferentes; debe identificarse como diseño objetivo y no como infraestructura ya desplegada.