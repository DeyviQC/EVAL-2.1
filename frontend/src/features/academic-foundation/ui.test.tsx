import { renderToStaticMarkup } from 'react-dom/server';
import { SessionShell, SessionPanel } from './SessionShell.js';
import { AcademicReadView } from './AcademicReadView.js';
import { createSessionClient, createSessionController, sessionSnapshot } from './session.js';
import { AcademicApiError } from './api.js';
import { TaskItem } from './ui/TaskItem.js';
import { CourseCard } from './ui/CourseCard.js';
import { LibraryCourseList } from './LibraryCourseList.js';
import { MobileNavBar } from './layout/MobileNavBar.js';
import { LibraryPanel } from './LibraryPanel.js';
import { createMaterialClient } from './materials.js';
import { StudentCourseCatalog } from './StudentCourseCatalog.js';
import { CommandPalette } from './layout/CommandPalette.js';
type Case = readonly [string, () => void | Promise<void>];
function assert(value: unknown): asserts value {
  if (!value) throw new Error('UI contract assertion failed');
}
function rejects(fn: () => unknown) {
  try {
    fn();
    return false;
  } catch {
    return true;
  }
}
const markup = (kind: 'period' | 'enrollment' | 'assignment' | 'history', value: unknown) =>
  renderToStaticMarkup(<AcademicReadView kind={kind} value={value} />);
