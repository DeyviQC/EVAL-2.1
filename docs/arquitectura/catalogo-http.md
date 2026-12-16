---
title: EVAL — catálogo HTTP de patrones y muestras
owner: TBD
sources:
  - backend/tests/permissions/matrix.php
  - backend/dev-runtime/tests/permission-matrix.test.mjs
  - backend/dev-runtime/verify-permission-matrix-server.php
  - backend/routes/academic.php
  - backend/app/Http/Controllers/Academic/FoundationController.php
  - backend/app/Http/Controllers/Academic/ResourceWeekController.php
  - backend/app/Infrastructure/Authentication/LocalSessionAuthentication.php
  - backend/app/Infrastructure/Authentication/StudentQuickLogin.php
  - backend/app/Http/EvalHttpApplication.php
  - backend/app/Http/ExternalTeacherGate.php
verified: 2292392
status: current
---

# Catálogo HTTP: matriz y patrones

El catálogo enumera las **113 filas** y **5 exclusiones** de la [matriz de permisos](../../backend/tests/permissions/matrix.php), más variantes comprobadas por lectura del controlador. Las llaves representan identificadores de prueba, no valores literales. La columna fuente identifica el despachador o controlador por área; cada fila procede además de la matriz. Las notas se conservan literalmente para no perder condiciones de la prueba.

**Contexto de autorización:** D = `director_admin`, V = `vice_principal`, T = `teacher`, S = `student`; A = anónimo. Los roles de la tabla son expectativas para los datos de prueba de la matriz, no garantía de éxito ni permisos para todos los objetos. El verificador considera «permitido» cualquier estado distinto de 401, 403 o 404, por lo que 409, 422 o 503 pueden satisfacerlo. Salvo A explícito, las muestras esperan denegar al anónimo. Las filas opcionales pueden quedar sin confirmar por falta de datos de prueba. Las dos rutas con roles «ninguno» marcadas como inexistentes son pruebas negativas; los contratos reservados no escriben.

Alcance por matrícula o asignación, vigencia, origen, CSRF y estado siguen siendo obligatorios cuando corresponda. Dirección no ejecuta mutaciones de negocio, incluso un POST de consulta. En el host docente externo, [ExternalTeacherGate](../../backend/app/Http/ExternalTeacherGate.php) exige Access y restringe rutas; después se aplica la sesión docente local. La matriz no es una lista de acceso externo.

## Filas de la matriz

