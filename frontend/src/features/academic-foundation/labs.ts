import { ContractError, exact, text } from './contracts.js';

/** One EVAL Lab simulator, as listed in public/simuladores/catalog.json. */
export type Lab = {
  file: string;
  title: string;
  question: string;
  course: string;
  grade: number;
  topic: string;
  minutes: number;
};
/** `own` marks a grade and course the user studies or teaches; the rest are other grades to explore. */
export type LabGroup = { course: string; grade: number; own: boolean; topics: { topic: string; labs: Lab[] }[] };

const fields = ['file', 'title', 'question', 'course', 'grade', 'topic', 'minutes'] as const;

/** Same file names the server agrees to serve: a flat, lowercase lab page in the simulator folder. */
export const labFilePattern = /^laboratorio-[a-z0-9-]+\.html$/;

export function labCatalog(value: unknown): Lab[] {
  const labs = exact(value, ['labs']).labs;
  if (!Array.isArray(labs)) throw new ContractError();
  const seen = new Set<string>();
  return labs.map((item) => {
    const row = exact(item, fields);
    const file = text(row.file);
    const { grade, minutes } = row;
    if (!labFilePattern.test(file) || seen.has(file)) throw new ContractError();
    if (!Number.isInteger(grade) || (grade as number) < 1 || (grade as number) > 5) throw new ContractError();
    if (!Number.isInteger(minutes) || (minutes as number) < 1 || (minutes as number) > 120) throw new ContractError();
    seen.add(file);
    return {
      file,
      title: text(row.title),
      question: text(row.question),
      course: text(row.course),
      grade: grade as number,
      topic: text(row.topic),
      minutes: minutes as number,
    };
  });
}

/** Compares course names regardless of case and accents ("CIENCIA Y TECNOLOGIA" = "Ciencia y Tecnología"). */
function courseKey(name: string) {
  return name.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

/** "1.º", "1°" or "1" → 1; anything else is not a secondary grade. */
export function gradeNumber(label: string): number | null {
  const match = /^\s*([1-5])(?!\d)/.exec(label);
  return match ? Number(match[1]) : null;
}

/**
 * Every lab, grouped by grade and course. The grades and courses the user already has (a student's
 * enrolled courses or a teacher's assignments) come first; every other grade follows in grade order.
 * It only organizes what is shown; it grants no academic permission.
 */
export function labsFor(catalog: readonly Lab[], courses: readonly { subject: string; grade: string }[]): LabGroup[] {
  const owned = new Set(courses.map((c) => `${gradeNumber(c.grade)}|${courseKey(c.subject)}`));
  const groups = new Map<string, LabGroup>();
  for (const lab of catalog) {
    const key = `${lab.grade}|${courseKey(lab.course)}`;
    let group = groups.get(key);
    if (!group) groups.set(key, (group = { course: lab.course, grade: lab.grade, own: owned.has(key), topics: [] }));
    let topic = group.topics.find((t) => t.topic === lab.topic);
    if (!topic) group.topics.push((topic = { topic: lab.topic, labs: [] }));
    topic.labs.push(lab);
  }
  const all = [...groups.values()];
  const others = all.filter((g) => !g.own).sort((a, b) => a.grade - b.grade);
  return [...all.filter((g) => g.own), ...others];
}
