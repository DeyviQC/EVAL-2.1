import { expect, type Page } from '@playwright/test';

// Shared sign-in for the CI browser checks. Accounts come from the disposable CI database as
// EVAL_SMOKE_ACCOUNTS = {"teacher":{"login":"…","password":"…"},…}.
export type Role = 'director_admin' | 'vice_principal' | 'teacher' | 'student';
export const homes: Record<Role, string> = {
  director_admin: 'Seguimiento académico',
  vice_principal: 'Períodos académicos',
  teacher: 'Cursos y aulas',
  student: 'Mis cursos',
};

export function uiUrl(): string {
  const url = new URL(process.env.EVAL_UI_URL ?? 'https://invalid.test');
  if (url.protocol !== 'https:' || url.hostname !== '127.0.0.1' || !url.port) {
    throw new Error('Approved isolated HTTPS UI/browser trust harness required');
  }
  return url.origin;
}

export function accounts(): Record<Role, { login: string; password: string }> {
  const raw = process.env.EVAL_SMOKE_ACCOUNTS;
  if (!raw) throw new Error('EVAL_SMOKE_ACCOUNTS with one disposable account per role is required');
  const parsed = JSON.parse(raw) as Record<string, { login: string; password: string }>;
  for (const role of Object.keys(homes)) {
    if (!parsed[role]?.login || !parsed[role]?.password) throw new Error(`Smoke account missing for ${role}`);
  }
  return parsed as Record<Role, { login: string; password: string }>;
}

export async function signIn(page: Page, login: string, password: string): Promise<void> {
  await page.goto(uiUrl());
  await expect(page.getByRole('button', { name: 'Ingresar', exact: true })).toBeEnabled();
  await page.getByLabel('Usuario', { exact: true }).fill(login);
  await page.getByLabel('Contraseña', { exact: true }).fill(password);
  const response = page.waitForResponse((r) => new URL(r.url()).pathname === '/auth/login');
  await page.getByRole('button', { name: 'Ingresar', exact: true }).click();
  expect((await response).status()).toBe(200);
}

export async function signInAs(page: Page, role: Role): Promise<void> {
  const { login, password } = accounts()[role];
  await signIn(page, login, password);
  await expect(page.getByText(homes[role], { exact: true }).first()).toBeVisible();
}