| Área | Método | Patrón de muestra | Roles esperados | Contexto de prueba | Fuente por área |
| --- | --- | --- | --- | --- | --- |
| auth | GET | `/auth/session` | D, V, T, S, A | Public session probe that issues the CSRF token | [código](../../backend/app/Infrastructure/Authentication/LocalSessionAuthentication.php) |
| account | GET | `/account` | D, V, T, S | Own account | [código](../../backend/app/Http/Controllers/LocalAccountController.php) |
| account | GET | `/account/bootstrap` | D, V, T, S | Single-role accounts | [código](../../backend/app/Http/Controllers/LocalAccountController.php) |
| account | GET | `/account/role` | D, V, T, S | Single-role accounts | [código](../../backend/app/Http/Controllers/LocalAccountController.php) |
| account | GET | `/account/overview` | D, V, T, S | Dashboard overview per role | [código](../../backend/app/Http/Controllers/LocalAccountController.php) |
| account | GET | `/account/student-dashboard` | S | Student home | [código](../../backend/app/Http/Controllers/LocalAccountController.php) |
| account | GET | `/account/student-tasks` | S | Student task list | [código](../../backend/app/Http/Controllers/LocalAccountController.php) |
| account | POST | `/account/password` | V, T, S | Wrong current password: no change; director is read-only | [código](../../backend/app/Http/Controllers/LocalAccountController.php) |
| users | GET | `/users` | D, V | Account directory | [código](../../backend/app/Http/Controllers/LocalAccountController.php) |
| users | POST | `/users` | V | Account creation | [código](../../backend/app/Http/Controllers/LocalAccountController.php) |
| users | POST | `/users/{student}/reset-password` | V | Password reset | [código](../../backend/app/Http/Controllers/LocalAccountController.php) |
| users | POST | `/users/{student}/deactivate` | V | Deactivation (rolled back) | [código](../../backend/app/Http/Controllers/LocalAccountController.php) |
| users | POST | `/users/{student}/reactivate` | V | Reactivation | [código](../../backend/app/Http/Controllers/LocalAccountController.php) |
| student_access | GET | `/student-access/sections` | V, T | Teacher sees sections with an active assignment | [código](../../backend/app/Http/Controllers/StudentAccessController.php) |
| student_access | GET | `/student-access/sections/{section}` | V, T | Section card status | [código](../../backend/app/Http/Controllers/StudentAccessController.php) |
| student_access | POST | `/student-access/sections/{section}/issue` | V, T | Non-member id: scope_mismatch after the role check, nothing issued | [código](../../backend/app/Http/Controllers/StudentAccessController.php) |
| student_access | POST | `/student-access/students/{student}/revoke` | V, T | Card revocation (writes blocked by probe triggers) | [código](../../backend/app/Http/Controllers/StudentAccessController.php) |
| catalog | GET | `/academic/catalog/entry` | D, V | Catalog directory | [código](../../backend/app/Http/Controllers/Academic/FoundationController.php) |
| catalog | GET | `/academic/catalog/grade` | D, V | Catalog directory | [código](../../backend/app/Http/Controllers/Academic/FoundationController.php) |
| catalog | GET | `/academic/catalog/section` | D, V | Catalog directory | [código](../../backend/app/Http/Controllers/Academic/FoundationController.php) |
| catalog | POST | `/academic/catalog/grade` | V | Catalog creation | [código](../../backend/app/Http/Controllers/Academic/FoundationController.php) |
| catalog | PATCH | `/academic/catalog/grade/{grade}` | V | Catalog correction | [código](../../backend/app/Http/Controllers/Academic/FoundationController.php) |
| periods | GET | `/academic/periods` | D, V | Period directory | [código](../../backend/app/Http/Controllers/Academic/FoundationController.php) |
| periods | GET | `/academic/periods/{period}` | D, V | AcademicAuthorization period.read | [código](../../backend/app/Http/Controllers/Academic/FoundationController.php) |
| periods | POST | `/academic/periods` | V | Period creation | [código](../../backend/app/Http/Controllers/Academic/FoundationController.php) |
| periods | POST | `/academic/periods/{period}/activate` | V | Active period: invalid_transition after the role check | [código](../../backend/app/Http/Controllers/Academic/FoundationController.php) |
| periods | POST | `/academic/periods/{period}/close` | V | Period close (rolled back) | [código](../../backend/app/Http/Controllers/Academic/FoundationController.php) |
| periods | GET | `/academic/bimesters` | D, V, T | Bimester closures; consulta: period_id={period} | [código](../../backend/app/Http/Controllers/Academic/FoundationController.php) |
| periods | POST | `/academic/bimesters/close` | V | Grade lock (rolled back) | [código](../../backend/app/Http/Controllers/Academic/FoundationController.php) |
| periods | POST | `/academic/bimesters/reopen` | V | Grade unlock | [código](../../backend/app/Http/Controllers/Academic/FoundationController.php) |
| calendar | GET | `/academic/periods/{period}/calendar` | D, V | Published calendar | [código](../../backend/app/Http/Controllers/Academic/SchoolCalendarController.php) |
| calendar | GET | `/academic/periods/{period}/calendar-drafts` | D, V | Draft list | [código](../../backend/app/Http/Controllers/Academic/SchoolCalendarController.php) |
| calendar | GET | `/academic/calendar-drafts/{draft}` | D, V | Draft detail | [código](../../backend/app/Http/Controllers/Academic/SchoolCalendarController.php) |
| calendar | GET | `/academic/calendar-revisions/{revision}` | D, V | Revision detail | [código](../../backend/app/Http/Controllers/Academic/SchoolCalendarController.php) |
| calendar | POST | `/academic/periods/{period}/calendar-drafts` | V | Empty plan: invalid_interval after the role check | [código](../../backend/app/Http/Controllers/Academic/SchoolCalendarController.php) |
| calendar | POST | `/academic/calendar-drafts/{draft}/edit` | V | Stale version | [código](../../backend/app/Http/Controllers/Academic/SchoolCalendarController.php) |
| calendar | POST | `/academic/calendar-drafts/{draft}/publish` | V | Stale version | [código](../../backend/app/Http/Controllers/Academic/SchoolCalendarController.php) |
| enrollments | GET | `/academic/enrollments` | D, V | Enrollment directory | [código](../../backend/app/Http/Controllers/Academic/FoundationController.php) |
| enrollments | GET | `/academic/enrollment-students` | D, V | Student directory | [código](../../backend/app/Http/Controllers/Academic/FoundationController.php) |
| enrollments | GET | `/academic/enrollments/{enrollment}` | D, V, S | Owning student only | [código](../../backend/app/Http/Controllers/Academic/FoundationController.php) |
| enrollments | GET | `/academic/history` | D, V, S | Enrollment history; consulta: kind=enrollments | [código](../../backend/app/Http/Controllers/Academic/FoundationController.php) |
| enrollments | POST | `/academic/enrollments` | V | Enrollment creation | [código](../../backend/app/Http/Controllers/Academic/FoundationController.php) |
| enrollments | POST | `/academic/enrollments/{enrollment}/close` | V | Enrollment close (rolled back) | [código](../../backend/app/Http/Controllers/Academic/FoundationController.php) |
| enrollments | POST | `/academic/enrollments/{enrollment}/transfer` | V | Transfer to the same section | [código](../../backend/app/Http/Controllers/Academic/FoundationController.php) |
| enrollments | POST | `/academic/enrollments/{enrollment}/activate` | ninguno | No enrollment activation route: 404 for everyone | [código](../../backend/app/Http/Controllers/Academic/FoundationController.php) |
| assignments | GET | `/academic/assignment-workspace` | D, V | Assignment directory; consulta: kind=assignments | [código](../../backend/app/Http/Controllers/Academic/FoundationController.php) |
| assignments | GET | `/academic/assignments/{assignment}` | D, V, T | Owning teacher only | [código](../../backend/app/Http/Controllers/Academic/FoundationController.php) |
| assignments | GET | `/academic/history` | D, V, T | Assignment history; consulta: kind=assignments | [código](../../backend/app/Http/Controllers/Academic/FoundationController.php) |
| assignments | GET | `/academic/director-activities` | D | Director monitoring; consulta: assignment_id={assignment} | [código](../../backend/app/Http/Controllers/Academic/FoundationController.php) |
| assignments | POST | `/academic/assignments` | V | Assignment creation | [código](../../backend/app/Http/Controllers/Academic/FoundationController.php) |
| assignments | POST | `/academic/assignments/{assignment}/activate` | V | Active assignment: refused after the role check | [código](../../backend/app/Http/Controllers/Academic/FoundationController.php) |
| assignments | POST | `/academic/assignments/{assignment}/close` | V | Assignment close (rolled back) | [código](../../backend/app/Http/Controllers/Academic/FoundationController.php) |
| assignments | POST | `/academic/assignments/{assignment}/replace` | V | Teacher replacement | [código](../../backend/app/Http/Controllers/Academic/FoundationController.php) |
| assignments | POST | `/academic/assignments/{assignment}/transfer` | ninguno | No assignment transfer route: 404 for everyone | [código](../../backend/app/Http/Controllers/Academic/FoundationController.php) |
| assignments | POST | `/academic/assignment-support` | V | Read-only support lookup, but a POST: the director gate denies it before the query | [código](../../backend/app/Http/Controllers/Academic/FoundationController.php) |
| courses | GET | `/academic/navigation` | D, V, T, S | Navigation per role | [código](../../backend/routes/academic.php) |
| courses | GET | `/academic/my-course-classrooms` | T, S | Own classrooms | [código](../../backend/routes/academic.php) |
| courses | GET | `/academic/my-courses` | T, S | Own courses | [código](../../backend/routes/academic.php) |
| courses | GET | `/academic/my-courses/{assignment}` | T, S | Course detail | [código](../../backend/routes/academic.php) |
| courses | GET | `/academic/my-courses/{assignment}/weeks` | T, S | Course weeks | [código](../../backend/routes/academic.php) |
| courses | GET | `/academic/my-courses/{assignment}/weeks/material` | T, S | Week materials; consulta: bucket=unassigned | [código](../../backend/routes/academic.php) |
| courses | GET | `/academic/my-courses/{assignment}/weeks/activity` | T, S | Week activities; consulta: bucket=unassigned | [código](../../backend/routes/academic.php) |
| courses | GET | `/academic/activities/{activity}` | D, T, S | AcademicAuthorization activity.read: vice principal excluded | [código](../../backend/routes/academic.php) |
| courses | GET | `/academic/submissions/{delivery}` | D, T, S | Own historical submission: vice principal excluded | [código](../../backend/routes/academic.php) |
| courses | POST | `/academic/activities` | ninguno | Reserved admission contract: never writes, 403/404 for everyone | [código](../../backend/routes/academic.php) |
| courses | POST | `/academic/submissions` | ninguno | Reserved admission contract | [código](../../backend/routes/academic.php) |
| courses | POST | `/academic/submissions/late` | ninguno | Reserved admission contract | [código](../../backend/routes/academic.php) |
| materials | GET | `/academic/my-courses/{assignment}/materials` | T, S | Course materials | [código](../../backend/routes/academic.php) |
| materials | GET | `/academic/my-courses/{assignment}/library` | T, S | Material search | [código](../../backend/routes/academic.php) |
| materials | POST | `/academic/my-courses/{assignment}/materials` | T | Owning teacher publishes (rolled back) | [código](../../backend/routes/academic.php) |
| materials | GET | `/academic/materials/{material}` | T, S | Material detail | [código](../../backend/routes/academic.php) |
| materials | GET | `/academic/materials/{material}/file` | T, S | Material file | [código](../../backend/routes/academic.php) |
| materials | GET | `/academic/materials/{material}/file-versions` | T | File history: teacher only | [código](../../backend/routes/academic.php) |
| materials | GET | `/academic/materials/{material}/maintenance` | T | Maintenance status: teacher only | [código](../../backend/routes/academic.php) |
| materials | GET | `/academic/materials/{material}/revisions` | T | Revision history: teacher only | [código](../../backend/routes/academic.php) |
| materials | POST | `/academic/materials/{material}/replace-file` | T | File replacement | [código](../../backend/routes/academic.php) |
| materials | POST | `/academic/materials/{material}/edit` | T | Edit | [código](../../backend/routes/academic.php) |
| materials | POST | `/academic/materials/{material}/withdraw` | T | Withdraw (rolled back) | [código](../../backend/routes/academic.php) |
| materials | POST | `/academic/materials/{material}/restore` | T | Restore | [código](../../backend/routes/academic.php) |
| materials | GET | `/academic/resource-weeks/material/{material}` | T, S | Week association | [código](../../backend/routes/academic.php) |
| materials | GET | `/academic/resource-weeks/material/{material}/history` | T, S | Association history: any reader of the material, as the code does today (reported to the user 2026-11-28) | [código](../../backend/routes/academic.php) |
| materials | POST | `/academic/resource-weeks/material/{material}` | T | Owning teacher sets the week | [código](../../backend/routes/academic.php) |
| materials | GET | `/academic/resource-weeks/activity/{activity}` | T, S | Week association | [código](../../backend/routes/academic.php) |
| education | GET | `/education/courses` | T, S | Courses with activities | [código](../../backend/app/Http/Controllers/Academic/ActivityDeliveryController.php) |
| education | GET | `/education/classrooms` | T, S | Classrooms | [código](../../backend/app/Http/Controllers/Academic/ActivityDeliveryController.php) |
| education | GET | `/education/courses/{assignment}/activities` | T, S | Course activities | [código](../../backend/app/Http/Controllers/Academic/ActivityDeliveryController.php) |
| education | POST | `/education/courses/{assignment}/activities` | T | Owning teacher publishes (rolled back) | [código](../../backend/app/Http/Controllers/Academic/ActivityDeliveryController.php) |
| education | GET | `/education/activities/{activity}` | T, S | Activity view | [código](../../backend/app/Http/Controllers/Academic/ActivityDeliveryController.php) |
| education | GET | `/education/activities/{activity}/attachments` | T, S | Attachments | [código](../../backend/app/Http/Controllers/Academic/ActivityDeliveryController.php) |
| education | POST | `/education/activities/{activity}/attachments` | T | Owning teacher attaches (rolled back) | [código](../../backend/app/Http/Controllers/Academic/ActivityDeliveryController.php) |
| education | GET | `/education/activity-attachments/{attachment}/file` | T, S | Attachment file | [código](../../backend/app/Http/Controllers/Academic/ActivityDeliveryController.php) |
| education | GET | `/education/activities/{activity}/pending-students` | T | Owning teacher only | [código](../../backend/app/Http/Controllers/Academic/ActivityDeliveryController.php) |
| education | GET | `/education/activities/{activity}/deliveries` | T, S | Teacher sees all, student own | [código](../../backend/app/Http/Controllers/Academic/ActivityDeliveryController.php) |
| education | POST | `/education/activities/{activity}/deliveries` | S | Enrolled student submits (rolled back) | [código](../../backend/app/Http/Controllers/Academic/ActivityDeliveryController.php) |
| education | POST | `/education/activities/{activity}/close` | T | Owning teacher closes (rolled back) | [código](../../backend/app/Http/Controllers/Academic/ActivityDeliveryController.php) |
| education | GET | `/education/deliveries/{delivery}/assessments` | T, S | Assessment history | [código](../../backend/app/Http/Controllers/Academic/ActivityDeliveryController.php) |
| education | POST | `/education/deliveries/{delivery}/assessments` | T | Owning teacher assesses (rolled back) | [código](../../backend/app/Http/Controllers/Academic/ActivityDeliveryController.php) |
| education | GET | `/education/deliveries/{delivery}/versions` | T, S | Delivery versions | [código](../../backend/app/Http/Controllers/Academic/ActivityDeliveryController.php) |
| education | GET | `/education/versions/{version}/file` | T, S | Version file (answer-only fixture may answer 404/409); opcional | [código](../../backend/app/Http/Controllers/Academic/ActivityDeliveryController.php) |
| supervision | GET | `/supervision/courses` | V | Supervised courses | [código](../../backend/app/Http/Controllers/Academic/MaterialObservationsController.php) |
| supervision | GET | `/supervision/courses/{assignment}/materials` | V | Supervised materials | [código](../../backend/app/Http/Controllers/Academic/MaterialObservationsController.php) |
| supervision | GET | `/supervision/materials/{material}/file` | V | Supervised file | [código](../../backend/app/Http/Controllers/Academic/MaterialObservationsController.php) |
| supervision | GET | `/supervision/materials/{material}/file-versions` | V | Supervised file history | [código](../../backend/app/Http/Controllers/Academic/MaterialObservationsController.php) |
| supervision | GET | `/supervision/materials/{material}/observations` | V, T | Observation thread: owning teacher reads | [código](../../backend/app/Http/Controllers/Academic/MaterialObservationsController.php) |
| supervision | POST | `/supervision/materials/{material}/observations` | V | Observe (rolled back) | [código](../../backend/app/Http/Controllers/Academic/MaterialObservationsController.php) |
| supervision | GET | `/supervision/observations/{observation}` | V, T | Observation detail | [código](../../backend/app/Http/Controllers/Academic/MaterialObservationsController.php) |
| supervision | POST | `/supervision/observations/{observation}/reply` | T | Only the recipient teacher replies (MaterialObservations.php:35; rolled back) | [código](../../backend/app/Http/Controllers/Academic/MaterialObservationsController.php) |
| supervision | POST | `/supervision/observations/{observation}/review` | V | Review (rolled back) | [código](../../backend/app/Http/Controllers/Academic/MaterialObservationsController.php) |
| reports | GET | `/reports/verify` | D, V, T, S | Document verification for any signed-in role; consulta: code=EVAL-2026-0000-0000-0000 | [código](../../backend/app/Http/Controllers/Academic/ClassroomReportController.php) |
| reports | GET | `/reports/classroom` | D, V | Classroom report (JSON only); consulta: period_id={period}, grade_id={grade}, section_id={section} | [código](../../backend/app/Http/Controllers/Academic/ClassroomReportController.php) |
| audit | GET | `/academic/audit-ledger` | D, V | Audit ledger | [código](../../backend/app/Http/Controllers/Academic/FoundationController.php) |
| notifications | GET | `/notifications` | D, V, T, S | Own feed | [código](../../backend/app/Http/Controllers/Academic/AcademicNotificationsController.php) |
| notifications | POST | `/notifications/read` | V, T, S | Needs an own notification; director is read-only; opcional | [código](../../backend/app/Http/Controllers/Academic/AcademicNotificationsController.php) |

