# Clearer history choice and soft supervision colors

Status: approved on 2026-12-02. The human reviewed a before-and-after preview («ya ya haber subelo»). This change touches only the frontend presentation. It needs no migration, no API change, and no data change, and it changes no permission.

## Problem

- **History (director and vice principal):** the history type is a dropdown labelled «Tipo de historial», with the internal options «Matrículas» and «Asignaciones». A first-time director could not tell what each option shows without trying both. The dropdown also sits in its own box, next to a «Consultar historial» button that only repeats what the screen already does on load.
- **Supervision (vice principal):** the private observation card renders the observation, the material, the teacher's reply, and the actions as one column of plain lines with the same weight and color. It is hard to see who wrote what.

## Requirements

- **History choice:** Given a staff user with more than one history kind, the screen MUST show the kinds as visible options in one group named «¿Qué quieres revisar?». Each option MUST have a plain name and a one-line description:
  - «Cursos y docentes»: which teacher teaches each course and in which classroom.
  - «Estudiantes por aula»: the grade and section each student was in.
- **Data source:** choosing an option MUST load that kind right away, the same as the old dropdown. Pagination and filters stay page-scoped, and roles see the same kinds as before.
- **Search:** the search label and placeholder MUST name only what the chosen kind can match. They MUST NOT ask for a student while courses are shown.
- **Observation card:** the observation MUST show distinct, soft-tinted blocks:
  - Amber for what the vice principal wrote.
  - Gray for the observed material.
  - Blue for the teacher's reply.
  - The state appears as a badge.
- **Color and theme:** the colors MUST keep text contrast at WCAG AA and work in the light and dark themes. Color MUST NOT be the only cue: every block keeps a text heading.
- **Accessible names:** existing accessible names used by browser checks («Observación privada», «Abrir archivo observado», «Actualizar observaciones privadas») stay the same.

## Design

- `HistoryWorkspace.tsx` replaces the `<select id="history-kind">` and «Consultar historial» with a `radiogroup` of option cards inside the existing filter panel (`eval-find-panel`).
- A small shared stylesheet, `supervision-blocks.css`, defines `eval-note-*` classes for the tinted blocks and the state badge. The same classes are available to other vice principal screens later.
- `backend/dev-runtime/verify-history.mjs` selects the kind through the new radio options.

## Rollback

Revert the two components, the stylesheet, and the browser check.
