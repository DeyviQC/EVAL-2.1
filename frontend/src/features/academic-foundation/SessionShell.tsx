const DirectorInstitution = lazy(() =>
  import('./DirectorMonitoring.js').then((m) => ({
    default: m.DirectorInstitution,
  })),
);
const DirectorMonitoring = lazy(() =>
  import('./DirectorMonitoring.js').then((m) => ({
    default: m.DirectorMonitoring,
  })),
);
import { ActionFeedbackProvider } from './ActionFeedback.js';
import { browserHistoryPort, createViewHistory } from './view-history.js';
import {
  roleMenus,
  roleLabels,
  allowedSection,
  sectionFor,
  StudentDashboard,
  TeacherDashboard,
  DirectorDashboard,
  VicePrincipalDashboard,
  type DashboardRole,
} from './role-dashboards.js';
import { InstitutionReadView } from './InstitutionReadView.js';
import {
  lazy,
  Suspense,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { createSessionClient, createSessionController } from './session.js';
import { createNavigationController } from './navigation.js';
import { createAcademicClient } from './api.js';
import { MyCourses } from './MyCourses.js';
import { createMaterialClient } from './materials.js';
import { createAccountClient, type OwnAccount } from './accounts.js';
import {
  bellUnread,
  type StudentDashboard as StudentDashboardData,
} from './student-dashboard.js';
import { createActivityClient } from './activities.js';
import { NotificationWorkspace } from './NotificationWorkspace.js';
import { createNotificationClient } from './notifications.js';
import { createReportClient } from './reports.js';
import { ActivityWorkspace } from './ActivityWorkspace.js';
import { StudentTasksWorkspace } from './StudentTasksWorkspace.js';
import { createCalendarClient } from './calendars.js';
import { createStudentAccessClient } from './student-access.js';
import { createWeeksClient } from './weeks.js';
import { SessionPanel } from './InstitutionalShell.js';
import { LabsWorkspace, labsMenuVisible, useLabs } from './LabsWorkspace.js';
import { NavButton } from './InstitutionalUI.js';
import { emptyClassroom } from './course-classrooms.js';
import { VicePrincipalWorkspace } from './VicePrincipalWorkspace.js';
import { VicePrincipalModuleGuide } from './VicePrincipalModuleGuide.js';

const FoundationWorkspace = lazy(() =>
  import('./FoundationWorkspace.js').then((m) => ({
    default: m.FoundationWorkspace,
  })),
);
const EnrollmentWorkspace = lazy(() =>
  import('./EnrollmentWorkspace.js').then((m) => ({
    default: m.EnrollmentWorkspace,
  })),
);
const AssignmentWorkspace = lazy(() =>
  import('./AssignmentWorkspace.js').then((m) => ({
    default: m.AssignmentWorkspace,
  })),
);
const UsersWorkspace = lazy(() =>
  import('./AccountWorkspace.js').then((m) => ({ default: m.UsersWorkspace })),
);
const OwnAccountWorkspace = lazy(() =>
  import('./AccountWorkspace.js').then((m) => ({
    default: m.OwnAccountWorkspace,
  })),
);
const MandatoryPasswordChangeWorkspace = lazy(() =>
  import('./AccountWorkspace.js').then((m) => ({
    default: m.MandatoryPasswordChangeWorkspace,
  })),
);
const ReportWorkspace = lazy(() =>
  import('./ReportWorkspace.js').then((m) => ({ default: m.ReportWorkspace })),
);
const SupervisionWorkspace = lazy(() =>
  import('./SupervisionWorkspace.js').then((m) => ({
    default: m.SupervisionWorkspace,
  })),
);
const HistoryWorkspace = lazy(() =>
  import('./HistoryWorkspace.js').then((m) => ({
    default: m.HistoryWorkspace,
  })),
);
const CalendarWorkspace = lazy(() =>
  import('./CalendarWorkspace.js').then((m) => ({
    default: m.CalendarWorkspace,
  })),
);
const StudentAccessWorkspace = lazy(() =>
  import('./StudentAccessWorkspace.js').then((m) => ({
    default: m.StudentAccessWorkspace,
  })),
);
const AuditWorkspace = lazy(() =>
  import('./AuditWorkspace.js').then((m) => ({ default: m.AuditWorkspace })),
);
export { SessionPanel } from './InstitutionalShell.js';
export function SessionShell() {
  const session = useMemo(() => createSessionClient(), []);
  const controller = useMemo(() => createSessionController(session), [session]);
  const academic = useMemo(
    () => createAcademicClient(fetch, () => session.csrfToken() ?? ''),
    [session],
  );
  const materials = useMemo(
    () => createMaterialClient(fetch, () => session.csrfToken() ?? ''),
    [session],
  );
  const weeks = useMemo(
    () => createWeeksClient(() => session.csrfToken() ?? ''),
    [session],
  );
  const calendars = useMemo(
    () => createCalendarClient(() => session.csrfToken() ?? ''),
    [session],
  );
  const accounts = useMemo(
    () => createAccountClient(() => session.csrfToken() ?? ''),
    [session],
  );
  const studentAccess = useMemo(
    () => createStudentAccessClient(() => session.csrfToken() ?? ''),
    [session],
  );
  const notices = useMemo(
    () => createNotificationClient(() => session.csrfToken() ?? ''),
    [session],
  );
  const [unread, setUnread] = useState<number | null>(null);
  const [studentSnapshot, setStudentSnapshot] =
      useState<StudentDashboardData | null>(null),
    [studentError, setStudentError] = useState(false),
    [studentRevision, setStudentRevision] = useState(0);
  const reports = useMemo(() => createReportClient(), []);
  const activities = useMemo(
    () => createActivityClient(() => session.csrfToken() ?? ''),
    [session],
  );
  const [own, setOwn] = useState<OwnAccount | null>(null);
  const [role, setRole] = useState<DashboardRole | null>(null),
    [profileError, setProfileError] = useState(false);
  const navigation = useMemo(() => createNavigationController(), []);
  const context = useSyncExternalStore(
    navigation.subscribe,
    navigation.snapshot,
    navigation.snapshot,
  );
  const viewHistory = useRef<ReturnType<typeof createViewHistory> | null>(null);
  const [enrollmentTarget, setEnrollmentTarget] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [openImportPending, setOpenImportPending] = useState(false);
  const [courseClassroom, setCourseClassroom] = useState(emptyClassroom);
  const [courseTarget, setCourseTarget] = useState<string | null>(null);
  const [activityTarget, setActivityTarget] = useState<string | null>(null);
  // «Laboratorios» appears only when the user's own courses have simulators.
  const labs = useLabs(
    role,
    academic,
    own !== null && !own.must_change_password,
  );
  const showLabs = labsMenuVisible(labs.state);
  const view = useSyncExternalStore(
    controller.subscribe,
    controller.snapshot,
    controller.snapshot,
  );
  useEffect(() => {
    void controller.refresh();
    return () => controller.invalidate();
  }, [controller]);
  useEffect(() => {
    setEnrollmentTarget(null);
    setUnread(null);
    setStudentSnapshot(null);
    setStudentError(false);
    setSelected(null);
    setCourseClassroom(emptyClassroom());
    setCourseTarget(null);
    setActivityTarget(null);
    navigation.clear();
    return () => navigation.clear();
  }, [view.phase, navigation]);
  useEffect(() => {
    let active = true;
    setOwn(null);
    setRole(null);
    setProfileError(false);
    if (view.phase === 'authenticated')
      void accounts
        .bootstrap()
        .then(({ account, role: profile, sections }) => {
          if (active) {
            setOwn(account);
            setRole(profile);
            navigation.hydrate(sections);
            try {
              const stored = sessionStorage.getItem(
                'eval-view:' + account.id + ':' + profile,
              );
              if (stored && allowedSection(profile, stored))
                setSelected(stored);
            } catch {}
          }
        })
        .catch(() => {
          if (active) setProfileError(true);
        });
    return () => {
      active = false;
    };
  }, [view.phase, accounts]);
  const safeSelected = role && allowedSection(role, selected) ? selected : null;
  // Staff bells show their unread count from the start, not only after opening «Notificaciones».
  const staffBellReady =
    (role === 'teacher' || role === 'vice_principal') &&
    own !== null &&
    !own.must_change_password;
  const staffBellAccount = staffBellReady ? own.id : null;
  useEffect(() => {
    if (staffBellAccount === null) return;
    let active = true;
    notices
      .feed()
      .then((feed) => {
        if (active) setUnread(feed.unread);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [staffBellAccount, notices]);
  useEffect(() => {
    let active = true;
    if (role === 'student' && own && !own.must_change_password) {
      setStudentSnapshot(null);
      setStudentError(false);
      void accounts
        .studentDashboard()
        .then((data) => {
          if (active) setStudentSnapshot(data);
        })
        .catch(() => {
          if (active) {
            setStudentSnapshot(null);
            setStudentError(true);
          }
        });
    }
    return () => {
      active = false;
    };
  }, [role, own?.id, selected, studentRevision, accounts]);
  useLayoutEffect(() => {
    if (!role || !own || own.must_change_password) return;
    const binding = { account: own.id, role };
    const history = createViewHistory(
      browserHistoryPort(),
      binding,
      safeSelected,
      (next) => {
        setEnrollmentTarget(null);
        setSelected(next);
        setCourseTarget(null);
        setActivityTarget(null);
        setCourseClassroom(emptyClassroom());
        try {
          const key = 'eval-view:' + own.id + ':' + role;
          if (next) sessionStorage.setItem(key, next);
          else sessionStorage.removeItem(key);
        } catch {}
      },
    );
    viewHistory.current = history;
    return () => {
      history.dispose();
      if (viewHistory.current === history) viewHistory.current = null;
    };
  }, [role, own?.id, own?.must_change_password]);
  const [activityFilter, setActivityFilter] = useState<
    'all' | 'pending' | 'submitted'
  >('all');
  const choose = (
    target: string | null,
    subfilter?: 'all' | 'pending' | 'submitted',
    preserveCourseTarget = false,
  ) => {
    if (own?.must_change_password) return;
    setOpenImportPending(false);
    const id = role ? sectionFor(role, target) : target;
    setEnrollmentTarget(null);
    setActivityTarget(null);
    if (!preserveCourseTarget) setCourseTarget(null);
    if (id === 'activities') setActivityFilter(subfilter ?? 'all');
    if (role && own && allowedSection(role, id)) {
      viewHistory.current?.visit(id);
      setSelected(id);
      try {
        const key = 'eval-view:' + own.id + ':' + role;
        if (id) sessionStorage.setItem(key, id);
        else sessionStorage.removeItem(key);
      } catch {}
    }
  };
  const menu = role
    ? roleMenus[role].filter((entry) => entry.id !== 'labs' || showLabs)
    : [];
  const activeLabel = own?.must_change_password
    ? 'Cambio obligatorio de contraseña'
    : (menu.find((entry) => entry.id === safeSelected)?.label ?? 'Inicio');
  function content() {
    if (!role || !own)
      return (
        <>
          <p role="status">
            {profileError
              ? 'No se pudo confirmar tu perfil.'
              : 'Consultando tu perfil…'}
          </p>
          {profileError && (
            <button onClick={() => void controller.refresh()}>
              Volver a consultar
            </button>
          )}
        </>
      );
    if (own.must_change_password)
      return (
        <MandatoryPasswordChangeWorkspace
          client={accounts}
          account={own}
          onExpired={controller.invalidate}
        />
      );
    if (context.phase === 'loading')
      return <p role="status">Consultando tus secciones…</p>;
    if (context.phase === 'unavailable')
      return (
        <>
          <p role="alert">No se pudo confirmar la navegación.</p>
          <button onClick={() => void navigation.refresh()}>
            Volver a consultar
          </button>
        </>
      );
    if (context.phase !== 'ready') return null;
    if (safeSelected === null) {
      const Dashboard = {
        student: StudentDashboard,
        teacher: TeacherDashboard,
        director_admin: DirectorDashboard,
        vice_principal: VicePrincipalDashboard,
      }[role];
      return (
        <Dashboard
          name={own.name}
          onSelect={choose}
          onActivitySelect={(id) => {
            choose('activities', 'all');
            setActivityTarget(id);
          }}
          onCourseSelect={(assignmentId, selection) => {
            setCourseClassroom(selection);
            setCourseTarget(assignmentId);
            choose('my_enrollments', undefined, true);
          }}
          client={accounts}
          academic={academic}
        />
      );
    }
    const teacherMode = role === 'teacher';
    switch (safeSelected) {
      case 'my_assignments':
      case 'my_enrollments':
      case 'weeks':
        return (
          <MyCourses
            key="courses"
            classroom={courseClassroom}
            onClassroomChange={setCourseClassroom}
            initialCourseId={courseTarget}
            client={academic}
            materials={materials}
            weeks={weeks}
            activities={activities}
            teacherMode={teacherMode}
            onExpired={controller.invalidate}
            studentSnapshot={role === 'student' ? studentSnapshot : null}
            studentName={role === 'student' ? own.name : ''}
            studentId={role === 'student' ? own.id : ''}
            studentError={studentError}
            onStudentRetry={() => setStudentRevision((value) => value + 1)}
            onActivity={(id) => {
              choose('activities', 'all');
              setActivityTarget(id);
            }}
          />
        );
      case 'materials':
      case 'library':
        return (
          <MyCourses
            key={safeSelected}
            classroom={courseClassroom}
            onClassroomChange={setCourseClassroom}
            client={academic}
            materials={materials}
            teacherMode={teacherMode}
            materialsOnly={safeSelected === 'materials'}
            libraryOnly={safeSelected === 'library'}
            onExpired={controller.invalidate}
          />
        );
      case 'activities':
        return role === 'student' ? (
          <StudentTasksWorkspace
            accounts={accounts}
            activities={activities}
            initialActivityId={activityTarget}
            initialFilter={activityFilter}
            onExpired={controller.invalidate}
          />
        ) : (
          <ActivityWorkspace
            classroom={courseClassroom}
            onClassroomChange={setCourseClassroom}
            teacherMode={teacherMode}
            client={activities}
            mode="activities"
            initialFilter={activityFilter}
            initialActivityId={activityTarget}
            onExpired={controller.invalidate}
          />
        );
      case 'institution':
        return role === 'director_admin' ? (
          <DirectorInstitution
            academic={academic}
            onExpired={controller.invalidate}
          />
        ) : (
          <InstitutionReadView
            client={academic}
            onExpired={controller.invalidate}
          />
        );
      case 'reports':
        return role === 'director_admin' ? (
          <DirectorMonitoring
            academic={academic}
            reports={reports}
            onExpired={controller.invalidate}
          />
        ) : (
          <ReportWorkspace
            client={reports}
            academic={academic}
            onExpired={controller.invalidate}
          />
        );
      case 'labs':
        return (
          <LabsWorkspace
            state={labs.state}
            onRetry={labs.retry}
            teacherMode={role === 'teacher'}
          />
        );
      case 'history':
        return (
          <HistoryWorkspace
            studentView={role === 'student'}
            client={academic}
            kinds={
              role === 'director_admin' || role === 'vice_principal'
                ? ['enrollments', 'assignments']
                : role === 'student'
                  ? ['enrollments']
                  : ['assignments']
            }
            onExpired={controller.invalidate}
          />
        );
      case 'student_access':
        return (
          <StudentAccessWorkspace
            client={studentAccess}
            onExpired={controller.invalidate}
          />
        );
      case 'audit':
        return (
          <AuditWorkspace client={academic} onExpired={controller.invalidate} />
        );
      case 'periods':
      case 'catalog':
        return (
          <FoundationWorkspace
            key={safeSelected}
            section={safeSelected}
            client={academic}
            onExpired={controller.invalidate}
          />
        );
      case 'enrollments':
        return (
          <EnrollmentWorkspace
            onImportPending={
              role === 'vice_principal'
                ? () => {
                    choose('users');
                    setOpenImportPending(true);
                  }
                : undefined
            }
            onManagePeriods={
              role === 'vice_principal' ? () => choose('periods') : undefined
            }
            client={academic}
            initialStudent={role === 'vice_principal' ? enrollmentTarget : null}
            onExpired={controller.invalidate}
          />
        );
      case 'assignments':
        return (
          <AssignmentWorkspace
            onManagePeriods={
              role === 'vice_principal' ? () => choose('periods') : undefined
            }
            client={academic}
            accounts={role === 'vice_principal' ? accounts : undefined}
            onExpired={controller.invalidate}
          />
        );
      case 'calendar':
        return (
          <CalendarWorkspace
            academic={academic}
            client={calendars}
            onExpired={controller.invalidate}
          />
        );
      case 'users':
        return (
          <UsersWorkspace
            client={accounts}
            academic={academic}
            onExpired={controller.invalidate}
            onEnrollStudent={
              role === 'vice_principal'
                ? (student) => {
                    choose('enrollments');
                    setEnrollmentTarget(student);
                  }
                : undefined
            }
          />
        );
      case 'supervision':
        return (
          <SupervisionWorkspace
            client={materials.observations}
            academic={academic}
            onExpired={controller.invalidate}
          />
        );
      case 'notifications':
        return (
          <NotificationWorkspace
            client={notices}
            onExpired={controller.invalidate}
            onCount={setUnread}
            onSection={() => choose('activities')}
          />
        );
      case 'account':
        return role === 'director_admin' ? (
          <section className="eval-read-profile">
            <h3>Mi perfil</h3>
            <dl>
              <dt>Nombre</dt>
              <dd>{own.name}</dd>
              <dt>Usuario</dt>
              <dd>{own.username}</dd>
              <dt>Perfil</dt>
              <dd>Director · Solo lectura</dd>
            </dl>
          </section>
        ) : (
          <OwnAccountWorkspace
            client={accounts}
            account={own}
            profileLabel={roleLabels[role]}
            onExpired={controller.invalidate}
          />
        );
    }
    return <p>Esta sección no está disponible para tu perfil.</p>;
  }
  return (
    <ActionFeedbackProvider
      enabled={!!role}
      scope={String(own?.id ?? '') + ':' + role + ':' + safeSelected}
    >
      <SessionPanel
        role={role ?? undefined}
        account={own}
        profileLabel={
          role
            ? roleLabels[role] +
              (role === 'director_admin' ? ' · Solo lectura' : '')
            : undefined
        }
        onNotifications={
          role && role !== 'director_admin' && !own?.must_change_password
            ? () => choose('notifications')
            : undefined
        }
        unread={
          role === 'student' ? bellUnread(unread, studentSnapshot) : unread
        }
        pendingTasks={
          role === 'student'
            ? (studentSnapshot?.overview.pending ?? null)
            : null
        }
        studentSnapshot={role === 'student' ? studentSnapshot : null}
        onCourseSearch={(id) => {
          setCourseTarget(id);
          choose('my_enrollments', undefined, true);
        }}
        onActivitySearch={(id) => {
          choose('activities', 'all');
          setActivityTarget(id);
        }}
        activeLabel={activeLabel}
        view={view}
        onLogin={controller.login}
        onQrLogin={controller.qrLogin}
        onPinLogin={controller.pinLogin}
        onLogout={controller.logout}
        onRefresh={controller.refresh}
        selected={own?.must_change_password ? null : safeSelected}
        onSelect={choose}
        showLabs={showLabs}
        navigation={
          role && context.phase === 'ready' && !own?.must_change_password ? (
            <nav className="eval-navigation" aria-label="Secciones académicas">
              <NavButton
                aria-pressed={safeSelected === null}
                onClick={() => choose(null)}
              >
                Inicio
              </NavButton>
              {menu.map((entry) => (
                <NavButton
                  key={entry.id}
                  icon={entry.icon}
                  aria-pressed={safeSelected === entry.id}
                  onClick={() => choose(entry.id)}
                >
                  {entry.label}
                </NavButton>
              ))}
            </nav>
          ) : undefined
        }
      >
        <Suspense
          fallback={
            <div className="p-8 text-center text-xs text-text-muted animate-pulse">
              Cargando sección institucional…
            </div>
          }
        >
          {role === 'vice_principal' &&
            safeSelected !== null &&
            !own?.must_change_password && (
              <VicePrincipalModuleGuide section={safeSelected} />
            )}
          {role === 'vice_principal' &&
          safeSelected !== null &&
          safeSelected !== 'catalog' &&
          !own?.must_change_password ? (
            <VicePrincipalWorkspace
              key={
                safeSelected +
                (enrollmentTarget?.id ?? '') +
                (openImportPending ? 'pending' : '')
              }
              section={safeSelected}
              initialTask={
                safeSelected === 'enrollments' && enrollmentTarget
                  ? 'create'
                  : safeSelected === 'users' && openImportPending
                    ? 'bulk'
                    : null
              }
            >
              {content()}
            </VicePrincipalWorkspace>
          ) : (
            content()
          )}
        </Suspense>
      </SessionPanel>
    </ActionFeedbackProvider>
  );
}
