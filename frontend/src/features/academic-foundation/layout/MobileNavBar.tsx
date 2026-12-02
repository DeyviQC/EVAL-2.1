import { useEffect, useId, useRef, useState } from 'react';
import {
  Home,
  BookOpen,
  ClipboardList,
  Calendar,
  CalendarDays,
  CalendarRange,
  History,
  Library,
  TrendingUp,
  Users,
  UserCog,
  ShieldAlert,
  Layers,
  MoreHorizontal,
  QrCode,
  X,
  FlaskConical,
} from 'lucide-react';
import type { DashboardRole } from '../role-dashboards.js';

type Props = {
  role?: DashboardRole | undefined;
  selected: string | null;
  onSelect: (id: string | null) => void;
  pendingCount?: number | null | undefined;
  /** Opens the vice-principal "Más" panel on first render; used by tests. */
  initialMoreOpen?: boolean | undefined;
  /** Students and teachers see the labs entry only when their courses have simulators. */
  showLabs?: boolean | undefined;
};

export function MobileNavBar({
  role = 'student',
  selected,
  onSelect,
  pendingCount,
  initialMoreOpen = false,
  showLabs = false,
}: Props) {
  // «Laboratorios» does not fit a 375 px bar: show a short label and keep the full name for screen readers.
  const labs: { id: string; label: string; name: string; icon: typeof FlaskConical; badge?: undefined }[] = showLabs
    ? [{ id: 'labs', label: 'Labs', name: 'Laboratorios', icon: FlaskConical }]
    : [];
  const [moreOpen, setMoreOpen] = useState(initialMoreOpen);
  const morePanelId = useId();
  const morePanel = useRef<HTMLDivElement>(null);
  const moreButton = useRef<HTMLButtonElement>(null);

  // Escape or a tap outside closes the panel; Escape returns focus to its toggle.
  useEffect(() => {
    if (!moreOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setMoreOpen(false);
      moreButton.current?.focus();
    };
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Node;
      if (morePanel.current?.contains(target) || moreButton.current?.contains(target)) return;
      setMoreOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [moreOpen]);

  // 4–5 elementos principales por rol (sin calendario para estudiante ni docente)
  const items =
    role === 'student'
      ? [
          { id: null, label: 'Inicio', icon: Home },
          { id: 'my_enrollments', label: 'Cursos', icon: BookOpen },
          { id: 'activities', label: 'Tareas', icon: ClipboardList, badge: pendingCount },
          { id: 'library', label: 'Biblioteca', icon: Library },
          ...labs,
          { id: 'history', label: 'Mi historial', icon: TrendingUp },
        ]
      : role === 'teacher'
        ? [
            { id: null, label: 'Inicio', icon: Home },
            { id: 'my_assignments', label: 'Cursos', icon: BookOpen },
            { id: 'activities', label: 'Tareas', icon: ClipboardList, badge: pendingCount },
            { id: 'library', label: 'Biblioteca', icon: Library },
            ...labs,
            { id: 'history', label: 'Historial', icon: TrendingUp },
          ]
        : role === 'director_admin'
          ? [
              { id: null, label: 'Inicio', icon: Home },
              { id: 'reports', label: 'Reportes', icon: TrendingUp },
              { id: 'institution', label: 'Colegio', icon: BookOpen },
              { id: 'history', label: 'Historial', icon: Library },
              { id: 'account', label: 'Perfil', icon: Calendar },
            ]
          : [
              { id: null, label: 'Inicio', icon: Home },
              { id: 'users', label: 'Usuarios', icon: UserCog },
              { id: 'enrollments', label: 'Matrículas', icon: Users },
              { id: 'supervision', label: 'Supervisión', icon: ShieldAlert },
            ];

  const vpExtraItems = [
    { id: 'assignments', label: 'Docentes', icon: BookOpen },
    { id: 'reports', label: 'Reportes', icon: TrendingUp },
    { id: 'periods', label: 'Períodos', icon: CalendarRange },
    { id: 'calendar', label: 'Calendario', icon: CalendarDays },
    { id: 'catalog', label: 'Catálogo', icon: Layers },
    { id: 'history', label: 'Historial', icon: History },
    { id: 'student_access', label: 'Tarjetas QR', icon: QrCode },
    { id: 'audit', label: 'Auditoría', icon: ShieldAlert },
  ];
  const vpExtraActive = role === 'vice_principal' && vpExtraItems.some((item) => item.id === selected);

  return (
    <>
      {role === 'vice_principal' && moreOpen && (
        <div
          ref={morePanel}
          id={morePanelId}
          role="region"
          aria-label="Más secciones"
          className="md:hidden fixed inset-x-3 bottom-20 z-40 rounded-2xl bg-navy-950/95 backdrop-blur-xl border border-white/10 p-3 shadow-2xl"
        >
          <div className="flex items-center justify-between px-2 pb-2 mb-2 border-b border-white/10">
            <span className="text-xs font-semibold text-white" aria-hidden="true">
              Más secciones
            </span>
            <button
              type="button"
              onClick={() => setMoreOpen(false)}
              className="p-1 rounded-lg text-slate-400 hover:text-white"
              aria-label="Cerrar menú"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {vpExtraItems.map((item) => {
              const IconComponent = item.icon;
              const isActive = selected === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onSelect(item.id);
                    setMoreOpen(false);
                  }}
                  aria-current={isActive ? 'page' : undefined}
                  className={`flex flex-col items-center justify-center gap-1 min-h-11 py-2.5 px-2 rounded-xl text-[11px] transition-colors ${
                    isActive
                      ? 'bg-white/10 text-accent font-semibold'
                      : 'text-slate-300 hover:text-white hover:bg-white/5'
                  }`}
                >
                  <IconComponent className="w-4 h-4" aria-hidden="true" />
                  <span className="truncate max-w-full">{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
      <nav
        aria-label="Navegación móvil"
        className="md:hidden fixed bottom-2 left-2 right-2 z-40 flex items-center justify-around px-2 py-1.5 rounded-full bg-navy-950/95 backdrop-blur-xl border border-white/10 shadow-2xl safe-area-bottom"
      >
        {items.map((item) => {
          const IconComponent = item.icon;
          const isActive = selected === item.id;
          return (
            <button
              key={item.id ?? 'home'}
              type="button"
              {...('name' in item ? { 'aria-label': item.name } : {})}
              onClick={() => {
                setMoreOpen(false);
                onSelect(item.id);
              }}
              {...(role === 'student'
                ? isActive
                  ? { 'aria-current': 'page' as const }
                  : {}
                : { 'aria-pressed': isActive })}
              className={`relative flex flex-col items-center justify-center min-w-[56px] min-h-[46px] px-2 py-1 rounded-full transition-all ${
                isActive ? 'text-accent font-semibold' : 'text-slate-400 hover:text-white'
              }`}
            >
              <div
                className={`relative ${role === 'student' && isActive ? 'rounded-lg bg-white/10 ring-1 ring-accent/60' : ''}`}
              >
                <IconComponent className="w-5 h-5" />
                {typeof item.badge === 'number' && item.badge > 0 && (
                  <span
                    aria-hidden="true"
                    className="absolute -top-1 -right-2 flex items-center justify-center min-w-[14px] h-3.5 px-0.5 text-[9px] font-bold text-navy-950 bg-accent rounded-full"
                  >
                    {item.badge > 99 ? '99+' : item.badge}
                  </span>
                )}
              </div>
              <span className="text-[10px] mt-0.5 leading-tight">{item.label}</span>
              {role === 'student' && typeof item.badge === 'number' && item.badge > 0 && (
                <span className="sr-only">{item.badge} tareas pendientes</span>
              )}
              {isActive && role !== 'student' && <span className="absolute bottom-1 w-1 h-1 rounded-full bg-accent" />}
            </button>
          );
        })}
        {role === 'vice_principal' && (
          <button
            type="button"
            ref={moreButton}
            onClick={() => setMoreOpen((prev) => !prev)}
            aria-expanded={moreOpen}
            aria-controls={morePanelId}
            className={`relative flex flex-col items-center justify-center min-w-[56px] min-h-[46px] px-2 py-1 rounded-full transition-all ${
              moreOpen || vpExtraActive ? 'text-accent font-semibold' : 'text-slate-400 hover:text-white'
            }`}
          >
            <MoreHorizontal className="w-5 h-5" />
            <span className="text-[10px] mt-0.5 leading-tight">Más</span>
          </button>
        )}
      </nav>
    </>
  );
}
