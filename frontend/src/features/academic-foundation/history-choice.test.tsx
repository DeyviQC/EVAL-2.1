import { renderToStaticMarkup } from 'react-dom/server';
import { HistoryWorkspace } from './HistoryWorkspace.js';
import type { AcademicClient } from './api.js';
const assert = (value: unknown, message: string) => {
  if (!value) throw Error(message);
};
const client = {} as AcademicClient;
const render = (kinds: ('enrollments' | 'assignments')[], studentView = false) =>
  renderToStaticMarkup(
    <HistoryWorkspace client={client} kinds={kinds} onExpired={() => {}} studentView={studentView} />,
  );
export const historyChoiceCases: [string, () => void][] = [
  [
    'staff history shows the kinds as described options instead of internal names',
    () => {
      const html = render(['assignments', 'enrollments']);
      assert(html.includes('role="radiogroup"'), 'radiogroup missing');
      assert(html.includes('¿Qué quieres revisar?'), 'question missing');
      assert(html.includes('Cursos y docentes') && html.includes('Qué docente dicta cada curso'), 'courses option');
      assert(html.includes('Estudiantes por aula') && html.includes('En qué grado y sección'), 'students option');
      assert(!html.includes('Tipo de historial') && !html.includes('Consultar historial'), 'old controls remain');
      assert(!html.includes('>Asignaciones<') && !html.includes('>Matrículas<'), 'internal names remain');
    },
  ],
  [
    'the search names only what the chosen history kind can match',
    () => {
      const courses = render(['assignments', 'enrollments']);
      assert(courses.includes('Buscar curso, docente o aula'), 'courses search label');
      assert(!courses.includes('Buscar curso, docente, estudiante o aula'), 'mixed label remains');
      const students = render(['enrollments', 'assignments']);
      assert(students.includes('Buscar estudiante o aula'), 'students search label');
    },
  ],
  [
    'a single history kind and the student view show no kind choice',
    () => {
      assert(!render(['assignments']).includes('role="radiogroup"'), 'single kind shows choice');
      assert(!render(['enrollments'], true).includes('role="radiogroup"'), 'student sees choice');
    },
  ],
];
