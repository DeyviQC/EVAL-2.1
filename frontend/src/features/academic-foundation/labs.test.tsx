import { renderToStaticMarkup } from 'react-dom/server';
import { labCatalog, labsFor, type Lab } from './labs.js';
import { LabCatalogList, LabViewer } from './LabsWorkspace.js';
import { AppSidebar } from './layout/AppSidebar.js';
import { MobileNavBar } from './layout/MobileNavBar.js';
import { allowedSection } from './role-dashboards.js';

type Case = readonly [string, () => void | Promise<void>];
function assert(value: unknown, message = 'EVAL Lab assertion failed'): asserts value {
  if (!value) throw new Error(message);
}
function rejects(run: () => unknown, message: string) {
  try {
    run();
  } catch {
    return;
  }
  throw new Error(message);
}

const entry = (file: string, topic: string, grade = 1, course = 'Ciencia y Tecnología') => ({
  file,
  title: file,
  question: '¿Qué pasa?',
  course,
  grade,
  topic,
  minutes: 10,
});
const catalog: Lab[] = labCatalog({
  labs: [
    entry('laboratorio-caida-libre.html', 'Movimiento y fuerza'),
    entry('laboratorio-newton.html', 'Movimiento y fuerza'),
    entry('laboratorio-celula.html', 'Organización de los seres vivos'),
    entry('laboratorio-fracciones.html', 'Números', 2, 'Matemática'),
  ],
});
const course = (subject: string, grade: string) => ({ subject, grade });
const noop = async () => {};

export const labCases: readonly Case[] = [
  [
    'the lab catalog accepts only lab files from the simulator folder and complete entries',
    () => {
      assert(catalog.length === 4);
      for (const file of [
        '../index.html',
        'notas.html',
        'Laboratorio-x.html',
        'sub/laboratorio-x.html',
        'laboratorio-x.htm',
      ])
        rejects(() => labCatalog({ labs: [entry(file, 'T')] }), `rejects ${file}`);
      rejects(
        () => labCatalog({ labs: [{ ...entry('laboratorio-x.html', 'T'), minutes: 0 }] }),
        'rejects zero minutes',
      );
      rejects(() => labCatalog({ labs: [{ ...entry('laboratorio-x.html', 'T'), grade: 6 }] }), 'rejects grade 6');
      rejects(() => labCatalog({ labs: [{ ...entry('laboratorio-x.html', 'T'), extra: 1 }] }), 'rejects unknown keys');
      rejects(
        () => labCatalog({ labs: [entry('laboratorio-x.html', 'T'), entry('laboratorio-x.html', 'T')] }),
        'rejects duplicates',
      );
    },
  ],
  [
    'a student sees only the labs of their own grade and courses, grouped by course and topic',
    () => {
      const groups = labsFor(catalog, [course('CIENCIA Y TECNOLOGIA', '1.º'), course('Comunicación', '1.º')]);
      assert(groups.length === 1 && groups[0]!.course === 'Ciencia y Tecnología' && groups[0]!.grade === 1);
      assert(groups[0]!.topics.map((t) => t.topic).join('|') === 'Movimiento y fuerza|Organización de los seres vivos');
      assert(groups[0]!.topics[0]!.labs.length === 2);
      assert(!JSON.stringify(groups).includes('fracciones'), 'no other grade');
    },
  ],
  [
    'a student in a grade without labs gets no labs',
    () => {
      assert(labsFor(catalog, [course('Ciencia y Tecnología', '3.º')]).length === 0);
      assert(labsFor(catalog, []).length === 0);
    },
  ],
  [
    'a teacher sees each grade of their assignments once, without other courses',
    () => {
      const groups = labsFor(catalog, [
        course('Ciencia y Tecnología', '1.º'),
        course('Ciencia y Tecnología', '1.º'),
        course('Matemática', '2.º'),
        course('Arte y Cultura', '1.º'),
      ]);
      assert(groups.map((g) => g.course + g.grade).join('|') === 'Ciencia y Tecnología1|Matemática2');
      assert(groups[0]!.topics.flatMap((t) => t.labs).length === 3, 'no duplicate labs');
    },
  ],
  [
    'only students and teachers may open the labs section',
    () => {
      assert(allowedSection('student', 'labs') && allowedSection('teacher', 'labs'));
      assert(!allowedSection('vice_principal', 'labs') && !allowedSection('director_admin', 'labs'));
    },
  ],
  [
    'the navigation shows Laboratorios only when the shell says the user has labs',
    () => {
      for (const role of ['student', 'teacher'] as const) {
        const props = {
          role,
          selected: null,
          onSelect: () => {},
          onLogout: noop,
          isDark: false,
          onToggleTheme: () => {},
        };
        assert(renderToStaticMarkup(<AppSidebar {...props} showLabs />).includes('Laboratorios'), role + ' sidebar');
        assert(!renderToStaticMarkup(<AppSidebar {...props} />).includes('Laboratorios'), role + ' sidebar hidden');
        assert(
          renderToStaticMarkup(<MobileNavBar role={role} selected={null} onSelect={() => {}} showLabs />).includes(
            'Laboratorios',
          ),
          role + ' mobile',
        );
        assert(
          !renderToStaticMarkup(<MobileNavBar role={role} selected={null} onSelect={() => {}} />).includes(
            'Laboratorios',
          ),
          role + ' mobile hidden',
        );
      }
      const director = renderToStaticMarkup(
        <AppSidebar
          role="director_admin"
          selected={null}
          onSelect={() => {}}
          onLogout={noop}
          isDark={false}
          onToggleTheme={() => {}}
          showLabs
        />,
      );
      assert(!director.includes('Laboratorios'), 'never for the director');
    },
  ],
  [
    'the catalog says it is free practice and lists each lab with its question and duration',
    () => {
      const html = renderToStaticMarkup(
        <LabCatalogList groups={labsFor(catalog, [course('Ciencia y Tecnología', '1.º')])} onOpen={() => {}} />,
      );
      assert(html.includes('Práctica libre: nada se envía al docente.'));
      assert(html.includes('Ciencia y Tecnología · 1.º secundaria'));
      assert(html.includes('Movimiento y fuerza') && html.includes('¿Qué pasa?') && html.includes('~10 min'));
      assert((html.match(/<button/g) ?? []).length === 3, 'one button per lab');
    },
  ],
  [
    'the catalog explains when there are no labs for the user',
    () => {
      assert(
        renderToStaticMarkup(<LabCatalogList groups={[]} onOpen={() => {}} />).includes(
          'Todavía no hay laboratorios para tus cursos.',
        ),
      );
    },
  ],
  [
    'the viewer frames the simulator in EVAL with a way back and the shared tablet reminder',
    () => {
      const html = renderToStaticMarkup(<LabViewer lab={catalog[0]!} onBack={() => {}} />);
      assert(html.includes('Volver a Laboratorios'));
      assert(html.includes('src="/simuladores/laboratorio-caida-libre.html"'));
      assert(html.includes('sandbox="allow-scripts allow-same-origin"'));
      assert(html.includes('title="laboratorio-caida-libre.html"'));
      assert(html.includes('¿Tablet compartida? Toca «Borrar progreso» en el laboratorio antes de empezar.'));
    },
  ],
];
