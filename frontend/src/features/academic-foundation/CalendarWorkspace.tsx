import { formatDateRange } from './display-format.js';
import { useActionFeedback } from './ActionFeedback.js';
import { useVicePrincipalTask } from './VicePrincipalWorkspace.js';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AcademicApiError, type createAcademicClient } from './api.js';
import { periodPage } from './directory.js';
import {
  nationalCalendar2026,
  type CalendarBlock,
  type CalendarClient,
  type CalendarDraft,
  type CalendarRevision,
} from './calendars.js';
import {
  prepareCalendar,
  emptyBimesters,
  orderedCalendarBlocks,
  calendarGaps,
} from './calendar-form.js';
import { CalendarPlanner } from './CalendarPlanner.js';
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
  const [validation, setValidation] = useState('');
  const form = useRef<HTMLFormElement>(null),
    validationNotice = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (validation) validationNotice.current?.focus();
  }, [validation]);
  useEffect(() => {
    if (task === 'create') {
      setSelected(null);
      setBlocks(emptyBimesters());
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
    if (
      error instanceof AcademicApiError &&
      (error.status === 401 || error.status === 419)
    ) {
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
          const page: ReturnType<typeof periodPage> = await academic.directory(
            'periods',
            periodPage,
            after,
          );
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
    setEditorOpen(task === 'create' || task === null);
    setValidation('');
    const own = ++generation.current;
    setBusy(true);
    setReady(false);
    setReviewed(false);
    setSelected(null);
    setBlocks(task === 'create' || task === null ? emptyBimesters() : []);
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
    setValidation('');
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
  function updateBlocks(next: CalendarBlock[]) {
    setBlocks(next);
    setConfirmed(false);
    setValidation('');
  }
  function newDraft(copy = false) {
    setEditorOpen(true);
    setSelected(null);
    setBlocks(
      copy && current
        ? orderedCalendarBlocks(current.blocks)
        : emptyBimesters(),
    );
    setSource('');
    setConfirmed(false);
    setValidation('');
    setMessage(
      copy
        ? 'Nueva versión preparada. El calendario publicado se conserva hasta confirmar la publicación.'
        : 'Completa los cuatro bimestres y genera las semanas.',
    );
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    if (
      !period ||
      !ready ||
      closed ||
      uncertain ||
      busy ||
      selected?.state === 'published'
    )
      return;
    let valid: CalendarBlock[];
    try {
      valid = prepareCalendar(orderedCalendarBlocks(blocks), period);
    } catch (error) {
      form.current?.querySelectorAll('details').forEach((detail) => {
        detail.open = true;
      });
      setValidation(
        error instanceof Error
          ? error.message
          : 'Revisa las fechas del calendario.',
      );
      return;
    }
    setValidation('');
    setBusy(true);
    try {
      const result = selected
        ? await client.edit(selected, valid)
        : await client.create(periodId, valid);
      setSelected(result);
      setBlocks(result.blocks);
      setDrafts((old) =>
        [...old.filter((d) => d.id !== result.id), result].sort((a, b) =>
          BigInt(a.id) < BigInt(b.id) ? -1 : 1,
        ),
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
      dirty
    )
      return;
    if (
      !(await feedback.confirm({
        title: 'Publicar calendario',
        confirmLabel: 'Publicar calendario',
        message: `${period?.name}\n${selected.blocks.filter((block) => block.kind === 'teaching').length} bimestres · ${selected.blocks.reduce((total, block) => total + block.weeks.length, 0)} semanas lectivas.\n${current ? 'Se publicará una nueva versión; las anteriores y sus contenidos se conservan.' : 'Las fechas estarán disponibles para docentes y estudiantes.'}${period && calendarGaps(selected.blocks, period).length ? '\nHay días sin programación. Confirma que corresponden a días sin clases.' : ''}`,
      }))
    )
      return;
    setBusy(true);
    try {
      await client.publish(selected, source, confirmed);
      feedback.success('Calendario publicado correctamente.');
      await consult(periodId);
      setEditorOpen(false);
      setMessage(
        'Calendario publicado. Las revisiones anteriores se conservan.',
      );
    } catch (error) {
      fail(error);
    } finally {
      setBusy(false);
    }
  }
  const priorWeeks = current?.blocks.flatMap((block) => block.weeks) ?? [];
  const nextWeekDates = new Set(
    blocks
      .flatMap((block) => block.weeks)
      .map((week) => week.start_on + ':' + week.end_on),
  );
  const changedWeeks = priorWeeks.filter(
    (week) => !nextWeekDates.has(week.start_on + ':' + week.end_on),
  ).length;
  const dirty =
    !!selected && JSON.stringify(blocks) !== JSON.stringify(selected.blocks);
  const locked =
    busy || closed || uncertain || selected?.state === 'published' || !ready;
  return (
    <section
      aria-label="Calendario institucional"
      aria-busy={busy}
      className="space-y-6"
    >
      <header className="eval-section-heading border-b border-border/80 pb-5">
        <div>
          <h3 className="font-serif text-2xl sm:text-3xl font-normal text-text tracking-tight mt-1">
            Calendario institucional
          </h3>
          <p className="text-xs sm:text-sm text-text-muted mt-1">
            Organiza los bimestres y las semanas del colegio.
          </p>
        </div>
      </header>
      <div className="eval-period-picker bg-surface border border-border rounded-xl p-4 shadow-xs max-w-md">
        <label
          htmlFor="calendar-period"
          className="block text-sm font-semibold text-text mb-1"
        >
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
              {p.name} ·{' '}
              {p.state === 'closed'
                ? 'Cerrado'
                : p.state === 'planned'
                  ? 'Planificado'
                  : 'Activo'}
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
              <strong className="text-sm font-bold text-text">
                {period.name}
              </strong>
              <p className="text-xs text-text-muted">
                Fechas del período:{' '}
                {formatDateRange(period.start_on, period.end_on)}
              </p>
            </div>
            <span className="eval-period-state px-2.5 py-1 rounded-full text-xs font-semibold bg-primary-soft text-primary border border-primary/20">
              {period.state === 'active'
                ? 'Activo'
                : period.state === 'closed'
                  ? 'Cerrado'
                  : 'Planificado'}
            </span>
          </div>
          <button
            className={button}
            disabled={busy}
            onClick={() => void consult(periodId)}
          >
            Consultar calendario y borradores
          </button>
        </>
      )}
      {uncertain && (
        <div className="my-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-700 dark:text-amber-300 space-y-2">
          <p>
            Revisa el resultado en los borradores y el calendario publicado. No
            repitas una creación si ya aparece.
          </p>
          <button
            className={button}
            disabled={!reviewed || busy || !client.canResumeWrites()}
            onClick={() => {
              try {
                client.resumeWrites();
                setReviewed(false);
                setMessage(
                  'Revisión confirmada. Puedes continuar con una nueva acción explícita.',
                );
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
          <p className="text-sm font-semibold text-text">
            Selecciona tu contexto académico
          </p>
          <p className="text-xs text-text-muted mt-1">
            Consulta semanas publicadas y revisiones conservadas de cada
            período.
          </p>
        </div>
      )}
      {ready && (
        <>
          {(task === null || task === 'published' || !editorOpen) && (
            <>
              <h4 className="mt-6 font-semibold">Calendario publicado</h4>
              {current ? (
                <>
                  <p>Referencia: {current.source}</p>
                  <p>
                    {current.blocks.filter((b) => b.kind === 'teaching').length}{' '}
                    bimestres ·{' '}
                    {current.blocks.reduce(
                      (count, b) => count + b.weeks.length,
                      0,
                    )}{' '}
                    semanas lectivas
                  </p>
                  <div className="eval-calendar-grid">
                    {current.blocks.map((block, index) => (
                      <details
                        key={index}
                        open={task === null}
                        className="vp-calendar-bimester"
                      >
                        <summary>
                          <span className="eval-eyebrow">
                            {block.kind === 'teaching'
                              ? 'BIMESTRE'
                              : 'GESTIÓN ACADÉMICA'}
                          </span>
                          <h5 className="font-semibold">
                            {bimesterLabel(current.blocks, index)}
                          </h5>
                          <p className="text-sm text-slate-500">
                            {formatDateRange(block.start_on, block.end_on)}
                          </p>
                        </summary>
                        {block.weeks.length > 0 && (
                          <ol className="eval-week-grid">
                            {block.weeks.map((week) => (
                              <li key={week.number}>
                                <strong>Semana {week.number}</strong>
                                <small>
                                  {formatDateRange(week.start_on, week.end_on)}
                                </small>
                              </li>
                            ))}
                          </ol>
                        )}
                      </details>
                    ))}
                  </div>
                  <details>
                    <summary className="py-3">
                      Consultar fechas publicadas
                    </summary>
                    {current.blocks.map((b, i) => (
                      <p key={i}>
                        {bimesterLabel(current.blocks, i)} ·{' '}
                        {b.kind === 'teaching' ? 'Lectivo' : 'Gestión'} ·{' '}
                        {b.start_on && b.end_on
                          ? formatDateRange(b.start_on, b.end_on)
                          : 'Fechas por completar'}
                      </p>
                    ))}
                  </details>
                  {!closed && (
                    <button
                      type="button"
                      className={button}
                      disabled={busy || uncertain}
                      onClick={() => newDraft(true)}
                    >
                      Preparar nueva versión
                    </button>
                  )}
                </>
              ) : (
                <p>No hay un calendario publicado para este período.</p>
              )}
            </>
          )}
          {(task !== 'published' || editorOpen) && (
            <>
              {' '}
              <h4 className="mt-6 font-semibold">
                Borradores y publicaciones conservadas
              </h4>
              {drafts.map((d) => (
                <button
                  key={d.id}
                  className={button + ' m-1'}
                  disabled={busy}
                  onClick={() => choose(d)}
                >
                  Borrador {drafts.indexOf(d) + 1} ·{' '}
                  {d.state === 'published' ? 'Publicado' : 'Por revisar'} ·
                  versión {d.version}
                </button>
              ))}
              {!drafts.length && <p>No hay borradores guardados.</p>}
              {!closed && task !== 'create' && (
                <button
                  className={button + ' my-4'}
                  disabled={busy || uncertain}
                  onClick={() => newDraft()}
                >
                  Nuevo borrador
                </button>
              )}
              {closed && <p>Período cerrado: solo consulta.</p>}
              {(task === null || editorOpen) && (
                <>
                  <form
                    ref={form}
                    noValidate
                    onSubmit={(event) => void save(event)}
                  >
                    <fieldset disabled={!!locked}>
                      <legend className="font-semibold">
                        {selected?.state === 'published'
                          ? 'Borrador publicado · solo consulta'
                          : 'Programación del año académico'}
                      </legend>
                      {!selected && period?.start_on.startsWith('2026') && (
                        <button
                          type="button"
                          className={button + ' my-4'}
                          onClick={() => {
                            const reference = nationalCalendar2026();
                            setBlocks(reference);
                            setConfirmed(false);
                            setValidation(
                              reference.some(
                                (block) =>
                                  block.start_on < period.start_on ||
                                  block.end_on > period.end_on,
                              )
                                ? `La referencia nacional incluye fechas fuera de tu período (${period.start_on} a ${period.end_on}). Ajusta los intervalos y sus semanas antes de guardar.`
                                : '',
                            );
                            setMessage(
                              'Referencia 2026 cargada para revisar con el calendario aprobado del colegio.',
                            );
                          }}
                        >
                          Usar referencia nacional 2026
                        </button>
                      )}
                      {period && (
                        <CalendarPlanner
                          blocks={blocks}
                          period={period}
                          disabled={!!locked}
                          onChange={updateBlocks}
                        />
                      )}
                      <p className="text-sm text-text-muted">
                        {
                          blocks.filter((block) => block.kind === 'teaching')
                            .length
                        }{' '}
                        de 4 bimestres ·{' '}
                        {blocks.reduce(
                          (total, block) => total + block.weeks.length,
                          0,
                        )}{' '}
                        semanas lectivas
                      </p>
                      {validation && (
                        <p
                          ref={validationNotice}
                          tabIndex={-1}
                          role="alert"
                          className="vp-validation-error"
                        >
                          {validation}
                        </p>
                      )}
                      <div className="vp-calendar-save">
                        <span role="status">
                          {selected
                            ? dirty
                              ? 'Cambios sin guardar'
                              : 'Borrador guardado'
                            : 'Borrador sin guardar'}
                        </span>
                        <button className={button + ' m-3'} type="submit">
                          Guardar borrador
                        </button>
                      </div>
                    </fieldset>
                  </form>
                  {selected?.state === 'draft' && !closed && (
                    <div className="rounded-xl border p-4 mt-5">
                      <h4 className="font-semibold">Revisar y publicar</h4>
                      <p>
                        {
                          selected.blocks.filter(
                            (block) => block.kind === 'teaching',
                          ).length
                        }{' '}
                        bimestres ·{' '}
                        {selected.blocks.reduce(
                          (total, block) => total + block.weeks.length,
                          0,
                        )}{' '}
                        semanas lectivas
                      </p>
                      {current && (
                        <p>
                          Se creará una nueva versión. {changedWeeks} semanas
                          anteriores cambian de fecha o se retiran. Sus
                          contenidos se conservan en la versión anterior.
                        </p>
                      )}
                      <p>
                        {dirty
                          ? 'Hay cambios sin guardar. Pulsa Guardar borrador antes de publicar.'
                          : 'Escribe la referencia de aprobación, marca la casilla y pulsa Publicar calendario.'}
                      </p>
                      <label>
                        Referencia del calendario aprobado
                        <input
                          className={field}
                          value={source}
                          placeholder="Ej.: Calendarización 2026 · Subdirección"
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
                          disabled={busy || uncertain || dirty}
                          onChange={(e) => setConfirmed(e.target.checked)}
                        />{' '}
                        Confirmo las fechas del calendario para su publicación
                      </label>
                      <button
                        className={button}
                        disabled={
                          busy ||
                          uncertain ||
                          !confirmed ||
                          !source.trim() ||
                          dirty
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
