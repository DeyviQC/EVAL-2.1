import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { useActionFeedback } from './ActionFeedback.js';
import { AccountError } from './accounts.js';
import { QrCodeSvg } from './QrCodeSvg.js';
import type { AccessCard, AccessSection, AccessStudent, StudentAccessClient } from './student-access.js';
import './student-access.css';

const button = 'rounded-lg border border-eval-teal px-4 py-2 disabled:opacity-50';
type Printed = { section: AccessSection; issued_at: string; cards: AccessCard[] };

/** Teachers (their sections) and the vice principal (all sections) print and revoke student QR cards. */
export function StudentAccessWorkspace({ client, onExpired }: { client: StudentAccessClient; onExpired: () => void }) {
  const feedback = useActionFeedback();
  const [sections, setSections] = useState<AccessSection[] | null>(null);
  const [sectionId, setSectionId] = useState('');
  const [students, setStudents] = useState<AccessStudent[] | null>(null);
  const [printed, setPrinted] = useState<Printed | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const alive = useRef(true);

  function fail(error: unknown, fallback: string) {
    if (!alive.current) return;
    if (error instanceof AccountError && [401, 419].includes(error.status ?? 0)) {
      onExpired();
      return;
    }
    if (error instanceof AccountError && error.status === 403) {
      setMessage('No tienes permiso para gestionar las tarjetas de esta sección.');
      return;
    }
    setMessage(
      error instanceof AccountError && error.uncertain
        ? 'No se pudo confirmar la operación. Consulta la sección antes de repetirla.'
        : fallback,
    );
  }

  // Effect events read the latest props and state without restarting the effect that loads the sections.
  const sectionsLoaded = useEffectEvent((items: AccessSection[]) => {
    setSections(items);
    if (items.length === 1) chooseSection(items[0]!.id);
  });
  const sectionsFailed = useEffectEvent((error: unknown) => fail(error, 'No se pudieron consultar tus secciones.'));
  useEffect(() => {
    alive.current = true;
    client
      .sections()
      .then((items) => {
        if (alive.current) sectionsLoaded(items);
      })
      .catch((error) => sectionsFailed(error));
    return () => {
      alive.current = false;
    };
  }, [client]);

  /** A new section starts with no list and no printed cards until its students arrive. */
  function chooseSection(id: string) {
    setSectionId(id);
    setStudents(null);
    setPrinted(null);
    if (id) void load(id);
  }

  async function load(id = sectionId) {
    if (!id) return;
    setBusy(true);
    setMessage('');
    try {
      const view = await client.classroom(id);
      if (alive.current) setStudents(view.students);
    } catch (error) {
      fail(error, 'No se pudo consultar la sección.');
    } finally {
      if (alive.current) setBusy(false);
    }
  }

  async function issue(ids?: string[]) {
    if (!sectionId || busy) return;
    const many = !ids || ids.length > 1;
    const ok = await feedback.confirm({
      title: many ? '¿Generar tarjetas nuevas?' : '¿Generar una tarjeta nueva?',
      message:
        'Las tarjetas anteriores de ' +
        (many ? 'estos estudiantes' : 'este estudiante') +
        ' dejarán de funcionar. Imprime las nuevas antes de salir de esta pantalla: los códigos y PIN solo se muestran ahora.',
    });
    if (!ok) return;
    setBusy(true);
    setMessage('');
    try {
      const result = await client.issue(sectionId, ids);
      if (!alive.current) return;
      setPrinted(result);
      setMessage(result.cards.length + ' tarjeta(s) lista(s) para imprimir.');
      void load();
    } catch (error) {
      fail(error, 'No se pudieron generar las tarjetas.');
    } finally {
      if (alive.current) setBusy(false);
    }
  }

  async function revoke(student: AccessStudent) {
    if (busy) return;
    const ok = await feedback.confirm({
      title: '¿Anular la tarjeta de ' + student.name + '?',
      message: 'Su QR y su PIN dejarán de funcionar de inmediato. Luego puedes imprimirle una nueva.',
    });
    if (!ok) return;
    setBusy(true);
    setMessage('');
    try {
      await client.revoke(student.id);
      if (alive.current) setMessage('Tarjeta anulada.');
      void load();
    } catch (error) {
      fail(error, 'No se pudo anular la tarjeta.');
    } finally {
      if (alive.current) setBusy(false);
    }
  }

  const missing = students?.filter((student) => student.card_issued_at === null).map((student) => student.id) ?? [];
  const current = sections?.find((item) => item.id === sectionId);

  return (
    <section aria-label="Tarjetas de acceso" aria-busy={busy} className="eval-student-access">
      <div className="eval-access-screen">
        <h2 className="text-2xl font-semibold">Tarjetas de acceso de estudiantes</h2>
        <p className="my-3">
          Cada estudiante entra escaneando su tarjeta QR con la tablet, sin recordar contraseñas. Si olvida la tarjeta,
          puede entrar con su DNI y el PIN impreso. Solo funciona dentro de la red del colegio.
        </p>
        <p role="status" className="my-3 font-semibold">
          {message}
        </p>
        <label className="block my-3">
          <span className="block text-sm font-semibold mb-1">Sección</span>
          <select
            value={sectionId}
            disabled={busy || !sections}
            onChange={(event) => chooseSection(event.target.value)}
            className="rounded-lg border border-eval-ink/30 px-3 py-2 bg-transparent"
          >
            <option value="">
              {sections ? (sections.length ? 'Elige una sección' : 'No tienes secciones asignadas') : 'Consultando…'}
            </option>
            {sections?.map((item) => (
              <option key={item.id} value={item.id}>
                {item.grade} · {item.name}
              </option>
            ))}
          </select>
        </label>
        {students && (
          <>
            <div className="my-4 flex flex-wrap gap-3">
              <button className={button} disabled={busy || students.length === 0} onClick={() => void issue()}>
                Imprimir tarjetas de toda la sección
              </button>
              <button className={button} disabled={busy || missing.length === 0} onClick={() => void issue(missing)}>
                Imprimir solo las que faltan ({missing.length})
              </button>
              {printed && (
                <button className={button} onClick={() => window.print()}>
                  Imprimir de nuevo esta hoja
                </button>
              )}
            </div>
            {students.length === 0 ? (
              <p>No hay estudiantes matriculados en esta sección.</p>
            ) : (
              <table className="w-full text-sm my-4">
                <thead>
                  <tr className="text-left">
                    <th className="py-2">Estudiante</th>
                    <th>DNI</th>
                    <th>Tarjeta</th>
                    <th className="sr-only">Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {students.map((student) => (
                    <tr key={student.id} className="border-t border-eval-ink/10">
                      <td className="py-2">{student.name}</td>
                      <td>{student.dni}</td>
                      <td>
                        {student.card_issued_at ? 'Activa desde ' + student.card_issued_at.slice(0, 10) : 'Sin tarjeta'}
                      </td>
                      <td className="text-right whitespace-nowrap">
                        <button className="underline mr-3" disabled={busy} onClick={() => void issue([student.id])}>
                          Nueva tarjeta
                        </button>
                        {student.card_issued_at && (
                          <button className="underline" disabled={busy} onClick={() => void revoke(student)}>
                            Anular
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </>
        )}
      </div>
      {printed && (
        <div className="eval-access-print" aria-label="Hoja de tarjetas para imprimir">
          {printed.cards.map((card) => (
            <article key={card.id} className="eval-access-card">
              <QrCodeSvg value={card.code} size={150} label={'Código QR de ' + card.name} />
              <div className="eval-access-card-text">
                <strong>EVAL · I.E. Nuestra Señora de las Mercedes</strong>
                <span className="eval-access-card-name">{card.name}</span>
                <span>
                  {(current ?? printed.section).grade} · Sección {(current ?? printed.section).name}
                </span>
                <span>DNI: {card.dni}</span>
                <span>
                  PIN de respaldo: <b>{card.pin}</b>
                </span>
                <small>Escanea en la tablet del colegio. No compartas esta tarjeta.</small>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
