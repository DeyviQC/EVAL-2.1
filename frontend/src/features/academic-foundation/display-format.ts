import { recordedInstant } from './RecordedTime.js';
// Display helpers shared by the role screens. They only change how stored values look, never the values.

const lowercaseParticles = new Set(['de', 'del', 'la', 'las', 'los', 'y', 'e', 'da', 'van', 'von']);

function titleCase(words: string): string {
  return words
    .toLocaleLowerCase('es-PE')
    .split(/\s+/)
    .filter(Boolean)
    .map((word, index) =>
      index > 0 && lowercaseParticles.has(word) ? word : word.charAt(0).toLocaleUpperCase('es-PE') + word.slice(1),
    )
    .join(' ');
}

/**
 * School rosters store names as «APELLIDOS, NOMBRES» in capitals. Shows them as «Nombres Apellidos».
 * Without a comma the order is unknown, so only the capitalization changes.
 */
export function formatPersonName(raw: string): string {
  const [surnames, given] = raw.split(',', 2).map((part) => part.trim());
  if (given) return titleCase(`${given} ${surnames ?? ''}`);
  return titleCase(raw);
}

/** The first given name, for greetings. */
export function givenName(raw: string): string {
  const comma = raw.indexOf(',');
  const source = comma >= 0 ? raw.slice(comma + 1) : raw;
  return titleCase(source).split(' ')[0] ?? '';
}

/** «MC» for «CORDOVA CCAHUANA, MAYRA»: first given name and first surname. */
export function personInitials(raw: string, fallback = 'E'): string {
  const [surnames, given] = raw.split(',', 2).map((part) => part.trim());
  const words = given ? [given.split(/\s+/)[0], surnames?.split(/\s+/)[0]] : raw.trim().split(/\s+/).slice(0, 2);
  const initials = words
    .filter((word): word is string => Boolean(word))
    .map((word) => word.charAt(0).toLocaleUpperCase('es-PE'))
    .join('');
  return initials || fallback;
}

const shortDate = new Intl.DateTimeFormat('es-PE', { day: 'numeric', month: 'short', timeZone: 'America/Lima' });

function parse(value: string): Date | null {
  // A bare calendar date is read at noon UTC so it is the same day in Lima.
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return new Date(`${value}T12:00:00Z`);
  // Database timestamps («2026-12-02 01:21:43.236290») are UTC, the same reading as RecordedTime.
  const recorded = recordedInstant(value);
  const date = new Date(recorded ?? value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** «2 dic.» in Lima time. Empty when the value is not a date. */
export function formatShortDate(value: string): string {
  const date = parse(value);
  return date ? shortDate.format(date) : '';
}

const fullDate = new Intl.DateTimeFormat('es-PE', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'America/Lima',
});

/** «23 nov. 2026», for records that span school years. Empty when the value is not a date. */
export function formatDate(value: string): string {
  const date = parse(value);
  return date ? fullDate.format(date) : '';
}

/** «12 oct. – 18 dic.» */
export function formatDateRange(start: string, end: string): string {
  return `${formatShortDate(start)} – ${formatShortDate(end)}`;
}

/** The surname that follows «Prof.»: the first surname, or a compound one such as «de la Cruz». */
export function honorificSurname(raw: string): string {
  const comma = raw.indexOf(',');
  const surnames = titleCase(comma >= 0 ? raw.slice(0, comma) : raw).split(' ');
  const particles: string[] = [];
  for (const word of surnames) {
    const lower = word.toLocaleLowerCase('es-PE');
    const particle = lowercaseParticles.has(lower);
    particles.push(particle ? lower : word);
    if (!particle) break;
  }
  return particles.join(' ');
}

const dateTime = new Intl.DateTimeFormat('es-PE', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
  timeZone: 'America/Lima',
});

/** «20 nov. 2026, 16:57» in Lima time. Empty when the value is not a date. */
export function formatDateTime(value: string): string {
  const date = parse(value);
  return date ? dateTime.format(date) : '';
}
