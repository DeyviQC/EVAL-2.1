import AxeBuilder from '@axe-core/playwright';
import { test, expect, type Page } from '@playwright/test';
import { homes, signInAs, uiUrl, type Role } from './session.js';

// Accessibility gate: axe (WCAG 2.1 A and AA) on the sign-in screen and each role's main screens.
// Serious and critical violations fail; moderate and minor ones are printed for later.
const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];
const BLOCKING = new Set(['serious', 'critical']);

async function expectAccessible(page: Page, screen: string): Promise<void> {
  // Move the pointer off the content so hover styles from the last click do not skew contrast.
  await page.mouse.move(0, 0);
  // Measure the settled screen, not a dialog or card halfway through its entrance animation.
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => a.playState !== 'running' || a.effect?.getTiming().iterations === Infinity),
  );
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  const describe = (v: (typeof violations)[number]) =>
    `${v.impact} ${v.id}: ${v.help}\n${v.nodes
      .slice(0, 8)
      .map(
        (n) =>
          `    - ${n.target.join(' ')} "${(n.html ?? '').replace(/\s+/g, ' ').slice(0, 90)}" ${n.any[0]?.message ?? ''}`,
      )
      .join('\n')}`;
  const advisory = violations.filter((v) => !BLOCKING.has(v.impact ?? ''));
  if (advisory.length) console.log(`[axe advisory] ${screen}\n  ${advisory.map(describe).join('\n  ')}`);
  expect(violations.filter((v) => BLOCKING.has(v.impact ?? '')).map(describe), screen).toEqual([]);
}

test('sign-in screen', async ({ page }) => {
  await page.goto(uiUrl());
  await expect(page.getByRole('button', { name: 'Ingresar', exact: true })).toBeEnabled();
  await expectAccessible(page, 'sign-in');
});

for (const role of Object.keys(homes) as Role[]) {
  test(`${role} home`, async ({ page }) => {
    await signInAs(page, role);
    await expectAccessible(page, `${role} home`);
  });
}

// Deeper screens need one activity with one delivery (the CI browser fixture creates them).
test('student activity', async ({ page }) => {
  await signInAs(page, 'student');
  await page.getByRole('button', { name: 'Tareas', exact: true }).first().click();
  await page
    .getByRole('button', { name: /^Abrir tarea / })
    .first()
    .click();
  const dialog = page.getByRole('dialog', { name: 'Detalle de tarea' });
  // Measure the loaded activity: its action button stays disabled until the activity arrives.
  await expect(dialog.getByRole('button', { name: /^(Entregar ahora|Actualizar entrega|Ver entrega)$/ })).toBeEnabled();
  await expectAccessible(page, 'student activity');
});

test('teacher deliveries', async ({ page }) => {
  await signInAs(page, 'teacher');
  await page.getByRole('button', { name: 'Tareas y entregas', exact: true }).first().click();
  await page
    .getByRole('button', { name: /^\d+\.º$/ })
    .first()
    .click();
  await page
    .getByRole('button', { name: /^Sección / })
    .first()
    .click();
  await page.getByRole('button', { name: 'Ver entregas', exact: true }).first().click();
  await expect(page.getByText('Entregas y calificaciones', { exact: false }).first()).toBeVisible();
  await expectAccessible(page, 'teacher deliveries');
});

test('vice_principal home at phone width keeps an icon-only search button with a name', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signInAs(page, 'vice_principal');
  const search = page.locator('header button[aria-keyshortcuts="Control+K"]');
  await expect(search).toHaveAccessibleName(/^Buscar/);
  expect((await search.boundingBox())?.width).toBe(44);
  await expectAccessible(page, 'vice_principal home (phone)');
});

test('privacy notice opened from the sign-in screen', async ({ page }) => {
  await page.goto(uiUrl());
  await page.getByRole('button', { name: 'Privacidad', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Aviso de privacidad' })).toContainText(
    'Borrador pendiente de aprobación',
  );
  await expectAccessible(page, 'privacy notice');
});
