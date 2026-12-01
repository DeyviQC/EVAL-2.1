# Servidor EVAL siempre encendido (paso A)

EVAL deja de depender de una consola abierta. Windows lo arranca al encender la computadora, aunque nadie inicie sesión, y lo vuelve a levantar si algún proceso se cae. Se usan los mismos procesos que ya pasaron la prueba en aula y con k6 (MySQL 8.4, `php -S` y `https-proxy.mjs`); solo cambia quién los arranca y vigila.

Todo está pensado para mudarse: hoy corre en la laptop y después en el servidor que compre el colegio, con los mismos scripts.

## Qué se instala

| Pieza | Dónde | Para qué |
| --- | --- | --- |
| `eval.env` | `C:\EVAL\config\` | Única configuración: rutas, IP o nombre, puertos, claves. Solo la leen SYSTEM y Administradores |
| Tarea `EVAL Servidor` | Programador de tareas | Arranca `eval-supervisor.ps1` como SYSTEM al encender y lo revisa cada 5 minutos |
| `eval-supervisor.ps1` | `deploy\windows\` | Arranca MySQL, luego los PHP y el proxy; reinicia el que se caiga |
| Certificado fijo | `C:\EVAL\config\tls\` | Ya no se regenera en cada arranque. Copia para tablets: `C:\EVAL\certificado-para-tablets.crt` |
| Tarea `EVAL Respaldo` | Programador de tareas | `backup-server.ps1` a las 13:30 y 23:00, con copia opcional a USB o NAS |
| Registros | `C:\EVAL\logs\` | `supervisor.log`, `backup.log`, `php-errors.log`, `mysql-error.log` |

OPcache se activa solo si `php_opcache.dll` está en el PHP portátil (viene en el ZIP oficial de PHP 8.4).

## Por qué hace falta `eval.env`

Hoy las contraseñas de la base y la clave de sesiones están en `.local\eval-dev\state.json`, cifradas con DPAPI. DPAPI solo descifra con **el mismo usuario de Windows en la misma computadora**. Una tarea que corre como SYSTEM no las puede leer, y un servidor nuevo tampoco. `export-config.ps1` las descifra una sola vez y las guarda en `eval.env`, protegido con permisos de Windows. Guarda una copia de ese archivo en un lugar seguro: sin él los datos no se pueden usar.

## Instalar en la computadora actual (laptop)

En PowerShell **como Administrador**, con la misma cuenta de Windows que preparó EVAL, desde la carpeta del repositorio que tiene la base que quieres servir:

```powershell
# 1. Detén EVAL si está abierto con los .bat/.cmd de siempre (Detener EVAL.cmd)
# 2. Pasar las claves a C:\EVAL\config\eval.env
powershell -ExecutionPolicy Bypass -File deploy\windows\export-config.ps1 -PublicHosts 10.10.0.10,eval.mercedes.internal
# 3. Instalar las tareas, certificado, firewall y arrancar
powershell -ExecutionPolicy Bypass -File deploy\windows\install-server.ps1
```

`-PublicHosts` es lo que escriben las tablets: la IP fija del servidor y, si tienes DNS local, un nombre. Si el arranque institucional usa otra copia (por ejemplo `mercedeseval-worktrees\team-main` con `eval_institucional`), corre los comandos desde esa copia o pasa `-AppRoot <esa carpeta>`.

> **Importante:** el código de `main` solo acepta la base `eval_dev` (`backend/dev-runtime/config.php`). Si tu base real se llama `eval_institucional`, esa copia tiene cambios que no están en GitHub. Súbelos antes de mudarte, o el servidor nuevo no podrá abrir la base.

## Uso diario

- **Ver estado:** doble clic en `Estado servidor EVAL.cmd` (pide permiso de administrador). Muestra la tarea, los puertos, cuántos procesos corren y si `/auth/session` responde.
- **Detener / iniciar / reiniciar:** `deploy\windows\eval-control.ps1 stop|start|restart`. `stop` lo deja apagado también tras reiniciar Windows, hasta `start`.
- **Ver registros:** `eval-control.ps1 logs`.
- **Respaldo ahora:** `deploy\windows\backup-server.ps1`.
- No uses `Abrir EVAL.cmd`, `iniciar-eval-tablets.bat` ni `iniciar-eval-institucional.bat` mientras el servidor está instalado: encuentran los puertos ocupados y no arrancan (no rompen nada).

## Mudarse al servidor nuevo

Una tarde, fuera de clase.

**En el servidor nuevo (antes del día):**

1. Windows actualizado, IP fija en el cable, red marcada como *Privada*, arranque automático tras corte de luz en la BIOS, UPS.
2. Instalar Git y Node.js 24 (para todos los usuarios).
3. `git clone https://github.com/DeyviQC/EVAL-2.1 C:\EVAL\app` en la **misma versión** que la laptop.
4. `powershell -ExecutionPolicy Bypass -File C:\EVAL\app\backend\scripts\setup-team.ps1 -Command prepare` (descarga el mismo PHP y MySQL).

**En la laptop (el día de la mudanza):**

```powershell
powershell -ExecutionPolicy Bypass -File deploy\windows\export-eval.ps1 -Destination E:\ -LeaveStopped
```

Crea `E:\EVAL-mudanza-<fecha>\` con un respaldo lógico, una copia en frío de MySQL, `eval.env`, el certificado y `mudanza.json` con la suma SHA-256 de todo. `-LeaveStopped` deja la laptop apagada para que nadie siga escribiendo notas en ella.

**En el servidor nuevo:**

```powershell
powershell -ExecutionPolicy Bypass -File C:\EVAL\app\deploy\windows\import-eval.ps1 -Package E:\EVAL-mudanza-<fecha> -PublicHosts 10.10.0.10,eval.mercedes.internal
```

Comprueba las sumas y la versión de MySQL, pone los datos en `C:\EVAL\data`, escribe `eval.env` con las rutas nuevas, instala las tareas, arranca y compara tablas, migraciones y último registro con el respaldo.

**Después:**

1. Probar con una tablet por rol y una prueba corta de k6.
2. Si el servidor nuevo usa la misma IP o nombre que la laptop, las tablets no notan el cambio. Si cambió, `import-eval.ps1` recrea el certificado: instálalo otra vez en las tablets.
3. Mover `cloudflared` al servidor nuevo (el subdominio de docentes no cambia).
4. Borrar el paquete de la USB (tiene contraseñas) y dejar la laptop apagada una semana como respaldo.

## Lo que este paso no cambia

- Sigue siendo `php -S`: 8 peticiones a la vez como máximo. Para 4 salones probados alcanza; IIS + FastCGI es el paso B.
- MySQL se detiene con `mysqladmin shutdown` como `root`. Si `root` tiene contraseña, ponla en `EVAL_MYSQL_ROOT_PASSWORD`; si no, se fuerza el cierre y InnoDB se recupera al arrancar.
- Los respaldos ZIP no van cifrados: usa una USB con BitLocker para `EVAL_BACKUP_COPY_DIR`.
