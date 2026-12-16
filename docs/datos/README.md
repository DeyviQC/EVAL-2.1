---
title: Modelo de datos académico de EVAL
owner: TBD
sources:
  - backend/database/migrations/2026_10_07_000001_create_academic_write_guard.php
  - backend/database/migrations/2026_10_07_000002_create_academic_periods_and_catalog.php
  - backend/database/migrations/2026_10_07_000003_create_student_enrollments.php
  - backend/database/migrations/2026_10_07_000004_create_teaching_assignments.php
  - backend/database/migrations/2026_10_07_000005_create_academic_lifecycle_events.php
  - backend/database/migrations/2026_10_07_000006_create_local_authentication.php
  - backend/database/migrations/2026_10_07_000007_create_activity_references.php
  - backend/database/migrations/2026_10_07_000008_create_submission_references.php
  - backend/app/Infrastructure/Persistence/Academic/LifecycleEvent.php
  - backend/scripts/runtime-grants.php
verified: 2292392
status: current
---

# Modelo de datos académico

Para entender cómo EVAL conserva la historia académica, empezá por la relación entre matrícula, asignación y entrega. Los diagramas y diccionarios describen las migraciones del repositorio, no una instancia instalada.

## Modelo conceptual

El diagrama expresa relaciones de negocio, no columnas, cardinalidades exhaustivas ni permisos. Una identidad puede intervenir en distintos contextos; conservarla no autentica ni concede autoridad. El periodo contextualiza matrículas y asignaciones; el grado agrupa secciones. Una actividad conserva su asignación original y una entrega conserva el contexto de aceptación. Los eventos registran un actor y un destino académico. Fuentes: [identidades](../../backend/database/migrations/2026_10_07_000001_create_academic_write_guard.php), [catálogo y periodo](../../backend/database/migrations/2026_10_07_000002_create_academic_periods_and_catalog.php), [matrícula](../../backend/database/migrations/2026_10_07_000003_create_student_enrollments.php), [asignación](../../backend/database/migrations/2026_10_07_000004_create_teaching_assignments.php), [actividad](../../backend/database/migrations/2026_10_07_000007_create_activity_references.php), [entrega](../../backend/database/migrations/2026_10_07_000008_create_submission_references.php) y [evento](../../backend/database/migrations/2026_10_07_000005_create_academic_lifecycle_events.php).

```mermaid
flowchart LR
    I[Identidad retenida] -->|participa como estudiante en| M[Matrícula]
    I -->|participa como docente en| A[Asignación docente]
    P[Periodo académico] -->|contextualiza| M
    P -->|contextualiza| A
    G[Grado] -->|agrupa| S[Sección]
    S -->|ubica| M
    S -->|delimita| A
    C[Materia o área] -->|define el contenido de| A
    A -->|origina| V[Actividad]
    V -->|recibe| E[Entrega aceptada]
    I -->|presenta| E
    M -->|contextualiza la aceptación de| E
    A -->|conserva el contexto docente de| E
    I -->|actúa en| H[Evento de ciclo de vida]
    H -->|registra cambios de| D[Destino académico]
```

El destino de un evento es exactamente uno de periodo, materia o área, grado, sección, matrícula o asignación; los tipos se enumeran en [LifecycleEvent](../../backend/app/Infrastructure/Persistence/Academic/LifecycleEvent.php) y se comprueban en la [migración del registro](../../backend/database/migrations/2026_10_07_000005_create_academic_lifecycle_events.php). La [autenticación local](../../backend/database/migrations/2026_10_07_000006_create_local_authentication.php) separa credenciales y concesiones de rol de la identidad retenida. Las relaciones del dibujo no sustituyen la autorización del servidor.

## Integridad y conservación histórica

