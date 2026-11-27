# Subdominio docente: acceso desde Internet

Los docentes pueden usar EVAL fuera del colegio a través de un subdominio, por ejemplo `docentes.ejemplo.edu.pe`, publicado con Cloudflare Tunnel y protegido con Cloudflare Access. Especificación: `openspec/changes/teacher-subdomain-security`.

## Qué responde en el subdominio

- Toda petición necesita un token válido de Cloudflare Access (`Cf-Access-Jwt-Assertion`). EVAL lo verifica por su cuenta: firma RS256 con los certificados del equipo, `aud` de la aplicación, emisor del equipo y vigencia. Sin token válido, la respuesta es **403 `access_required`**, antes de cualquier ruta.
- Responden solo las rutas del trabajo docente: sesión y cuenta, cursos y semanas, materiales, actividades, entregas y evaluaciones, notificaciones, respuestas de supervisión y reporte de aula. Todo lo demás devuelve **404**: usuarios, catálogo, matrículas, asignaciones, auditoría, dirección, subdirección, `/student-access`, el ingreso por QR o PIN y `/health`.
- Solo pueden iniciar sesión las cuentas cuyo único rol es docente. Cualquier otra cuenta recibe el mismo 401 que una contraseña incorrecta. Un docente que además es subdirector o director debe usar EVAL desde la red del colegio, porque fuera de ella llevaría consigo esos permisos.
- La red del colegio no cambia: estudiantes, dirección y subdirección siguen entrando por la LAN como siempre.

## Configuración en Cloudflare (la hace quien administra la cuenta)

1. **Zero Trust → Access → Applications → Add an application → Self-hosted.** Como dominio, indique el subdominio docente. Agregue una política que permita solo a los docentes, por ejemplo por lista de correos o por un grupo.
2. Copie el **Application Audience (AUD) Tag** de esa aplicación y el **dominio del equipo**, que tiene la forma `<equipo>.cloudflareaccess.com`.
3. **Networks → Tunnels.** En el túnel del servidor, agregue un *public hostname* con el subdominio docente que apunte a `https://localhost:8443` (el proxy de EVAL) o al sitio de IIS. Como el certificado de la LAN es interno, active `No TLS Verify` en la configuración del origen. No cambie el encabezado `Host`: EVAL reconoce el subdominio por ese valor.

## Configuración en el servidor

En `C:\EVAL\config\eval.env`:

```text
EVAL_EXTERNAL_HOSTS=docentes.ejemplo.edu.pe
EVAL_ACCESS_TEAM_DOMAIN=<equipo>.cloudflareaccess.com
EVAL_ACCESS_AUD=<AUD de la aplicación>
```

Después reinicie EVAL. En la laptop, con `manage-dev.ps1`, defina las mismas tres variables en la consola antes de ejecutar `-Command start`.

- Si falta alguna de las dos variables de Access, el subdominio rechaza todo (403). Esto es intencional.
- EVAL descarga los certificados de `https://<equipo>.cloudflareaccess.com/cdn-cgi/access/certs` y los guarda una hora en `access-certs.json`, dentro de la carpeta de logs. Si Cloudflare no responde, sigue usando los últimos certificados válidos. El servidor necesita salida HTTPS hacia ese dominio; el acceso de los estudiantes en la LAN no depende de esa salida.

## Comprobación

Desde fuera del colegio:

1. Abra el subdominio en un navegador. Cloudflare debe pedir la identificación de Access antes de mostrar EVAL.
2. Inicie sesión con una cuenta docente. Debe ver sus cursos.
3. Con una cuenta de estudiante, dirección o subdirección, el ingreso debe fallar como si la contraseña fuera incorrecta.
4. `https://docentes.ejemplo.edu.pe/health` debe devolver 404.

Si aparece **403 `access_required`** con la sesión de Access activa, revise el AUD, el dominio del equipo y que el servidor llegue a `*.cloudflareaccess.com`.

## Intentos de ingreso

Los intentos fallidos se cuentan por cuenta (5 cada 5 minutos) y por dispositivo (30 cada 5 minutos). Los ingresos correctos no cuentan. Un estudiante que se equivoca de contraseña solo bloquea su propia cuenta, no a su salón. El PIN de las tarjetas tiene un límite por dispositivo (20 cada 5 minutos) y el bloqueo por estudiante de siempre (5 fallos, 15 minutos). Cada rechazo indica cuántos segundos hay que esperar.
