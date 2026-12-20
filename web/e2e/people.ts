import { Browser, expect, Page, Request } from '@playwright/test';

export const API = process.env.E2E_API_URL ?? 'http://localhost:3000';

export interface Person {
  page: Page;
  /** PUT requests this window sent. */
  puts: Request[];
  /** Console errors, including CORS failures. */
  errors: string[];
}

/**
 * One person in one browser window: their own context, so two people really are
 * two separate browsers (separate caches and query clients).
 */
export async function openAs(browser: Browser, user: 'Ana' | 'Ben', strategy: string, trap = false): Promise<Person> {
  const context = await browser.newContext();
  const page = await context.newPage();
  const person: Person = { page, puts: [], errors: [] };
  page.on('request', (r) => {
    if (r.method() === 'PUT') person.puts.push(r);
  });
  page.on('console', (m) => {
    if (m.type() === 'error') person.errors.push(m.text());
  });
  await page.goto(`/?user=${user}&strategy=${strategy}${trap ? '&trap=on' : ''}`);
  await expect(page.getByRole('button', { name: 'Edit ticket 1' })).toBeVisible();
  return person;
}

export async function openTicket(person: Person, id = 1): Promise<void> {
  await person.page.getByRole('button', { name: `Edit ticket ${id}` }).click();
  await expect(person.page.getByTestId('form-version')).toBeVisible();
}

export async function save(person: Person): Promise<void> {
  await person.page.getByRole('button', { name: 'Save', exact: true }).click();
}

/**
 * What the browser does when the user comes back to the window. Playwright pages
 * never lose focus, so the event is sent directly; TanStack Query listens for it.
 */
export async function refocus(person: Person): Promise<void> {
  await person.page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')));
}

/** Errors other than the HTTP status lines the browser logs for 409/412 responses. */
export function unexpectedErrors(person: Person): string[] {
  return person.errors.filter((e) => !/status of (409|412)/.test(e));
}
