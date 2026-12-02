# AGENTS.md — EVAL

EVAL es la plataforma educativa híbrida de la I.E. Nuestra Señora de las Mercedes. Apoya la gestión escolar, la enseñanza y el trabajo estudiantil sin que las actividades esenciales del aula dependan de Internet externo.

## Stack y estructura

- **Stack activo:** PHP/Laravel y MySQL; React, TypeScript, Tailwind CSS y Vite. Consulte los manifiestos y archivos de bloqueo de la rama activa; `.github/workflows/ci.yml` define el entorno de CI.
- `backend/app/` y `backend/routes/academic.php` contienen la lógica del servidor y las rutas HTTP académicas. `backend/dev-runtime/` contiene el entorno HTTPS local y las verificaciones de servidor y navegador. `frontend/src/features/academic-foundation/` contiene los flujos por rol y sus contratos de frontend.
- `openspec/` registra requisitos, decisiones de diseño y aprobaciones necesarias. Para configurar el entorno local, consulte [desarrollo local](docs/local-development.md); para la red del colegio, consulte [la guía de despliegue](docs/operaciones/despliegue-servidor-lan.md). Los informes fechados son evidencia histórica, no el estado en vivo.
- **Si retoma rendimiento**, lea `odd/tasks/phase-2-performance.md` y `docs/pruebas/carga/phase-2-local-results.md` en el árbol de trabajo de Fase 2. Esos archivos registran la integración, las mediciones y los pendientes; no prueban que el servicio escolar esté operativo.

## Comandos

Ejecute desde la raíz del repositorio con los prerrequisitos de [desarrollo local](docs/local-development.md).

**Consultar el estado:**

```powershell
.\backend\scripts\manage-dev.ps1 -Command status
```

**Iniciar solo la instancia local de desarrollo:** confirme antes el puerto y que la instancia use `eval_dev`. Si no puede confirmar ambos, no inicie el servicio.

```powershell
.\backend\scripts\manage-dev.ps1 -Command start
```

**Verificar frontend y pruebas unitarias de backend:**

```powershell
npm --prefix frontend test
npm --prefix frontend run build
Push-Location backend
php vendor/bin/phpunit -c phpunit.xml --testsuite Unit
Pop-Location
```

El build incluye la comprobación de tipos; no es lint. `npm --prefix frontend run test:e2e:list` solo lista casos. Para ejecutar comprobaciones de servidor o navegador en aislamiento, consulte los verificadores en [desarrollo local](docs/local-development.md).


## Convenciones

- Use **EVAL** como único nombre del producto. Escriba los artefactos técnicos en inglés por defecto, salvo que se solicite otro idioma; para los textos de interfaz, respete la localización existente. Use Conventional Commits, sin atribución a IA ni líneas de coautoría.
- Respete los contratos vigentes del servidor y del cliente para la funcionalidad afectada. Aplique los permisos en el servidor: ocultar un control en la interfaz no establece autorización. Reutilice las funciones de transacción académica, auditoría y almacenamiento en lugar de introducir rutas de escritura paralelas.

## Reglas de dominio y riesgos conocidos

- Las actividades esenciales de los estudiantes deben funcionar en la LAN/WLAN local sin Internet externo mientras el servidor, la red y la energía estén disponibles. EVAL no reemplaza a SIAGIE. El inicio de sesión estudiantil por QR en una rama más reciente no es asistencia por QR; esta última queda fuera del MVP inicial.
- Respete los límites de dirección/administración, subdirección, docentes y estudiantes. Los estudiantes solo acceden a su grado y sección. Los docentes solo operan en las materias o áreas, grados y secciones que tienen asignados. Encamine cada entrega según la asignación que la originó y conserve la evidencia histórica. Seleccionar un curso en la interfaz no activa la asignación docente ni su periodo académico. Si cambia el alcance docente, revise `backend/routes/academic.php` y el cambio de OpenSpec correspondiente; pruebe en el servidor el acceso permitido y el rechazo fuera de la asignación.
- Mantenga separadas las bases `eval_dev` (desarrollo local), `eval_carga` (desechable, para pruebas de carga) y `eval_institucional` (institucional). Si no está disponible el entorno aislado, nunca lo reemplace por una conexión institucional. No incluya credenciales, registros escolares ni cookies de sesión en logs, artefactos de prueba o commits.

