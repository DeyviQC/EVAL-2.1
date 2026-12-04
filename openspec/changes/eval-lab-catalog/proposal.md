# EVAL Lab catalog — approval draft

Status: draft for approval. The requirements, design, and low-fidelity prototype below need explicit approval before any application change. No backend, migration, or data change is proposed or authorized by this file.

## Problem

Twelve self-contained simulators already ship in `frontend/public/simuladores/`. The EVAL server serves them on the school LAN, and they run without external Internet. Today, no screen in EVAL links to them. A student can reach one only through a URL someone else gives them.

## Requirements

Add one **«Laboratorios»** section where students and teachers find and open the optional practice simulators. This section is self-paced practice. It is not a task, a submission, or a grade.

- **Discovery:** Given a signed-in student, when they open the navigation (sidebar or mobile bar), they MUST see a «Laboratorios» entry. The section MUST open on the student's own grade and list its simulators, grouped by course and unit, with a title, a one-line question, and an estimated duration. Grade tabs «1.º · 2.º · 3.º · 4.º · 5.º» MUST let the student browse every other grade's simulators (decision 2026-12-03). Given a grade with no simulators yet, its tab MUST show «Aún no hay laboratorios para este grado».
- **Shared across grades:** a simulator that fits more than one grade (for example the cell lab in 1.º and 4.º) MUST appear under each of those grades without duplicating its file.
- **Teacher view:** Given a signed-in teacher, the section MUST open on the first grade of their assignments and offer the same grade tabs, so they can project any simulator in class. Display order, grouping, and tabs MUST NOT grant any academic permission.
- **Opening:** Given a listed simulator, when the user taps it, it MUST open inside EVAL with a visible «Volver a Laboratorios» control. Returning MUST restore the list and the user's place in it. The simulator MUST keep its own layout at tablet portrait and landscape, and MUST NOT show a horizontal scroll at 375 px.
- **LAN only:** Given a fresh browser context with external Internet blocked and the local EVAL server reachable, the catalog and every listed simulator MUST load and complete a mission.
- **No new records:** Opening or completing a simulator MUST NOT create deliveries, grades, notifications, audit entries, or server records. The catalog MUST say plainly that this is free practice and that nothing is sent to the teacher.
- **Accessibility:** Catalog controls MUST work by keyboard and touch, with targets of at least 44 px and visible focus, in both themes.

## Design for approval

- **Catalog source:** a static manifest, `frontend/public/simuladores/catalog.json`, shipped with the build. Each entry holds the file name, title, question, course, unit, estimated minutes, and a list of grades (`"grades": [1, 4]`). Use no database table and no new API. Adding a simulator means adding one file and one manifest entry; reusing one in another grade means adding that grade to its list.
- **Default grade:** resolve the opening tab from the session data the shell already loads: the student's enrollment and the teacher's assignments. Do not take it from URL or client parameters. Tabs only change what is shown. Opening every grade is safe because the simulators are free practice: they hold no school or personal data, record nothing on the server, and show nothing about other students. The rule that students only access their own grade and section keeps applying to academic data (tasks, grades, sections), which this section does not touch.
- **Navigation:** add one item, `{ id: 'labs', label: 'Laboratorios' }`, for the student and teacher roles in `layout/AppSidebar.tsx` and `layout/MobileNavBar.tsx`. Render it in the existing shell like the other sections. Do not add it for director or vice-principal roles in this change.
- **Viewer:** open the simulator in a full-height `iframe` under a slim bar with «Volver a Laboratorios» and the lab title. Use `sandbox="allow-scripts allow-same-origin"` so each simulator's optional localStorage progress keeps working. Do not use popups or new tabs, so tablets keep one app context. Each simulator keeps its own theme and theme button.
- **Shared tablets:** simulator progress (stars) lives only in that browser's localStorage. On a tablet shared between students, the next student sees the previous stars. The viewer bar shows the reminder from decision 3.
- **Rollback:** remove the navigation item and the viewer. The simulator files stay reachable by URL, as they are today.

## Low-fidelity prototype for approval

```text
STUDENT · LABORATORIOS                     STUDENT · VIEWER
Práctica libre: nada se envía al docente.  ← Volver a Laboratorios · Caída libre
[1.º tu grado] 2.º  3.º  4.º  5.º          ┌─────────────────────────────────┐
Ciencia y Tecnología · 1.º secundaria      │                                 │
┌──────────────┐ ┌──────────────┐          │                                 │
│ Caída libre  │ │ Leyes de     │          │   simulator (iframe, full h)    │
│ ¿Lo más      │ │ Newton       │          │                                 │
│ pesado cae   │ │ ¿Qué hace    │          └─────────────────────────────────┘
│ primero?     │ │ que algo …?  │
│ ~10 min      │ │ ~10 min      │
└──────────────┘ └──────────────┘
Materia · Organización de los seres vivos …
```

## Decisions

1. **Grades (decided 2026-12-03, replaces the 2026-12-01 decision to hide the entry):** every student and teacher sees «Laboratorios». It opens on their own grade, with tabs for 1.º to 5.º, because topics return across grades (the cell in 1.º and 4.º) and reviewing or looking ahead helps. Grades are the unit, not sections: every section of a grade sees the same labs.
2. **Membrane lab (decided 2026-12-01):** catalogue `laboratorio-membrana.html` under first-year secondary Ciencia y Tecnología, unit «Organización de los seres vivos», next to the cell and cell-division labs.
3. **Shared tablets (decided 2026-12-01):** keep the per-browser stars. Add a short reminder in the viewer bar: «¿Tablet compartida? Toca «Borrar progreso» en el laboratorio antes de empezar.» Every simulator already has that button in its header. Clearing stars automatically on sign-in would need a change in each simulator and stays out of scope.

## Delivery and proof

1. Write failing tests first. Cover the default grade from enrollment and assignment, the grade tabs, a simulator listed under two grades, the empty grade message, the navigation entry per role, and the viewer's return. Then implement the manifest, the section, and the viewer in `frontend/src/features/academic-foundation/`, reusing the shell's section rendering.
2. Run `npm --prefix frontend test` and `npm --prefix frontend run build`. Then run one Playwright journey with external Internet blocked: sign in as a fictitious student, open «Laboratorios», open one simulator, complete one mission, and return. Do it in both orientations, by keyboard and with emulated touch.
3. Record real-tablet checks and a teacher's pedagogical review separately. Local evidence is not school acceptance.

Expected size: about 300–400 authored lines, including tests. Exclude grading, submissions, teacher publication of labs (see `eval-lab-fall`), progress sync to the server, a service worker, editing simulators, and new subjects or grades.
