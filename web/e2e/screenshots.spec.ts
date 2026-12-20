import { expect, Page, test } from '@playwright/test';
import { API } from './people';

// Takes the README screenshots from the running stack. Skipped in normal runs.
//   docker compose --profile e2e run --rm -e SCREENSHOTS=1 -v ./docs/screenshots:/screenshots e2e

const dir = process.env.SCREENSHOT_DIR ?? '/screenshots';

test.skip(process.env.SCREENSHOTS !== '1', 'set SCREENSHOTS=1 to update the README screenshots');
test.use({ viewport: { width: 1280, height: 900 } });

test.beforeEach(async ({ request }) => {
  expect((await request.post(`${API}/admin/reset`)).status()).toBe(200);
});

const browserOf = (page: Page, person: 'Ana' | 'Ben') => page.getByRole('region', { name: `${person}'s browser` });
const twoBrowsers = (page: Page) => page.getByRole('region', { name: 'Two browsers' });

/** Both open ticket 1; Ben raises the priority; Ana assigns it to herself and saves. */
async function anaSavesFirst(page: Page, query: string) {
  await page.goto(`/?${query}`);
  for (const person of ['Ana', 'Ben'] as const) {
    await browserOf(page, person).getByRole('button', { name: `Open ticket 1 as ${person}` }).click();
    await expect(browserOf(page, person).getByTestId('form-version')).toContainText('version 1');
  }
  await browserOf(page, 'Ben').getByLabel('Priority').selectOption('urgent');
  await browserOf(page, 'Ana').getByLabel('Assignee').fill('Ana');
  await browserOf(page, 'Ana').getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByTestId('stored-version')).toHaveText('version 2');
  return browserOf(page, 'Ben');
}

test('first screen', async ({ page }) => {
  await page.goto('/?strategy=conditional-409');
  await expect(browserOf(page, 'Ben').getByRole('button', { name: 'Open ticket 1 as Ben' })).toBeVisible();
  await page.screenshot({ path: `${dir}/01-split-view.png` });
});

test('silent overwrite with last-write-wins', async ({ page }) => {
  const ben = await anaSavesFirst(page, 'strategy=last-write-wins');
  await ben.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Verdict' })).toHaveAttribute('data-verdict', 'lost');
  await twoBrowsers(page).screenshot({ path: `${dir}/02-silent-overwrite.png` });
});

test('conflict view with conditional-409', async ({ page }) => {
  const ben = await anaSavesFirst(page, 'strategy=conditional-409');
  await ben.getByRole('button', { name: 'Save', exact: true }).click();
  await ben.getByRole('button', { name: 'Compare side by side' }).click();
  await expect(ben.getByRole('table', { name: /fields that differ/i })).toBeVisible();
  await ben.screenshot({ path: `${dir}/03-conflict-view.png` });
});

test('refetch trap', async ({ page }) => {
  const ben = await anaSavesFirst(page, 'strategy=conditional-409&trap=on');
  await ben.getByRole('button', { name: 'Ben comes back to this tab' }).click();
  await expect(ben.getByText(/the server now has version 2/)).toBeVisible();
  await ben.screenshot({ path: `${dir}/04-refetch-trap.png` });
});

test('race results', async ({ page }) => {
  await page.goto('/?strategy=conditional-409');
  const race = page.getByRole('region', { name: /race results/i });
  await expect(race.getByRole('table', { name: 'All race runs' })).toBeVisible();
  await race.screenshot({ path: `${dir}/05-race-results.png` });
});
