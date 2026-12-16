import { formatDateRange } from './display-format.js';
import { useActionFeedback } from './ActionFeedback.js';
import { useVicePrincipalTask } from './VicePrincipalWorkspace.js';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AcademicApiError, type createAcademicClient } from './api.js';
import { periodPage } from './directory.js';
import {
  calendarBlocks,
  nationalCalendar2026,
  type CalendarBlock,
  type CalendarClient,
  type CalendarDraft,
  type CalendarRevision,
} from './calendars.js';
import { bimesterLabel } from './weekly-navigation.js';
type Period = ReturnType<typeof periodPage>['items'][number];
const button =
  'inline-flex items-center justify-center gap-1.5 rounded-lg border border-border bg-surface hover:bg-surface-2 text-text px-3.5 py-1.5 text-xs font-semibold shadow-xs transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';
const field =
  'mt-1.5 block w-full rounded-xl border border-border bg-surface text-text p-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent transition-all';
export function CalendarWorkspace({
  academic,
  client,
  onExpired,
}: {
  academic: ReturnType<typeof createAcademicClient>;
  client: CalendarClient;
  onExpired: () => void;
}) {
  const feedback = useActionFeedback();
  const task = useVicePrincipalTask();
  const [editorOpen, setEditorOpen] = useState(false);
  useEffect(() => {
    if (task === 'create') {
      setSelected(null);
      setBlocks([]);
      setSource('');
      setConfirmed(false);
      setEditorOpen(true);
    } else setEditorOpen(false);
  }, [task]);
  const [periods, setPeriods] = useState<Period[]>([]),
    [periodId, setPeriodId] = useState(''),
    [drafts, setDrafts] = useState<CalendarDraft[]>([]),
    [current, setCurrent] = useState<CalendarRevision | null>(null),
    [selected, setSelected] = useState<CalendarDraft | null>(null),
    [blocks, setBlocks] = useState<CalendarBlock[]>([]),
    [source, setSource] = useState(''),
    [confirmed, setConfirmed] = useState(false),
    [busy, setBusy] = useState(false),
    [ready, setReady] = useState(false),
    [message, setMessage] = useState(''),
    [reviewed, setReviewed] = useState(false);
  const generation = useRef(0);
  const period = periods.find((p) => p.id === periodId);
  const closed = period?.state === 'closed';
  const uncertain = client.isUncertain();
  function fail(error: unknown) {
    setReviewed(false);
    if (error instanceof AcademicApiError && error.status === 403) {
      setReady(false);
      setCurrent(null);
      setDrafts([]);
      setSelected(null);
      setBlocks([]);
    }
    if (error instanceof AcademicApiError && (error.status === 401 || error.status === 419)) {
      onExpired();
      return;
    }
    setMessage(
      error instanceof AcademicApiError && error.outcomeUnknown
        ? 'No se confirmó el guardado. Consulta el calendario y los borradores antes de continuar.'
        : error instanceof AcademicApiError && error.status === 403
          ? 'No tienes permiso para administrar el calendario.'
          : error instanceof AcademicApiError && error.status === 503
            ? 'El calendario no está disponible. Comprueba su configuración en el servidor local.'
            : error instanceof AcademicApiError && error.status === 409
              ? 'El calendario cambió o el período ya no permite esta operación. Consulta nuevamente.'
              : 'Configura exactamente cuatro bimestres, sus semanas y fechas; evita superposiciones. No se pudo completar la operación.',
    );
  }
  useEffect(() => {
    const own = ++generation.current;
    void (async () => {
      setBusy(true);
      try {
        const rows: Period[] = [];
        let after: string | null = null;
        do {
          const page: ReturnType<typeof periodPage> = await academic.directory('periods', periodPage, after);
          rows.push(...page.items);
          after = page.next_after;
        } while (after);
        if (own === generation.current) setPeriods(rows);
      } catch (error) {
        if (own === generation.current) fail(error);
      } finally {
        if (own === generation.current) setBusy(false);
      }
    })();
    return () => {
      generation.current++;
    };
  }, [academic]);
  async function consult(id: string) {
    const own = ++generation.current;
    setBusy(true);
    setReady(false);
    setReviewed(false);
    setSelected(null);
    setBlocks([]);
    setDrafts([]);
    setCurrent(null);
    setSource('');
    setConfirmed(false);
    try {
      const result = await client.consult(id);
      if (own !== generation.current) return;
      setCurrent(result.current);
      setDrafts(result.drafts);
      setReady(true);
      setReviewed(true);
      setMessage(
        client.isUncertain()
          ? 'Consulta completada. Revisa si tu operación aparece antes de habilitar nuevos cambios.'
          : 'Calendario y borradores consultados.',
      );
    } catch (error) {
      if (own === generation.current) fail(error);
    } finally {
      if (own === generation.current) setBusy(false);
    }
  }
  function choose(draft: CalendarDraft) {
    setEditorOpen(true);
    setSelected(draft);
    setBlocks(structuredClone(draft.blocks));
    setSource('');
    setConfirmed(false);
    setMessage(
      draft.state === 'published'
        ? 'Este borrador ya fue publicado y se conserva para consulta.'
        : 'Borrador seleccionado.',
    );
  }
  function changeBlock(index: number, update: Partial<CalendarBlock>) {
    setBlocks((old) => old.map((b, i) => (i === index ? { ...b, ...update } : b)));
    setConfirmed(false);
  }
  function normalized(): CalendarBlock[] {
    let number = 1;
    const result = blocks.map((b) => ({ ...b, weeks: b.weeks.map((w) => ({ ...w, number: number++ })) }));
    const validated = calendarBlocks(result);
    if (validated.filter((b) => b.kind === 'teaching').length !== 4) throw new Error('Four bimesters required');
    if (!period || validated.some((b) => b.start_on < period.start_on || b.end_on > period.end_on))
      throw new Error('Outside period');
    return validated;
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!ready || closed || uncertain || busy || selected?.state === 'published') return;
    let valid: CalendarBlock[];
    try {
      valid = normalized();
    } catch (error) {
      fail(error);
      return;
    }
    if (
      !(await feedback.confirm({
        title: '¿Guardar este borrador?',
        message: 'Se guardarán las fechas; todavía no se publicarán.',
      }))
    )
      return;
    setBusy(true);
    try {
      const result = selected ? await client.edit(selected, valid) : await client.create(periodId, valid);
      setSelected(result);
      setBlocks(result.blocks);
      setDrafts((old) =>
        [...old.filter((d) => d.id !== result.id), result].sort((a, b) => (BigInt(a.id) < BigInt(b.id) ? -1 : 1)),
      );
      setConfirmed(false);
      feedback.success('Borrador guardado correctamente.');
      setMessage('Borrador guardado. Todavía no está publicado.');
    } catch (error) {
      fail(error);
    } finally {
      setBusy(false);
    }
  }
  async function publish() {
    if (
      !selected ||
      selected.state !== 'draft' ||
      !ready ||
      closed ||
      selected.period_id !== periodId ||
      !confirmed ||
      !source.trim() ||
      busy ||
      uncertain ||
      JSON.stringify(blocks) !== JSON.stringify(selected.blocks)
    )
      return;
    if (
      !(await feedback.confirm({
        title: '¿Publicar este calendario?',
        message: 'Las fechas guardadas quedarán publicadas para el colegio.',
      }))
    )
      return;
    setBusy(true);
    try {
      await client.publish(selected, source, confirmed);
      feedback.success('Calendario publicado correctamente.');
      await consult(periodId);
      setMessage('Calendario publicado. Las revisiones anteriores se conservan.');
    } catch (error) {
      fail(error);
    } finally {
      setBusy(false);
    }
  }
  const locked = busy || closed || uncertain || selected?.state === 'published' || !ready;
  return (
    <section aria-label="Calendario institucional" aria-busy={busy} className="space-y-6">
      <header className="eval-section-heading border-b border-border/80 pb-5">
        <div>
          <h3 className="font-serif text-2xl sm:text-3xl font-normal text-text tracking-tight mt-1">
            Calendario institucional
          </h3>
          <p className="text-xs sm:text-sm text-text-muted mt-1">Organiza los bimestres y las semanas del colegio.</p>
        </div>
      </header>
      <div className="eval-period-picker bg-surface border border-border rounded-xl p-4 shadow-xs max-w-md">
        <label htmlFor="calendar-period" className="block text-sm font-semibold text-text mb-1">
          Período académico
        </label>
        <select
          id="calendar-period"
          className={field}
          value={periodId}
          disabled={busy}
          onChange={(e) => {
            setPeriodId(e.target.value);
            if (e.target.value) void consult(e.target.value);
            else {
              generation.current++;
              setReady(false);
              setCurrent(null);
              setDrafts([]);
              setSelected(null);
              setBlocks([]);
            }
          }}
        >
          <option value="">Selecciona un período</option>
          {periods.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} · {p.state === 'closed' ? 'Cerrado' : p.state === 'planned' ? 'Planificado' : 'Activo'}
            </option>
          ))}
        </select>
      </div>
      {message && (
        <p
          role="status"
          aria-live="polite"
          className="text-xs text-text bg-surface-2 border border-border p-3 rounded-xl"
        >
          {message}
        </p>
      )}
      {period && (
        <>
          <div className="eval-period-summary bg-surface border border-border rounded-xl p-4 flex items-center justify-between gap-4">
            <div>
              <strong className="text-sm font-bold text-text">{period.name}</strong>
              <p className="text-xs text-text-muted">
                Fechas del período: {formatDateRange(period.start_on, period.end_on)}
              </p>
            </div>
            <span className="eval-period-state px-2.5 py-1 rounded-full text-xs font-semibold bg-primary-soft text-primary border border-primary/20">
              {period.state === 'active' ? 'Activo' : period.state === 'closed' ? 'Cerrado' : 'Planificado'}
            </span>
          </div>
          <button className={button} disabled={busy} onClick={() => void consult(periodId)}>
            Consultar calendario y borradores
          </button>
        </>
      )}
      {uncertain && (
        <div className="my-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-700 dark:text-amber-300 space-y-2">
          <p>Revisa el resultado en los borradores y el calendario publicado. No repitas una creación si ya aparece.</p>
          <button
            className={button}
            disabled={!reviewed || busy || !client.canResumeWrites()}
            onClick={() => {
              try {
                client.resumeWrites();
                setReviewed(false);
                setMessage('Revisión confirmada. Puedes continuar con una nueva acción explícita.');
              } catch (error) {
                fail(error);
              }
            }}
          >
            He revisado el resultado; continuar
          </button>
        </div>
      )}
      {!periodId && !busy && (
        <div className="eval-period-summary bg-surface border border-border rounded-xl p-6 text-center">
          <p className="text-sm font-semibold text-text">Selecciona tu contexto académico</p>
          <p className="text-xs text-text-muted mt-1">
            Consulta semanas publicadas y revisiones conservadas de cada período.
          </p>
        </div>
      )}
      {ready && (
        <>
          {(task === null || task === 'published') && (
            <>
              <h4 className="mt-6 font-semibold">Calendario publicado</h4>
              {current ? (
                <>
                  <p>Referencia: {current.source}</p>
                  <p>
                    {current.blocks.filter((b) => b.kind === 'teaching').length} bimestres ·{' '}
                    {current.blocks.reduce((count, b) => count + b.weeks.length, 0)} semanas lectivas
                  </p>
                  <div className="eval-calendar-grid">
                    {current.blocks.map((block, index) => (
                      <details key={index} open={task === null} className="vp-calendar-bimester">
                        <summary>
                          <span className="eval-eyebrow">
                            {block.kind === 'teaching' ? 'BIMESTRE' : 'GESTIÓN ACADÉMICA'}
                          </span>
                          <h5 className="font-semibold">{bimesterLabel(current.blocks, index)}</h5>
                          <p className="text-sm text-slate-500">{formatDateRange(block.start_on, block.end_on)}</p>
                        </summary>
                        {block.weeks.length > 0 && (
                          <ol className="eval-week-grid">
                            {block.weeks.map((week) => (
                              <li key={week.number}>
                                <strong>Semana {week.number}</strong>
                                <small>{formatDateRange(week.start_on, week.end_on)}</small>
                              </li>
                            ))}
                          </ol>
                        )}
                      </details>
                    ))}
                  </div>
                  <details>
                    <summary className="py-3">Consultar fechas publicadas</summary>
                    {current.blocks.map((b, i) => (
                      <p key={i}>
                        {bimesterLabel(current.blocks, i)} · {b.kind === 'teaching' ? 'Lectivo' : 'Gestión'} ·{' '}
                        {b.start_on && b.end_on ? formatDateRange(b.start_on, b.end_on) : 'Fechas por completar'}
                      </p>
                    ))}
                  </details>
                </>
              ) : (
                <p>No hay un calendario publicado para este período.</p>
              )}
            </>
          )}
          {task !== 'published' && (
            <>
              {' '}
              <h4 className="mt-6 font-semibold">Borradores y publicaciones conservadas</h4>
              {drafts.map((d) => (
                <button key={d.id} className={button + ' m-1'} disabled={busy} onClick={() => choose(d)}>
                  Borrador {drafts.indexOf(d) + 1} · {d.state === 'published' ? 'Publicado' : 'Por revisar'} · versión{' '}
                  {d.version}
                </button>
              ))}
              {!drafts.length && <p>No hay borradores guardados.</p>}
              {!closed && task !== 'create' && (
                <button
                  className={button + ' my-4'}
                  disabled={busy || uncertain}
                  onClick={() => {
                    setEditorOpen(true);
                    setSelected(null);
                    setBlocks([]);
                    setSource('');
                    setConfirmed(false);
                    setMessage('Prepara un nuevo borrador sin cambiar las publicaciones anteriores.');
                  }}
                >
                  Nuevo borrador
                </button>
              )}
              {closed && <p>Período cerrado: solo consulta.</p>}
              {(task === null || editorOpen) && (
                <>
                  <form onSubmit={(event) => void save(event)}>
                    <fieldset disabled={!!locked}>
                      <legend className="font-semibold">
                        {selected?.state === 'published'
                          ? 'Borrador publicado · solo consulta'
                          : 'Preparar cuatro bimestres y sus semanas'}
                      </legend>
                      {!selected && period?.start_on.startsWith('2026') && (
                        <button
                          type="button"
                          className={button + ' my-4'}
                          onClick={() => {
                            setBlocks(nationalCalendar2026());
                            setConfirmed(false);
                            setMessage(
                              'Referencia nacional 2026 cargada. Comprueba sus fechas con el PAT y con los límites de este período antes de guardar.',
                            );
                          }}
                        >
                          Usar referencia nacional 2026
                        </button>
                      )}
                      {blocks.map((b, index) => (
                        <details key={index} open={task === null} className="rounded-xl border p-4 my-4">
                          <summary className="font-semibold">
                            {bimesterLabel(blocks, index)} · {b.kind === 'teaching' ? 'Lectivo' : 'Gestión'}
                          </summary>
                          <div className="grid gap-4 md:grid-cols-3">
                            <label>
                              Tipo de intervalo
                              <select
                                className={field}
                                value={b.kind}
                                onChange={(e) =>
                                  changeBlock(index, { kind: e.target.value as CalendarBlock['kind'], weeks: [] })
                                }
                              >
                                <option value="teaching">Lectivo</option>
                                <option value="management">Gestión</option>
                              </select>
                            </label>
                            <label>
                              Fecha de inicio
                              <input
                                type="date"
                                className={field}
                                value={b.start_on}
                                required
                                onChange={(e) => changeBlock(index, { start_on: e.target.value })}
                              />
                            </label>
                            <label>
                              Fecha de fin
                              <input
                                type="date"
                                className={field}
                                value={b.end_on}
                                required
                                onChange={(e) => changeBlock(index, { end_on: e.target.value })}
                              />
                            </label>
                          </div>
                          {b.weeks.map((w, j) => (
                            <div key={j} className="grid gap-3 md:grid-cols-3 mt-3">
                              <label>
                                Inicio de la semana {j + 1}
                                <input
                                  type="date"
                                  className={field}
                                  required
                                  value={w.start_on}
                                  onChange={(e) =>
                                    changeBlock(index, {
                                      weeks: b.weeks.map((week, k) =>
                                        k === j ? { ...week, start_on: e.target.value } : week,
                                      ),
                                    })
                                  }
                                />
                              </label>
                              <label>
                                Fin de la semana {j + 1}
                                <input
                                  type="date"
                                  className={field}
                                  required
                                  value={w.end_on}
                                  onChange={(e) =>
                                    changeBlock(index, {
                                      weeks: b.weeks.map((week, k) =>
                                        k === j ? { ...week, end_on: e.target.value } : week,
                                      ),
                                    })
                                  }
                                />
                              </label>
                              <button
                                type="button"
                                className={button}
                                onClick={() => changeBlock(index, { weeks: b.weeks.filter((_, k) => k !== j) })}
                              >
                                Quitar semana {j + 1}
                              </button>
                            </div>
                          ))}
                          {b.kind === 'teaching' && (
                            <button
                              type="button"
                              className={button + ' mt-3'}
                              onClick={() =>
                                changeBlock(index, { weeks: [...b.weeks, { number: 0, start_on: '', end_on: '' }] })
                              }
                            >
                              Añadir semana
                            </button>
                          )}
                          <button
                            type="button"
                            className={button + ' m-3'}
                            onClick={() => {
                              setBlocks(blocks.filter((_, i) => i !== index));
                              setConfirmed(false);
                            }}
                          >
                            Quitar intervalo
                          </button>
                        </details>
                      ))}
                      <button
                        type="button"
                        className={button + ' my-3'}
                        onClick={() => {
                          setBlocks([...blocks, { kind: 'teaching', start_on: '', end_on: '', weeks: [] }]);
                          setConfirmed(false);
                        }}
                      >
                        Añadir bimestre o gestión
                      </button>
                      <button className={button + ' m-3'} type="submit" disabled={!blocks.length}>
                        Guardar borrador
                      </button>
                    </fieldset>
                  </form>
                  {selected?.state === 'draft' && !closed && (
                    <div className="rounded-xl border p-4 mt-5">
                      <h4 className="font-semibold">Publicar el borrador guardado</h4>
                      <p>Primero guarda los cambios. La publicación utiliza las fechas del último borrador guardado.</p>
                      <label>
                        Referencia del calendario aprobado
                        <input
                          className={field}
                          value={source}
                          maxLength={255}
                          disabled={busy || uncertain}
                          onChange={(e) => {
                            setSource(e.target.value);
                            setConfirmed(false);
                          }}
                        />
                      </label>
                      <label className="block my-4">
                        <input
                          type="checkbox"
                          checked={confirmed}
                          disabled={busy || uncertain || JSON.stringify(blocks) !== JSON.stringify(selected.blocks)}
                          onChange={(e) => setConfirmed(e.target.checked)}
                        />{' '}
                        Confirmo que el borrador guardado corresponde al calendario aprobado del colegio
                      </label>
                      <button
                        className={button}
                        disabled={
                          busy ||
                          uncertain ||
                          !confirmed ||
                          !source.trim() ||
                          JSON.stringify(blocks) !== JSON.stringify(selected.blocks)
                        }
                        onClick={() => void publish()}
                      >
                        Publicar calendario
                      </button>
                    </div>
                  )}
                </>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}
