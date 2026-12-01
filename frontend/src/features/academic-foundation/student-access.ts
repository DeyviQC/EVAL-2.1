import { decimalId, exact, text } from './contracts.js';
import { AccountError } from './accounts.js';

export type AccessSection = { id: string; name: string; grade: string };
export type AccessStudent = { id: string; name: string; dni: string; card_issued_at: string | null; has_pin: boolean };
export type AccessCard = { id: string; name: string; dni: string; code: string; pin: string };

function section(value: unknown): AccessSection {
  const row = exact(value, ['id', 'name', 'grade']);
  return { id: decimalId(row.id), name: text(row.name), grade: text(row.grade) };
}
export function accessSections(value: unknown): AccessSection[] {
  const data = exact(value, ['items']);
  if (!Array.isArray(data.items)) throw new Error('Invalid sections');
  return data.items.map(section);
}
export function accessClassroom(value: unknown): { section: AccessSection; students: AccessStudent[] } {
  const data = exact(value, ['section', 'students']);
  if (!Array.isArray(data.students)) throw new Error('Invalid classroom');
  return {
    section: section(data.section),
    students: data.students.map((item) => {
      const row = exact(item, ['id', 'name', 'dni', 'card_issued_at', 'has_pin']);
      if (typeof row.has_pin !== 'boolean') throw new Error('Invalid student');
      return {
        id: decimalId(row.id),
        name: text(row.name),
        dni: text(row.dni),
        card_issued_at: row.card_issued_at === null ? null : text(row.card_issued_at),
        has_pin: row.has_pin,
      };
    }),
  };
}
export function issuedCards(value: unknown): { section: AccessSection; issued_at: string; cards: AccessCard[] } {
  const data = exact(value, ['section', 'issued_at', 'cards']);
  if (!Array.isArray(data.cards)) throw new Error('Invalid cards');
  return {
    section: section(data.section),
    issued_at: text(data.issued_at),
    cards: data.cards.map((item) => {
      const row = exact(item, ['id', 'name', 'dni', 'code', 'pin']);
      const pin = text(row.pin);
      if (!/^\d{4}$/.test(pin)) throw new Error('Invalid PIN');
      return { id: decimalId(row.id), name: text(row.name), dni: text(row.dni), code: text(row.code), pin };
    }),
  };
}

/** Same-origin client for printable student access cards. Errors use AccountError categories. */
export function createStudentAccessClient(csrf: () => string, transport: typeof fetch = fetch) {
  async function request(path: string, input?: Record<string, unknown>): Promise<unknown> {
    const unsafe = input !== undefined;
    const token = csrf();
    if (unsafe && !token) throw new AccountError('csrf_missing', 419);
    let response: Response;
    try {
      response = await transport('/student-access/' + path, {
        method: unsafe ? 'POST' : 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
        redirect: 'error',
        headers: {
          Accept: 'application/json',
          ...(unsafe ? { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': token } : {}),
        },
        ...(unsafe ? { body: JSON.stringify(input) } : {}),
      });
    } catch {
      throw new AccountError('connection_failed', null, unsafe);
    }
    let wire: unknown;
    try {
      wire = await response.json();
    } catch {
      throw new AccountError('invalid_response', response.status, unsafe);
    }
    if (!response.ok) {
      const category =
        typeof (wire as { error?: unknown })?.error === 'string'
          ? (wire as { error: string }).error
          : 'invalid_response';
      throw new AccountError(category, response.status, unsafe && response.status >= 500);
    }
    return exact(wire, ['data']).data;
  }
  return {
    sections: async () => accessSections(await request('sections')),
    classroom: async (sectionId: string) => accessClassroom(await request('sections/' + decimalId(sectionId))),
    issue: async (sectionId: string, studentIds?: string[]) =>
      issuedCards(
        await request(
          'sections/' + decimalId(sectionId) + '/issue',
          studentIds ? { student_ids: studentIds.map(decimalId) } : {},
        ),
      ),
    revoke: async (studentId: string) => {
      await request('students/' + decimalId(studentId) + '/revoke', {});
    },
  };
}
export type StudentAccessClient = ReturnType<typeof createStudentAccessClient>;