## Forma de trabajar

- Para diseñar o revisar Laboratorios EVAL, cargue `eval-lab-authoring` desde [su skill local](.opencode/skills/eval-lab-authoring/SKILL.md).

1. Confirme la copia de trabajo de destino, la rama, el commit predecesor y los cambios locales. Consulte el cambio correspondiente de OpenSpec, el historial de Git y el traspaso en Engram; resuelva discrepancias usando el código de esa copia y la evidencia de verificación.
2. Para un alcance nuevo, use OpenSpec y obtenga las aprobaciones aplicables de requisitos, arquitectura y prototipo antes de implementar o crear la estructura inicial. Preserve las especificaciones archivadas. El código existente y los traspasos históricos no sustituyen las aprobaciones. La excepción de U1 se limitó a prerrequisitos con pruebas primero, configuración aislada y tareas 2.1–2.3. No cerró el punto 1.1 ni habilitó U2/U3, decisiones pendientes, gestión de usuarios, bloqueo/reintentos ni el registro del ciclo de vida. La configuración no autorizó objetos o pruebas del dominio temporal, esquemas de retención de identidades ni migraciones de guardas.
3. Trabaje en secuencia: termine y verifique una unidad acotada antes de que empiece el siguiente colaborador. Si el traspaso de reconciliación local está autorizado, cree el commit de la unidad verificada y entregue su identificador exacto. Registre qué pasó, qué no se ejecutó y qué aprobaciones siguen pendientes. No desarrolle unidades de la aplicación en paralelo.

## Memoria

- Al retomar trabajo, lea [MEMORY.md](MEMORY.md) para ubicar el último estado verificado. Use Engram para recuperar el historial y confirme los datos contra Git, OpenSpec y la evidencia de pruebas.
- Al cerrar una tarea que cambió el estado, una decisión o el próximo paso, actualice la memoria. Manténgala en unas 50 líneas: reemplace lo obsoleto, enlace la evidencia y no duplique el historial de Engram.
- Proponga mover a este archivo las reglas que se vuelvan permanentes. No guarde credenciales, tokens, cookies ni datos personales en la memoria.

## Límites

- **Siempre:** conserve los cambios ajenos al alcance, verifique el entorno de destino antes de operar y respete los límites de roles y datos. Actualice la memoria cuando corresponda según la sección anterior.
- **Pregunte antes:** de ampliar el alcance aprobado, añadir dependencias o formatos de datos o contratos nuevos, hacer cambios destructivos, intervenir servicios o datos del colegio, instalar software globalmente o con privilegios de administrador, o publicar. No cree commits sin autorización expresa, excepto en el traspaso de reconciliación local aprobado indicado arriba. Toda operación remota requiere autorización explícita para el destino, la operación y la credencial o sesión.
- **Nunca:** ejecute pruebas de carga contra `eval_institucional`, interrumpa el servicio del colegio para una prueba local, exponga secretos ni presente evidencia local como aceptación en producción.

## Verificación

- Para cambios de comportamiento, cuando exista una prueba determinista, compruebe que una prueba de regresión específica falle antes de corregir. Después ejecute esa prueba y la suite pertinente. Use pruebas unitarias, de integración, de navegador y de carga según corresponda. Haga pruebas de carga solo contra `eval_carga` desechable, con servicios de escucha y almacenamiento de archivos aislados.
- Para cambios de documentación, verifique los enlaces, comandos y reglas contra las fuentes del repositorio y ejecute `git diff --check -- AGENTS.md`. Informe por separado las comprobaciones no disponibles, omitidas y fallidas. La verificación de dispositivos, WLAN y servicios en funcionamiento en el colegio requiere evidencia y autorización propias.
