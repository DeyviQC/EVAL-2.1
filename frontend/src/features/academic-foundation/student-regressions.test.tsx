import { renderToStaticMarkup } from 'react-dom/server';
import { allowedSection, sectionFor } from './role-dashboards.js';
import { StudentTaskList, relativeDate } from './StudentTaskList.js';
import { studentTaskFilter } from './StudentTasksWorkspace.js';
import { showsWeekProjection } from './WeeksPanel.js';
import { bellUnread, type StudentDashboard } from './student-dashboard.js';
import { CoursesLoadError } from './MyCourses.js';
import { labsMenuVisible } from './LabsWorkspace.js';
import type { StudentTask } from './student-tasks.js';

type Case = readonly [string, () => void];
function assert(value: unknown, message = 'Student regression assertion failed'): asserts value {
  if (!value) throw new Error(message);
}

const task = (due_on: string | null): StudentTask => ({
  id: '1',
  assignment_id: '10',
  title: 'Informe',
  due_on,
  category: 'later',
  course: { id: '10', subject: 'Comunicación', teacher: 'Docente', color: '#28599B' },
  state: 'open',
  can_submit: true,
  delivery: {
    has_delivery: false,
    is_graded: false,
    delivered_at: null,
    filename: null,
    grade: null,
    feedback: null,
    graded_at: null,
  },
});

const snapshot = (unread: number): StudentDashboard => ({
  overview: { courses: 1, pending: 0, deliveries: 0, graded: 0, unread },
  average: { grade: null, label: 'En progreso' },
  resume: null,
  upcoming: [],
  courses: [],
  notices: [],
  agenda: { current_week: null, slots: [] },
});

const pressed = (html: string, label: string) => new RegExp(`aria-pressed="true"[^>]*>${label}<`).test(html);

export const studentRegressionCases: readonly Case[] = [
  [
    'the calendar shortcut leads every course role to a section it can open',
    () => {
      assert(allowedSection('student', sectionFor('student', 'weeks')), 'student calendar shortcut is a dead end');
      assert(allowedSection('teacher', sectionFor('teacher', 'weeks')), 'teacher calendar shortcut is a dead end');
      assert(sectionFor('student', 'activities') === 'activities');
      assert(sectionFor('student', null) === null);
    },
  ],
  [
    'the task list opens on the filter chosen from the home page',
    () => {
      assert(studentTaskFilter('pending') === 'pending');
      assert(studentTaskFilter('submitted') === 'delivered');
      assert(studentTaskFilter('all') === 'all');
      const html = renderToStaticMarkup(
        <StudentTaskList
          data={{ items: [task(null)], overview: { pending: 1, delivered: 0, graded: 0, overdue: 0 } }}
          loading={false}
          error={false}
          initialFilter="pending"
          onRetry={() => {}}
          onOpen={() => {}}
        />,
      );
      assert(pressed(html, 'Pendientes'), 'Pendientes is not the active filter');
      assert(!pressed(html, 'Todas'), 'Todas is still the active filter');
    },
  ],
  [
    'only teachers can project the week',
    () => {
      assert(!showsWeekProjection({ teacherMode: false, bucket: 'week', hasCalendar: true }));
      assert(showsWeekProjection({ teacherMode: true, bucket: 'week', hasCalendar: true }));
      assert(!showsWeekProjection({ teacherMode: true, bucket: 'pending', hasCalendar: true }));
      assert(!showsWeekProjection({ teacherMode: true, bucket: 'week', hasCalendar: false }));
    },
  ],
  [
    'the bell shows the unread count from the dashboard before the feed is opened',
    () => {
      assert(bellUnread(null, snapshot(5)) === 5, 'unread count missing before visiting notifications');
      assert(bellUnread(0, snapshot(5)) === 0, 'marking all as read must win over the older snapshot');
      assert(bellUnread(3, null) === 3);
      assert(bellUnread(null, null) === null);
    },
  ],
  [
    'due labels use the Lima calendar day, not the UTC one',
    () => {
      // 2026-12-02T01:00Z is still 1 December, 20:00 in Lima.
      const evening = new Date('2026-12-02T01:00:00Z');
      assert(relativeDate(task('2026-12-01'), evening).text === 'Vence hoy', 'due today is shown as overdue');
      assert(relativeDate(task('2026-12-02'), evening).text === 'Vence mañana', 'due tomorrow is shown as today');
      assert(relativeDate(task('2026-11-30'), evening).text.startsWith('Venció'));
      assert(relativeDate(task('2026-12-04'), evening).text.startsWith('Vence en 3 días'), 'day count is off');
    },
  ],
  [
    'a failed course load always offers a retry',
    () => {
      let retried = false;
      const html = renderToStaticMarkup(
        <CoursesLoadError message="No se pudo confirmar el contexto de tus cursos." onRetry={() => (retried = true)} />,
      );
      assert(html.includes('role="alert"'));
      assert(/<button[^>]*>Reintentar<\/button>/.test(html), 'no visible Reintentar button');
      assert(!html.includes('hidden'), 'retry must not be hidden');
      assert(!retried);
    },
  ],
  [
    'the labs entry stays reachable when the catalog fails so the student can retry',
    () => {
      assert(labsMenuVisible({ phase: 'unavailable' }), 'labs entry disappears on failure');
      assert(!labsMenuVisible({ phase: 'loading' }));
      assert(!labsMenuVisible({ phase: 'ready', groups: [] }));
      assert(labsMenuVisible({ phase: 'ready', groups: [{ course: 'Ciencia', grade: 1, own: false, topics: [] }] }));
    },
  ],
];
