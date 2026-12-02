import type { DashboardRole } from './role-dashboards.js';
import {
  useCallback,
  useEffect,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';
import { QrScanner } from './QrScanner.js';
import type { SessionView } from './session.js';
import type { OwnAccount } from './accounts.js';
import { Spinner } from './InstitutionalUI.js';
import { PrivacyNoticeDialog } from '../privacy/PrivacyNoticeDialog.js';
import { AppSidebar } from './layout/AppSidebar.js';
import { AppHeader } from './layout/AppHeader.js';
import { MobileNavBar } from './layout/MobileNavBar.js';
import { CommandPalette } from './layout/CommandPalette.js';
import type { StudentDashboard } from './student-dashboard.js';
import { Eye, EyeOff, KeyRound, Lock, QrCode, User } from 'lucide-react';

type Props = {
  role?: DashboardRole | undefined;
  view: SessionView;
  onLogin: (input: { login: string; password: string }) => Promise<void>;
  /** Student quick access (school network only). */
  onQrLogin?: ((code: string) => Promise<void>) | undefined;
  onPinLogin?:
    ((input: { dni: string; pin: string }) => Promise<void>) | undefined;
  onLogout: () => Promise<void>;
  onRefresh: () => Promise<void>;
  children?: ReactNode;
  navigation?: ReactNode;
  activeLabel?: string;
  account?: OwnAccount | null;
  profileLabel?: string | undefined;
  onNotifications?: (() => void) | undefined;
  unread?: number | null;
  pendingTasks?: number | null;
  selected?: string | null;
  onSelect?: (id: string | null) => void;
  studentSnapshot?: StudentDashboard | null;
  onCourseSearch?: (id: string) => void;
  onActivitySearch?: (id: string) => void;
  /** Shows «Laboratorios» in the navigation when the user's courses have simulators. */
  showLabs?: boolean;
};

export function resolveInitialDarkMode(
  storage: Pick<Storage, 'getItem'>,
  media: { matches: boolean } | null,
): boolean {
  const stored = storage.getItem('eval-theme');
  if (stored === 'dark') return true;
  if (stored === 'light') return false;
  return media?.matches ?? false;
}

export function persistThemeChoice(
  dark: boolean,
  storage: Pick<Storage, 'setItem'>,
): void {
  storage.setItem('eval-theme', dark ? 'dark' : 'light');
}

export function SessionPanel({
  role,
  view,
  onLogin,
  onQrLogin: offeredQrLogin,
  onPinLogin: offeredPinLogin,
  onLogout,
  onRefresh,
  children,
  activeLabel = 'Inicio',
  account,
  profileLabel,
  onNotifications,
  unread,
  pendingTasks = null,
  selected = null,
  onSelect = () => {},
  studentSnapshot,
  onCourseSearch,
  onActivitySearch,
  showLabs = false,
}: Props) {
  // On the teacher subdomain only password sign-in works: the QR and PIN routes answer 404 there.
  const external = view.channel === 'external';
  const onQrLogin = external ? undefined : offeredQrLogin;
  const onPinLogin = external ? undefined : offeredPinLogin;
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const privacy = privacyOpen ? (
    <PrivacyNoticeDialog onClose={() => setPrivacyOpen(false)} />
  ) : null;
  const [collapsed, setCollapsed] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [mode, setMode] = useState<'password' | 'qr' | 'pin'>('password');
  const [scanning, setScanning] = useState(false);
  const [dni, setDni] = useState('');
  const [pin, setPin] = useState('');
  const scanned = useCallback(
    (code: string) => {
      setScanning(false);
      void onQrLogin?.(code);
    },
    [onQrLogin],
  );

  const [isDark, setIsDark] = useState(() => {
    if (typeof window !== 'undefined') {
      return resolveInitialDarkMode(
        window.localStorage,
        window.matchMedia('(prefers-color-scheme: dark)'),
      );
    }
    return false;
  });

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('dark', isDark);
    }
  }, [isDark]);

  const toggleTheme = () => {
    setIsDark((prev) => {
      const next = !prev;
      if (typeof window !== 'undefined') {
        persistThemeChoice(next, window.localStorage);
      }
      return next;
    });
  };

  const pending = view.phase === 'busy' || view.phase === 'checking';

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const input = { login, password };
    setPassword('');
    setPasswordVisible(false);
    await onLogin(input);
  }

  async function submitPin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const input = { dni, pin };
    setPin('');
    await onPinLogin?.(input);
  }

  // Checking, expired, or unavailable recovery state
  if (
    view.phase === 'checking' ||
    view.phase === 'expired' ||
    view.phase === 'unavailable'
  ) {
    return (
      <main
        className="eval-session-loading min-h-screen bg-navy-950 flex flex-col items-center justify-center text-white p-6 relative overflow-hidden"
        aria-busy={view.phase === 'checking'}
      >
        <div className="relative z-10 flex flex-col items-center text-center max-w-sm">
          <div className="p-3 bg-white/10 rounded-2xl border border-white/15 backdrop-blur-md shadow-xl mb-4">
            <img
              src="/assets/nsm.webp"
              width="60"
              height="85"
              alt="Escudo de I.E. Nuestra Señora de las Mercedes"
              className="w-14 h-20 object-contain drop-shadow"
            />
          </div>
          <h1 className="font-serif text-3xl font-normal text-white tracking-tight mb-1">
            EVAL
          </h1>
          <p className="text-[11px] font-bold uppercase tracking-widest text-accent mb-6">
            I.E. NUESTRA SEÑORA DE LAS MERCEDES · AYACUCHO
          </p>
          {view.phase === 'checking' ? (
            <div className="inline-flex items-center gap-2.5 px-4 py-2 rounded-full bg-white/10 border border-white/15 backdrop-blur-md text-xs text-slate-200 shadow-lg">
              <Spinner />
              <span role="status">{view.message}</span>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-3">
              <p
                role="status"
                className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/20 px-3 py-1.5 rounded-lg"
              >
                {view.message}
              </p>
              <button
                type="button"
                onClick={() => void onRefresh()}
                className="eval-access-submit"
              >
                Reintentar conexión
              </button>
            </div>
          )}
          {view.phase === 'checking' && (
            <p className="text-xs text-slate-400 mt-4">
              Un momento, estamos preparando tu espacio.
            </p>
          )}
        </div>
      </main>
    );
  }

  // Authenticated layout
  if (view.phase === 'authenticated') {
    return (
      <div
        className="eval-layout min-h-screen bg-bg text-text transition-colors duration-200"
        data-role={role}
        data-collapsed={collapsed}
        data-theme={isDark ? 'dark' : 'light'}
      >
        <a className="eval-skip-link" href="#eval-main">
          Ir al contenido
        </a>

        {/* Modern compact sidebar */}
        <AppSidebar
          role={role}
          selected={selected}
          onSelect={onSelect}
          account={account}
          profileLabel={profileLabel}
          unread={unread}
          pendingTasks={pendingTasks}
          onLogout={onLogout}
          isDark={isDark}
          onToggleTheme={toggleTheme}
          collapsed={collapsed}
          onToggleCollapsed={() => setCollapsed((v) => !v)}
          onPrivacy={() => setPrivacyOpen(true)}
          showLabs={showLabs}
        />

        {/* Content area with floating header */}
        <div className="flex-1 flex flex-col min-w-0 pb-20 md:pb-10">
          <AppHeader
            activeLabel={activeLabel}
            account={account}
            profileLabel={profileLabel}
            unread={unread}
            onNotifications={onNotifications}
            onOpenCommand={() => setCommandOpen(true)}
            isDark={isDark}
            onToggleTheme={toggleTheme}
            onOpenProfile={() => onSelect('account')}
            onPrivacy={() => setPrivacyOpen(true)}
            onStudentLogout={role === 'student' ? onLogout : undefined}
          />

          <main
            id="eval-main"
            tabIndex={-1}
            className="eval-workspace flex-1 px-3 sm:px-4 md:px-6 lg:px-8 pt-20 sm:pt-24 max-w-6xl mx-auto w-full outline-none scroll-mt-24"
          >
            <section className="eval-workspace-content">
              {children ?? (
                <p className="text-text-muted">
                  No hay información para mostrar.
                </p>
              )}
            </section>
          </main>

          {/* Mobile bottom navigation bar */}
          <MobileNavBar
            role={role}
            selected={selected}
            onSelect={onSelect}
            pendingCount={role === 'student' ? (pendingTasks ?? null) : unread}
            showLabs={showLabs}
          />
        </div>

        {/* Command palette */}
        <CommandPalette
          open={commandOpen}
          onOpenChange={setCommandOpen}
          onSelectSection={(id) => {
            onSelect(id);
            setCommandOpen(false);
          }}
          onLogout={() => void onLogout()}
          isDark={isDark}
          onToggleTheme={toggleTheme}
          studentSnapshot={role === 'student' ? studentSnapshot : null}
          onCourse={role === 'student' ? onCourseSearch : undefined}
          onActivity={role === 'student' ? onActivitySearch : undefined}
        />
        {privacy}
      </div>
    );
  }

  return (
    <main className="eval-access bg-navy-950 text-white">
      <header className="eval-access-brand">
        <img src="/assets/nsm.webp" width="36" height="52" alt="" />
        <div>
          <strong>EVAL</strong>
          <span>I.E. Nuestra Señora de las Mercedes</span>
        </div>
      </header>

      <div className="eval-access-layout">
        <div className="eval-access-welcome">
          <p className="font-serif">Tu comunidad escolar, en un solo lugar</p>
        </div>

        <section
          className="eval-access-panel"
          aria-labelledby="eval-access-title"
        >
          <header>
            <h1 id="eval-access-title">Acceso a EVAL</h1>
            <p className="eval-access-status" role="status" aria-live="polite">
              {view.message}
            </p>
          </header>

          {(onQrLogin || onPinLogin) && (
            <div
              className="eval-access-modes"
              role="group"
              aria-label="Forma de ingreso"
            >
              {(
                [
                  ['password', 'Contraseña', Lock],
                  ...(onQrLogin ? [['qr', 'Tarjeta QR', QrCode]] : []),
                  ...(onPinLogin ? [['pin', 'DNI y PIN', KeyRound]] : []),
                ] as Array<[typeof mode, string, typeof Lock]>
              ).map(([id, label, ModeIcon]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={mode === id}
                  disabled={pending}
                  onClick={() => {
                    setMode(id);
                    setScanning(false);
                    setPasswordVisible(false);
                  }}
                  className="eval-access-mode"
                >
                  <ModeIcon className="w-3.5 h-3.5" aria-hidden="true" />
                  {label}
                </button>
              ))}
            </div>
          )}

          {mode === 'qr' && onQrLogin && (
            <div className="relative">
              {scanning ? (
                <QrScanner
                  onCode={scanned}
                  onCancel={() => setScanning(false)}
                />
              ) : (
                <div className="space-y-3 text-center">
                  <p className="eval-access-help">
                    Usa la tarjeta QR que te entregó tu docente.
                  </p>
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => setScanning(true)}
                    className="eval-access-submit"
                  >
                    {pending ? (
                      <Spinner />
                    ) : (
                      <QrCode className="w-4 h-4" aria-hidden="true" />
                    )}
                    <span>
                      {pending ? 'Iniciando sesión…' : 'Escanear mi tarjeta'}
                    </span>
                  </button>
                </div>
              )}
            </div>
          )}

          {mode === 'pin' && onPinLogin && (
            <form
              onSubmit={(event) => void submitPin(event)}
              className="eval-access-form"
            >
              <div>
                <label htmlFor="eval-dni" className="eval-access-label">
                  DNI
                </label>
                <input
                  id="eval-dni"
                  name="dni"
                  inputMode="numeric"
                  pattern="[0-9]{8}"
                  maxLength={8}
                  autoComplete="username"
                  required
                  disabled={pending}
                  value={dni}
                  onChange={(event) =>
                    setDni(event.target.value.replace(/\D/g, ''))
                  }
                  placeholder="8 dígitos"
                  className="eval-access-field"
                />
              </div>
              <div>
                <label htmlFor="eval-pin" className="eval-access-label">
                  PIN de tu tarjeta
                </label>
                <input
                  id="eval-pin"
                  name="pin"
                  type="password"
                  inputMode="numeric"
                  pattern="[0-9]{4}"
                  maxLength={4}
                  autoComplete="off"
                  required
                  disabled={pending}
                  value={pin}
                  onChange={(event) =>
                    setPin(event.target.value.replace(/\D/g, ''))
                  }
                  placeholder="4 dígitos"
                  className="eval-access-field"
                />
              </div>
              <button
                type="submit"
                disabled={pending}
                className="eval-access-submit"
              >
                {pending && <Spinner />}
                <span>{pending ? 'Iniciando sesión…' : 'Ingresar'}</span>
              </button>
            </form>
          )}

          {mode === 'password' && (
            <form
              onSubmit={(event) => void submit(event)}
              className="eval-access-form"
            >
              <div>
                <label htmlFor="eval-login" className="eval-access-label">
                  Usuario
                </label>
                <div className="relative">
                  <div className="eval-access-input-icon">
                    <User className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <input
                    id="eval-login"
                    name="login"
                    autoComplete="username"
                    value={login}
                    onChange={(event) => setLogin(event.target.value)}
                    required
                    disabled={pending}
                    placeholder="Número de DNI o usuario"
                    className="eval-access-field"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="eval-password" className="eval-access-label">
                  Contraseña
                </label>
                <div className="relative">
                  <div className="eval-access-input-icon">
                    <Lock className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <input
                    id="eval-password"
                    name="password"
                    type={passwordVisible ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    required
                    disabled={pending}
                    placeholder="••••••••"
                    className="eval-access-field eval-access-password"
                  />
                  <button
                    type="button"
                    className="eval-access-reveal"
                    aria-label={
                      passwordVisible
                        ? 'Ocultar contraseña'
                        : 'Mostrar contraseña'
                    }
                    aria-controls="eval-password"
                    disabled={pending}
                    onClick={() => setPasswordVisible((visible) => !visible)}
                  >
                    {passwordVisible ? (
                      <EyeOff size={19} aria-hidden="true" />
                    ) : (
                      <Eye size={19} aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={pending}
                className="eval-access-submit"
              >
                {pending && <Spinner />}
                <span>{pending ? 'Iniciando sesión…' : 'Ingresar'}</span>
              </button>
            </form>
          )}

          <p className="eval-access-help">
            Si necesitas ayuda para ingresar, consulta al personal del colegio.
          </p>
        </section>
      </div>

      <footer className="eval-access-footer">
        <span>EVAL · Ayacucho, Perú</span>
        <button
          type="button"
          className="eval-access-privacy"
          onClick={() => setPrivacyOpen(true)}
        >
          Privacidad
        </button>
      </footer>
      {privacy}
    </main>
  );
}
