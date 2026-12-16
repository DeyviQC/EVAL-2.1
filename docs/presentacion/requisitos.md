---
title: Problema, alcance y requisitos de EVAL
owner: TBD
sources:
  - AGENTS.md
  - backend/app/Infrastructure/Authentication/StudentQuickLogin.php
  - backend/app/Application/Accounts/LocalAccountService.php
  - docs/pruebas/matriz-requisito-codigo-prueba.md
  - openspec/changes/course-materials/specs/educational-materials/spec.md
  - openspec/changes/activity-delivery/specs/activity-delivery/spec.md
  - openspec/changes/delivery-assessment/specs/delivery-assessment/spec.md
  - openspec/changes/weekly-course-organization/specs/weekly-course-organization/spec.md
  - openspec/changes/academic-foundation/specs/student-enrollment/spec.md
  - openspec/changes/academic-foundation/specs/teaching-assignments/spec.md
  - openspec/changes/academic-foundation/specs/academic-periods/spec.md
  - openspec/changes/bimester-grade-locking/proposal.md
  - backend/routes/academic.php
  - docs/student-qr-access.md
  - openspec/changes/local-user-administration/proposal.md
  - openspec/changes/academic-notifications/specs/academic-notifications/spec.md
  - openspec/changes/classroom-reports/specs/classroom-reports/spec.md
  - openspec/changes/material-observations/proposal.md
  - docs/pruebas/carga/phase-2-local-results.md
  - docs/operaciones/backup-y-restauracion.md
  - docs/privacidad/aviso-de-privacidad.md
  - openspec/changes/frontend-delivery/proposal.md
verified: 2292392
status: current
---

# Problema, contexto y alcance

El problema formulado aquí es una síntesis: la comunidad escolar necesita organizar la enseñanza, recursos y evidencias sin supeditar las actividades esenciales del aula a Internet externo. EVAL apoya la gestión escolar, la enseñanza y el trabajo estudiantil. Su disponibilidad local depende del servidor, la red y la energía; no se infiere que la instalación escolar ya esté operativa. Fuente: [reglas](../../AGENTS.md) y [contexto](../arquitectura/system-context.md).

## Objetivos y límites

- Apoyar la organización académica y la consulta de recursos por ámbito autorizado.
- Permitir publicación, entrega y retroalimentación conservando autoría e historia.
- Facilitar seguimiento por los roles institucionales sin entregarles acceso indiscriminado al trabajo privado.
- Mantener el camino esencial disponible en LAN/WLAN sin Internet externo, bajo las condiciones indicadas.

Dentro: acceso local y cuentas, catálogo, periodos, matrículas, asignaciones, calendario, materiales, actividades, entregas, evaluaciones, notificaciones, reportes y supervisión según permisos. Fuera: sustituir SIAGIE o afirmar integración con SIAGIE; tampoco se afirma funcionamiento físico ni aceptación institucional. La sincronización externa no forma parte del alcance de materiales citado.

## Actores y casos de uso

Dirección/admin supervisa; subdirección organiza y supervisa dentro de sus permisos; docente actúa en sus asignaciones; estudiante accede según matrícula. El servidor aplica las autorizaciones: ocultar botones no es una política. La dirección no recibe por ese solo rol el contenido privado de entregas. [Reglas](../../AGENTS.md); [entregas](../../openspec/changes/activity-delivery/specs/activity-delivery/spec.md).

### Dirección / administración

```mermaid
flowchart LR
  D[Dirección] --> C[Consultar periodos y seguimiento autorizado]
  C --> H[Consultar historia autorizada]
```

### Subdirección

```mermaid
flowchart TD
  V[Subdirección] --> P[Gestionar periodo y catálogo]
  V --> M[Gestionar matrícula y traslado]
  V --> A[Gestionar asignación y reemplazo]
  V --> C[Crear y publicar calendario confirmado]
  V --> B[Cerrar o reabrir bimestre con guardas]
```

### Docente

