# MEMORY.md — EVAL

Punto de partida entre sesiones. Último contraste documental: 2026-11-29. Este resumen no certifica el despliegue escolar.

## Estado actual

- **Local Subdirector integration (2026-12-02):** `D:\EVAL-2.1`, branch `codex/subdireccion-importaciones-aulas-20261202`, predecessor `0239518`, integrates `origin/main` at `4dfe0c7`. Keeps upstream frontend/labs/QR role restrictions and local inline classroom selection, pending roster storage, DNI/CE corrections, XLSX/CSV previews and calendar planning. Verified: frontend build + 369 tests; backend Unit 113 tests/343 assertions; 18 browser views across 390/768/1440 widths, no JS errors/failed HTTP reads; inline classroom fixtures and teacher CSV preview passed without importing accounts. Runtime tests: 5 passed, 2 skipped (OpenSSL unavailable; institutional preflight opt-in). Runtime remains `eval_dev`, not institutional. Backup: `codex/respaldo-subdireccion-antes-main-20261202`; unrelated working files retained in stash for restoration. Local integration only; no push authorized for this update. Evidence: `.local/integration-dec02/` and local browser audit.

- **Presentación (`codex/team-main`, 8443):** integra QR (`5efbe86`–`8a07a07`), toda la cadena de Fase 1 + Fase 2 (fusión `93c2e01`) y la Fase 3 (fusión `ee5c1fa`). Corre en localhost con 8 workers contra `eval_institucional`. Publicada en GitHub el 2026-11-28 (avance directo `8e326cd..9a67d02`).
- **Fase 2 — latencia:** cumple la meta en `eval_carga` con la laptop enchufada. Con 8 workers, el p95 queda en 260 ms para entregas, 138 ms para el primer byte del video y 47 ms para la API, sin errores. La evidencia está en `docs/pruebas/carga/phase-2-local-results.md`, y el detalle en `odd/tasks/phase-2-performance.md` (L13–L20).
- **Causa encontrada:** `php -S` atiende una petición a la vez y el proxy repartía en round-robin a ciegas. El candado global de escritura no era la causa y quedó intacto.
- **Solución:** el proxy despacha una petición por worker y Node envía los archivos que PHP autoriza. PHP solo cede el envío si recibe la clave del proxy; si Node no puede resolver el archivo, PHP lo envía.
- **Fase 2 — limpieza de sesiones (A3):** verificada en aislamiento; su programación en el colegio sigue pendiente.
- **Fase 3 — subdominio docente seguro:** implementada y verificada en local (`11b6618`–`5def44f`), con la revisión nativa aprobada. Está integrada en `team-main` (fusión `ee5c1fa`) y la presentación en 8443 ya la usa. El subdominio externo sigue apagado hasta configurar `EVAL_EXTERNAL_HOSTS` y Access. Los fallos de login cuentan por cuenta (5 cada 5 min) y por dispositivo (30 cada 5 min). El host externo exige un token de Cloudflare Access y solo acepta docentes de un único rol en rutas docentes. Detalle: `odd/tasks/phase-3-teacher-subdomain.md`; guía: `docs/operaciones/subdominio-docente.md`.
- **Fase 3 — prueba real (2026-11-28):** túnel de Cloudflare a `docentes.kevincloud.online` contra la copia desechable 8544 (`eval_carga`), nunca 8443. Pasó Access, el JWT real, el ingreso docente y los 404 de rutas no docentes. Se desarmó todo después (túnel, DNS, app de Access, token local).
- **Integración local (2026-11-29):** `codex/team-main` se publicó en GitHub el 2026-11-29 (`9a67d02..8358b6f`, PR #20 mergeado): Fase 4 + Fase 5 + rediseño de Codex (`5c57e43`), fusión `f9d130f`, formato `f7d21e2` y correcciones `0b4e9db` (tablet, pestañas del subdirector, menú "Más", "Privacidad" en login y menú del alumno). Verificado: 319 tests de frontend, build, 110 de PHPUnit Unit, smoke por rol + axe 14/14 en 8544/`eval_carga`. Respaldo del diff de Codex: `.local/codex-frontend-backup-20261129`.
- **Lint gradual (2026-11-29):** `a62e395` en `team-main` (publicado). oxlint ahora falla solo con hallazgos que la versión base (merge-base) no tenía; contra `origin/codex/team-main` da 0 nuevos y 32 viejos. El base correcto para el push es `origin/codex/team-main`, no `origin/main`. Pint solo falla en local por los CRLF de Windows. Fase 4 S6 sigue pendiente.
- **PR #22 a `main` (2026-11-29):** `chore/prepare-main` → `main` (73 commits), listo para que el compañero revise y mergee. Suma Pint (`25bd41d`), Prettier (`85ef2de`) y la corrección de hooks en `StudentAccessWorkspace` (`66cda2f`); el gate contra `origin/main` pasa. Después del merge, hay que adelantar `codex/team-main` a `main`. Worktree `prepare-main` en LF, con `vendor` enlazado al de Fase 4. Pendiente previo: el docente no tiene acceso a "Tarjetas QR" desde la interfaz.
- **Fase 5 — humano:** aprobación del aviso de privacidad por el colegio y la sesión con 5 alumnos y 3 docentes. Detalle: `odd/tasks/phase-5-frontend-delivery.md`.
- **Pruebas de autenticación:** la base desechable `eval_auth_test` y los usuarios `eval_u1_*` existen localmente, y sus credenciales están en `mercedeseval\.local\auth-test\secrets.json`. `eval_carga` ya tiene las 23 migraciones.

## Decisiones y por qué

- La comparación de rendimiento usa la misma carga y los mismos datos de prueba para la línea base y el candidato. Un ensayo anterior perdió comparabilidad porque la preparación de datos activó asignaciones adicionales.
- Las pruebas de carga se hacen solo con la laptop enchufada y corriendo una medición tras otra: con batería, la CPU se limita y tanto el código anterior como el nuevo fallaron. Antes de cada corrida, confirme que `BatteryStatus` sea 2: el cargador se desconectó y la laptop se reinició sola el 2026-11-27.
- La cadena completa de Fase 1 se integró en `team-main` porque Fase 2 depende de ella: `StoredFileResponse` depende de `EvalHttpApplication`. El login por QR ahora se compone en `EvalHttpApplication`.

## Aprendizajes y errores a evitar

- Tras reiniciar la laptop: inicie MySQL con `backend\scripts\start-u1.ps1` de esta copia y después `team-main\backend\scripts\manage-dev.ps1 -Command start -Workers 8`, ambos desacoplados. Los workers mueren con la consola que los lanzó.
- Las pruebas aisladas respaldan los cambios locales, no su despliegue. Los archivos de IIS de Fase 1 ya están en `team-main`, pero no se probaron en el colegio.

## Próximos pasos

1. **Rendimiento pendiente:** un estudiante que sube un archivo con Wi-Fi lenta ocupa un worker durante toda la subida. Evaluar si conviene recibir el cuerpo completo en Node antes de asignar el worker. El timeout hacia PHP se basa en inactividad.
2. **Colegio:** validar la Wi-Fi, las tablets, IIS, TLS y la programación de A3, con autorización presencial.
3. **Presentación:** verificar en un navegador con el certificado aceptado: inicio de sesión, un flujo principal y la reproducción de un video servido por Node.
4. **Fase 3:** registrar el motivo de cada 403 `access_required`; la prueba real con Cloudflare ya pasó.
5. **Fases 4 a 6:** S6; Fase 6 (manual del operador). Decisión de producto abierta: el alumno puede ver el historial de la semana de recursos. Las filas de sesión nunca se purgan (`gc()` devuelve 0).
