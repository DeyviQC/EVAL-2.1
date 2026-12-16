import { formatDate, formatPersonName } from './display-format.js';
import { consultationMatch } from './consultation-search.js';
import { useVicePrincipalTask } from './VicePrincipalWorkspace.js';
import { useEffect, useRef, useState } from 'react';
import { AcademicApiError, type AcademicClient } from './api.js';
import { enrollmentPage, enrollmentRow } from './enrollments.js';
import { assignmentPage, assignmentRow } from './assignments.js';
type Kind = 'enrollments' | 'assignments';
type Row = ReturnType<typeof enrollmentRow> | ReturnType<typeof assignmentRow>;
const labels = { active: 'Activo', planned: 'Planificado', closed: 'Cerrado', transferred: 'Trasladado' };
const kindText: Record<Kind, { name: string; hint: string; search: string; example: string; unit: string }> = {
  assignments: {
    name: 'Cursos y docentes',
    hint: 'Qué docente dicta cada curso y en qué aula',
    search: 'Buscar curso, docente o aula',
    example: 'Ej.: Matemática o apellido del docente',
    unit: 'cursos',
  },
  enrollments: {
    name: 'Estudiantes por aula',
    hint: 'En qué grado y sección estuvo cada estudiante',
    search: 'Buscar estudiante o aula',
    example: 'Ej.: apellido del estudiante o 2.º A',
    unit: 'matrículas',
  },
};
export function HistoryWorkspace({
  client,
  kinds,
  onExpired,
  studentView = false,
}: {
  client: AcademicClient;
  kinds: Kind[];
  onExpired: () => void;
  studentView?: boolean;
}) {
  const task = useVicePrincipalTask();
  const [search, setSearch] = useState(''),
    [stateFilter, setStateFilter] = useState(''),
    [periodFilter, setPeriodFilter] = useState('');
  const [kind, setKind] = useState<Kind>(kinds[0]!),
    [rows, setRows] = useState<Row[]>([]),
    [after, setAfter] = useState<string | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const generation = useRef(0);
  useEffect(() => {
    if (task === 'enrollments' || task === 'assignments') setKind(task);
  }, [task]);
  async function load(cursor: string | null = null) {
    const current = ++generation.current;
    setBusy(true);
    setError('');
    setRows([]);
    setAfter(null);
    try {
      const page =
        kind === 'enrollments'
          ? await client.history(kind, enrollmentPage, cursor)
          : await client.history(kind, assignmentPage, cursor);
      if (current !== generation.current) return;
      setRows(page.items);
      setAfter(page.next_after);
    } catch (e) {
      if (current !== generation.current) return;
      if (e instanceof AcademicApiError && [401, 419].includes(e.status ?? 0)) {
        onExpired();
        return;
      }
      setError('No se pudo consultar el historial. Vuelve a consultar.');
    } finally {
      if (current === generation.current) setBusy(false);
    }
  }
  useEffect(() => {
    void load();
    return () => {
      generation.current++;
    };
  }, [client, kind]);
  const shown = rows.filter(
    (r) =>
      consultationMatch(
        search,
        r.period_name,
        r.grade_name,
        r.section_name,
        studentView ? '' : 'entry_name' in r ? r.entry_name : r.student_name,
        studentView ? '' : 'teacher_name' in r ? r.teacher_name : '',
      ) &&
      (!stateFilter || r.state === stateFilter) &&
      (!periodFilter || r.academic_period_id === periodFilter),
  );
  return (
    <section aria-label={studentView ? 'Mi historial' : 'Historial académico'} aria-busy={busy} className="space-y-6">
      <header className="border-b border-border/80 pb-5">
        <h2 className="font-serif text-2xl sm:text-3xl font-normal text-text tracking-tight">
          {studentView ? 'Mi historial' : 'Historial académico'}
        </h2>
        <p className="text-xs sm:text-sm text-text-muted mt-1">
          {studentView
            ? 'Consulta tus matrículas por período y aula.'
            : 'Elige qué quieres revisar y luego filtra por nombre, período o estado.'}
        </p>
      </header>

      <div className="eval-find-panel">
        {!studentView && task === null && kinds.length > 1 && (
          <div role="radiogroup" aria-label="¿Qué quieres revisar?" className="eval-history-kinds">
            <p className="eval-history-kinds-title" aria-hidden="true">
              ¿Qué quieres revisar?
            </p>
            {kinds.map((k) => (
              <label key={k} className={'eval-history-kind' + (kind === k ? ' is-selected' : '')}>
                <input
                  type="radio"
                  name="history-kind"
                  value={k}
                  checked={kind === k}
                  disabled={busy}
                  onChange={() => setKind(k)}
                />
                <span>
                  <strong>{kindText[k].name}</strong>
                  <small>{kindText[k].hint}</small>
                </span>
              </label>
            ))}
          </div>
        )}
        <label>
          {studentView ? 'Buscar período o aula' : kindText[kind].search}
          <input
            value={search}
            maxLength={100}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={studentView ? 'Ej.: 2026 o 2.º A' : kindText[kind].example}
          />
        </label>
        <label>
          Período
          <select value={periodFilter} onChange={(e) => setPeriodFilter(e.target.value)}>
            <option value="">Todos</option>
            {[...new Map(rows.map((r) => [r.academic_period_id, r.period_name])).entries()].map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Estado
          <select value={stateFilter} onChange={(e) => setStateFilter(e.target.value)}>
            <option value="">Todos</option>
            {Object.entries(labels).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <button
          onClick={() => {
            setSearch('');
            setStateFilter('');
            setPeriodFilter('');
          }}
        >
          Limpiar filtros
        </button>
        <p role="status">
          {studentView
            ? `${shown.length} de ${rows.length} registros de esta página.`
            : `Mostrando ${shown.length} de ${rows.length} ${kindText[kind].unit} de esta página.`}{' '}
          Los filtros se aplican a la página visible.
        </p>
      </div>
      {!busy && !error && rows.length > 0 && shown.length === 0 && (
        <p>No hay coincidencias en esta página. Limpia los filtros o consulta la siguiente página.</p>
      )}
      {busy && (
        <div className="p-4 rounded-xl bg-surface border border-border text-xs text-text-muted flex items-center gap-2">
          <div className="w-4 h-4 border-2 border-primary border-t-transparent rounded-full animate-spin" />
          <p role="status">Consultando historial…</p>
        </div>
      )}
      {error && (
        <div className="p-4 rounded-xl bg-danger/10 border border-danger/20 text-danger text-xs">
          <p role="alert">{error}</p>
          {studentView && (
            <button
              type="button"
              className="mt-2 min-h-11 rounded-lg border border-border bg-surface px-3 text-text focus-visible:outline-2 focus-visible:outline-primary"
              onClick={() => void load()}
            >
              Reintentar
            </button>
          )}
        </div>
      )}
      {!busy && !error && rows.length === 0 && (
        <div className="p-8 text-center bg-surface border border-border rounded-xl">
          <p className="text-xs text-text-muted">No hay registros para esta consulta.</p>
        </div>
      )}

      <div className="eval-history-results space-y-4">
        {shown.map((r) => {
          const stateLabel = labels[r.state] ?? r.state;
          const isStateActive = r.state === 'active';
          return (
            <article
              aria-label={studentView ? r.period_name : 'Registro ' + r.id}
              key={r.id}
              className="rounded-2xl border border-border bg-surface p-5 shadow-xs hover:border-primary/40 transition-all flex flex-col gap-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-bold text-base text-text">
                  {studentView ? r.period_name : 'student_name' in r ? formatPersonName(r.student_name) : r.entry_name}
                </h3>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${isStateActive ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20' : 'bg-surface-2 text-text-muted border-border'}`}
                >
                  Estado: {stateLabel}
                </span>
              </div>
              <p className="text-sm text-text font-semibold">
                {studentView
                  ? `${r.grade_name} · ${r.section_name}`
                  : `${r.grade_name} · ${r.section_name} · ${r.period_name}`}
              </p>
              {'teacher_name' in r && (
                <p className="text-xs text-text-muted">Docente original: {formatPersonName(r.teacher_name)}</p>
              )}
              <p className="hidden">Estado: {labels[r.state]}</p>
              {'period_state' in r && <p className="text-xs text-text-muted">Período: {labels[r.period_state]}</p>}
              <p className="text-xs text-text-muted">
                Desde: {formatDate(r.effective_from) || r.effective_from} · Hasta:{' '}
                {r.effective_until ? formatDate(r.effective_until) || r.effective_until : 'Sin cierre registrado'}
              </p>
              {'replaces_assignment_id' in r && r.replaces_assignment_id && (
                <p className="text-xs text-amber-600 dark:text-amber-400 bg-amber-500/10 border border-amber-500/20 px-3 py-1.5 rounded-lg inline-block">
                  Reemplaza la asignación {r.replaces_assignment_id}. El contexto anterior se conserva.
                </p>
              )}
              {!studentView && <p className="text-[11px] text-text-muted font-mono pt-1">Registro {r.id}</p>}
            </article>
          );
        })}
      </div>
      {after && (
        <button
          className="my-4 inline-flex items-center justify-center rounded-full border border-border bg-surface hover:bg-surface-2 text-text px-5 py-2.5 text-xs font-semibold shadow-xs transition-colors cursor-pointer"
          disabled={busy}
          onClick={() => void load(after)}
        >
          Página siguiente del historial
        </button>
      )}
    </section>
  );
}