const periodRow = { id: '1', name: '  ÁREA  ', start_on: '2026-01-01', end_on: '2026-12-31', state: 'closed' };
const assignmentRow = {
  id: '1',
  teacher_id: '2',
  academic_period_id: '3',
  instructional_entry_id: '6',
  grade_id: '4',
  section_id: '5',
  state: 'planned',
  effective_from: '2026-01-01',
  effective_until: null,
  operational_start_key: null,
  operational_end_key: null,
  replaces_assignment_id: null,
};
const enrollmentRow = {
  id: '1',
  student_id: '2',
  academic_period_id: '3',
  grade_id: '4',
  section_id: '5',
  state: 'transferred',
  effective_from: '2025-01-01',
  effective_until: '2026-10-07',
  operational_start_key: '9007199254740993',
  operational_end_key: '9007199254740994',
};
function harness(wires: readonly { body: unknown; status?: number }[]) {
  const calls: { url: string; init: RequestInit }[] = [];
  const client = createSessionClient((async (url: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    const next = wires[calls.length - 1];
    if (!next) throw new Error('No fixture response');
    return new Response(JSON.stringify(next.body), { status: next.status ?? 200 });
  }) as typeof fetch);
  return { client, calls };
}
const noAction = async () => {};
export const uiCases: readonly Case[] = [
  [
    'confirmed anonymous session has accessible credential controls',
    () => {
      const html = renderToStaticMarkup(
        <SessionPanel
          view={{ phase: 'anonymous', message: 'Ingresa' }}
          onLogin={noAction}
          onLogout={noAction}
          onRefresh={noAction}
        />,
      ).toLowerCase();
      assert(
        html.includes('autocomplete="username"') &&
          html.includes('type="password"') &&
          html.includes('aria-live="polite"'),
      );
    },
  ],
  [
    'validated period preserves visible name and closed state',
    () => {
      const html = markup('period', periodRow);
      assert(html.includes('  ÁREA  ') && html.includes('Cerrado'));
    },
  ],
  [
    'institutional access keeps one primary heading, the available sign-in methods and the privacy notice',
    () => {
      const html = renderToStaticMarkup(
        <SessionPanel
          view={{ phase: 'anonymous', message: 'Ingresa con tu cuenta institucional.' }}
          onLogin={noAction}
          onLogout={noAction}
          onRefresh={noAction}
          onQrLogin={noAction}
          onPinLogin={noAction}
        />,
      );
      assert(/<h1[^>]*>Acceso a EVAL<\/h1>/.test(html));
      assert(html.includes('Tu comunidad escolar, en un solo lugar'));
      assert(html.includes('Mostrar contraseña') && html.includes('aria-controls="eval-password"'));
      assert(html.match(/Ingresa con tu cuenta institucional\./g)?.length === 1);
      assert(html.includes('aria-pressed="true"') && html.includes('Tarjeta QR') && html.includes('DNI y PIN'));
      assert(/<button[^>]*>Privacidad<\/button>/.test(html));
      const passwordOnly = renderToStaticMarkup(
        <SessionPanel
          view={{ phase: 'anonymous', message: '' }}
          onLogin={noAction}
          onLogout={noAction}
          onRefresh={noAction}
        />,
      );
      assert(
        !passwordOnly.includes('Tarjeta QR') &&
          !passwordOnly.includes('DNI y PIN') &&
          passwordOnly.includes('Ingresar'),
      );
    },
  ],
  ['session client is established', () => assert(createSessionClient(fetch))],
  [
    'all read renderers fail closed without partial field leakage',
    () => {
      for (const kind of ['period', 'enrollment', 'assignment', 'history'] as const) {
        const html = markup(kind, { displayName: 'PRIVATE' });
        assert(html.includes('No se pudo validar') && !html.includes('PRIVATE'));
      }
    },
  ],
  [
    'text labels are escaped without inventing name normalization',
    () => {
      const html = markup('period', { ...periodRow, name: '  <script>alert(1)</script> Á  ' });
      assert(!html.includes('<script>') && html.includes('&lt;script&gt;') && html.includes(' Á  '));
    },
  ],
  [
    'planned assignment is clearly nonoperational, with no displayed ID or key',
    () => {
      const html = markup('assignment', assignmentRow);
      assert(
        html.includes('Planificado') &&
          html.includes('no habilita operaciones') &&
          !html.includes('teacher_id') &&
          !html.includes('operational_start_key'),
      );
    },
  ],
  [
    'transferred enrollment remains historical without expiry inference',
    () => {
      const html = markup('enrollment', enrollmentRow);
      assert(html.includes('Trasladado') && html.includes('2025-01-01') && !html.includes('9007199254740993'));
    },
  ],
  [
    'open enrollment end stays explicit',
    () => {
      const html = markup('enrollment', {
        ...enrollmentRow,
        state: 'active',
        effective_until: null,
        operational_end_key: null,
      });
      assert(html.includes('Sin fin registrado'));
    },
  ],
  [
    'private content appears only for confirmed authenticated state',
    () => {
      for (const phase of ['checking', 'anonymous', 'busy', 'expired', 'unavailable', 'authenticated'] as const) {
        const html = renderToStaticMarkup(
          <SessionPanel view={{ phase, message: 'Estado' }} onLogin={noAction} onLogout={noAction} onRefresh={noAction}>
            <p>PRIVATE RECORD</p>
          </SessionPanel>,
        );
        assert(html.includes('PRIVATE RECORD') === (phase === 'authenticated'));
      }
    },
  ],
  [
    'UI contains no role/persona/recipient or academic ID entry controls',
    () => {
      const html = renderToStaticMarkup(<SessionShell />);
      for (const field of ['role', 'actor', 'recipient', 'persona', 'academic_period_id'])
        assert(!html.includes(`name="${field}"`));
    },
  ],
  [
    'session shape rejects fabricated roles and nonboolean authentication',
    () => {
      assert(rejects(() => sessionSnapshot({ authenticated: 'true', csrf_token: 'x' })));
      assert(rejects(() => sessionSnapshot({ authenticated: true, csrf_token: 'x', role: 'director_admin' })));
    },
  ],
  [
    'session bootstrap and login use relative cookie/CSRF transport',
    async () => {
      const { client, calls } = harness([
        { body: { authenticated: false, csrf_token: 'first' } },
        { body: { authenticated: true, csrf_token: 'second' } },
      ]);
      assert(!(await client.refresh()).authenticated);
      assert((await client.login({ login: 'fixture', password: 'fixture-secret' })).authenticated);
      assert(
        calls[0]?.url === '/auth/session' &&
          calls[0].init.credentials === 'same-origin' &&
          calls[0].init.cache === 'no-store',
      );
      assert(
        calls[1]?.url === '/auth/login' &&
          (calls[1].init.headers as Record<string, string>)['X-CSRF-TOKEN'] === 'first',
      );
      assert(calls[1].init.body === JSON.stringify({ login: 'fixture', password: 'fixture-secret' }));
      assert(client.csrfToken() === 'second');
    },
  ],
  [
    'login cannot send authority fields or run before CSRF bootstrap',
    async () => {
      const { client, calls } = harness([]);
      assert(rejects(() => client.login({ login: 'x', password: 'y', ...{ role: 'director_admin' } })));
      try {
        await client.login({ login: 'x', password: 'y' });
        throw new Error('Unexpected login');
      } catch (error) {
        assert(error instanceof AcademicApiError && error.status === 419);
      }
      assert(calls.length === 0);
    },
  ],
  [
    'logout rotates token and confirms anonymous state only after response',
    async () => {
      const { client, calls } = harness([
        { body: { authenticated: true, csrf_token: 'first' } },
        { body: { authenticated: false, csrf_token: 'next' } },
      ]);
      await client.refresh();
      assert(!(await client.logout()).authenticated);
      assert(client.csrfToken() === 'next');
      assert(calls[1]?.url === '/auth/logout' && calls[1].init.body === '{}');
    },
  ],
  [
    'session reports its channel: school by default, external on the teacher host, nothing else',
    () => {
      assert(sessionSnapshot({ authenticated: false, csrf_token: 'x' }).channel === 'school');
      assert(sessionSnapshot({ authenticated: false, csrf_token: 'x', channel: 'school' }).channel === 'school');
      assert(sessionSnapshot({ authenticated: false, csrf_token: 'x', channel: 'external' }).channel === 'external');
      assert(rejects(() => sessionSnapshot({ authenticated: false, csrf_token: 'x', channel: 'internet' })));
    },
  ],
  [
    'the session view carries the channel so sign-in offers only working methods',
    async () => {
      const { client } = harness([{ body: { authenticated: false, csrf_token: 'first', channel: 'external' } }]);
      const controller = createSessionController(client);
      assert(controller.snapshot().channel === 'school');
      await controller.refresh();
      assert(controller.snapshot().phase === 'anonymous');
      assert(controller.snapshot().channel === 'external');
    },
  ],
  [
    'sign-in on the teacher subdomain offers only the password; the school network keeps QR and PIN',
    () => {
      const panel = (channel: 'school' | 'external') =>
        renderToStaticMarkup(
          <SessionPanel
            view={{ phase: 'anonymous', message: 'Ingresa', channel }}
            onLogin={noAction}
            onQrLogin={noAction}
            onPinLogin={noAction}
            onLogout={noAction}
            onRefresh={noAction}
          >
            <p>x</p>
          </SessionPanel>,
        );
      const school = panel('school'),
        external = panel('external');
      assert(school.includes('Tarjeta QR') && school.includes('DNI y PIN') && school.includes('Contraseña'));
      assert(!external.includes('Tarjeta QR') && !external.includes('DNI y PIN') && external.includes('Contraseña'));
    },
  ],
  [
    'credential rejection refreshes CSRF without replaying the login',
    async () => {
      const { client, calls } = harness([
        { body: { authenticated: false, csrf_token: 'first' } },
        { body: { error: 'invalid_credentials' }, status: 401 },
        { body: { authenticated: false, csrf_token: 'recovered' } },
      ]);
      const controller = createSessionController(client);
      await controller.refresh();
      await controller.login({ login: 'fixture', password: 'wrong' });
      assert(controller.snapshot().phase === 'anonymous');
      assert(client.csrfToken() === 'recovered');
      assert(calls.length === 3);
      assert(calls[2]?.url === '/auth/session');
    },
  ],
  [
    'busy session operations do not issue duplicate requests',
    async () => {
      let resolve!: (response: Response) => void;
      let calls = 0;
      const client = createSessionClient((() => {
        calls++;
        return new Promise<Response>((done) => {
          resolve = done;
        });
      }) as typeof fetch);
      const controller = createSessionController(client);
      const pending = controller.refresh();
      assert(controller.snapshot().phase === 'checking');
      await controller.refresh();
      assert(calls === 1);
      resolve(new Response(JSON.stringify({ authenticated: false, csrf_token: 'first' })));
      await pending;
      assert(controller.snapshot().phase === 'anonymous');
    },
  ],
  [
    'late response cannot restore invalidated UI authorization state',
    async () => {
      let resolve!: (response: Response) => void;
      const controller = createSessionController(
        createSessionClient(
          (() =>
            new Promise<Response>((done) => {
              resolve = done;
            })) as typeof fetch,
        ),
      );
      const pending = controller.refresh();
      controller.invalidate();
      resolve(new Response(JSON.stringify({ authenticated: true, csrf_token: 'first' })));
      await pending;
      assert(controller.snapshot().phase === 'expired');
    },
  ],
  [
    'lost login acknowledgement never replays or claims authentication',
    async () => {
      const { client, calls } = harness([{ body: { authenticated: false, csrf_token: 'first' } }]);
      const controller = createSessionController(client);
      await controller.refresh();
      await controller.login({ login: 'fixture', password: 'fixture-secret' });
      assert(controller.snapshot().phase === 'unavailable');
      assert(calls.length === 2);
      assert(client.csrfToken() === null);
    },
  ],
  [
    'unsafe malformed acknowledgement hides all authenticated content',
    async () => {
      const { client } = harness([
        { body: { authenticated: true, csrf_token: 'first' } },
        { body: { authenticated: false, csrf_token: 'next', debug: 'PRIVATE' } },
      ]);
      const controller = createSessionController(client);
      await controller.refresh();
      await controller.logout();
      assert(controller.snapshot().phase === 'unavailable');
    },
  ],
  [
    'renderer historical graph retains original teacher and enrollment labels',
    () => {
      const label = (id: string, displayName: string) => ({ id, displayName });
      const interval = {
        effectiveFrom: '2026-01-01',
        effectiveUntil: null,
        operationalStartKey: '1',
        operationalEndKeyExclusive: null,
      };
      const academicPeriod = label('1', 'Original period'),
        grade = label('2', 'Original grade'),
        section = label('3', 'Original section');
      const value = {
        submission: { id: '1', acceptedAt: '2026-10-07 10:00:00' },
        activityReference: { id: '2' },
        acceptedUnderEnrollment: { id: '3', academicPeriod, grade, section, ...interval },
        originalTeachingAssignment: {
          id: '4',
          academicPeriod,
          grade,
          section,
          teacher: label('5', 'Original teacher'),
          instructionalEntry: { ...label('6', 'Original area'), kind: 'area' },
          ...interval,
        },
      };
      const html = markup('history', value);
      assert(
        html.includes('Original teacher') && html.includes('Original grade') && html.includes('contexto original'),
      );
      assert(!html.includes('operationalStartKey') && !html.includes('grade_id'));
    },
  ],
  [
    'TaskItem renders as a semantic button when clickable',
    () => {
      const html = renderToStaticMarkup(<TaskItem id="1" title="Tarea" dueDate="2026-10-20" onClick={() => {}} />);
      assert(html.includes('<button') && html.includes('type="button"'));
      const inert = renderToStaticMarkup(<TaskItem id="1" title="Tarea" dueDate="2026-10-20" />);
      assert(inert.includes('<div') && !inert.includes('<button'));
    },
  ],
  [
    'CourseCard renders as a semantic button when clickable',
    () => {
      const html = renderToStaticMarkup(<CourseCard title="Matemática" onOpen={() => {}} />);
      assert(html.includes('<button') && html.includes('type="button"'));
      const inert = renderToStaticMarkup(<CourseCard title="Matemática" />);
      assert(inert.includes('<div') && !inert.includes('<button'));
    },
  ],
  [
    'library entry shows a resource-oriented list and retains course scope',
    () => {
      const html = renderToStaticMarkup(
        <LibraryCourseList
          rows={[
            {
              id: '1',
              subject: 'Matemática',
              kind: 'subject',
              grade: 'Primero',
              section: 'A',
              period: '2026',
              period_state: 'active',
              state: 'active',
              teacher: 'Docente',
              can_publish: false,
            },
          ]}
          onOpen={() => {}}
        />,
      );
      assert(
        html.includes('Bibliotecas por curso') &&
          html.includes('Matemática') &&
          html.includes('Primero') &&
          html.includes('Docente') &&
          html.includes('Consultar recursos') &&
          !html.includes('eval-course-card'),
      );
    },
  ],
  [
    'student mobile navigation exposes active page and accessible pending count without altering teacher toggles',
    () => {
      const student = renderToStaticMarkup(
        <MobileNavBar role="student" selected="activities" pendingCount={3} onSelect={() => {}} />,
      );
      assert(
        student.includes('aria-current="page"') &&
          student.includes('3 tareas pendientes') &&
          !student.includes('aria-pressed='),
      );
      const teacher = renderToStaticMarkup(
        <MobileNavBar role="teacher" selected="activities" pendingCount={3} onSelect={() => {}} />,
      );
      assert(teacher.includes('aria-pressed="true"'));
    },
  ],
  [
    'vice-principal More menu reaches history and QR cards and is wired to its toggle',
    () => {
      const html = renderToStaticMarkup(
        <MobileNavBar role="vice_principal" selected="history" onSelect={() => {}} initialMoreOpen />,
      );
      const panel = /id="([^"]+)"[^>]*aria-label="Más secciones"|aria-label="Más secciones"[^>]*id="([^"]+)"/.exec(
        html,
      );
      const panelId = panel?.[1] ?? panel?.[2];
      assert(Boolean(panelId));
      assert(html.includes(`aria-controls="${panelId}"`));
      assert(html.includes('Historial') && html.includes('Tarjetas QR'));
      assert(/aria-current="page"[^>]*>(?:(?!<\/button>).)*Historial/.test(html));
    },
  ],
  [
    'library restores a course query on return without exposing another course',
    () => {
      const html = renderToStaticMarkup(
        <LibraryPanel
          client={createMaterialClient(fetch, () => '')}
          course={{
            id: '1',
            subject: 'Matemática',
            kind: 'subject',
            grade: 'Primero',
            section: 'A',
            period: '2026',
            period_state: 'active',
            state: 'active',
            teacher: 'Docente',
            can_publish: false,
          }}
          onExpired={() => {}}
          initialPosition={{ query: 'fracciones', cursor: null }}
        />,
      );
      assert(html.includes('value="fracciones"') && html.includes('Biblioteca del curso'));
    },
  ],
  [
    'student course catalog prioritizes real upcoming work without repeated metadata or entry buttons',
    () => {
      const html = renderToStaticMarkup(
        <StudentCourseCatalog
          accountId="9"
          name="Ana Pérez"
          courses={[
            {
              id: '1',
              subject: 'Matemática',
              kind: 'subject',
              grade: '2.°',
              section: 'B',
              period: '2026',
              period_state: 'active',
              state: 'active',
              teacher: 'Elena Rojas',
              can_publish: false,
            },
          ]}
          snapshot={{
            overview: { courses: 1, pending: 1, deliveries: 0, graded: 0, unread: 0 },
            average: { grade: null, label: 'En progreso' },
            resume: null,
            upcoming: [
              {
                id: '4',
                assignment_id: '1',
                title: 'Guía 4',
                course: 'Matemática',
                due_on: '2026-10-22',
                category: 'tomorrow',
              },
            ],
            courses: [
              {
                id: '1',
                subject: 'Matemática',
                grade: '2.°',
                section: 'B',
                teacher: 'Elena Rojas',
                progress: 50,
                subject_color: '#3B82F6',
                pending_count: 1,
                next_due: { title: 'Guía 4', due_on: '2026-10-22', category: 'tomorrow' },
                latest_published_at: '2026-10-20',
              },
            ],
            notices: [],
            agenda: { current_week: null, slots: [] },
          }}
          onOpen={() => {}}
          onActivity={() => {}}
        />,
      );
      assert(
        html.includes('Hola, Ana') &&
          html.includes('Próximas entregas') &&
          html.includes('Guía 4') &&
          html.includes('50%') &&
          html.includes('bg-indigo-600') &&
          html.includes('Elena Rojas') &&
          html.includes('Favoritos') &&
          !html.includes('Entrar al curso') &&
          !html.includes('Docente de desarrollo'),
      );
    },
  ],
  [
    'student command palette groups authorized courses and upcoming tasks',
    () => {
      const html = renderToStaticMarkup(
        <CommandPalette
          open
          onOpenChange={() => {}}
          onSelectSection={() => {}}
          onLogout={() => {}}
          isDark={false}
          onToggleTheme={() => {}}
          studentSnapshot={{
            overview: { courses: 1, pending: 1, deliveries: 0, graded: 0, unread: 0 },
            average: { grade: null, label: 'En progreso' },
            resume: null,
            upcoming: [
              { id: '2', assignment_id: '1', title: 'Informe', course: 'Matemática', due_on: null, category: 'later' },
            ],
            courses: [
              {
                id: '1',
                subject: 'Matemática',
                grade: '2.°',
                section: 'B',
                teacher: 'Elena Rojas',
                progress: 0,
                subject_color: '#3B82F6',
              },
            ],
            notices: [],
            agenda: { current_week: null, slots: [] },
          }}
          onCourse={() => {}}
          onActivity={() => {}}
        />,
      );
      assert(
        html.includes('Cursos') &&
          html.includes('Próximas tareas') &&
          html.includes('Informe') &&
          html.includes('Matemática'),
      );
    },
  ],
];
