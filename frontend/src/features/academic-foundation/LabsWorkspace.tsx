import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft, FlaskConical } from 'lucide-react';
import type { AcademicClient } from './api.js';
import { coursesPage, type Course } from './courses.js';
import { labCatalog, labsFor, type Lab, type LabGroup } from './labs.js';
import type { DashboardRole } from './role-dashboards.js';

export type LabsState = { phase: 'loading' } | { phase: 'ready'; groups: LabGroup[] } | { phase: 'unavailable' };

/** «Laboratorios» appears whenever the catalog has simulators, and stays when loading fails so it can be retried. */
export function labsMenuVisible(state: LabsState) {
  return state.phase === 'unavailable' || (state.phase === 'ready' && state.groups.length > 0);
}

async function allCourses(academic: AcademicClient) {
  const courses: Course[] = [];
  let after: string | null = null;
  do {
    const page: { items: Course[]; next_after: string | null } = await academic.myCourses(coursesPage, after);
    courses.push(...page.items);
    after = page.next_after;
  } while (after !== null);
  return courses;
}

/**
 * Loads the lab catalog and the user's own courses once per session. The grade and course come from
 * the courses the server already scopes to the student or teacher, never from the URL.
 */
export function useLabs(
  role: DashboardRole | null,
  academic: AcademicClient,
  enabled: boolean,
): { state: LabsState; retry: () => void } {
  const [state, setState] = useState<LabsState>({ phase: 'loading' });
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!enabled || (role !== 'student' && role !== 'teacher')) return;
    let active = true;
    Promise.all([
      fetch('/simuladores/catalog.json', { credentials: 'same-origin', cache: 'no-cache' }).then((response) => {
        if (!response.ok) throw new Error('Lab catalog unavailable');
        return response.json() as Promise<unknown>;
      }),
      allCourses(academic),
    ])
      .then(([catalog, courses]) => {
        if (active) setState({ phase: 'ready', groups: labsFor(labCatalog(catalog), courses) });
      })
      .catch(() => {
        if (active) setState({ phase: 'unavailable' });
      });
    return () => {
      active = false;
    };
  }, [role, academic, enabled, revision]);
  const retry = () => {
    setState({ phase: 'loading' });
    setRevision((value) => value + 1);
  };
  return { state, retry };
}

export function LabCatalogList({
  groups,
  onOpen,
  teacherMode = false,
}: {
  groups: LabGroup[];
  onOpen: (lab: Lab) => void;
  teacherMode?: boolean;
}) {
  const own = groups.filter((group) => group.own);
  const others = groups.filter((group) => !group.own);
  return (
    <div className="space-y-6">
      <header>
        <h2 className="text-2xl font-semibold">Laboratorios</h2>
        <p className="mt-1 text-sm text-text-muted">
          {teacherMode
            ? 'Proyéctalos en clase o compártelos con tus estudiantes: nada se guarda ni se califica.'
            : 'Práctica libre: nada se envía al docente.'}
        </p>
      </header>
      {groups.length === 0 && <p role="status">Todavía no hay laboratorios para tus cursos.</p>}
      {own.length === 0 && others.length > 0 && (
        <p role="status">Tu grado todavía no tiene laboratorios. Puedes explorar los de otros grados.</p>
      )}
      {own.map((group) => (
        <LabGroupSection key={group.course + group.grade} group={group} onOpen={onOpen} />
      ))}
      {others.length > 0 && (
        <section aria-labelledby="labs-other-grades" className="space-y-6 border-t border-border pt-6">
          <h2 id="labs-other-grades" className="text-xl font-semibold">
            Otros grados
          </h2>
          {others.map((group) => (
            <LabGroupSection key={group.course + group.grade} group={group} onOpen={onOpen} />
          ))}
        </section>
      )}
    </div>
  );
}

function LabGroupSection({ group, onOpen }: { group: LabGroup; onOpen: (lab: Lab) => void }) {
  return (
    <section aria-label={`${group.course} · ${group.grade}.º secundaria`}>
      <h3 className="text-lg font-semibold">
        {group.course} · {group.grade}.º secundaria
      </h3>
      {group.topics.map((topic) => (
        <div key={topic.topic} className="mt-3">
          <h4 className="text-sm font-semibold text-text-muted">{topic.topic}</h4>
          <ul className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {topic.labs.map((lab) => (
              <li key={lab.file}>
                <button
                  type="button"
                  onClick={() => onOpen(lab)}
                  className="flex h-full min-h-11 w-full flex-col items-start gap-1 rounded-xl border border-border bg-surface p-4 text-left transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                  <span className="flex items-center gap-2 font-semibold">
                    <FlaskConical aria-hidden="true" className="h-4 w-4 text-primary" />
                    {lab.title}
                  </span>
                  <span className="text-sm">{lab.question}</span>
                  <span className="text-xs text-text-muted">~{lab.minutes} min</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

export function LabViewer({ lab, onBack }: { lab: Lab; onBack: () => void }) {
  const back = useRef<HTMLButtonElement>(null);
  useEffect(() => back.current?.focus(), []);
  return (
    <section aria-label={lab.title} className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <button
          ref={back}
          type="button"
          onClick={onBack}
          className="inline-flex min-h-11 items-center gap-2 rounded-lg px-3 font-semibold text-primary hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <ArrowLeft aria-hidden="true" className="h-4 w-4" />
          Volver a Laboratorios
        </button>
        <span className="font-semibold">{lab.title}</span>
        <span className="text-xs text-text-muted">
          ¿Tablet compartida? Toca «Borrar progreso» en el laboratorio antes de empezar.
        </span>
      </div>
      <iframe
        src={'/simuladores/' + lab.file}
        title={lab.file}
        sandbox="allow-scripts allow-same-origin"
        className="h-[calc(100dvh-12rem)] min-h-[28rem] w-full rounded-xl border border-border bg-white"
      />
    </section>
  );
}

/** «Laboratorios»: the user's labs and, once one is chosen, the simulator inside EVAL. */
export function LabsWorkspace({
  state,
  onRetry,
  teacherMode = false,
}: {
  state: LabsState;
  onRetry: () => void;
  teacherMode?: boolean;
}) {
  const [open, setOpen] = useState<{ lab: Lab; scroll: number } | null>(null);
  const restore = useRef<number | null>(null);
  // Returning restores the list exactly where the user left it.
  useLayoutEffect(() => {
    if (open !== null || restore.current === null) return;
    window.scrollTo(0, restore.current);
    restore.current = null;
  }, [open]);
  if (state.phase === 'loading') return <p role="status">Consultando tus laboratorios…</p>;
  if (state.phase === 'unavailable')
    return (
      <>
        <p role="alert">No se pudieron consultar los laboratorios.</p>
        <button type="button" className="min-h-11 underline" onClick={onRetry}>
          Volver a consultar
        </button>
      </>
    );
  return (
    <>
      <div hidden={open !== null}>
        <LabCatalogList
          groups={state.groups}
          teacherMode={teacherMode}
          onOpen={(lab) => setOpen({ lab, scroll: window.scrollY })}
        />
      </div>
      {open && (
        <LabViewer
          lab={open.lab}
          onBack={() => {
            restore.current = open.scroll;
            setOpen(null);
          }}
        />
      )}
    </>
  );
}
