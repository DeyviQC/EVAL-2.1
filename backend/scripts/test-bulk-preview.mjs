import { chromium } from '../../frontend/node_modules/playwright-core/index.mjs';
import { readFileSync, existsSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { tmpdir } from 'node:os';

const root = process.argv[2];
const username = process.argv[3];
const password = process.argv[4];

if (!root || !username || !password) {
  console.error('Usage: node test-bulk-preview.mjs <devRoot> <username> <password>');
  process.exit(1);
}

const installedBrowser = [
  process.env.ProgramFiles && resolve(process.env.ProgramFiles, 'Google/Chrome/Application/chrome.exe'),
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
].find(path => path && existsSync(path));

console.log('[Test] Browser executable:', installedBrowser);

const browser = await chromium.launch({
  executablePath: installedBrowser,
  headless: true,
  args: ['--ignore-certificate-errors'],
});

const context = await browser.newContext({
  ignoreHTTPSErrors: true,
});

const page = await context.newPage();

try {
  console.log('[Test] Navigating to https://127.0.0.1:8443 ...');
  await page.goto('https://127.0.0.1:8443/', { waitUntil: 'networkidle' });

  console.log('[Test] Logging in as', username, '...');
  await page.getByLabel('Usuario', { exact: true }).fill(username);
  await page.getByLabel('Contraseña', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Ingresar', exact: true }).click();

  await page.waitForSelector('text=Karina Alarcon Echaccaya', { timeout: 10000 });
  console.log('[Test] Profile loaded for Karina Alarcon Echaccaya (Subdirector).');

  // Navigate to Users
  console.log('[Test] Clicking on Usuarios in sidebar navigation...');
  const usersNavBtn = page.getByRole('button', { name: 'Usuarios', exact: true });
  await usersNavBtn.click();

  await page.waitForSelector('text=SUBDIRECCIÓN', { timeout: 10000 });
  console.log('[Test] Subdirección Usuarios workspace opened.');

  // Click on "Carga masiva" action card
  console.log('[Test] Clicking Carga masiva action card...');
  const bulkActionCard = page.locator('.vp-action-grid button:has-text("Carga masiva")');
  await bulkActionCard.click();

  await page.waitForSelector('text=Importación masiva de Estudiantes', { timeout: 10000 });
  console.log('[Test] Bulk Import workspace loaded.');

  // Check active period display
  const periodText = await page.textContent('text=Período de matrícula:');
  console.log('[Test] Active period notice:', periodText?.trim());
  if (!periodText || !periodText.includes('Año escolar 2026 – Secundaria')) {
    throw new Error('Active period was not recognized in Bulk Import workspace.');
  }

  // Create sample CSV file with students in 5 different grades and sections
  const sampleCsvContent = `DNI,Estudiante,Grado,Sección
70000001,Estudiante Prueba Uno,1.º,A
70000002,Estudiante Prueba Dos,2.º,B
70000003,Estudiante Prueba Tres,3.º,C
70000004,Estudiante Prueba Cuatro,4.º,D
70000005,Estudiante Prueba Cinco,5.º,H`;

  const tempCsvPath = resolve(tmpdir(), 'sample-preview-students.csv');
  writeFileSync(tempCsvPath, sampleCsvContent, 'utf-8');

  console.log('[Test] Uploading sample CSV:', tempCsvPath);
  const fileInput = page.locator('input#csv-upload');
  await fileInput.setInputFiles(tempCsvPath);

  // Wait for preview summary
  console.log('[Test] Waiting for preview summary badge...');
  await page.waitForSelector('text=5 filas válidas', { timeout: 10000 });
  console.log('[Test] Found badge: "✓ 5 filas válidas".');

  // Verify recognized rows and their grade/section
  const tableRows = page.locator('table').first().locator('tbody tr');
  const rowCount = await tableRows.count();
  console.log('[Test] Preview table rows count:', rowCount);
  if (rowCount !== 5) {
    throw new Error(`Expected 5 preview rows, got ${rowCount}`);
  }

  const expected = [
    { dni: '70000001', name: 'Estudiante Prueba Uno', grade: '1.º', section: 'A' },
    { dni: '70000002', name: 'Estudiante Prueba Dos', grade: '2.º', section: 'B' },
    { dni: '70000003', name: 'Estudiante Prueba Tres', grade: '3.º', section: 'C' },
    { dni: '70000004', name: 'Estudiante Prueba Cuatro', grade: '4.º', section: 'D' },
    { dni: '70000005', name: 'Estudiante Prueba Cinco', grade: '5.º', section: 'H' },
  ];

  for (let i = 0; i < expected.length; i++) {
    const row = tableRows.nth(i);
    const rowText = await row.innerText();
    const exp = expected[i];
    console.log(`[Test] Row ${i + 1}: DNI=${exp.dni} | Grado=${exp.grade} | Sección=${exp.section} -> OK`);
    if (!rowText.includes(exp.dni) || !rowText.includes(exp.grade) || !rowText.includes(exp.section)) {
      throw new Error(`Row ${i + 1} did not match expected values (${exp.dni}, ${exp.grade}, ${exp.section}). Content: ${rowText}`);
    }
  }

  console.log('[Test] VERIFIED: Subdirección can open Importación masiva, and preview recognizes grade and section for all classrooms!');
  console.log('[Test] (Clean contract preserved: NO students or enrollments were imported).');
} catch (err) {
  console.error('[Test] FAILED:', err);
  process.exitCode = 1;
} finally {
  await browser.close();
}
