---
title: Normalización y dependencias de datos de EVAL
owner: TBD
sources:
  - backend/database/migrations/**
  - aula-php/database/schema.sql
  - aula-php/app/database.php
  - docs/local-development.md
  - docs/pruebas/carga/phase-2-local-results.md
  - backend/phpunit.xml
verified: 2292392
status: current
---

# Normalización y dependencias de datos

## Alcance y método

Este anexo analiza el esquema **declarado**, no una base consultada. La fuente principal son las [migraciones Laravel](../../backend/database/migrations/), incluidas alteraciones posteriores y creaciones en bucles. No se han inspeccionado datos ni privilegios reales. La verificación de la referencia es el commit indicado, no una certificación del despliegue escolar.

Una dependencia funcional (DF) `X → Y` dice que un valor de X determina Y. En cada fila, `K → resto` significa que la clave primaria declarada determina los demás atributos de esa tabla; no prueba reglas de negocio adicionales. Se enumeran claves candidatas **demostradas por PK o UNIQUE no anulable**, no todas las posibles claves semánticas. Un UNIQUE con NULL permite múltiples NULL en MySQL: se indica como unicidad condicionada, no como clave candidata global. Un índice único que contiene una clave ya única es superclave, no clave candidata mínima.

**Lectura de las columnas:** 1FN evalúa la atomicidad respecto del dominio supuesto; un campo JSON es estructurado y no demuestra 1FN relacional estricta. La 2FN exige 1FN y que ningún atributo no primo dependa de una parte propia de una clave candidata. En 3FN, para cada dependencia no trivial X → A, X debe ser superclave o A debe pertenecer a alguna clave candidata. La falta de un contraejemplo en las migraciones no es una demostración completa. FK y CHECK no establecen por sí solos todas las DF de negocio. Los textos, hashes y metadatos de archivo se tratan como valores escalares para su uso declarado. Las referencias externas y los valores históricos requieren las salvedades indicadas. No se certifica BCNF ni corrección de datos existentes.

## Identidad y catálogo

Fuente: migraciones [001](../../backend/database/migrations/2026_10_07_000001_create_academic_write_guard.php), [002](../../backend/database/migrations/2026_10_07_000002_create_academic_periods_and_catalog.php), [006](../../backend/database/migrations/2026_10_07_000006_create_local_authentication.php), [009](../../backend/database/migrations/2026_10_07_000009_create_retained_identity_profiles.php), [011](../../backend/database/migrations/2026_10_08_000011_create_local_account_events.php) y [023](../../backend/database/migrations/2026_11_27_000023_create_student_access_credentials.php).

| Tabla | Claves candidatas y DF observables | 1FN, 2FN y 3FN: observación y límite |
| --- | --- | --- |
| `academic_write_guard` | `id → last_ordinal`; CHECK fija `id=1`. | 1FN escalar; 2FN sin clave compuesta; 3FN sin tránsito interno identificado. Singleton operacional, no entidad escolar. |
| `retained_identities` | `id → resto`. | 1FN escalar; 2FN trivial; 3FN sin tránsito identificado; estado y fecha no prueban una DF entre sí. |
| `academic_identity_references` | `id → resto`. | 1FN escalar; 2FN trivial; 3FN sin tránsito identificado. No hay UNIQUE de identidad y contexto. |
| `academic_periods` | `id` y `name_key → resto`; `active_guard` solo único cuando está presente. | 1FN escalar; 2FN trivial; 3FN: guardia generada por `state`; la migración no demuestra cómo se obtiene `name_key` del nombre. No se acredita 3FN estricta. |
| `instructional_entries` | `id → resto`; `(kind, active_name_key)` único solo para activos. | 1FN escalar; 2FN sin clave compuesta global demostrada; 3FN: `active_name_key` se deriva de estado y nombre normalizado; evaluar esa redundancia. |
| `grades` | `id → resto`; `active_name_key` único solo para activos. | 1FN escalar; 2FN trivial; 3FN: columna generada derivada de `is_active` y `name_key`. |
| `sections` | `id → grade_id, resto`; `(id, grade_id)` es superclave para FK; `(grade_id, active_name_key)` único solo para activos. | 1FN escalar; 2FN sin clave compuesta global demostrada; 3FN: `active_name_key` generado; no se supone que el nombre identifica sección globalmente. |
| `local_credentials` | `id` y `login → resto`. | 1FN escalar; 2FN trivial; 3FN sin tránsito identificado; contraseña puede ser NULL. |
| `local_role_grants` | `(identity_id, role)` es PK y determina la fila. | 1FN escalar; 2FN sin atributos no primos; 3FN sin tránsito interno identificado. |
| `local_sessions` | `id → payload, last_activity, revoked_at`. | 1FN estricta del contenido de `payload` no demostrada; 2FN trivial; 3FN no demostrada dentro del payload. |
| `local_login_limits` | `id → attempts, window_started`. | 1FN escalar; 2FN trivial; 3FN sin tránsito identificado. |
| `retained_identity_profiles` | `identity_id → display_name`. | 1FN escalar; 2FN trivial; 3FN sin tránsito identificado; nombre no es único. |
| `local_account_events` | `id` y `operation_key → resto`. | 1FN escalar; 2FN trivial; 3FN sin tránsito identificado; existencia de eventos no prueba inmutabilidad mediante trigger. |
| `student_access_cards` | `id` y `token_hash → resto`; `active_identity` único si no está revocada. | 1FN escalar; 2FN trivial; 3FN: guardia derivada de identidad y revocación; unicidad activa no es clave global. |
| `student_access_pins` | `identity_id → resto`. | 1FN escalar; 2FN trivial; 3FN sin tránsito identificado; hash y contadores no justifican inferir el PIN. |

## Matrícula, asignación y trazabilidad

Fuentes: [003](../../backend/database/migrations/2026_10_07_000003_create_student_enrollments.php), [004](../../backend/database/migrations/2026_10_07_000004_create_teaching_assignments.php), [005](../../backend/database/migrations/2026_10_07_000005_create_academic_lifecycle_events.php), [007](../../backend/database/migrations/2026_10_07_000007_create_activity_references.php) y [008](../../backend/database/migrations/2026_10_07_000008_create_submission_references.php).

| Tabla | Claves candidatas y DF observables | 1FN, 2FN y 3FN: observación y límite |
| --- | --- | --- |
| `student_enrollments` | `id → resto`; `(academic_period_id, active_student)` único solo para activas. | 1FN escalar; 2FN sin clave compuesta global demostrada; 3FN: `id → section_id → grade_id` por catálogo; `active_student` es derivado de estado y estudiante. La FK compuesta exige coherencia grado/sección. |
| `teaching_assignments` | `id → resto`; `replaces_assignment_id` es UNIQUE anulable. | 1FN escalar; 2FN sin clave compuesta global demostrada; 3FN: `id → section_id → grade_id`; reemplazo único solo cuando no es NULL. Solapamientos entre filas no se prueban aquí. |
| `academic_lifecycle_events` | `id → resto`; `operation_key` y `correlation_id` no son únicos en esta migración. | `metadata` JSON impide afirmar 1FN estricta de su contenido; 2FN trivial; 3FN pendiente para estructura interna y reglas entre eventos. CHECK exige un destino del tipo correspondiente. |
| `activity_references` | `id → teaching_assignment_id`. | 1FN escalar; 2FN trivial; 3FN sin tránsito interno identificado. Referencia original inmutable. |
| `submission_references` | `id → resto`. | 1FN escalar; 2FN trivial; 3FN: `activity_id → teaching_assignment_id` en la tabla referenciada, por lo que la copia del contexto merece revisión; la migración no demuestra igualdad entre ambas rutas. También conserva matrícula y estudiante al aceptar. |

El grado repetido en matrícula y asignación permite una FK compuesta a `(sections.id, sections.grade_id)`, pero **no elimina** la dependencia transitiva: `section_id → grade_id` se sigue de la PK de `sections`. Puede existir una razón de integridad o contexto histórico; no se deduce que su eliminación sea segura ni se propone cambiar el esquema. Igual precaución con copias de contexto en entregas: una FK ordinaria no demuestra consistencia entre rutas. Las migraciones no demuestran contención temporal de matrícula ni, por sí solas, ausencia de solapamientos de asignación.

## Actividades, entregas y notificaciones

Fuentes: [012](../../backend/database/migrations/2026_10_08_000012_create_activity_delivery_content.php), [013](../../backend/database/migrations/2026_10_08_000013_create_delivery_assessments.php), [014](../../backend/database/migrations/2026_10_08_000014_create_academic_notifications.php) y [022](../../backend/database/migrations/2026_11_20_000022_create_activity_attachments.php).

| Tabla | Claves candidatas y DF observables | 1FN, 2FN y 3FN: observación y límite |
| --- | --- | --- |
| `activity_contents` | `activity_id` y `publication_key → resto`. | 1FN escalar; 2FN trivial; 3FN sin tránsito identificado. |
| `activity_deliveries` | `submission_id` y `(student_id, activity_id) → resto`. | 1FN escalar; 2FN sin parcial demostrada para la compuesta; 3FN: estudiante y actividad también constan en referencia original, sin FK compuesta que pruebe igualdad entre copias. La FK de versión actual no demuestra por sí sola que pertenezca a esta entrega. |
| `delivery_versions` | `id` y `operation_key → resto`; `storage_key` UNIQUE anulable; `(submission_id,id)` superclave. | 1FN escalar; 2FN sin clave compuesta mínima demostrada; 3FN sin tránsito interno demostrado. Los metadatos de archivo son opcionales como grupo según CHECK. |
| `delivery_assessments` | `id` y `operation_key → resto`; `(submission_id,id)` superclave. | 1FN escalar; 2FN sin clave compuesta mínima demostrada; 3FN: `version_id → submission_id` vía versión; FK compuesta verifica el par. Conserva evaluaciones. |
| `academic_notifications` | `id` y `(operation_key, recipient_id) → resto`. | 1FN escalar; 2FN sin parcial demostrada de la compuesta; 3FN sin tránsito interno demostrado; CHECK distingue destino por evento. |
| `activity_attachments` | `id`, `storage_key` y `operation_key → resto`. | 1FN escalar; 2FN trivial; 3FN sin tránsito identificado; archivo externo no es contenido relacional. |

## Materiales y observaciones

Fuentes: [010](../../backend/database/migrations/2026_10_07_000010_create_course_materials.php), [015](../../backend/database/migrations/2026_10_08_000015_create_material_revisions.php), [016](../../backend/database/migrations/2026_10_08_000016_create_material_observations.php), [017](../../backend/database/migrations/2026_10_08_000017_create_material_file_versions.php) y modificación de límites [021](../../backend/database/migrations/2026_11_20_000021_expand_material_size_for_videos.php).

| Tabla | Claves candidatas y DF observables | 1FN, 2FN y 3FN: observación y límite |
| --- | --- | --- |
| `course_materials` | `id`, `storage_key` y `publication_key → resto`. | 1FN escalar; 2FN trivial; 3FN sin tránsito interno demostrado; conserva publicación original. |
| `material_revisions` | `id` y `operation_key → resto`. | 1FN escalar; 2FN trivial; 3FN: actor coincide con autor según trigger de inserción y `material_id → author_id` en material; `operation → state` para operaciones admitidas por CHECK. Instantánea histórica, no simple duplicación descartable. |
| `material_states` | `material_id → current_revision_id`. | 1FN escalar; 2FN trivial; 3FN sin tránsito interno identificado; triggers comprueban contexto y secuencia del puntero. |
| `material_observations` | `id` y `operation_key → resto`. | 1FN escalar; 2FN trivial; 3FN: destinatario coincide con autor al insertar según trigger; puede haber redundancia contextual, no asumir equivalencia histórica sin examinar el ciclo de vida. |
| `material_observation_events` | `id`, `operation_key` y `(observation_id, operation) → resto`. | 1FN escalar; 2FN sin parcial demostrada de la compuesta; 3FN: CHECK relaciona operación y forma de cuerpo/predecesor, no demuestra DF completas de sus valores. |
| `material_observation_states` | `observation_id → current_event_id`. | 1FN escalar; 2FN trivial; 3FN sin tránsito interno identificado; triggers controlan secuencia. |
| `material_file_versions` | `id`, `revision_id` y `storage_key → resto`. | 1FN escalar; 2FN trivial; 3FN: `revision_id → material_id` mediante revisión; trigger de inserción verifica contexto. |

## Calendario, semanas y cierre

Fuentes: [018](../../backend/database/migrations/2026_10_08_000018_create_school_calendars.php), [019](../../backend/database/migrations/2026_10_08_000019_create_resource_week_associations.php) y [020](../../backend/database/migrations/2026_10_16_000020_create_bimester_grade_closures.php).

| Tabla | Claves candidatas y DF observables | 1FN, 2FN y 3FN: observación y límite |
| --- | --- | --- |
| `school_calendar_revisions` | `id → resto`; `(id,period_id)` es superclave. | `blocks` JSON: 1FN estricta no demostrada; 2FN sin clave compuesta mínima demostrada; 3FN interna de bloques pendiente. |
| `school_calendar_states` | `period_id → revision_id`. | 1FN escalar; 2FN trivial; 3FN sin tránsito interno identificado; FK compuesta verifica periodo de revisión. |
| `school_calendar_drafts` | `id → resto`. | `blocks` JSON: 1FN estricta no demostrada; 2FN trivial; 3FN interna de bloques pendiente; FK simple de revisión base no prueba mismo periodo. |
| `material_week_changes` | `id` y `(resource_id,version) → resto`; `(id,resource_id)` superclave. | 1FN escalar; 2FN sin parcial demostrada; 3FN: revisión de calendario determina periodo cuando existe; FK compuesta verifica el par. No prueba que `week_id` exista dentro de JSON. |
| `material_week_states` | `resource_id → change_id`. | 1FN escalar; 2FN trivial; 3FN sin tránsito interno identificado; FK compuesta verifica recurso del cambio. |
| `activity_week_changes` | `id` y `(resource_id,version) → resto`; `(id,resource_id)` superclave. | 1FN escalar; 2FN sin parcial demostrada; 3FN: revisión de calendario determina periodo cuando existe; FK compuesta verifica el par. Existencia de semana dentro de JSON no demostrada. |
| `activity_week_states` | `resource_id → change_id`. | 1FN escalar; 2FN trivial; 3FN sin tránsito interno identificado; FK compuesta verifica recurso del cambio. |
| `bimester_grade_closures` | `id` y `(period_id,bimester_number) → resto`. | 1FN escalar; 2FN sin parcial demostrada; 3FN sin tránsito interno demostrado. CHECK limita número y estado; no demuestra una bitácora de cada cierre y reapertura. |

## Historia, generación y límites de inferencia

Las PK artificiales identifican filas, no establecen unicidad de hechos naturales. Las restricciones condicionales mediante columnas generadas dependen de `CASE ... ELSE NULL` y de la semántica MySQL de UNIQUE con NULL; tampoco convierten en candidatas globales las claves de solo registros activos. Las columnas generadas y las instantáneas pueden introducir DF adicionales: su presencia no autoriza declarar todo el esquema en 3FN. Las FK compuestas que incluyen una PK sirven para verificar coherencia, aunque el par no sea una clave candidata mínima.

Triggers de varias migraciones impiden modificaciones o borrados y mantienen secuencias; otras tablas no tienen esa protección declarada. Las revisiones, eventos, referencias de aceptación y punteros actuales tienen propósitos distintos: una lectura actual no sustituye evidencia histórica. Sin inspección de todos los comandos y del estado desplegado no se acredita que toda regla semántica, autorización, orden o retención esté garantizada. La migración 021 modifica límites anteriores; 022 crea condicionalmente una tabla si no existe. Una extracción mecánica de `create` puede omitir alteraciones, bucles, SQL directo, triggers, checks, índices condicionales y claves compuestas; tampoco prueba que todas las migraciones se aplicaron. Cualquier ER o diccionario generado debe declarar esas limitaciones y su versión de fuente.

## `aula-php`, privilegios y entornos

[`aula-php/database/schema.sql`](../../aula-php/database/schema.sql) solo declara la creación de `eval_nsm` y remite a configuración local; **no es** un volcado del esquema Laravel. El código separado [`aula-php/app/database.php`](../../aula-php/app/database.php) declara tablas `eval_*`, instalación y semilla, y una alternativa SQLite. Son implementaciones distintas como evidencia de código; su uso compatible, migración de datos o vigencia institucional no queda demostrado aquí. No se fusionan sus tablas en este inventario Laravel.

La [guía de desarrollo local](../../docs/local-development.md) describe históricamente `eval_dev`, una cuenta de migración con privilegios de mantenimiento limitados al esquema y una cuenta de ejecución con DML revisado y restricciones; no demuestra las concesiones actuales de ningún servidor. No confundir identidades y roles de aplicación con usuarios de MySQL. El [archivo PHPUnit](../../backend/phpunit.xml) declara la suite Unit, no una configuración universal de aislamiento para otras pruebas. El [informe de carga local](../../docs/pruebas/carga/phase-2-local-results.md) identifica `eval_carga` como desechable y sus resultados como locales; no son aceptación escolar. La base institucional debe permanecer separada y nunca sustituir un entorno de pruebas. No se ejecutó ninguna prueba ni consulta de base de datos para este anexo.

## Pendientes para revisión

- Confirmar con responsables las DF semánticas no probadas, la justificación de copias históricas y si se desea normalización relacional estricta para JSON y payloads.
- Conciliar el inventario con el ER y diccionario físicos generados y verificar migraciones realmente desplegadas sin exponer datos o credenciales.
- Confirmar vigencia y concesiones en cada entorno mediante un procedimiento autorizado; el estado local histórico no es evidencia de producción.
