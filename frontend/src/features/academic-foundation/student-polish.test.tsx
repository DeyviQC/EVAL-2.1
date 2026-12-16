import { renderToStaticMarkup } from 'react-dom/server';
import {
  formatDate,
  formatDateRange,
  formatDateTime,
  formatPersonName,
  formatShortDate,
  givenName,
  honorificSurname,
  personInitials,
} from './display-format.js';
import { createViewHistory, type HistoryPort } from './view-history.js';
import { StudentHome } from './dashboard/StudentHome.js';
import { TeacherHome } from './dashboard/TeacherHome.js';
import { LabCatalogList } from './LabsWorkspace.js';
import { auditEventLabel, auditStateLabel } from './AuditWorkspace.js';
import { PrivacyNoticeDialog } from '../privacy/PrivacyNoticeDialog.js';

type Case = readonly [string, () => void];
function assert(value: unknown, message = 'Student polish assertion failed'): asserts value {
  if (!value) throw new Error(message);
}

function historyAt(url: string) {
  const stack: { state: unknown; url: string }[] = [{ state: null, url }];
  let index = 0;
  const port: HistoryPort = {
    state: () => stack[index]!.state,
    url: () => stack[index]!.url,
    push: (state, next) => {
      stack.splice(index + 1);
      stack.push({ state, url: new URL(next, port.url()).href });
      index++;
    },
    replace: (state, next) => {
      stack[index] = { state, url: new URL(next, port.url()).href };
    },
    listen: () => () => {},
  };
  return port;
}

export const studentPolishCases: readonly Case[] = [
  [
    'names display as given names first, in title case, from the school roster format',
    () => {
      assert(formatPersonName('CORDOVA CCAHUANA, MAYRA ERIDEZ') === 'Mayra Eridez Cordova Ccahuana');
      assert(formatPersonName('DE LA CRUZ QUISPE, ANA MARÍA') === 'Ana María de la Cruz Quispe');
      assert(formatPersonName('BARBOZA BASTIDAS MAYOLIA') === 'Barboza Bastidas Mayolia');
      assert(formatPersonName('  ') === '');
      assert(givenName('CORDOVA CCAHUANA, MAYRA ERIDEZ') === 'Mayra');
      assert(givenName('Ana Torres') === 'Ana');
      assert(givenName('') === '');
      assert(personInitials('CORDOVA CCAHUANA, MAYRA ERIDEZ') === 'MC');
      assert(personInitials('ana torres') === 'AT');
      assert(personInitials('') === 'E');
    },
  ],
  [
    'dates display as short Spanish dates instead of ISO or numeric dates',
    () => {
      assert(formatShortDate('2026-12-02') === '2 dic.', formatShortDate('2026-12-02'));
      assert(formatShortDate('2026-11-27T15:00:00Z') === '27 nov.', formatShortDate('2026-11-27T15:00:00Z'));
      assert(formatShortDate('no es fecha') === '');
      // Database timestamps are UTC: 01:21 UTC on 2 December is the evening of 1 December in Lima.
      assert(formatShortDate('2026-12-02 01:21:43.236290') === '1 dic.', formatShortDate('2026-12-02 01:21:43.236290'));
      assert(formatDateTime('2026-11-20 21:57:58') === '20 nov. 2026, 16:57', formatDateTime('2026-11-20 21:57:58'));
      assert(formatDate('2026-11-23') === '23 nov. 2026', formatDate('2026-11-23'));
      assert(
        formatDateRange('2026-10-12', '2026-12-18') === '12 oct. – 18 dic.',
        formatDateRange('2026-10-12', '2026-12-18'),
      );
    },
  ],
  [
    'a link with ?view= opens that section instead of the one remembered from the last visit',
    () => {
      const port = historyAt('https://eval.test/?view=history');
      const restored: (string | null)[] = [];
      createViewHistory(port, { account: '1', role: 'student' }, 'my_enrollments', (section) => restored.push(section));
      assert(restored.at(-1) === 'history', `restored ${String(restored.at(-1))}`);
      assert(new URL(port.url()).searchParams.get('view') === 'history');
    },
  ],
  [
    'a ?view= the role cannot open falls back to the remembered section',
    () => {
      const port = historyAt('https://eval.test/?view=users');
      const restored: (string | null)[] = [];
      createViewHistory(port, { account: '1', role: 'student' }, 'my_enrollments', (section) => restored.push(section));
      assert(restored.length === 0);
      assert(new URL(port.url()).searchParams.get('view') === 'my_enrollments');
    },
  ],
  [
    'the student greeting uses the given name and neutral, tú-form copy',
    () => {
      const html = renderToStaticMarkup(<StudentHome name="CORDOVA CCAHUANA, MAYRA ERIDEZ" onSelect={() => {}} />);
      assert(/, Mayra</.test(html), 'greeting should use the given name');
      assert(!html.includes('CORDOVA'), 'greeting should not show the uppercase surname');
      assert(!html.includes('Bienvenida'), 'welcome copy should not assume gender');
      assert(!/tenés|Revisá|consultá|Volvé/.test(html), 'copy should use tú');
    },
  ],
  [
    'the teacher greeting uses «Prof.» with the first surname in title case',
    () => {
      assert(honorificSurname('BARBOZA BASTIDAS MAYOLIA') === 'Barboza');
      assert(honorificSurname('DE LA CRUZ QUISPE, ANA') === 'de la Cruz');
      const html = renderToStaticMarkup(<TeacherHome name="BARBOZA BASTIDAS MAYOLIA" onSelect={() => {}} />);
      assert(/Prof\. Barboza</.test(html), 'greeting should read Prof. Barboza');
      assert(!html.includes('BARBOZA'), 'no uppercase surname');
      assert(!html.includes(' capitalize'), 'the date keeps Spanish casing (2 de diciembre)');
    },
  ],
  [
    'teachers see Laboratorios described for projecting in class, not as student practice',
    () => {
      const teacher = renderToStaticMarkup(<LabCatalogList groups={[]} onOpen={() => {}} teacherMode />);
      const student = renderToStaticMarkup(<LabCatalogList groups={[]} onOpen={() => {}} />);
      assert(!teacher.includes('nada se envía al docente'), 'teacher intro');
      assert(teacher.includes('Proyéctalos en clase'), 'teacher intro names the classroom use');
      assert(student.includes('Práctica libre: nada se envía al docente.'), 'student intro unchanged');
    },
  ],
  [
    'the audit log shows events and states in Spanish, not internal codes',
    () => {
      assert(auditEventLabel('created') === 'Creación');
      assert(auditEventLabel('transferred') === 'Traslado');
      assert(auditEventLabel('future_kind') === 'future_kind', 'unknown codes stay visible');
      assert(auditStateLabel('active') === 'activo');
      assert(auditStateLabel('planned') === 'planificado');
      assert(auditStateLabel(null) === 'sin estado');
    },
  ],
  [
    'the privacy notice close button names the privacy notice',
    () => {
      const html = renderToStaticMarkup(<PrivacyNoticeDialog onClose={() => {}} />);
      assert(html.includes('aria-label="Cerrar aviso de privacidad"'), 'close label');
    },
  ],
];
