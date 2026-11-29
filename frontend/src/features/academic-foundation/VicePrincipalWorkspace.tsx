import {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import {
  ArrowRight,
  CalendarDays,
  FileText,
  FolderOpen,
  GraduationCap,
  History,
  LockKeyhole,
  Search,
  UserPlus,
  Users,
} from 'lucide-react';

type Choice = { id: string; label: string; description: string; icon: typeof Users };

export const vicePrincipalTasks: Record<string, { title: string; choices: Choice[] }> = {
  periods: {
    title: 'Períodos académicos',
    choices: [
      { id: 'list', label: 'Consultar períodos', description: 'Revisar fechas y estados.', icon: CalendarDays },
      { id: 'create', label: 'Nuevo período', description: 'Registrar un año académico.', icon: UserPlus },
    ],
  },
  enrollments: {
    title: 'Matrículas',
    choices: [
      {
        id: 'list',
        label: 'Estudiantes por aula',
        description: 'Consultar, trasladar o cerrar matrículas.',
        icon: GraduationCap,
      },
      { id: 'create', label: 'Nueva matrícula', description: 'Matricular a una estudiante.', icon: UserPlus },
    ],
  },
  assignments: {
    title: 'Asignaciones docentes',
    choices: [
      { id: 'list', label: 'Docentes por aula', description: 'Consultar cursos y cambiar asignaciones.', icon: Users },
      { id: 'create', label: 'Asignar docente', description: 'Planificar un curso en un aula.', icon: UserPlus },
    ],
  },
  users: {
    title: 'Usuarios',
    choices: [
      { id: 'list', label: 'Buscar una cuenta', description: 'Consultar y gestionar accesos.', icon: Search },
      { id: 'create', label: 'Crear una cuenta', description: 'Registrar estudiante o docente.', icon: UserPlus },
      { id: 'bulk', label: 'Carga masiva', description: 'Importar cuentas desde un archivo.', icon: Users },
    ],
  },
  calendar: {
    title: 'Calendario institucional',
    choices: [
      {
        id: 'published',
        label: 'Calendario publicado',
        description: 'Consultar bimestres y semanas.',
        icon: CalendarDays,
      },
      {
        id: 'drafts',
        label: 'Revisar borradores',
        description: 'Abrir, editar o publicar un borrador.',
        icon: FileText,
      },
      { id: 'create', label: 'Nuevo borrador', description: 'Preparar las fechas del colegio.', icon: UserPlus },
    ],
  },
  supervision: {
    title: 'Supervisión de materiales',
    choices: [
      {
        id: 'review',
        label: 'Revisar materiales',
        description: 'Elegir un aula y acompañar al docente.',
        icon: FolderOpen,
      },
    ],
  },
  reports: {
    title: 'Reportes',
    choices: [
      {
        id: 'classroom',
        label: 'Reporte de aula',
        description: 'Consultar resultados y descargar reportes.',
        icon: FileText,
      },
      {
        id: 'bimesters',
        label: 'Cierre de bimestres',
        description: 'Revisar el estado de las calificaciones.',
        icon: LockKeyhole,
      },
    ],
  },
  history: {
    title: 'Historial',
    choices: [
      {
        id: 'enrollments',
        label: 'Matrículas anteriores',
        description: 'Consultar la trayectoria de las estudiantes.',
        icon: GraduationCap,
      },
      {
        id: 'assignments',
        label: 'Asignaciones anteriores',
        description: 'Consultar los cambios de docentes.',
        icon: History,
      },
    ],
  },
  audit: {
    title: 'Bitácora de auditoría',
    choices: [
      {
        id: 'all',
        label: 'Consultar movimientos',
        description: 'Buscar operaciones y ver sus detalles.',
        icon: Search,
      },
    ],
  },
  student_access: {
    title: 'Tarjetas QR de estudiantes',
    choices: [
      {
        id: 'cards',
        label: 'Tarjetas por sección',
        description: 'Imprimir, reimprimir o anular tarjetas de ingreso.',
        icon: GraduationCap,
      },
    ],
  },
  notifications: {
    title: 'Notificaciones',
    choices: [
      { id: 'inbox', label: 'Ver avisos', description: 'Consultar las novedades de tu cuenta.', icon: FileText },
    ],
  },
  account: {
    title: 'Mi cuenta',
    choices: [
      { id: 'profile', label: 'Mis datos', description: 'Consultar tu nombre y usuario.', icon: Users },
      { id: 'security', label: 'Cambiar contraseña', description: 'Actualizar tu acceso personal.', icon: LockKeyhole },
    ],
  },
};

const FlowContext = createContext<string | null>(null);
export const useVicePrincipalTask = () => useContext(FlowContext);

export function VicePrincipalWorkspace({
  section,
  children,
  initialTask = null,
}: {
  section: string;
  children: ReactNode;
  initialTask?: string | null;
}) {
  const [pending, setPending] = useState(false);
  const config = vicePrincipalTasks[section];
  const defaultTask = initialTask ?? config?.choices[0]?.id ?? null;
  const [task, setTask] = useState<string | null>(defaultTask);
  const root = useRef<HTMLElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const tabsId = useId();
  const panelId = tabsId + '-panel';
  const tabId = (id: string) => tabsId + '-tab-' + id;

  function chooseTask(id: string) {
    // A running request keeps its form mounted; the tab stays focusable but does not switch.
    if (pending || root.current?.querySelector('[aria-busy="true"]')) return;
    setTask(id);
  }

  // Manual activation: arrows, Home and End move focus between tabs; Enter or Space opens one.
  function moveBetweenTabs(event: KeyboardEvent<HTMLDivElement>) {
    const tabs = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
    const index = tabs.indexOf(document.activeElement as HTMLButtonElement);
    if (index < 0) return;
    const next =
      event.key === 'ArrowRight' || event.key === 'ArrowDown'
        ? (index + 1) % tabs.length
        : event.key === 'ArrowLeft' || event.key === 'ArrowUp'
          ? (index - 1 + tabs.length) % tabs.length
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? tabs.length - 1
              : -1;
    if (next < 0) return;
    event.preventDefault();
    tabs.forEach((tab, position) => (tab.tabIndex = position === next ? 0 : -1));
    tabs[next]?.focus();
  }

  useEffect(() => {
    const node = root.current;
    if (!node) return;
    const refresh = () => setPending(!!node.querySelector('[aria-busy="true"]'));
    const observer = new MutationObserver(refresh);
    observer.observe(node, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-busy'] });
    refresh();
    return () => observer.disconnect();
  }, [task]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
    title.current?.focus({ preventScroll: true });
  }, [task]);

  if (!config) return <>{children}</>;
  const current = config.choices.find((choice) => choice.id === task) ?? config.choices[0];

  return (
    <section ref={root} className="vp-workflow" aria-label={'Opciones de ' + config.title}>
      <header className="vp-workflow-heading">
        <div>
          <h2 ref={title} tabIndex={-1}>
            {config.title}
          </h2>
          {current && <p>{current.description}</p>}
        </div>
        {config.choices.length > 1 && (
          <div
            className="vp-task-tabs"
            role="tablist"
            aria-label={'Acciones de ' + config.title}
            onKeyDown={moveBetweenTabs}
          >
            {config.choices.map(({ id, label, icon: Icon }) => {
              const selected = task === id;
              return (
                <button
                  key={id}
                  id={tabId(id)}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  aria-controls={panelId}
                  aria-disabled={pending || undefined}
                  tabIndex={selected ? 0 : -1}
                  className="vp-task-tab"
                  onClick={() => chooseTask(id)}
                >
                  <Icon size={16} strokeWidth={1.75} aria-hidden="true" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        )}
      </header>
      {pending && (
        <div className="vp-action-progress" role="status" aria-live="polite">
          Procesando la solicitud. Espera un momento…
        </div>
      )}
      {task && (
        <div
          className="vp-task-content"
          {...(config.choices.length > 1
            ? { id: panelId, role: 'tabpanel', 'aria-labelledby': tabId(task), tabIndex: -1 }
            : {})}
        >
          <FlowContext.Provider value={task}>{children}</FlowContext.Provider>
        </div>
      )}
    </section>
  );
}

type Named = { id: string; name: string; grade_id?: string };

export function ClassroomSteps({
  period,
  grade,
  section,
  periods,
  grades,
  sections,
  onChange,
  disabled = false,
}: {
  period: string;
  grade: string;
  section: string;
  periods: Named[];
  grades: Named[];
  sections: Named[];
  onChange: (period: string, grade: string, section: string) => void;
  disabled?: boolean;
}) {
  const autoSelected = useRef(false);
  useEffect(() => {
    if (!disabled && !period && periods.length === 1 && !autoSelected.current) {
      autoSelected.current = true;
      onChange(periods[0]!.id, '', '');
    }
  }, [disabled, period, periods, onChange]);

  const step = !period ? 'Año académico' : !grade ? 'Grado' : !section ? 'Sección' : null;
  const choices = !period ? periods : !grade ? grades : sections.filter((item) => item.grade_id === grade);

  return (
    <section className="vp-classroom-steps" aria-label="Seleccionar aula">
      {(period || grade || section) && (
        <nav className="vp-scope-path" aria-label="Aula seleccionada">
          {period && (
            <button type="button" disabled={disabled} onClick={() => onChange('', '', '')}>
              {periods.find((item) => item.id === period)?.name ?? 'Año'} · Cambiar
            </button>
          )}
          {grade && (
            <button type="button" disabled={disabled} onClick={() => onChange(period, '', '')}>
              {grades.find((item) => item.id === grade)?.name ?? 'Grado'} · Cambiar
            </button>
          )}
          {section && (
            <button type="button" disabled={disabled} onClick={() => onChange(period, grade, '')}>
              Sección {sections.find((item) => item.id === section)?.name} · Cambiar
            </button>
          )}
        </nav>
      )}
      {step && (
        <>
          <h3>
            Selecciona {step === 'Año académico' ? 'el año académico' : step === 'Grado' ? 'el grado' : 'la sección'}
          </h3>
          <div className="vp-choice-grid">
            {choices.map((item) => (
              <button
                type="button"
                disabled={disabled}
                key={item.id}
                onClick={() =>
                  !period
                    ? onChange(item.id, '', '')
                    : !grade
                      ? onChange(period, item.id, '')
                      : onChange(period, grade, item.id)
                }
              >
                <span>
                  {step === 'Sección' ? 'Sección ' : ''}
                  {item.name}
                </span>
                <ArrowRight size={17} aria-hidden="true" />
              </button>
            ))}
          </div>
          {!choices.length && (
            <p role="status">
              {disabled ? 'Cargando opciones…' : 'No hay opciones cargadas. Actualiza o carga más registros.'}
            </p>
          )}
        </>
      )}
    </section>
  );
}
