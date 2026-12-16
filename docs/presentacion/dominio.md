---
title: Dominio conceptual y reglas de EVAL
owner: TBD
sources:
  - backend/database/migrations/**
  - openspec/changes/course-materials/specs/educational-materials/spec.md
  - openspec/changes/activity-delivery/specs/activity-delivery/spec.md
  - openspec/changes/delivery-assessment/specs/delivery-assessment/spec.md
  - openspec/changes/weekly-course-organization/specs/weekly-course-organization/spec.md
  - backend/tests/Feature/Academic/ResourceWeekAssociationsTest.php
verified: 2292392
status: current
---

# Dominio conceptual

Este modelo es una abstracción de conceptos y relaciones, no un esquema físico ni un compromiso sobre multiplicidades de base de datos. La [arquitectura de datos](../arquitectura/data-and-contracts.md) delimita el fragmento de claves foráneas comprobadas.

```mermaid
classDiagram
  class Persona
  class Estudiante
  class Docente
  class Periodo
  class Grado
  class Seccion
  class Matricula
  class Asignacion
  class MateriaArea
  class Calendario
  class Semana
  class Material
  class Actividad
  class Entrega
  class VersionEntrega
  class Evaluacion
  class RevisionEvaluacion
  class CierreBimestre
  Persona <|-- Estudiante
  Persona <|-- Docente
  Estudiante --> Matricula
  Matricula --> Periodo
  Matricula --> Seccion
  Seccion --> Grado
  Docente --> Asignacion
  Asignacion --> Periodo
  Asignacion --> Seccion
  Asignacion --> MateriaArea
  Periodo --> Calendario
  Calendario --> Semana
  Asignacion --> Material
  Asignacion --> Actividad
  Material --> Semana : organizacion opcional
  Actividad --> Semana : organizacion opcional
  Actividad --> Entrega
  Estudiante --> Entrega
  Entrega --> VersionEntrega
  Entrega --> Evaluacion
  Evaluacion --> RevisionEvaluacion
  Periodo --> CierreBimestre
```

La persona es una generalización explicativa, no una afirmación sobre herencia de tablas. La asociación a semana puede conservar revisiones anteriores; la agrupación no reescribe el contenido. Véase [prueba de asociaciones](../../backend/tests/Feature/Academic/ResourceWeekAssociationsTest.php).

## Reglas de negocio

1. La autoridad docente deriva de asignación y periodo operativos, no de la selección de aula por el cliente. [Materiales](../../openspec/changes/course-materials/specs/educational-materials/spec.md).
2. El estudiante necesita matrícula compatible; tras traslado se conserva la lectura histórica autorizada, sin extenderla a publicaciones posteriores del aula anterior. [Materiales](../../openspec/changes/course-materials/specs/educational-materials/spec.md).
3. Una fecha de entrega es informativa: no cierra la actividad automáticamente. La entrega aceptada mantiene su ruta original incluso ante reemplazo docente. [Entregas](../../openspec/changes/activity-delivery/specs/activity-delivery/spec.md).
4. Solo el docente original evalúa con AD, A, B o C y retroalimentación; una evaluación protege la evidencia y las correcciones conservan revisiones. [Evaluación](../../openspec/changes/delivery-assessment/specs/delivery-assessment/spec.md).
5. Las semanas agrupan contenido autorizado; el contenido sin semana sigue disponible y una corrección de calendario conserva referencias anteriores. [Especificación](../../openspec/changes/weekly-course-organization/specs/weekly-course-organization/spec.md), [prueba](../../backend/tests/Feature/Academic/ResourceWeekAssociationsTest.php).
6. La consulta histórica no es permiso de escritura; el servidor resuelve los permisos, no el identificador conocido por el usuario. [Materiales](../../openspec/changes/course-materials/specs/educational-materials/spec.md), [entregas](../../openspec/changes/activity-delivery/specs/activity-delivery/spec.md).
