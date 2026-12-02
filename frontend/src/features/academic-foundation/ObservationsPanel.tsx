import { useActionFeedback } from './ActionFeedback.js';
import { versionFileUrl } from './material-maintenance.js';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AcademicApiError } from './api.js';
import { RecordedTime } from './RecordedTime.js';
import type { Observation, ObservationClient, SupervisionMaterial } from './material-observations.js';
function message(e: unknown) {
  return e instanceof AcademicApiError && e.outcomeUnknown
    ? 'No se pudo confirmar el cambio privado. Consulta el resultado antes de continuar.'
    : e instanceof AcademicApiError && e.status === 409
      ? 'El material o la observación cambió. Consulta nuevamente.'
      : 'No se pudo consultar o guardar la observación. Revisa el texto y vuelve a consultar.';
}
function ObservationCard({
  value,
  client,
  onExpired,
  supervision = false,
}: {
  value: Observation;
  supervision?: boolean;
  client: ObservationClient;
  onExpired: () => void;
}) {
  const feedback = useActionFeedback();
  const [data, setData] = useState(value),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(''),
    [response, setResponse] = useState('');
  const alive = useRef(true),
    writing = useRef(false);
  const key = 'observation:' + data.id;
  useEffect(() => {
    setData(value);
    return () => {};
  }, [value]);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  function fail(e: unknown) {
    if (!alive.current) return;
    if (e instanceof AcademicApiError && [401, 419].includes(e.status ?? 0)) {
      onExpired();
      return;
    }
    setNotice(message(e));
  }
  async function consult() {
    setBusy(true);
    try {
      const fresh = await client.detail(data.id);
      if (alive.current) {
        setData(fresh);
        setNotice('Observación consultada.');
      }
    } catch (e) {
      fail(e);
    } finally {
      if (alive.current) setBusy(false);
    }
  }
  async function save(action: 'reply' | 'review') {
    if (writing.current || client.isUncertain(key)) return;
    if (action === 'reply' && (!response.trim() || response.length > 5000)) {
      setNotice('Escribe una respuesta de hasta 5.000 caracteres.');
      return;
    }
    writing.current = true;
    if (
      !(await feedback.confirm({
        title: action === 'reply' ? '¿Enviar esta respuesta?' : '¿Marcar como revisada?',
        message: 'Se guardará el cambio en la observación privada.',
      }))
    ) {
      writing.current = false;
      return;
    }
    if (!alive.current) {
      writing.current = false;
      return;
    }
    setBusy(true);
    try {
      await client.change(
        action,
        data.id,
        action === 'reply'
          ? { expected_event_id: data.event_id, expected_revision_id: data.current_revision_id, body: response }
          : { expected_event_id: data.event_id },
      );
      if (alive.current) {
        setResponse('');
        await consult();
        feedback.success('Observación actualizada.');
        setNotice('Cambio privado guardado correctamente.');
      }
    } catch (e) {
      fail(e);
    } finally {
      writing.current = false;
      if (alive.current) setBusy(false);
    }
  }
  function submit(e: FormEvent) {
    e.preventDefault();
    void save('reply');
  }
  const stateLabel = supervision
    ? data.state === 'observada'
      ? 'Pendiente de respuesta'
      : data.state === 'respondida'
        ? 'Respuesta recibida'
        : 'Revisada'
    : data.state === 'observada'
      ? 'Observada'
      : data.state === 'respondida'
        ? 'Respondida'
        : 'Revisada';
  return (
    <article aria-label={'Observación ' + data.id} className="eval-note-card" aria-busy={busy}>
      <div className="eval-note-card-head">
        <h6>{supervision ? 'Para: ' + data.recipient_name : 'De: ' + data.creator_name}</h6>
        <span className="eval-note-badge" data-state={data.state}>
          {stateLabel}
        </span>
      </div>
      <div className="eval-note-block eval-note-own">
        <span className="eval-note-heading">{supervision ? 'Tu observación' : 'Observación de subdirección'}</span>
        <p className="eval-note-meta">
          {data.creator_name} → {data.recipient_name} · <RecordedTime value={data.created_at} />
        </p>
        <p className="whitespace-pre-wrap">{data.body}</p>
      </div>
      <div className="eval-note-block eval-note-material">
        <span className="eval-note-heading">Material observado</span>
        <p>{data.observed_title}</p>
        {data.observed_description && (
          <p className="whitespace-pre-wrap eval-note-muted">{data.observed_description}</p>
        )}
        <p className="eval-note-muted">Revisión observada: {data.observed_revision_id ?? 'Publicación original'}</p>
        <a
          href={versionFileUrl(data.material_id, data.observed_revision_id, supervision) + '&disposition=inline'}
          target="_blank"
          rel="noopener noreferrer"
        >
          Abrir archivo observado
        </a>
      </div>
      {data.reply ? (
        <div className="eval-note-block eval-note-reply">
          <span className="eval-note-heading">{supervision ? 'Respuesta del docente' : 'Tu respuesta'}</span>
          <p className="whitespace-pre-wrap">{data.reply.body}</p>
          <p>
            <RecordedTime value={data.reply.created_at} />
          </p>
          <p>
            Material en la respuesta: {data.reply.title} · Revisión: {data.reply.revision_id ?? 'Publicación original'}
          </p>
          <a
            href={versionFileUrl(data.material_id, data.reply.revision_id, supervision) + '&disposition=inline'}
            target="_blank"
            rel="noopener noreferrer"
          >
            Abrir archivo de la respuesta
          </a>
        </div>
      ) : (
        supervision &&
        data.state === 'observada' && (
          <div className="eval-note-block eval-note-reply">
            <span className="eval-note-heading">Respuesta del docente</span>
            <p>Todavía no responde.</p>
          </div>
        )
      )}
      {data.reviewed_at && (
        <p className="eval-note-muted">
          Revisión del subdirector: <RecordedTime value={data.reviewed_at} />
        </p>
      )}
      <p role="status">{notice}</p>
      {data.can_reply && (
        <form className="eval-note-form" onSubmit={submit} aria-label="Responder observación">
          <fieldset disabled={busy || client.isUncertain(key)}>
            <p className="eval-note-muted">Versión actual consultada: {data.current_title}</p>
            {data.current_description && (
              <p className="whitespace-pre-wrap eval-note-muted">{data.current_description}</p>
            )}
            <label htmlFor={'observation-reply-' + data.id}>Respuesta privada</label>
            <textarea
              id={'observation-reply-' + data.id}
              required
              maxLength={5000}
              rows={3}
              value={response}
              onChange={(e) => setResponse(e.target.value)}
            />
            <div className="eval-note-form-footer">
              <p>Hasta 5.000 caracteres. La respuesta no modifica el material automáticamente.</p>
              <button className="eval-note-send">Enviar respuesta privada</button>
            </div>
          </fieldset>
        </form>
      )}
      <div className="eval-note-actions">
        {data.can_review && (
          <button disabled={busy || client.isUncertain(key)} onClick={() => void save('review')}>
            Marcar como revisada
          </button>
        )}
        <button disabled={busy} onClick={() => void consult()}>
          Consultar esta observación
        </button>
        {client.isUncertain(key) && (
          <button
            disabled={busy || !client.canReview(key)}
            onClick={() => {
              client.review(key);
              setNotice('Resultado privado revisado.');
            }}
          >
            He revisado el resultado privado
          </button>
        )}
      </div>
    </article>
  );
}
export function ObservationsPanel({
  materialId,
  client,
  onExpired,
  supervised,
}: {
  materialId: string;
  client: ObservationClient;
  onExpired: () => void;
  supervised?: SupervisionMaterial;
}) {
  const feedback = useActionFeedback();
  const [open, setOpen] = useState(false),
    [rows, setRows] = useState<Observation[]>([]),
    [after, setAfter] = useState<string | null>(null),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(''),
    [body, setBody] = useState(''),
    [ready, setReady] = useState(false);
  const generation = useRef(0),
    writing = useRef(false);
  const key = 'material:' + materialId;
  useEffect(
    () => () => {
      generation.current++;
    },
    [materialId, client],
  );
  function fail(e: unknown) {
    if (e instanceof AcademicApiError && [401, 419].includes(e.status ?? 0)) {
      onExpired();
      return;
    }
    setNotice(message(e));
  }
  async function load(cursor: string | null = null) {
    const current = ++generation.current;
    setBusy(true);
    setReady(false);
    setNotice('');
    try {
      const page = await client.page(materialId, cursor);
      if (current === generation.current) {
        setRows(page.items);
        setAfter(page.next_after);
        setReady(true);
        setOpen(true);
      }
    } catch (e) {
      if (current === generation.current) {
        setRows([]);
        setAfter(null);
        fail(e);
        setOpen(true);
      }
    } finally {
      if (current === generation.current) setBusy(false);
    }
  }
  async function create(e: FormEvent) {
    e.preventDefault();
    if (!supervised || writing.current || client.isUncertain(key)) return;
    if (!body.trim() || body.length > 5000) return;
    writing.current = true;
    const request = generation.current;
    if (
      !(await feedback.confirm({
        title: '¿Enviar esta observación?',
        message: 'El docente autor podrá leerla y responderla.',
      }))
    ) {
      writing.current = false;
      return;
    }
    if (request !== generation.current) {
      writing.current = false;
      return;
    }
    setBusy(true);
    try {
      const result = await client.change('observe', materialId, { expected_revision_id: supervised.revision_id, body });
      setBody('');
      await load();
      if (!rows.some((r) => r.id === result.id)) {
        const fresh = await client.detail(result.id);
        setRows((old) => (old.some((r) => r.id === fresh.id) ? old : [fresh]));
        setAfter(null);
      }
      feedback.success('Observación enviada al docente.');
      setNotice('Observación privada registrada.');
    } catch (e) {
      fail(e);
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }
  return (
    <section aria-label="Observaciones privadas del material" className="eval-note-panel" aria-busy={busy}>
      <div className="eval-note-toolbar">
        <button disabled={busy} onClick={() => (open ? setOpen(false) : void load())}>
          {supervised
            ? open
              ? 'Ocultar observaciones'
              : 'Observaciones al docente'
            : open
              ? 'Ocultar observaciones privadas'
              : 'Consultar observaciones privadas'}
        </button>
        {open && (
          <div>
            <button disabled={busy} onClick={() => void load()}>
              Actualizar observaciones privadas
            </button>
            {client.isUncertain(key) && (
              <button
                disabled={busy || !client.canReview(key)}
                onClick={() => {
                  client.review(key);
                  setNotice('Resultado privado revisado.');
                }}
              >
                He revisado el registro privado
              </button>
            )}
          </div>
        )}
      </div>
      {open && (
        <>
          <p role="status">{notice}</p>
          {supervised?.can_observe && (
            <form
              className="eval-note-form"
              onSubmit={(event) => void create(event)}
              aria-label="Registrar observación"
            >
              <fieldset disabled={busy || client.isUncertain(key)}>
                <label htmlFor={'observation-body-' + materialId}>Observación privada</label>
                <textarea
                  id={'observation-body-' + materialId}
                  required
                  maxLength={5000}
                  rows={3}
                  placeholder="Escribe qué debe revisar el docente"
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                />
                <div className="eval-note-form-footer">
                  <p>Solo subdirección y el docente autor pueden verla. Máximo 5.000 caracteres.</p>
                  <button className="eval-note-send">Enviar observación</button>
                </div>
              </fieldset>
            </form>
          )}
          {ready && rows.length === 0 && (
            <p className="eval-note-muted">No hay observaciones privadas para esta consulta.</p>
          )}
          {rows.map((r) => (
            <ObservationCard key={r.id} value={r} supervision={!!supervised} client={client} onExpired={onExpired} />
          ))}
          {after && (
            <button disabled={busy} onClick={() => void load(after)}>
              Página siguiente de observaciones
            </button>
          )}
        </>
      )}
    </section>
  );
}
