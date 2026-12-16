---
title: Actividad semanal y estados de EVAL
owner: TBD
sources:
  - openspec/changes/weekly-course-organization/specs/weekly-course-organization/spec.md
  - openspec/changes/activity-delivery/specs/activity-delivery/spec.md
  - openspec/changes/delivery-assessment/specs/delivery-assessment/spec.md
  - backend/tests/Feature/Academic/ResourceWeekAssociationsTest.php
  - backend/app/Application/Academic/Commands/BimesterGradeLockCommands.php
  - backend/database/migrations/**
  - backend/app/Http/Controllers/Academic/FoundationController.php
  - backend/app/Http/Controllers/Academic/SchoolCalendarController.php
  - backend/app/Http/Controllers/Academic/MaterialController.php
  - backend/app/Http/Controllers/Academic/ActivityDeliveryController.php
  - backend/app/Application/Academic/Commands/MaterialMaintenance.php
  - backend/app/Application/Academic/Commands/DeliveryAssessment.php
verified: 2292392
status: current
---

# Actividad semanal y estados

Las etiquetas describen sucesos y guardas, no todas son valores persistidos. Los estados de matrícula y asignación se basan en [datos y contratos](../arquitectura/data-and-contracts.md). Las demás transiciones citan sus fuentes; no representan todos los errores ni todos los ciclos posibles.

## Flujo semanal

```mermaid
flowchart TD
  A[Subdirección configura calendario] --> B[Publicar revisión válida confirmada]
  C[Docente publica recurso autorizado] --> D{Asociar a semana vigente}
  B --> D
  D -- Sí --> E[Consultar en semana]
  C --> F[Consultar sin asignar]
  D -- No --> F
  E --> G{Es actividad abierta y estudiante elegible}
  F --> G
  G -- Sí --> H[Estudiante entrega]
  H --> I[Docente original evalúa]
  G -- No --> J[Consulta autorizada sin entrega]
```

La semana no cierra una actividad. Una revisión de calendario deja asociaciones anteriores consultables; no se debe interpretar el dibujo como dependencia obligatoria entre publicación y asociación. [Semanas](../../openspec/changes/weekly-course-organization/specs/weekly-course-organization/spec.md), [prueba](../../backend/tests/Feature/Academic/ResourceWeekAssociationsTest.php).

## Periodo, matrícula y asignación

```mermaid
stateDiagram-v2
  [*] --> Planificado: crear [nombre y fechas válidos]
  Planificado --> Activo: activar [sin otro periodo activo]
  Activo --> Cerrado: cerrar [operación autorizada]
```

```mermaid
stateDiagram-v2
  [*] --> Activa: registrar matrícula [periodo activo y ámbito válido sin conflicto]
  Activa --> Trasladada: trasladar [periodo activo y destino distinto válido; crear sucesora activa]
  Activa --> Cerrada: cerrar [autorización y fecha válida]
```

```mermaid
stateDiagram-v2
  [*] --> Planificada: crear [datos válidos]
  Planificada --> Activa: activar [periodo activo, fecha de inicio alcanzada y sin conflicto]
  Activa --> Cerrada: cerrar o reemplazar [validaciones; reemplazo crea sucesora]
```

Estas son rutas representativas, no un inventario exhaustivo. El cierre del periodo no cierra automáticamente sus registros hijos; estos no autorizan trabajo nuevo bajo el periodo cerrado. La selección de curso no activa asignaciones. [Controlador](../../backend/app/Http/Controllers/Academic/FoundationController.php), [periodos](../../openspec/changes/academic-foundation/specs/academic-periods/spec.md), [pruebas de matrícula](../../backend/tests/Feature/Academic/EnrollmentCommandsTest.php), [pruebas de asignación](../../backend/tests/Feature/Academic/TeachingAssignmentCommandsTest.php).

## Calendario y materiales

```mermaid
stateDiagram-v2
  [*] --> Borrador: crear calendario
  Borrador --> Publicado: publicar [subdirección, periodo no cerrado, versión y base actuales, fuente y confirmación]
  Publicado --> NuevoBorrador: crear borrador de corrección [periodo no cerrado]
  NuevoBorrador --> Publicado: publicar revisión [guardas de publicación]
```

```mermaid
stateDiagram-v2
  [*] --> Activo: publicar [docente propietario, asignación y periodo activos; archivo válido]
  Activo --> Activo: editar [autor original, contexto activo y revisión esperada]
  Activo --> Retirado: retirar [autor original, contexto activo y revisión esperada]
  Retirado --> Activo: restituir [autor original, contexto activo y revisión esperada]
```

Cada publicación de corrección usa un borrador nuevo y conserva la revisión anterior. Un material retirado no está disponible para estudiantes; su consulta histórica depende de autorización y no es un estado adicional de mantenimiento. La especificación inicial no cubre el mantenimiento posterior. [Controlador de calendario](../../backend/app/Http/Controllers/Academic/SchoolCalendarController.php), [comandos de calendario](../../backend/app/Application/Academic/Commands/SchoolCalendarCommands.php), [controlador de material](../../backend/app/Http/Controllers/Academic/MaterialController.php), [mantenimiento](../../backend/app/Application/Academic/Commands/MaterialMaintenance.php), [especificación de mantenimiento](../../openspec/changes/material-maintenance/specs/material-maintenance/spec.md).

## Actividad, entrega y evaluación

```mermaid
stateDiagram-v2
  [*] --> Abierta: publicar [docente original y periodo activos]
  Abierta --> Cerrada: cerrar explícitamente [docente original]
```

```mermaid
stateDiagram-v2
  [*] --> Entregada: enviar [actividad abierta, periodo activo y matrícula compatible]
  Entregada --> Entregada: actualizar [misma matrícula activa y sin evaluación]
  Entregada --> Evaluada: evaluar [docente original, periodo activo, versión actual y bimestre permitido]
  Evaluada --> Evaluada: corregir [periodo activo, bimestre permitido y revisiones esperadas actuales]
```

No se afirma cierre automático por fecha; tras evaluación no se actualiza la entrega. La ruta y las revisiones quedan retenidas. El controlador despacha las operaciones al servicio; las guardas se aplican en los comandos. [Controlador](../../backend/app/Http/Controllers/Academic/ActivityDeliveryController.php), [entregas](../../openspec/changes/activity-delivery/specs/activity-delivery/spec.md), [evaluación](../../openspec/changes/delivery-assessment/specs/delivery-assessment/spec.md).

## Cierre bimestral

```mermaid
stateDiagram-v2
  [*] --> Abierto: sin cierre registrado
  Abierto --> Bloqueado: cerrar [subdirección, periodo activo, bimestre 1 a 4]
  Bloqueado --> Abierto: reabrir [subdirección, periodo activo, justificación válida]
```

El comando exige justificación de 10 a 500 caracteres para reabrir y registra eventos. En [DeliveryAssessment](../../backend/app/Application/Academic/Commands/DeliveryAssessment.php), un bimestre resuelto y bloqueado impide evaluar; si no se resuelve y existe alguno bloqueado, se rechaza con `unmapped_bimester`. Si la tabla de cierres no existe, esa guarda no se aplica. El diagrama no demuestra cobertura de todas las rutas ni equivale a cerrar el periodo. [Controlador](../../backend/app/Http/Controllers/Academic/FoundationController.php), [comando](../../backend/app/Application/Academic/Commands/BimesterGradeLockCommands.php), [migración](../../backend/database/migrations/2026_10_16_000020_create_bimester_grade_closures.php).
