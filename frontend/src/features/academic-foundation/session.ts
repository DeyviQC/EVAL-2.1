import { exact, text } from './contracts.js';
import { AcademicApiError } from './api.js';
/** school: the school network; external: the teacher subdomain, where only password sign-in works. */
export type SessionChannel = 'school' | 'external';
export type SessionSnapshot = { authenticated: boolean; csrf_token: string; channel: SessionChannel };
export function sessionSnapshot(value: unknown): SessionSnapshot {
  const row = exact(value, ['authenticated', 'csrf_token'], ['channel']);
  if (typeof row.authenticated !== 'boolean') throw new AcademicApiError('invalid_response', 200);
  // Older servers and the QR/PIN answers (school network only) send no channel.
  const channel = row.channel ?? 'school';
  if (channel !== 'school' && channel !== 'external') throw new AcademicApiError('invalid_response', 200);
  return { authenticated: row.authenticated, csrf_token: text(row.csrf_token), channel };
}
/** Seconds from a delta-seconds Retry-After header; anything else (dates, garbage, zero) is unknown. */
function retryAfter(header: string | null): number | null {
  if (header === null || !/^[0-9]{1,6}$/.test(header.trim())) return null;
  const seconds = Number(header.trim());
  return seconds > 0 ? seconds : null;
}
function waitMessage(seconds: number | null): string {
  if (seconds === null) return 'Demasiados intentos. Espera antes de volver a ingresar.';
  const amount =
    seconds < 120 ? `${seconds} ${seconds === 1 ? 'segundo' : 'segundos'}` : `${Math.ceil(seconds / 60)} minutos`;
  return `Demasiados intentos. Espera ${amount} antes de volver a ingresar.`;
}
/** Opaque cookie is browser-managed; token exists only in this client's memory. */
export function createSessionClient(transport: typeof fetch = fetch, timeoutMs = 10000) {
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 60000) throw Error('Invalid session timeout');
  let csrf: string | null = null;
  async function request(
    path: 'session' | 'login' | 'logout' | 'qr-login' | 'pin-login',
    input?: Record<string, string>,
  ): Promise<SessionSnapshot> {
    const abort = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        abort.abort();
        reject(new Error('Session request timed out'));
      }, timeoutMs);
    });
    try {
      const unsafe = path !== 'session';
      const headers: Record<string, string> = { Accept: 'application/json' };
      if (unsafe) {
        if (csrf === null) throw new AcademicApiError('session_not_initialized', 419);
        headers['X-CSRF-TOKEN'] = csrf;
        headers['Content-Type'] = 'application/json';
      }
      let response: Response;
      try {
        response = await Promise.race([
          transport('/auth/' + path, {
            method: unsafe ? 'POST' : 'GET',
            credentials: 'same-origin',
            cache: 'no-store',
            redirect: 'error',
            signal: abort.signal,
            headers,
            ...(unsafe ? { body: JSON.stringify(input ?? {}) } : {}),
          }),
          deadline,
        ]);
      } catch {
        csrf = null;
        throw new AcademicApiError('transport_unavailable', null, null, unsafe);
      }
      let wire: unknown;
      try {
        wire = await Promise.race([response.json(), deadline]);
      } catch {
        csrf = null;
        throw new AcademicApiError('invalid_response', response.status, null, unsafe);
      }
      if (!response.ok) {
        csrf = null;
        try {
          const error = exact(wire, ['error'], response.status === 503 ? ['correlation_id', 'automatic_retry'] : []);
          const category = text(error.error);
          if (!/^[a-z_]+$/.test(category)) throw new Error();
          const correlation =
            error.correlation_id === undefined || error.correlation_id === null ? null : text(error.correlation_id);
          if (response.status === 503 && error.automatic_retry !== false) throw new Error();
          if (correlation !== null && !/^[a-zA-Z0-9_-]{1,128}$/.test(correlation)) throw new Error();
          const wait = response.status === 429 ? retryAfter(response.headers.get('Retry-After')) : null;
          throw new AcademicApiError(category, response.status, correlation, unsafe && response.status >= 500, wait);
        } catch (error) {
          if (error instanceof AcademicApiError) throw error;
          throw new AcademicApiError('invalid_response', response.status, null, unsafe);
        }
      }
      try {
        const snapshot = sessionSnapshot(wire);
        csrf = snapshot.csrf_token;
        return snapshot;
      } catch {
        csrf = null;
        throw new AcademicApiError('invalid_response', response.status, null, unsafe);
      }
    } finally {
      clearTimeout(timer!);
    }
  }
  return {
    refresh: () => request('session'),
    login: (input: { login: string; password: string }) => {
      const row = exact(input, ['login', 'password']);
      return request('login', { login: text(row.login), password: text(row.password) });
    },
    logout: () => request('logout'),
    /** Student card: the raw text read from the QR. Works only on the school network. */
    qrLogin: (code: string) => request('qr-login', { code: text(code) }),
    /** Student fallback when the card is forgotten: DNI + 4-digit PIN printed on the card. */
    pinLogin: (input: { dni: string; pin: string }) => {
      const row = exact(input, ['dni', 'pin']);
      return request('pin-login', { dni: text(row.dni).trim(), pin: text(row.pin).trim() });
    },
    csrfToken: () => csrf,
  };
}
export type SessionClient = ReturnType<typeof createSessionClient>;
export type SessionView = {
  phase: 'checking' | 'anonymous' | 'authenticated' | 'busy' | 'expired' | 'unavailable';
  message: string;
  channel?: SessionChannel;
};
const checking: SessionView = { phase: 'checking', message: 'Verificando sesión…' };
export function createSessionController(client: SessionClient) {
  let channel: SessionChannel = 'school';
  let view: SessionView = { ...checking, channel };
  let generation = 0;
  let busy = false;
  const listeners = new Set<() => void>();
  const publish = (next: SessionView) => {
    view = { ...next, channel };
    for (const listener of listeners) listener();
  };
  const seen = (snapshot: SessionSnapshot) => {
    channel = snapshot.channel;
    return snapshot;
  };
  async function run(
    action: () => Promise<SessionSnapshot>,
    kind: 'refresh' | 'login' | 'logout',
    rejected = 'Revisa tu usuario y contraseña.',
  ) {
    if (busy) return;
    busy = true;
    const current = ++generation;
    publish(kind === 'login' ? { phase: 'busy', message: 'Iniciando sesión…' } : checking);
    try {
      const snapshot = seen(await action());
      if (current !== generation) return;
      publish(
        snapshot.authenticated
          ? { phase: 'authenticated', message: 'Sesión iniciada.' }
          : { phase: 'anonymous', message: 'Ingresa con tu cuenta institucional.' },
      );
    } catch (error) {
      if (current !== generation) return;
      if (error instanceof AcademicApiError && (error.category === 'invalid_credentials' || error.status === 419)) {
        // Refresh CSRF/session facts after a confirmed rejection; never replay a POST.
        try {
          const restored = seen(await client.refresh());
          if (current !== generation) return;
          publish(
            restored.authenticated
              ? { phase: 'authenticated', message: 'Sesión restaurada.' }
              : {
                  phase: 'anonymous',
                  message:
                    error.category === 'invalid_credentials'
                      ? rejected
                      : 'Sesión verificada. Puedes volver a ingresar.',
                },
          );
        } catch {
          if (current === generation)
            publish({ phase: 'unavailable', message: 'No se pudo verificar la conexión. Intenta reconectar.' });
        }
      } else if (
        error instanceof AcademicApiError &&
        (error.category === 'school_network_required' || error.category === 'student_card_required')
      ) {
        try {
          await client.refresh();
        } catch {}
        if (current === generation)
          publish({
            phase: 'anonymous',
            message:
              error.category === 'student_card_required'
                ? 'Ya tienes tarjeta de acceso: ingresa con tu tarjeta QR o con tu DNI y PIN.'
                : 'El ingreso con tarjeta QR o PIN solo funciona conectado a la red del colegio.',
          });
      } else if (error instanceof AcademicApiError && error.status === 401)
        publish({ phase: 'expired', message: 'Tu sesión debe verificarse nuevamente.' });
      else if (error instanceof AcademicApiError && error.status === 429)
        publish({ phase: 'unavailable', message: waitMessage(error.retryAfterSeconds) });
      else
        publish({
          phase: 'unavailable',
          message:
            'No se pudo confirmar la sesión. Verifica la conexión y consulta de nuevo antes de repetir una acción.',
        });
    } finally {
      if (current === generation) busy = false;
    }
  }
  return {
    snapshot: () => view,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    refresh: () => run(client.refresh, 'refresh'),
    login: (input: { login: string; password: string }) => run(() => client.login(input), 'login'),
    qrLogin: (code: string) =>
      run(
        () => client.qrLogin(code),
        'login',
        'No reconocimos esa tarjeta. Pide a Subdirección que la revise o ingresa con tu DNI y PIN.',
      ),
    pinLogin: (input: { dni: string; pin: string }) =>
      run(() => client.pinLogin(input), 'login', 'Revisa tu DNI y tu PIN de 4 dígitos.'),
    logout: () => run(client.logout, 'logout'),
    invalidate: () => {
      generation++;
      busy = false;
      publish({ phase: 'expired', message: 'Tu sesión debe verificarse nuevamente.' });
    },
  };
}