## Exclusiones de la matriz

Las siguientes muestras cuentan para cobertura estática pero no se prueban como filas de roles. El motivo es el literal de la matriz, no prueba de autorización. Login admite una sesión previa anónima con CSRF y credenciales válidas; logout requiere CSRF. QR/PIN son acceso estudiantil en origen escolar y no están disponibles en el host externo. El informe oficial exige sesión y autorización del reporte; el formato puede registrar un evento. Véanse [autenticación](../../backend/app/Infrastructure/Authentication/LocalSessionAuthentication.php), [acceso rápido](../../backend/app/Infrastructure/Authentication/StudentQuickLogin.php) y [reportes](../../backend/app/Http/Controllers/Academic/ClassroomReportController.php).

| Método | Muestra | Motivo | Fuente |
| --- | --- | --- | --- |
| POST | `/auth/login` | Exercised by every session setup; failed probes would consume login limits | [matriz](../../backend/tests/permissions/matrix.php) |
| POST | `/auth/logout` | Ends the probing session | [matriz](../../backend/tests/permissions/matrix.php) |
| POST | `/auth/qr-login` | Student card sign-in; needs issued card secrets | [matriz](../../backend/tests/permissions/matrix.php) |
| POST | `/auth/pin-login` | Student PIN sign-in; needs issued card secrets | [matriz](../../backend/tests/permissions/matrix.php) |
| GET | `/reports/classroom?format=official` | Emits an official document event; covered by the JSON variant of the same route | [matriz](../../backend/tests/permissions/matrix.php) |