| Evidencia declarada | Qué protege y qué no demuestra |
| --- | --- |
| [Guarda e identidad](../../backend/database/migrations/2026_10_07_000001_create_academic_write_guard.php) | Un CHECK limita la guarda al identificador 1 y un trigger impide que `last_ordinal` retroceda. Triggers impiden eliminar la identidad retenida o cambiar su identificador; esto no significa que todos sus atributos sean inmutables. |
| [Periodo y catálogo](../../backend/database/migrations/2026_10_07_000002_create_academic_periods_and_catalog.php) | Estados y fechas tienen CHECK; un índice sobre una columna generada limita a un periodo activo. El nombre activo de una sección es único dentro de su grado. |
| [Matrícula](../../backend/database/migrations/2026_10_07_000003_create_student_enrollments.php) y [asignación](../../backend/database/migrations/2026_10_07_000004_create_teaching_assignments.php) | La FK compuesta exige que la sección corresponda al grado. CHECK controlan estados, fechas y claves operacionales; un índice condicionado limita la matrícula activa por estudiante y periodo. No prueban contención de fechas en el periodo ni ausencia de solapamientos de asignaciones; la migración remite ciertas reglas entre filas a comandos posteriores. |
| [Registro de ciclo de vida](../../backend/database/migrations/2026_10_07_000005_create_academic_lifecycle_events.php) | CHECK exigen un destino y su concordancia con el tipo. Triggers rechazan actualizar o borrar eventos, conservando evidencia añadida. |
| [Referencia de actividad](../../backend/database/migrations/2026_10_07_000007_create_activity_references.php) y [referencia de entrega](../../backend/database/migrations/2026_10_07_000008_create_submission_references.php) | FKs restringen actualización o eliminación de padres; triggers rechazan modificar o borrar estas referencias, preservando asignación original y contexto aceptado. Las FKs individuales no demuestran por sí solas coherencia entre todos los elementos del contexto. |

En estas migraciones académicas, `down()` lanza una excepción: deshacerlas destruiría identidad permanente o evidencia histórica, por lo que se indica una reparación hacia adelante revisada; la primera contempla reconstruir explícitamente solo la base U1 desechable. La migración de [autenticación](../../backend/database/migrations/2026_10_07_000006_create_local_authentication.php) también restringe `down()` y pide una reparación revisada de credenciales y sesiones. Esto describe el código, no autoriza operar sobre una base.

Los [permisos de ejecución declarados](../../backend/scripts/runtime-grants.php) son otra capa: la CLI emite `SELECT` base y permisos por columna. Por ejemplo, enumera `UPDATE` para referencias cuyos triggers rechazan actualizaciones. Un permiso no garantiza que la operación pase las restricciones, y el archivo no prueba que esos permisos estén instalados.

## Cómo explicar normalización al jurado

Una dependencia funcional `X → Y` significa que un mismo X determina Y. Como ejemplo acotado y defendible, la [migración de catálogo](../../backend/database/migrations/2026_10_07_000002_create_academic_periods_and_catalog.php) define `sections.id` como clave primaria y vincula cada sección con un grado: por tanto, `section_id → grade_id` en secciones. La [migración de matrícula](../../backend/database/migrations/2026_10_07_000003_create_student_enrollments.php) guarda ambos valores y su FK compuesta exige que coincidan con la sección; además `student_enrollments.id` identifica la fila.

Se puede explicar así: «La clave de matrícula determina su sección; la sección determina su grado. Guardar también el grado permite comprobar con la FK que el par sea coherente, pero introduce una dependencia transitiva entre atributos no clave que debe evaluarse frente a 3FN». Esto es una observación sobre el diseño declarado, no una afirmación de que toda la base esté normalizada o de que se haya demostrado una justificación de rendimiento. Una FK compuesta no convierte automáticamente sus columnas en clave candidata de la tabla hija. La misma relación aparece en [asignaciones](../../backend/database/migrations/2026_10_07_000004_create_teaching_assignments.php).

Para definiciones, dependencias, evaluación 1FN–3FN, límites y otros ejemplos, consulte [normalización](../presentacion/normalizacion.md). La atomicidad de JSON y las dependencias semánticas necesitan análisis específico, no se infieren solo de la sintaxis SQL.

## Diccionario físico por área

Cada anexo contiene un diagrama ER, un diccionario de campos y las fuentes para regenerarlo:

- [Identidad y acceso](identidad-acceso.md)
- [Académico](academico.md)
- [Materiales](materiales.md)
- [Entregas](entregas.md)
- [Calendario](calendario.md)

Los generadores combinan declaraciones de las migraciones con información revisada manualmente. Una migración nueva, un cambio de tipo o una nueva regla de negocio exigen volver a revisar los campos, las restricciones y los escritores. El [análisis de normalización](../presentacion/normalizacion.md) también distingue los permisos de base de datos y el alcance del esquema de `aula-php`.
