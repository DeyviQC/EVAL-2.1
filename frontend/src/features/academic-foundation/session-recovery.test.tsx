import { renderToStaticMarkup } from 'react-dom/server';
import { SessionPanel } from './InstitutionalShell.js';
import { createSessionClient, createSessionController } from './session.js';
import { createAccountClient } from './accounts.js';
const assert = (value: unknown) => {
  if (!value) throw Error('Session recovery assertion failed');
};
const noop = async () => {};
const limited = (retryAfter: string | null) =>
  createSessionClient((async (_url, init) =>
    init?.method === 'POST'
      ? new Response(JSON.stringify({ error: 'too_many_attempts' }), {
          status: 429,
          headers: retryAfter === null ? {} : { 'Retry-After': retryAfter },
        })
      : new Response(JSON.stringify({ authenticated: false, csrf_token: 'csrf' }))) as typeof fetch);
export const sessionRecoveryCases: [string, () => void | Promise<void>][] = [
  [
    'too many attempts says how long to wait from Retry-After',
    async () => {
      for (const [header, expected] of [
        ['42', 'Espera 42 segundos'],
        ['900', 'Espera 15 minutos'],
        ['1', 'Espera 1 segundo'],
      ] as const) {
        const controller = createSessionController(limited(header));
        await controller.refresh();
        await controller.login({ login: 'alumno', password: 'mal' });
        assert(controller.snapshot().phase === 'unavailable' && controller.snapshot().message.includes(expected));
      }
      for (const header of [null, 'soon', '-5', '0']) {
        const controller = createSessionController(limited(header));
        await controller.refresh();
        await controller.pinLogin({ dni: '12345678', pin: '0000' });
        assert(controller.snapshot().message === 'Demasiados intentos. Espera antes de volver a ingresar.');
      }
    },
  ],
  [
    'session verification never renders a login form or private workspace',
    () => {
      const html = renderToStaticMarkup(
        <SessionPanel
          view={{ phase: 'checking', message: 'Verificando sesión…' }}
          onLogin={noop}
          onLogout={noop}
          onRefresh={noop}
        >
          <p>PRIVATE</p>
        </SessionPanel>,
      );
      assert(!html.includes('<form') && !html.includes('PRIVATE') && html.includes('Verificando sesión'));
    },
  ],
  [
    'unconfirmed connection offers recovery instead of a permanently disabled login',
    () => {
      for (const phase of ['unavailable', 'expired'] as const) {
        const html = renderToStaticMarkup(
          <SessionPanel
            view={{ phase, message: 'Conexión pendiente' }}
            onLogin={noop}
            onLogout={noop}
            onRefresh={noop}
          />,
        );
        assert(!html.includes('<form') && html.includes('Reintentar conexión') && !html.includes('disabled'));
      }
    },
  ],
  [
    'hung session request releases busy state and permits explicit recovery',
    async () => {
      let calls = 0,
        aborted = false;
      const client = createSessionClient(
        (async (_url, init) => {
          calls++;
          if (calls === 1) {
            init?.signal?.addEventListener('abort', () => {
              aborted = true;
            });
            return new Promise<Response>(() => {});
          }
          return new Response(JSON.stringify({ authenticated: false, csrf_token: 'ready' }));
        }) as typeof fetch,
        20,
      );
      const controller = createSessionController(client);
      await controller.refresh();
      assert(aborted && controller.snapshot().phase === 'unavailable');
      await controller.refresh();
      assert(controller.snapshot().phase === 'anonymous' && calls === 2);
    },
  ],
  [
    'lost login response does not replay a write and is resolved by session consultation',
    async () => {
      let writes = 0;
      const client = createSessionClient((async (path, init) => {
        if (init?.method === 'POST') {
          writes++;
          throw Error('Response lost');
        }
        return new Response(JSON.stringify({ authenticated: writes === 1, csrf_token: 'csrf' }));
      }) as typeof fetch);
      const controller = createSessionController(client);
      await controller.refresh();
      await controller.login({ login: 'docente', password: 'test-password' });
      assert(controller.snapshot().phase === 'unavailable' && writes === 1);
      await controller.refresh();
      assert(controller.snapshot().phase === 'authenticated' && writes === 1);
    },
  ],
  [
    'profile and navigation bootstrap use one authenticated request',
    async () => {
      let calls = 0;
      const client = createAccountClient(() => '', (async (path, init) => {
        calls++;
        assert(path === '/account/bootstrap' && init?.method === 'GET' && init.credentials === 'same-origin');
        return new Response(
          JSON.stringify({
            data: {
              account: { id: '3', name: 'Docente', username: 'docente', can_manage: false },
              role: 'teacher',
              navigation: { sections: ['my_assignments'] },
            },
          }),
        );
      }) as typeof fetch);
      const result = await client.bootstrap();
      assert(calls === 1 && result.role === 'teacher' && result.sections[0] === 'my_assignments');
    },
  ],
];
