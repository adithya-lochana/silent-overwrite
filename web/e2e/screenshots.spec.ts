import { expect, test } from '@playwright/test';
import { API, openAs, openTicket, refocus, save } from './people';

// Takes the README screenshots from the running stack. Skipped in normal runs.
//   docker compose --profile e2e run --rm -e SCREENSHOTS=1 -v ./docs/screenshots:/screenshots e2e

const dir = process.env.SCREENSHOT_DIR ?? '/screenshots';

test.skip(process.env.SCREENSHOTS !== '1', 'set SCREENSHOTS=1 to update the README screenshots');
test.use({ viewport: { width: 1100, height: 900 } });

test.beforeEach(async ({ request }) => {
  expect((await request.post(`${API}/admin/reset`)).status()).toBe(200);
});

test('ticket list and pickers', async ({ browser }) => {
  const ana = await openAs(browser, 'Ana', 'conditional-409');
  await ana.page.setViewportSize({ width: 1100, height: 520 });
  await ana.page.screenshot({ path: `${dir}/01-ticket-list.png` });
});

test('silent overwrite with last-write-wins', async ({ browser }) => {
  const ana = await openAs(browser, 'Ana', 'last-write-wins');
  const ben = await openAs(browser, 'Ben', 'last-write-wins');
  await ben.page.setViewportSize({ width: 1100, height: 1000 });
  await openTicket(ana);
  await openTicket(ben);

  await ana.page.getByLabel('Assignee').fill('Ana');
  await save(ana);
  await expect(ana.page.getByRole('status')).toContainText('Saved');

  await ben.page.getByLabel('Priority').selectOption('urgent');
  await save(ben);
  await expect(ben.page.getByRole('status')).toContainText('Saved');
  // The list refreshed after Ben's save: assignee is empty again, no error anywhere.
  await expect(ben.page.getByRole('row').nth(1)).toContainText('urgent');
  await ben.page.screenshot({ path: `${dir}/02-silent-overwrite.png`, fullPage: true });
});

test('conflict view with conditional-409', async ({ browser }) => {
  const ana = await openAs(browser, 'Ana', 'conditional-409');
  const ben = await openAs(browser, 'Ben', 'conditional-409');
  await openTicket(ana);
  await openTicket(ben);

  await ana.page.getByLabel('Assignee').fill('Ana');
  await save(ana);
  await expect(ana.page.getByRole('status')).toContainText('Saved');

  await ben.page.getByLabel('Priority').selectOption('urgent');
  await save(ben);
  await ben.page.getByRole('button', { name: 'Compare side by side' }).click();
  const edit = ben.page.locator('section.edit');
  await expect(edit.getByRole('table', { name: /fields that differ/i })).toBeVisible();
  await edit.screenshot({ path: `${dir}/03-conflict-view.png` });
});

test('refetch trap', async ({ browser }) => {
  const ana = await openAs(browser, 'Ana', 'conditional-409');
  const ben = await openAs(browser, 'Ben', 'conditional-409', true);
  await openTicket(ana);
  await openTicket(ben);
  await ben.page.getByLabel('Priority').selectOption('urgent');

  await ana.page.getByLabel('Assignee').fill('Ana');
  await save(ana);
  await expect(ana.page.getByRole('status')).toContainText('Saved');

  await refocus(ben);
  await expect(ben.page.getByText(/the server now has version 2/)).toBeVisible();
  await ben.page.locator('section.edit').screenshot({ path: `${dir}/04-refetch-trap.png` });
});