## Patrones adicionales y límites de cobertura

La cobertura estática del [verificador](../../backend/dev-runtime/verify-permission-matrix-server.php) compara rutas de muestra sin consulta contra literales y expresiones regulares extraídos de `routes/academic.php` y controladores. No comprueba todas las combinaciones de método, alternativa, consulta ni rama de autorización. Por eso las filas anteriores no constituyen por sí solas un inventario completo de métodos.

| Método | Patrón adicional observado | Contexto y fuente |
| --- | --- | --- |
| POST | `/academic/catalog/{entry o section}` | V: misma rama de creación que grade; [controlador](../../backend/app/Http/Controllers/Academic/FoundationController.php) y [comando](../../backend/app/Application/Academic/Commands/AcademicCatalogCommands.php). |
| PATCH | `/academic/catalog/{entry o section}/{id}` | V: misma rama de modificación que grade; [controlador](../../backend/app/Http/Controllers/Academic/FoundationController.php) y [comando](../../backend/app/Application/Academic/Commands/AcademicCatalogCommands.php). |
| GET | `/academic/resource-weeks/activity/{id}/history` | Lectores autorizados de la actividad; [controlador](../../backend/app/Http/Controllers/Academic/ResourceWeekController.php) y [servicio](../../backend/app/Application/Academic/Commands/ResourceWeekAssociations.php). |
| POST | `/academic/resource-weeks/activity/{id}` | T titular con asignación y periodo activos; [controlador](../../backend/app/Http/Controllers/Academic/ResourceWeekController.php) y [servicio](../../backend/app/Application/Academic/Commands/ResourceWeekAssociations.php). |
| GET, HEAD | `/health` | Comprobación anterior a sesión local; host externo sujeto al gate. [EvalHttpApplication](../../backend/app/Http/EvalHttpApplication.php). |