```mermaid
flowchart TD
  T[Docente] --> A[Consultar asignación propia]
  A --> P[Publicar material o actividad si es operativa]
  P --> W[Organizar recurso por semana opcionalmente]
  T --> R[Revisar entrega de asignación original]
  R --> E[Evaluar o corregir si las guardas lo permiten]
```

### Estudiante

```mermaid
flowchart TD
  E[Estudiante] --> C[Consultar curso según matrícula]
  C --> R[Consultar recursos autorizados]
  R --> A{Actividad abierta y elegible}
  A -- Sí --> D[Entregar o actualizar si está permitido]
  D --> F[Consultar evaluación propia]
  A -- No --> H[Consultar lo autorizado sin entregar]
```

Los flujos resumen acciones, no conceden permisos por sí mismos. El [despacho HTTP](../../backend/routes/academic.php) bloquea mutaciones de `director_admin`; las operaciones mostradas para subdirección corresponden a la [matriz de permisos](../../backend/tests/permissions/matrix.php). Véase [estados y guardas](estados.md).

## Requisitos y trazabilidad

Los identificadores siguientes son de esta presentación, no identificadores oficiales de OpenSpec. Cada fila enlaza el requisito de esta presentación con la fuente de requisitos o propuesta, implementación y comprobación existente; no se han ejecutado las pruebas ni se afirma cobertura de cada escenario. Las fuentes originales pueden contener más requisitos que esta síntesis.

