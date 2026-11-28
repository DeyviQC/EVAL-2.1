import { test, expect } from '@playwright/test';
import { accounts, homes, signIn, type Role } from './session.js';

// CI smoke test: each role signs in through the real login screen, sees its own home, the
// student cannot reach teacher work, and sign-out ends the session.
for (const role of Object.keys(homes) as Role[]) {
  test(`${role} signs in, sees its own home and signs out`, async ({ page }) => {
    const account = accounts()[role];
    await signIn(page, account.login, account.password);
    await expect(page.getByText(homes[role], { exact: true }).first()).toBeVisible();
    for (const [other, label] of Object.entries(homes)) {
      if (other !== role) await expect(page.getByText(label, { exact: true })).toHaveCount(0);
    }
    await page.getByRole('button', { name: 'Cerrar sesión', exact: true }).first().click();
    await expect(page.getByRole('button', { name: 'Ingresar', exact: true })).toBeVisible();
    const session = await page.evaluate(async () => (await fetch('/auth/session', { cache: 'no-store' })).json());
    expect(session.authenticated).toBe(false);
  });
}

test('a student cannot open teacher work', async ({ page }) => {
  const { login, password } = accounts().student;
  await signIn(page, login, password);
  await expect(page.getByText(homes.student, { exact: true }).first()).toBeVisible();
  await expect(page.getByText(homes.teacher, { exact: true })).toHaveCount(0);
  // The server refuses staff work to a student, whatever the screen shows (the user directory is
  // director/vice-principal only; the permission matrix covers every route and role).
  const status = await page.evaluate(async () => (await fetch('/users', { cache: 'no-store' })).status);
  expect(status).toBe(403);
});
