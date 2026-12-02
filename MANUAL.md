# Manual de operación — SoporteYa

## Estado del despliegue

La instancia EC2 `soporteya-web` está en `us-east-2` y ejecuta el stack con Docker Compose. El detalle de la red y las verificaciones está en [`docs/despliegue.md`](docs/despliegue.md).

La aplicación expone NGINX por HTTP en el puerto 80. La ruta pública verificada es `/api/health`. No hay un servicio `web` para el frontend en el Compose actual.

## Requisitos y secretos

- Ubuntu 24.04, Docker y Docker Compose en la instancia.
- La llave `soporteya-kp.pem` se conserva fuera del repositorio.
- Los secretos de producción están en `.env` en la instancia. Git excluye `.env`; no se debe compartir ni subir al repositorio.
- El grupo de seguridad permite HTTP por el puerto 80 y SSH por el 22 desde la IP administrativa. No permite acceso entrante a 3000, 3001, 5432, 6379 ni 9090.

## Operar el stack en AWS

Conéctate desde el computador usando la IPv4 pública vigente que muestra la consola de EC2:

```bash
ssh -i ~/soporteya-kp.pem ubuntu@<IP_PUBLICA_ACTUAL>
```

En la instancia:

```bash
cd ~/asi-arquitectura-de-sistemas-proyecto-asi-2026-2-group-1
sudo docker compose ps
sudo docker compose exec nginx nginx -t
curl -i http://localhost/api/health
```

Para verificar el servicio desde fuera de la instancia:

```bash
curl -i http://<IP_PUBLICA_ACTUAL>/api/health
```

Debe responder HTTP 200 con `{"status":"ok",...}`. La IPv4 pública puede cambiar al detener e iniciar la instancia.

Para revisar errores:

```bash
sudo docker compose logs --tail=100 postgres
sudo docker compose logs --tail=100 nginx
sudo docker compose ps
```

Para iniciar o detener la instancia, usa **Start instance** o **Stop instance** desde EC2. No elijas **Terminate** si quieres conservarla.

## Ejecutar el proyecto localmente

```bash
cp .env.example .env
docker compose up -d --build
curl -i http://localhost:3000/health
curl -i http://localhost:3001/health
```

Para ejecutar las pruebas del proyecto:

```bash
npm test
npm run test:integration
npm run test:all
```

La prueba de latencia de Hito 1 usa `infra/k6/health.js`. Se ejecutó contra `/api/health` con hasta 5 usuarios durante 60 segundos: 130 respuestas HTTP 200 y p95 de 89,26 ms. Ese resultado mide dicha ruta y carga desde el computador que ejecuta k6.

## Migraciones y datos

Las migraciones de `db/migrations/` se aplican al inicializar un volumen de PostgreSQL vacío. Antes de cualquier migración o mantenimiento, verifica el servicio y crea un respaldo.

En la instancia desplegada, no elimines ni recrees el volumen para aplicar migraciones. Haz un respaldo antes de cualquier cambio y aplica las migraciones con un procedimiento revisado.

`docker compose down -v` elimina los volúmenes y solo debe usarse en un entorno local desechable cuyos datos se puedan perder.

## Backup y restauración (RNF-08)

### Respaldo automático

La política de Amazon Data Lifecycle Manager `policy-067a112522398d73f` está habilitada en `us-east-2`. Apunta al volumen EBS etiquetado `Backup=soporteya`, crea un snapshot cada 24 horas a las 09:00 UTC y conserva los 7 más recientes.

El primer snapshot aún está pendiente de verificación. Confirma en EC2 → Elastic Block Store → Instantáneas que exista un snapshot del volumen `vol-0419339dc1b75f106` con estado **Completada** antes de afirmar que el respaldo se ejecutó.

### Respaldo manual

Desde la carpeta del proyecto en la instancia:

```bash
sudo docker compose exec -T postgres sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > "$HOME/soporteya-$(date -u +%Y%m%d-%H%M%S).dump"
ls -lh ~/soporteya-*.dump
```
Los respaldos pueden contener datos de la aplicación. No se deben subir al repositorio ni compartir públicamente.
Restauración de prueba
Restaura en una base separada para no sobrescribir producción:

```bash
sudo docker compose exec -T postgres sh -c 'createdb -U "$POSTGRES_USER" soporteya_restore_test'
sudo docker compose exec -T postgres sh -c 'pg_restore -U "$POSTGRES_USER" -d soporteya_restore_test --no-owner' < "$HOME/<ARCHIVO_DUMP>"
```

Reemplaza <ARCHIVO_DUMP> por el nombre del respaldo mostrado por ls.

La prueba realizada tardó 0,321 s en ejecutar pg_restore. Los conteos de la base original y de prueba coincidieron: 0 tickets, 0 registros de historial y 8 transiciones. Como no había tickets, no se verificó la conservación de tickets. Ese tiempo mide la restauración de la base de prueba, no la recuperación integral del servicio; RTO y RPO siguen pendientes de demostración completa.

Al terminar, elimina únicamente la base de prueba:

```bash
sudo docker compose exec -T postgres sh -c 'dropdb -U "$POSTGRES_USER" soporteya_restore_test'
```

## Observabilidad y componentes pendientes

Prometheus y el worker aparecen en el Compose. La configuración de targets de Prometheus no se ha confirmado. El worker está pendiente de implementación. No se debe reportar ninguno como funcional hasta verificarlo.

## Problemas comunes

- **Postgres no arranca:** revisar `sudo docker compose ps` y `sudo docker compose logs --tail=100 postgres`. No eliminar el volumen para intentar corregirlo.