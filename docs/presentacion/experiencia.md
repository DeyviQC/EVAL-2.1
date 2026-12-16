---
title: Experiencia y navegación por rol
owner: TBD
sources:
  - docs/prototipos/academic-foundation/README.md
  - docs/pruebas/historico/academic-foundation-gate-1.1-approval.md
  - openspec/changes/tablet-interface/proposal.md
  - openspec/changes/teacher-classroom-navigation/proposal.md
  - frontend/tests/e2e/smoke.spec.ts
  - frontend/tests/e2e/accessibility.spec.ts
verified: 2292392
status: current
---

# 9. Experiencia y navegación

La navegación comunica tareas disponibles; la autoridad se verifica en servidor, no en el menú.

| Rol | Orientación de uso | Límite |
| --- | --- | --- |
| Dirección / administración | Consulta institucional e historial académico. | La disponibilidad de una pantalla no concede facultades de escritura. |
| Subdirección | Gestión y acompañamiento según funciones autorizadas. | El alcance se valida en servidor. |
| Docente | Cursos, materiales y biblioteca; seleccionar grado y sección antes del curso en las pantallas descritas en la [propuesta docente](../../openspec/changes/teacher-classroom-navigation/proposal.md). | La selección procede de cursos autorizados y no crea una asignación. |
| Estudiante | Consultar cursos y tareas de su ámbito y entregar trabajo. | No accede al trabajo docente; el [smoke](../../frontend/tests/e2e/smoke.spec.ts) incluye rechazo del servidor. |

## Navegación por rol

El diagrama resume destinos de la tabla, no una matriz completa de permisos ni una secuencia obligatoria de pantallas.

```mermaid
flowchart LR
    A[Sesión autenticada] --> D[Dirección]
    A --> V[Subdirección]
    A --> T[Docente]
    A --> E[Estudiante]
    D --> DH[Consulta e historial]
    V --> VG[Gestión y acompañamiento]
    T --> TC[Grado y sección]
    TC --> TM[Cursos, materiales y biblioteca]
    E --> ET[Cursos y tareas]
    ET --> EE[Entrega de trabajo]
```

El servidor valida cada recurso solicitado; estas flechas no conceden acceso.

## De prototipo a aplicación

El [prototipo académico](../prototipos/academic-foundation/README.md) es sintético, de solo lectura y sin autenticación real. La [aceptación 1.1](../pruebas/historico/academic-foundation-gate-1.1-approval.md) lo acepta para validar el alcance, no como interfaz final ni prueba de accesibilidad. Después se documentaron refinamientos del producto: [tablet](../../openspec/changes/tablet-interface/proposal.md) conserva flujos y permisos, y [navegación docente](../../openspec/changes/teacher-classroom-navigation/proposal.md) describe selección compartida en sesión. No convertir esa secuencia en una afirmación de aceptación de cada pantalla.

## Tablet y accesibilidad

La propuesta tablet describe navegación adaptable, foco de teclado, movimiento reducido y objetivo de 44 píxeles CSS para controles principales. Es objetivo de usabilidad, no certificación WCAG. [Axe](../../frontend/tests/e2e/accessibility.spec.ts) automatiza una selección de pantallas y bloquea violaciones graves/críticas; no reemplaza revisión con teclado, lector de pantalla, usuarios ni dispositivo físico. Resolución, rendimiento, contraste y WLAN escolares requieren evidencia propia.

**Capturas pendientes:** solo se admiten datos ficticios. Consultá el [estado de las pruebas de navegador](evidencia.md).
