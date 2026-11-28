import { test, expect, type Page } from '@playwright/test';

// CI smoke test: each role signs in through the real login screen, sees its own home, the
// student cannot reach teacher work, and sign-out ends the session. Accounts come from the
// disposable CI database as EVAL_SMOKE_ACCOUNTS = {"teacher":{"login":"…","password":"…"},…}.
type Role = 'director_admin' | 'vice_principal' | 'teacher' | 'student';
const homes: Record<Role, string> = {
  director_admin: 'Seguimiento académico',
  vice_principal: 'Períodos académicos',
  teacher: 'Cursos y aulas',
  student: 'Mis cursos',
};

function uiUrl(): string {
  const url = new URL(process.env.EVAL_UI_URL ?? 'https://invalid.test');
  if (url.protocol !== 'https:' || url.hostname !== '127.0.0.1' || !url.port) {
    throw new Error('Approved isolated HTTPS UI/browser trust harness required');
  }
  return url.origin;
}

function accounts(): Record<Role, { login: string; password: string }> {
  const raw = process.env.EVAL_SMOKE_ACCOUNTS;
  if (!raw) throw new Error('EVAL_SMOKE_ACCOUNTS with one disposable account per role is required');
  const parsed = JSON.parse(raw) as Record<string, { login: string; password: string }>;
  for (const role of Object.keys(homes)) {
    if (!parsed[role]?.login || !parsed[role]?.password) throw new Error(`Smoke account missing for ${role}`);
  }
  return parsed as Record<Role, { login: string; password: string }>;
}

async function signIn(page: Page, login: string, password: string): Promise<void> {
  await page.goto(uiUrl());
  await expect(page.getByRole('button', { name: 'Ingresar', exact: true })).toBeEnabled();
  await page.getByLabel('Usuario', { exact: true }).fill(login);
  await page.getByLabel('Contraseña', { exact: true }).fill(password);
  const response = page.waitForResponse((r) => new URL(r.url()).pathname === '/auth/login');
  await page.getByRole('button', { name: 'Ingresar', exact: true }).click();
  expect((await response).status()).toBe(200);
}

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
