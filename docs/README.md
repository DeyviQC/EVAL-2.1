# EVAL documentation

Start with the team setup and development guide. Historical checks are retained separately from current plans and unresolved requirements.

## Sustentación de EVAL

Empezá por la [guía de los nueve criterios](presentacion/rubrica.md). La [evidencia de esta ejecución](presentacion/evidencia.md) distingue las pruebas realizadas de los casos solo inventariados y de la aceptación en el colegio.

- **Análisis:** [glosario](glossary.md), [requisitos y trazabilidad](presentacion/requisitos.md), [modelo de dominio](presentacion/dominio.md) y [actividad y estados](presentacion/estados.md).
- **Datos:** [modelo conceptual, diagramas ER y diccionario físico](datos/README.md) y [normalización por tabla](presentacion/normalizacion.md).
- **Diseño y desarrollo:** [componentes y secuencias](arquitectura/components-and-flows.md), [catálogo HTTP](arquitectura/catalogo-http.md), [desarrollo guiado por especificaciones](presentacion/sdd.md) y [decisiones propuestas](adr/decisiones.md).
- **Calidad:** [estrategia de pruebas](presentacion/pruebas.md), [experiencia por rol y accesibilidad](presentacion/experiencia.md).
- **Capacidad y operación:** [frontend y backend](presentacion/escalabilidad.md), [base de datos](presentacion/escalabilidad-bd.md), [seguridad y privacidad](presentacion/seguridad.md) y [operación y riesgos](presentacion/operacion.md).

## Start here

1. [Team setup and Git workflow](team-development.md): prepare a checkout and collaborate through branches and pull requests.
2. [Local development](local-development.md): start, open, and stop EVAL on your machine.
3. [Implementation plan](integral-implementation-plan.md): understand the functional scope and remaining work.

## Current planning and operation

| Document | Purpose |
| --- | --- |
| [Functional roadmap](functional-completion-roadmap.md) | Suggested functional priorities and remaining acceptance work. |
| [Project status](project-status-current.md) | Dated status assessment; read its date before relying on its counts or estimates. |
| [Academic foundation reconciliation](reconciliation-academic-foundation.md) | Reconcile planning assumptions and implementation evidence. |
| [Weekly course operation](weekly-course-operation-guide.md) | Role-specific weekly course workflow. |

## Browse by purpose

| Location | Contents |
| --- | --- |
| [Guides](guias/) | Demonstration, shared-course, recovery, and calendar walkthroughs. |
| [Requirements](requisitos/) | UI contracts, research, scope proposals, and unresolved decisions. Moving a document does not approve it. |
| [System context and containers](arquitectura/system-context.md) | EVAL users, system boundary and runtime containers. |
| [Components and flows](arquitectura/components-and-flows.md) | Academic capabilities and a representative request flow. |
| [Data and contracts](arquitectura/data-and-contracts.md) | Academic records and HTTP contract sources. |
| [Deployment variants](arquitectura/deployment-variants.md) | Runtime paths, operational guides and verification boundaries. |
| [Prototypes](prototipos/) | Visual experiments and prototypes, not automatically approved application features. |
| [Historical evidence](pruebas/historico/README.md) | Dated verification, readiness, review, approval, and handoff records. |
| [OpenSpec changes](../openspec/changes/) | Feature specifications, designs, tasks, and recorded verification. |
| [Feature logbooks](../odd/tasks/) | In-progress task state and implementation notes. |

## Reading historical records

Historical evidence describes the candidate and environment checked at that time. It is not proof that the current checkout passed the same checks. No verification suite was rerun merely to reorganize these documents.

The classroom presentation prototype remains under `docs/prototipos/aula-presentation/`; this reorganization does not modify its design or approval status.
