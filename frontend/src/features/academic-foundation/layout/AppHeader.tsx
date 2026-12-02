import { Search, Bell, Sun, Moon, LogOut } from 'lucide-react';
import type { OwnAccount } from '../accounts.js';
import { formatPersonName, givenName, personInitials } from '../display-format.js';

type Props = {
  activeLabel?: string | undefined;
  account?: OwnAccount | null | undefined;
  profileLabel?: string | undefined;
  unread?: number | null | undefined;
  onNotifications?: (() => void) | undefined;
  onOpenCommand: () => void;
  isDark: boolean;
  onToggleTheme: () => void;
  onOpenProfile?: (() => void) | undefined;
  onPrivacy?: (() => void) | undefined;
  onStudentLogout?: (() => Promise<void>) | undefined;
};

export function AppHeader({
  activeLabel = 'Inicio',
  account,
  profileLabel,
  unread,
  onNotifications,
  onOpenCommand,
  isDark,
  onToggleTheme,
  onOpenProfile,
  onPrivacy,
  onStudentLogout,
}: Props) {
  const studentMenu = !!onStudentLogout;
  const initials = personInitials(account?.name ?? '');

  return (
    <header className="sticky top-0 z-20 mx-auto mb-4 md:mb-6 w-full max-w-6xl bg-bg/95 px-3 py-2 md:px-4 md:py-3 backdrop-blur-xl lg:px-6">
      <div className="flex items-center justify-between gap-2 md:gap-3 px-3 md:px-4 py-2 md:py-2.5 rounded-full bg-surface/85 backdrop-blur-xl border border-border/80 shadow-sm transition-all">
        {/* Left: Section indicator & Semantic heading */}
        <div className="flex items-center gap-2 md:gap-2.5 min-w-0">
          <span className="inline-flex items-center px-2.5 md:px-3 py-1 rounded-full text-xs font-semibold bg-primary-soft text-primary shrink-0">
            {activeLabel}
          </span>
          <span className="text-border text-xs hidden lg:inline" aria-hidden="true">
            /
          </span>
          <h2 className="text-xs font-medium text-text-muted truncate hidden lg:block">Tu espacio académico</h2>
        </div>

        {/* Center: Global Search trigger with Ctrl+K */}
        <button
          type="button"
          onClick={onOpenCommand}
          className="flex items-center justify-between gap-2 md:gap-3 px-3 md:px-3.5 min-h-11 text-xs text-text-muted bg-surface-2/80 hover:bg-surface-2 border border-border/70 rounded-full flex-1 max-w-[200px] sm:max-w-[260px] lg:w-64 transition-colors text-left"
          aria-keyshortcuts="Control+K"
          title="Buscar o abrir comandos (Ctrl+K)"
        >
          <span className="flex items-center gap-2 truncate">
            <Search className="w-4 h-4 md:w-3.5 md:h-3.5 text-text-muted shrink-0" />
            <span className="truncate">Buscar…</span>
          </span>
          <kbd className="hidden md:inline-flex items-center px-1.5 py-0.5 text-[10px] font-mono text-text-muted bg-surface rounded border border-border shrink-0">
            Ctrl K
          </kbd>
        </button>

        {/* Right: Actions */}
        <div className="flex items-center gap-1 md:gap-1.5 lg:gap-2 shrink-0">
          {/* Theme toggle */}
          <button
            type="button"
            onClick={onToggleTheme}
            className="grid h-11 w-11 place-items-center rounded-full text-text-muted hover:text-text hover:bg-surface-2 transition-colors focus-visible:outline-2 focus-visible:outline-primary"
            title={isDark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
            aria-label={isDark ? 'Modo claro' : 'Modo oscuro'}
          >
            {isDark ? (
              <Sun className="w-5 h-5 md:w-4 md:h-4 text-accent" />
            ) : (
              <Moon className="w-5 h-5 md:w-4 md:h-4" />
            )}
          </button>

          {/* Notifications button */}
          {onNotifications && (
            <button
              type="button"
              onClick={onNotifications}
              className="relative grid h-11 w-11 place-items-center rounded-full text-text-muted hover:text-text hover:bg-surface-2 transition-colors focus-visible:outline-2 focus-visible:outline-primary"
              title="Notificaciones"
              aria-label={unread ? `Notificaciones, ${unread} sin leer` : 'Notificaciones'}
            >
              <Bell className="w-5 h-5 md:w-4 md:h-4" />
              {typeof unread === 'number' && unread > 0 && (
                <span
                  className={`absolute flex items-center justify-center min-w-4 h-4 px-1 text-[10px] font-bold bg-accent rounded-full ${studentMenu ? '-top-1 -right-1 text-navy-950 tabular-nums' : 'top-1 right-1 text-white animate-pulse'}`}
                >
                  {studentMenu ? (unread > 99 ? '99+' : unread) : unread > 9 ? '9+' : unread}
                </span>
              )}
            </button>
          )}

          {onStudentLogout && (
            <details className="eval-student-profile relative md:hidden">
              <summary
                className="grid min-h-11 min-w-11 cursor-pointer list-none place-items-center rounded-full"
                aria-label="Menú de cuenta"
              >
                <span
                  aria-hidden="true"
                  className="grid h-8 w-8 place-items-center rounded-full bg-primary text-xs font-bold text-white"
                >
                  {initials}
                </span>
              </summary>
              <div className="absolute right-0 z-30 mt-2 grid min-w-40 rounded-xl border border-border bg-surface p-1 shadow-lg">
                <button
                  type="button"
                  className="min-h-11 rounded-lg px-3 text-left text-sm hover:bg-surface-2"
                  onClick={(event) => {
                    event.currentTarget.closest('details')?.removeAttribute('open');
                    onOpenProfile?.();
                  }}
                >
                  Mi cuenta
                </button>
                {onPrivacy && (
                  <button
                    type="button"
                    className="min-h-11 rounded-lg px-3 text-left text-sm hover:bg-surface-2"
                    onClick={(event) => {
                      event.currentTarget.closest('details')?.removeAttribute('open');
                      onPrivacy();
                    }}
                  >
                    Privacidad
                  </button>
                )}
                <button
                  type="button"
                  className="flex min-h-11 items-center gap-2 rounded-lg px-3 text-left text-sm hover:bg-surface-2"
                  onClick={(event) => {
                    event.currentTarget.closest('details')?.removeAttribute('open');
                    void onStudentLogout();
                  }}
                >
                  <LogOut size={16} aria-hidden="true" /> Cerrar sesión
                </button>
              </div>
            </details>
          )}
          {/* User Avatar pill */}
          <button
            type="button"
            onClick={onOpenProfile}
            className={`items-center gap-2 min-h-11 pl-1.5 pr-2 rounded-full hover:bg-surface-2 border border-transparent hover:border-border transition-colors ${studentMenu ? 'hidden md:flex' : 'flex'}`}
            title={account?.name ? `${formatPersonName(account.name)} (${profileLabel})` : 'Mi perfil'}
          >
            <span className="sr-only">Abrir mi cuenta</span>
            <span
              aria-hidden="true"
              className="w-8 h-8 md:w-7 md:h-7 rounded-full bg-primary text-white text-xs font-bold flex items-center justify-center shrink-0"
            >
              {initials}
            </span>
            <span className="hidden lg:inline text-xs font-medium text-text max-w-[120px] truncate text-left">
              {(account?.name && givenName(account.name)) || 'Usuario'}
            </span>
          </button>
        </div>
      </div>
    </header>
  );
}
