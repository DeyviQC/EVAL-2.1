import { ArrowUpRight, BookOpen, ChevronRight, ClipboardCheck, GraduationCap, LayoutGrid, Users } from 'lucide-react';
import type { AccountClient } from '../accounts.js';
import { DashboardSummary } from '../DashboardSummary.js';

const shortcuts = [
  { id: 'users', title: 'Alumnos y docentes', description: 'Buscar cuentas, crear accesos y gestionar carga masiva.', icon: Users, tone: 'blue' },
  { id: 'enrollments', title: 'Matrículas', description: 'Consultar estudiantes por aula, trasladar o registrar ingresos.', icon: GraduationCap, tone: 'violet' },
  { id: 'assignments', title: 'Asignaciones docentes', description: 'Organizar los docentes y cursos asignados a cada aula.', icon: BookOpen, tone: 'cyan' },
  { id: 'supervision', title: 'Supervisión de materiales', description: 'Revisar recursos publicados y enviar observaciones privadas.', icon: ClipboardCheck, tone: 'green' },
];

const organization = [
  { id: 'periods', title: 'Períodos académicos', description: 'Fechas de inicio, fin y estado operativo.' },
  { id: 'catalog', title: 'Grados, secciones y áreas', description: 'Estructura de aulas y catálogo curricular.' },
  { id: 'calendar', title: 'Calendario institucional', description: 'Bimestres, semanas lectivas y bloques.' },
  { id: 'reports', title: 'Reportes académicos', description: 'Resultados por aula y cierre de bimestres.' },
  { id: 'history', title: 'Historial', description: 'Matrículas y asignaciones anteriores.' },
  { id: 'audit', title: 'Auditoría', description: 'Registro de operaciones académicas.' },
  { id: 'student_access', title: 'Tarjetas QR de estudiantes', description: 'Imprimir o anular tarjetas de ingreso.' },
  { id: 'notifications', title: 'Notificaciones', description: 'Avisos recientes de tu cuenta.' },
  { id: 'account', title: 'Mi cuenta', description: 'Datos personales y contraseña.' },
];

function formatSpanishDate(date: Date): string {
  const formatted = new Intl.DateTimeFormat('es-PE', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(date);
  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}

export function VicePrincipalHome({
  name,
  onSelect,
  client,
}: {
  name: string;
  onSelect: (id: string) => void;
  client?: AccountClient | undefined;
}) {
  const hour = new Date().getHours();
  const greeting = hour >= 5 && hour < 12 ? 'Buenos días' : hour >= 12 && hour < 19 ? 'Buenas tardes' : 'Buenas noches';
  const firstName = name.trim().split(/\s+/)[0] || 'Subdirector';
  const today = formatSpanishDate(new Date());

  return (
    <div className="vp-home">
      <header className="vp-home-header">
        <div>
          <p className="vp-home-date">{today}</p>
          <h2 className="vp-home-title">{greeting}, {firstName}</h2>
          <p className="vp-home-subtitle">
            Resumen operativo de la I.E. Nuestra Señora de las Mercedes.
          </p>
        </div>
        <button
          type="button"
          className="bg-primary vp-home-main-action"
          onClick={() => onSelect('users')}
        >
          Gestionar alumnos y docentes
          <ArrowUpRight size={17} aria-hidden="true" />
        </button>
      </header>

      <section className="vp-overview" aria-label="Panorama académico">
        <div className="vp-section-heading">
          <div>
            <h3>Tu panorama académico</h3>
          </div>
          <span className="vp-section-note">Registros actuales</span>
        </div>
        {client && <DashboardSummary client={client} role="vice_principal" onSelect={onSelect} />}
      </section>

      <div className="vp-home-columns">
        <section aria-label="Herramientas de gestión">
          <div className="vp-section-heading">
            <div>
              <h3>Herramientas de gestión</h3>
              <p>Operaciones académicas de uso frecuente.</p>
            </div>
          </div>
          <div className="vp-shortcuts">
            {shortcuts.map(({ id, title, description, icon: Icon, tone }) => (
              <button
                type="button"
                className={'vp-shortcut vp-tone-' + tone}
                key={id}
                onClick={() => onSelect(id)}
              >
                <span className="vp-shortcut-top">
                  <span className="vp-shortcut-icon">
                    <Icon size={21} strokeWidth={1.75} aria-hidden="true" />
                  </span>
                  <ChevronRight size={18} className="vp-shortcut-arrow" aria-hidden="true" />
                </span>
                <strong>{title}</strong>
                <span className="vp-shortcut-description">{description}</span>
              </button>
            ))}
          </div>
        </section>

        <section className="vp-organization" aria-label="Organización institucional">
          <div className="vp-section-heading">
            <div>
              <h3>Organización y consulta</h3>
              <p>Configuración, reportes e historial.</p>
            </div>
            <LayoutGrid size={19} aria-hidden="true" />
          </div>
          <div className="vp-organization-links">
            {organization.map((item) => (
              <button type="button" key={item.id} onClick={() => onSelect(item.id)}>
                <span>
                  <strong>{item.title}</strong>
                  <small>{item.description}</small>
                </span>
                <ChevronRight size={16} aria-hidden="true" />
              </button>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