| ID y requisito | Fuente de requisito / OpenSpec | Código | Prueba existente |
| --- | --- | --- | --- |
| RF-01 Publicar y consultar materiales con autorización e historia | [Materiales](../../openspec/changes/course-materials/specs/educational-materials/spec.md) | [CourseMaterials](../../backend/app/Application/Academic/Commands/CourseMaterials.php) | [CourseMaterialsTest](../../backend/tests/Feature/Academic/CourseMaterialsTest.php) |
| RF-02 Publicar actividades y conservar versiones y ruta de entregas | [Entregas](../../openspec/changes/activity-delivery/specs/activity-delivery/spec.md) | [ActivityDelivery](../../backend/app/Application/Academic/Commands/ActivityDelivery.php) | [Verificador de actividades](../../backend/dev-runtime/verify-activities-server.php) y [SubmissionRouteContractTest](../../backend/tests/Feature/Academic/SubmissionRouteContractTest.php) |
| RF-03 Calificar y corregir conservando evidencia | [Evaluación](../../openspec/changes/delivery-assessment/specs/delivery-assessment/spec.md) | [DeliveryAssessment](../../backend/app/Application/Academic/Commands/DeliveryAssessment.php) | [verificador de evaluaciones](../../backend/dev-runtime/verify-assessments-server.php) |
| RF-04 Organizar contenido por semana y conservar recursos sin asignar | [Organización semanal](../../openspec/changes/weekly-course-organization/specs/weekly-course-organization/spec.md) | [ResourceWeekAssociations](../../backend/app/Application/Academic/Commands/ResourceWeekAssociations.php) | [ResourceWeekAssociationsTest](../../backend/tests/Feature/Academic/ResourceWeekAssociationsTest.php) |
| RF-05 Mantener matrícula y alcance del estudiante | [Matrícula](../../openspec/changes/academic-foundation/specs/student-enrollment/spec.md) | [EnrollmentCommands](../../backend/app/Application/Academic/Commands/EnrollmentCommands.php), [TransferStudent](../../backend/app/Application/Academic/Commands/TransferStudent.php) | [EnrollmentCommandsTest](../../backend/tests/Feature/Academic/EnrollmentCommandsTest.php), [StudentTransferTest](../../backend/tests/Feature/Academic/StudentTransferTest.php) |
| RF-06 Mantener asignación y alcance del docente | [Asignaciones](../../openspec/changes/academic-foundation/specs/teaching-assignments/spec.md) | [TeachingAssignmentCommands](../../backend/app/Application/Academic/Commands/TeachingAssignmentCommands.php), [ReplaceTeacher](../../backend/app/Application/Academic/Commands/ReplaceTeacher.php) | [TeachingAssignmentCommandsTest](../../backend/tests/Feature/Academic/TeachingAssignmentCommandsTest.php), [TeacherReplacementTest](../../backend/tests/Feature/Academic/TeacherReplacementTest.php) |
| RF-07 Cerrar y reabrir bimestre y restringir evaluación correspondiente | [Propuesta de bimestres](../../openspec/changes/bimester-grade-locking/proposal.md), no se identificó `spec.md` específico | [BimesterGradeLockCommands](../../backend/app/Application/Academic/Commands/BimesterGradeLockCommands.php), [DeliveryAssessment](../../backend/app/Application/Academic/Commands/DeliveryAssessment.php) | [Verificador de bimestres](../../backend/dev-runtime/verify-bimesters-server.php), con comprobación de bloqueo condicionada a datos disponibles |
| RF-08 Gestionar ciclo explícito del periodo y conservar historia | [Periodos](../../openspec/changes/academic-foundation/specs/academic-periods/spec.md) | [AcademicPeriodCommands](../../backend/app/Application/Academic/Commands/AcademicPeriodCommands.php) | [PeriodCatalogCommandsTest](../../backend/tests/Feature/Academic/PeriodCatalogCommandsTest.php) |
| RF-09 Publicar calendario confirmado y conservar revisiones | [Arquitectura semanal](../../openspec/changes/weekly-course-organization/architecture.md), no se identificó requisito `spec.md` específico de escritura | [SchoolCalendarCommands](../../backend/app/Application/Academic/Commands/SchoolCalendarCommands.php) | [SchoolCalendarPersistenceTest](../../backend/tests/Feature/Academic/SchoolCalendarPersistenceTest.php) |
| RF-10 Retirar y restituir materiales conservando revisiones | [Mantenimiento de materiales](../../openspec/changes/material-maintenance/specs/material-maintenance/spec.md), rotulado como requisitos propuestos | [MaterialMaintenance](../../backend/app/Application/Academic/Commands/MaterialMaintenance.php) | [Verificador de mantenimiento](../../backend/dev-runtime/verify-material-maintenance-server.php) |
| RF-11 Iniciar y cerrar sesión local con credenciales | [Verificación histórica de autenticación](../pruebas/historico/local-authentication-verification.md): prerrequisito local, no especificación de producto completa | [LocalSessionAuthentication](../../backend/app/Infrastructure/Authentication/LocalSessionAuthentication.php) | [LocalSessionAuthenticationTest](../../backend/tests/Feature/Authentication/LocalSessionAuthenticationTest.php) |
| RF-12 Ingresar estudiantes con tarjeta QR o DNI y PIN en el canal escolar; emitir o revocar tarjetas | [Acceso QR](../student-qr-access.md): documentación funcional, no especificación OpenSpec identificada | [StudentQuickLogin](../../backend/app/Infrastructure/Authentication/StudentQuickLogin.php), [StudentAccessService](../../backend/app/Application/Accounts/StudentAccess/StudentAccessService.php) | [StudentQuickLoginTest](../../backend/tests/Feature/Authentication/StudentQuickLoginTest.php) |
| RF-13 Administrar cuentas docentes y estudiantiles sin borrar identidad histórica | [Administración local](../../openspec/changes/local-user-administration/specs/local-user-administration/spec.md) y [propuesta](../../openspec/changes/local-user-administration/proposal.md): aprobación acotada, con discrepancia de rol indicada abajo | [LocalAccountService](../../backend/app/Application/Accounts/LocalAccountService.php) | [Verificador de cuentas](../../backend/dev-runtime/verify-users-server.php) |
| RF-14 Consultar notificaciones propias y marcar como leído | [Notificaciones](../../openspec/changes/academic-notifications/specs/academic-notifications/spec.md); [propuesta](../../openspec/changes/academic-notifications/proposal.md) indica aprobación acotada | [AcademicNotifications](../../backend/app/Application/Academic/Commands/AcademicNotifications.php) | [Verificador de notificaciones](../../backend/dev-runtime/verify-notifications-server.php) |
| RF-15 Consultar reportes de aula agregados sin divulgar entregas privadas | [Reportes](../../openspec/changes/classroom-reports/specs/classroom-reports/spec.md) | [ClassroomReport](../../backend/app/Application/Academic/Queries/ClassroomReport.php) | [Verificador de reportes](../../backend/dev-runtime/verify-reports-server.php) |
| RF-16 Registrar y responder observaciones privadas sobre materiales | [Observaciones](../../openspec/changes/material-observations/specs/material-observations/spec.md), etiquetadas como propuestas; [propuesta](../../openspec/changes/material-observations/proposal.md) registra aprobación acotada | [MaterialObservations](../../backend/app/Application/Academic/Commands/MaterialObservations.php) | [Verificador de observaciones](../../backend/dev-runtime/verify-observations-server.php) |
| RNF-01 Consulta esencial sin Internet externo, con infraestructura local disponible | [Organización semanal](../../openspec/changes/weekly-course-organization/specs/weekly-course-organization/spec.md) | [CourseWeeksQuery](../../backend/app/Application/Academic/Queries/CourseWeeksQuery.php) | [ResourceWeekAssociationsTest](../../backend/tests/Feature/Academic/ResourceWeekAssociationsTest.php): lógica local; no demuestra red física |
| RNF-02 Revalidar acceso y proteger archivos privados | [Materiales](../../openspec/changes/course-materials/specs/educational-materials/spec.md) | [CourseMaterials](../../backend/app/Application/Academic/Commands/CourseMaterials.php) | [CourseMaterialsTest](../../backend/tests/Feature/Academic/CourseMaterialsTest.php) |
| RNF-03 Evitar repetición automática de una entrega ante resultado incierto | [Entregas](../../openspec/changes/activity-delivery/specs/activity-delivery/spec.md) | [Cliente de actividades](../../frontend/src/features/academic-foundation/activities.ts) | [activities.test.ts](../../frontend/src/features/academic-foundation/activities.test.ts), incluido por [contracts.runner.mjs](../../frontend/tests/contracts.runner.mjs) |

