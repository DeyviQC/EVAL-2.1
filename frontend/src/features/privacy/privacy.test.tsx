import { renderToStaticMarkup } from 'react-dom/server';
import { SessionPanel } from '../academic-foundation/InstitutionalShell.js';
import { AppSidebar } from '../academic-foundation/layout/AppSidebar.js';
import { PrivacyNoticeContent } from './PrivacyNoticeDialog.js';
import { PRIVACY_DRAFT_BANNER, PRIVACY_NOTICE_APPROVED } from './privacyNotice.js';

function assert(condition: unknown, message = 'assertion failed'): asserts condition {
  if (!condition) throw new Error(message);
}
const noAction = async () => {};
export const privacyCases: Array<[string, () => void]> = [
  [
    'until the school approves it, the notice says it is a draft',
    () => {
      assert(PRIVACY_NOTICE_APPROVED === false);
      const html = renderToStaticMarkup(<PrivacyNoticeContent />);
      assert(html.includes(PRIVACY_DRAFT_BANNER));
      assert(html.includes('Qué datos guarda EVAL') && html.includes('Quién puede ver qué'));
    },
  ],
  [
    'the sign-in screen offers the privacy notice without signing in',
    () => {
      const html = renderToStaticMarkup(
        <SessionPanel
          view={{ phase: 'anonymous', message: 'Ingresa' }}
          onLogin={noAction}
          onLogout={noAction}
          onRefresh={noAction}
        >
          <p>x</p>
        </SessionPanel>,
      );
      assert(html.includes('>Privacidad<'));
    },
  ],
  [
    'the profile menu offers the privacy notice once signed in',
    () => {
      const html = renderToStaticMarkup(
        <AppSidebar
          role="teacher"
          collapsed={false}
          onToggleCollapsed={() => {}}
          selected={null}
          onSelect={() => {}}
          onLogout={noAction}
          onToggleTheme={() => {}}
          isDark={false}
          onPrivacy={() => {}}
          initialProfileMenuOpen
        />,
      );
      assert(html.includes('>Privacidad<'));
    },
  ],
];
