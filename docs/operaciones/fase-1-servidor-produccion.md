# Fase 1: servidor de producción (IIS)

EVAL deja de servirse con `php -S` y Node. Pasa a IIS con PHP por FastCGI y OPcache. MySQL puede quedar como servicio de Windows. Requiere tener instalado el paso A (`docs/operaciones/servidor-siempre-encendido.md`).

> **Estado:** el código de la aplicación (`/health`, logs, cabeceras, punto de entrada) está probado en la laptop. Los scripts de instalación de IIS y del servicio de MySQL **no se han probado**: necesitan administrador y la red del colegio.

## Qué cambia

| Pieza | Antes (paso A) | Ahora (fase 1) |
| --- | --- | --- |
| Servidor web | 8 procesos `php -S` + `https-proxy.mjs` | IIS, sitio `EVAL` en `C:\EVAL\www`, PHP por FastCGI |
| Punto de entrada | `dev-runtime/router.php` (clave del proxy) | `backend/public/index.php` (lee `eval.env`) |
| MySQL | hijo del supervisor | servicio `EVAL-MySQL` (opcional) |
| Errores | no se guardaban | `C:\EVAL\logs\error-AAAA-MM-DD.log`, una línea JSON por error, con su `correlation_id` |
| Accesos | no se guardaban | `C:\EVAL\logs\access-AAAA-MM-DD.log` (método, ruta sin parámetros, estado, ms) |
| Salud | `/auth/session` | `GET /health`; aviso en el Visor de eventos (origen `EVAL`) |
| Certificado | autofirmado, uno por servidor | CA interna (10 años) instalada **una vez** en las tablets + certificado del servidor renovable |

Los logs se guardan 30 días (`EVAL_LOG_RETENTION_DAYS`) y nunca incluyen contraseñas, cookies ni contenidos.

## Instalación en el colegio (como administrador)

1. Fija la IP del servidor en el router (reserva DHCP o IP estática) y ponla en `EVAL_PUBLIC_HOSTS` de `C:\EVAL\config\eval.env`. Si hay un nombre DNS interno, agrégalo también: `EVAL_PUBLIC_HOSTS=10.10.0.10,eval.mercedes.internal`.
2. Instala **IIS URL Rewrite 2.1** desde https://www.iis.net/downloads/microsoft/url-rewrite. El script no descarga nada.
3. Compila el frontend en `C:\EVAL\app` (`frontend\dist\index.html` debe existir).
4. MySQL como servicio (A14):
   ```powershell
   C:\EVAL\app\deploy\windows\install-mysql-service.ps1
   ```
5. IIS (C2, A8, A12):
   ```powershell
   C:\EVAL\app\deploy\windows\install-iis.ps1
   ```
   El script habilita IIS, registra PHP FastCGI y crea el grupo de aplicaciones y el sitio `EVAL`. Emite el certificado desde la CA interna, da permisos (solo `IIS AppPool\EVAL` lee `eval.env`), registra el origen de eventos `EVAL`, pone `EVAL_WEB_SERVER=iis`, publica el sitio y reinicia el supervisor. Al final muestra el resultado de `/health`.
6. Instala `C:\EVAL\CA-EVAL-para-tablets.crt` en cada tablet, una sola vez: Ajustes → Seguridad → Cifrado y credenciales → Instalar certificado → Certificado de CA. Si después cambia la IP o el nombre, vuelve a correr `install-iis.ps1 -RenewCertificate`. No hace falta tocar las tablets.

Para cada actualización de EVAL: `git checkout` de la etiqueta en `C:\EVAL\app`, compilar el frontend y correr `deploy\windows\publish-iis.ps1`. OPcache toma los cambios de PHP en menos de 60 s.

Para volver al paso A: `install-iis.ps1 -Rollback` y `install-mysql-service.ps1 -Remove`.

## Pruebas de cierre (en el colegio)

- **Corte de luz:** desenchufa el servidor (sin apagarlo) y vuelve a enchufarlo. A los 2 minutos, `Estado servidor EVAL` debe mostrar `Health: HTTP 200`. Una tablet debe entrar sin hacer nada en el servidor.
- **Certificado:** una tablet con la CA instalada abre `https://<IP o nombre>:8443` sin aviso.
- **Error con rastro:** detén el servicio `EVAL-MySQL` y abre EVAL en una tablet. La respuesta trae un `correlation_id`, y `C:\EVAL\logs\error-<fecha>.log` tiene una línea con ese mismo id. Unos 2 minutos después, el Visor de eventos (Aplicación, origen `EVAL`, id 1001) muestra el aviso. Al arrancar el servicio de nuevo aparece el id 1000.

## Dónde mirar si algo falla

- `C:\EVAL\logs\error-*.log`: busca el `correlation_id` que muestra la pantalla.
- `C:\EVAL\logs\php-errors.log`: errores de PHP antes de que EVAL arranque.
- `C:\EVAL\logs\supervisor.log`: arranques, `/health` fallido, MySQL.
- `C:\inetpub\logs\LogFiles\`: registros de IIS.