## RNF adicionales: evidencia, metas y decisiones pendientes

Los siguientes identificadores completan las dimensiones solicitadas; las metas no confirmadas son **TBD**, no compromisos institucionales. Las comprobaciones citadas son fuentes existentes, no ejecuciones de esta revisión.

| ID y dimensión | Evidencia disponible y límite | Meta y quién debe decidir |
| --- | --- | --- |
| RNF-04 Rendimiento | [Resultados locales de carga](../pruebas/carga/phase-2-local-results.md): el criterio de esa prueba fue p95 inferior a 2 s y cero errores; hubo pasadas locales posteriores y fallos en la línea base. El informe excluye validación de tablets, WLAN escolar e IIS. | Meta institucional de concurrencia, latencia y dispositivo **TBD**; dirección del colegio y responsable técnico deben acordarla. No extrapolar la prueba local. |
| RNF-05 Respaldo y recuperación | La [guía de respaldo](../operaciones/backup-y-restauracion.md) describe copias de base y archivos, verificación de integridad y restauración aislada; su calendario es documentación operativa, no evidencia de configuración real. | Frecuencia, retención, ubicación segura, objetivo de pérdida de datos y tiempo de recuperación **TBD para aceptación institucional**; dirección y responsable de operación deben aprobarlos y probar restauración aislada. |
| RNF-06 Disponibilidad | Las [reglas del proyecto](../../AGENTS.md) condicionan operación local a servidor, red y energía; la [guía de servidor](../operaciones/servidor-siempre-encendido.md) describe un mecanismo operativo, no acredita que esté instalado ni activo en el colegio. | Horario, porcentaje de disponibilidad y procedimiento de contingencia **TBD**; dirección y responsable de operación deben decidirlos con evidencia del entorno escolar. |
| RNF-07 Privacidad | El [aviso de privacidad](../privacidad/aviso-de-privacidad.md) está pendiente de aprobación escolar; [prueba de accesibilidad](../../frontend/tests/e2e/accessibility.spec.ts) comprueba que se muestra como borrador, no su aprobación legal. | Responsables, plazos de conservación, atención de derechos y texto definitivo **TBD**; dirección del colegio debe completarlos y aprobarlos con asesoría competente. |
| RNF-08 Accesibilidad | La [propuesta de frontend](../../openspec/changes/frontend-delivery/proposal.md) plantea axe y la [especificación](../../openspec/changes/frontend-delivery/specs/frontend-delivery/spec.md) identifica WCAG 2.1 A/AA para pantallas concretas; existe [prueba axe](../../frontend/tests/e2e/accessibility.spec.ts). La propuesta enumera aprobaciones necesarias: no se afirma aprobación ni conformidad integral. | Criterio institucional y aceptación de usuarios **TBD**; colegio y responsables de producto/accesibilidad deben decidirlos y valorar las pruebas y la sesión guiada. |