Otros métodos no se infieren por coincidencia de una ruta. `/auth/login`, `/auth/logout`, QR y PIN son exclusiones documentadas arriba: sus restricciones reales están en [sesión](../../backend/app/Infrastructure/Authentication/LocalSessionAuthentication.php) y [acceso rápido](../../backend/app/Infrastructure/Authentication/StudentQuickLogin.php). Los assets de interfaz servidos por Node o IIS y respuestas propias del proxy no son filas de la matriz; este documento no pretende enumerarlos. Tampoco es OpenAPI ni demuestra verificaciones dinámicas o funcionamiento del servicio escolar.

## Regeneración y revisión

1. Abra [matrix.php](../../backend/tests/permissions/matrix.php) y extraiga cada entrada de `rows` y `excluded`, conservando método, ruta, `allowed`, `anonymous`, `optional`, `query` y nota o motivo. No copie cuerpos, credenciales ni datos de fixture al catálogo.
2. Expanda `$all` y `$mgmt` según sus definiciones y mantenga filas separadas cuando un mismo método y ruta tenga distinta consulta. Identifique los archivos responsables con el [despachador](../../backend/routes/academic.php) y los controladores; una fuente por área no sustituye revisar la implementación concreta.
3. Compare las alternativas y métodos de cada expresión regular y las rutas fuera del alcance del verificador; actualice explícitamente la tabla de patrones adicionales y declare lo no inventariado. Consulte [la prueba de cobertura](../../backend/dev-runtime/tests/permission-matrix.test.mjs) y el verificador para entender que la cobertura estática no demuestra permisos dinámicos.
4. Cuente filas y exclusiones, compruebe enlaces desde `docs/arquitectura/`, revise la semántica con los controladores y solicite revisión humana antes de publicar. La prueba dinámica requiere entorno aislado explícitamente autorizado; no es necesaria para regenerar la tabla y no debe apuntar a datos institucionales.
