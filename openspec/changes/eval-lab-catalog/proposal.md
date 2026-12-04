# EVAL Lab catalog

Status: approved on 2026-12-01 («Sí, implementala»). On the same day, the scope was widened to the static-file serving below («Sí, ampliálo»). No migration and no data change.

## Problem

Twelve self-contained simulators already ship in `frontend/public/simuladores/`, and they run without external Internet. No screen in EVAL links to them. The EVAL servers do not serve them either. The Node proxy and IIS publish only `index.html` and `assets/*`. The PHP router never serves files. So today a student cannot open them at all.

## Requirements

Add one **«Laboratorios»** section where students and teachers find and open the optional practice simulators. This section is self-paced practice. It is not a task, a submission, or a grade.

- **Discovery:** Given a signed-in student, when they open the navigation (sidebar or mobile bar), they MUST see a «Laboratorios» entry whenever the catalog has simulators. The entry MUST list the simulators for their own grade and courses first, grouped by course and topic, with a title, a one-line question, and an estimated duration. Below them, under «Otros grados», it MUST list every other grade's simulators, grouped by grade and course in grade order. Given a student in a grade with no simulators, the entry MUST still appear, say «Tu grado todavía no tiene laboratorios. Puedes explorar los de otros grados.», and list the other grades (decision 2026-12-04, replacing the own-grade-only decision of 2026-12-01).
- **Teacher view:** Given a signed-in teacher, the same section MUST list the simulators for the courses and grades of their assignments first, then the other grades under «Otros grados», so they can project any of them in class. Display order and grouping MUST NOT grant any academic permission; simulators are static pages with no student data.
- **Opening:** Given a listed simulator, when the user taps it, it MUST open inside EVAL with a visible «Volver a Laboratorios» control. Returning MUST restore the list and the user's place in it. The simulator MUST keep its own layout at tablet portrait and landscape, and MUST NOT show a horizontal scroll at 375 px.
- **LAN only:** Given a fresh browser context with external Internet blocked and the local EVAL server reachable, the catalog and every listed simulator MUST load and complete a mission.
- **No new records:** Opening or completing a simulator MUST NOT create deliveries, grades, notifications, audit entries, or server records. The catalog MUST say plainly that this is free practice and that nothing is sent to the teacher.
- **Accessibility:** Catalog controls MUST work by keyboard and touch, with targets of at least 44 px and visible focus, in both themes.

## Design for approval

- **Catalog source:** a static manifest, `frontend/public/simuladores/catalog.json`, shipped with the build. Each entry holds the file name, title, question, course, grade, topic, and estimated minutes. Use no database table and no new API. Adding a simulator means adding one file and one manifest entry.
- **Grade and course filter:** resolve grade and course from the session data the shell already loads: the student's enrollment and the teacher's assignments. Do not take them from URL or client parameters. The filter only organizes what is shown. The simulator files remain public static assets inside the LAN. They contain no school or personal data.
- **Navigation:** add one item, `{ id: 'labs', label: 'Laboratorios' }`, for the student and teacher roles in `layout/AppSidebar.tsx` and `layout/MobileNavBar.tsx`. Render it in the existing shell like the other sections. Do not add it for director or vice-principal roles in this change.
- **Viewer:** open the simulator in a full-height `iframe` under a slim bar with «Volver a Laboratorios» and the lab title. Use `sandbox="allow-scripts allow-same-origin"` so each simulator's optional localStorage progress keeps working. Do not use popups or new tabs, so tablets keep one app context. Each simulator keeps its own theme and theme button.
- **Shared tablets:** simulator progress (stars) lives only in that browser's localStorage. On a tablet shared between students, the next student sees the previous stars. The viewer bar shows the reminder from decision 3.
- **Serving (scope widened on 2026-12-01):** the Node proxy and IIS serve exactly two kinds of file from the build: `simuladores/laboratorio-<name>.html` (lowercase letters, digits and hyphens) and `simuladores/catalog.json`. Neither needs a session, the same as `index.html`. Every other path keeps today's routing.
  - **Lab pages:** they get their own Content Security Policy: `default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' data:; connect-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'`. They may run their own inline code and appear inside EVAL. They cannot reach the network, load other scripts, or be framed by another site.
  - **Rest of the app:** its policy is unchanged and keeps `frame-ancestors 'none'`.
  - **Caching:** these files are not content-hashed, so they are served with `Cache-Control: no-cache` instead of `immutable`.
- **Rollback:** remove the navigation item, the viewer, and the two serving rules.

## Low-fidelity prototype for approval

```text
STUDENT · LABORATORIOS                     STUDENT · VIEWER
Práctica libre: nada se envía al docente.  ← Volver a Laboratorios · Caída libre
Ciencia y Tecnología · 1.º secundaria      ┌─────────────────────────────────┐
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

1. **Grades (decided 2026-12-01):** show the entry only to students whose grade has at least one catalogued simulator. Hide it for every other grade. The same rule applies to teachers: show it only when at least one of their assignments has simulators.
2. **Membrane lab (decided 2026-12-01):** catalogue `laboratorio-membrana.html` under first-year secondary Ciencia y Tecnología, unit «Organización de los seres vivos», next to the cell and cell-division labs.
3. **Shared tablets (decided 2026-12-01):** keep the per-browser stars. Add a short reminder in the viewer bar: «¿Tablet compartida? Toca «Borrar progreso» en el laboratorio antes de empezar.» Every simulator already has that button in its header. Clearing stars automatically on sign-in would need a change in each simulator and stays out of scope.

## Delivery and proof

1. Write failing tests first. Cover the filter by grade and assignment, the hidden entry for grades and assignments without simulators, the navigation entry per role, and the viewer's return. Then implement the manifest, the section, and the viewer in `frontend/src/features/academic-foundation/`, reusing the shell's section rendering.
2. Run `npm --prefix frontend test` and `npm --prefix frontend run build`. Then run one Playwright journey with external Internet blocked: sign in as a fictitious student, open «Laboratorios», open one simulator, complete one mission, and return. Do it in both orientations, by keyboard and with emulated touch.
3. Record real-tablet checks and a teacher's pedagogical review separately. Local evidence is not school acceptance.

Expected size: about 300–400 authored lines, including tests. Exclude grading, submissions, teacher publication of labs (see `eval-lab-fall`), progress sync to the server, a service worker, editing simulators, and new subjects or grades.