## Discrepancias y pendientes

La [matriz histórica](../pruebas/matriz-requisito-codigo-prueba.md) declara base `fe36e7f` y enumera migraciones y clases distintas de las presentes en `2292392`; no se traslada su recuento como resultado actual. Allí figura el cierre bimestral como pendiente: el [comando](../../backend/app/Application/Academic/Commands/BimesterGradeLockCommands.php) y [evaluación](../../backend/app/Application/Academic/Commands/DeliveryAssessment.php) ya contienen cierre y guarda, pero esto no acredita aceptación institucional ni bloqueo de todas las rutas. El verificador de bimestres omite su prueba de bloqueo si no encuentra una entrega y bimestre resoluble; su sección llamada concurrencia realiza cierres secuenciales, no demuestra carrera concurrente.

Las especificaciones iniciales de fundamento atribuyen gestión a dirección/administración y la arquitectura semanal atribuye publicación de calendario a ese rol; la propuesta de bimestres permite dirección o subdirección. En contraste, el [despacho HTTP actual](../../backend/routes/academic.php) bloquea mutaciones de `director_admin`, y [BimesterGradeLockCommands](../../backend/app/Application/Academic/Commands/BimesterGradeLockCommands.php) autoriza `vice_principal`. El comentario del verificador que atribuye reapertura a dirección contradice su llamada real con subdirección. Reconciliar formalmente la evolución de permisos y aprobaciones antes de presentar las fuentes como un contrato único.

La [especificación original de cuentas](../../openspec/changes/local-user-administration/specs/local-user-administration/spec.md) reserva mantenimiento a dirección; el [servicio actual](../../backend/app/Application/Accounts/LocalAccountService.php) exige subdirección para gestión y el [verificador](../../backend/dev-runtime/verify-users-server.php) usa subdirección. Los permisos vigentes y su aprobación requieren reconciliación. El [documento QR](../student-qr-access.md) describe un límite de PIN para toda la escuela, mientras [StudentQuickLoginTest](../../backend/tests/Feature/Authentication/StudentQuickLoginTest.php) prueba limitación por dispositivo; confirmar la política y actualizar la documentación pertinente antes de usar cifras. QR es acceso, no asistencia.

La especificación inicial de materiales excluye cambios posteriores; [mantenimiento](../../openspec/changes/material-maintenance/specs/material-maintenance/spec.md) los describe separadamente. Para RF-07 y RF-09 no se identificó una especificación dedicada en `openspec/changes`; se enlazan propuesta y arquitectura como tales, sin sustituirlas por una especificación inventada. La evidencia de la LAN física y revisión institucional siguen pendientes.
