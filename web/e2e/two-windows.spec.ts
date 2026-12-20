import { expect, test } from '@playwright/test';
import { API, openAs, openTicket, refocus, save, unexpectedErrors } from './people';

// Every scenario: Ana and Ben open ticket 1 in two windows. Ana assigns it to
// herself and saves. Ben, whose form still holds the old ticket, raises the
// priority and saves. The strategy decides what happens to Ana's change.

test.beforeEach(async ({ request }) => {
  expect((await request.post(`${API}/admin/reset`)).status()).toBe(200);
});

async function storedTicket(request: import('@playwright/test').APIRequestContext) {
  return (await request.get(`${API}/records/1`)).json();
}

test('last-write-wins: Ben silently erases Ana\'s change and nobody sees an error', async ({ browser, request }) => {
  const ana = await openAs(browser, 'Ana', 'last-write-wins');
  const ben = await openAs(browser, 'Ben', 'last-write-wins');
  await openTicket(ana);
  await openTicket(ben);

  await ana.page.getByLabel('Assignee').fill('Ana');
  await save(ana);
  await expect(ana.page.getByRole('status')).toContainText('Saved');

  await ben.page.getByLabel('Priority').selectOption('urgent');
  await save(ben);
  await expect(ben.page.getByRole('status')).toContainText('Saved');

  await expect(ben.page.getByRole('alert')).toHaveCount(0);
  expect(await storedTicket(request)).toMatchObject({ priority: 'urgent', assignee: '' });
});

test('app-compare, slow manual saves: Ben gets the conflict view (409)', async ({ browser, request }) => {
  const ana = await openAs(browser, 'Ana', 'app-compare');
  const ben = await openAs(browser, 'Ben', 'app-compare');
  await openTicket(ana);
  await openTicket(ben);

  await ana.page.getByLabel('Assignee').fill('Ana');
  await save(ana);
  await expect(ana.page.getByRole('status')).toContainText('Saved');

  await ben.page.getByLabel('Priority').selectOption('urgent');
  await save(ben);

  await expect(ben.page.getByRole('alert')).toContainText('409');
  expect(await storedTicket(request)).toMatchObject({ assignee: 'Ana', priority: 'high' });
});

test.describe('conditional-409: the stale save is refused and Ben resolves it', () => {
  async function benGetsConflict(browser: import('@playwright/test').Browser) {
    const ana = await openAs(browser, 'Ana', 'conditional-409');
    const ben = await openAs(browser, 'Ben', 'conditional-409');
    await openTicket(ana);
    await openTicket(ben);

    await ana.page.getByLabel('Assignee').fill('Ana');
    await save(ana);
    await expect(ana.page.getByRole('status')).toContainText('Saved');

    await ben.page.getByLabel('Priority').selectOption('urgent');
    await save(ben);
    await expect(ben.page.getByRole('heading', { name: /someone else saved/i })).toBeVisible();
    return { ana, ben };
  }

  test('Ben keeps his input, and only one PUT is sent until he chooses', async ({ browser }) => {
    const { ben } = await benGetsConflict(browser);

    await expect(ben.page.getByLabel('Priority')).toHaveValue('urgent');
    await expect(ben.page.getByRole('alert')).toContainText('409');
    await ben.page.waitForTimeout(500);
    expect(ben.puts).toHaveLength(1);
  });

  test('keep mine: both changes end up saved', async ({ browser, request }) => {
    const { ben } = await benGetsConflict(browser);

    await ben.page.getByRole('button', { name: 'Keep mine' }).click();
    await expect(ben.page.getByRole('status')).toContainText('version 3');

    expect(ben.puts).toHaveLength(2);
    expect(await storedTicket(request)).toMatchObject({ assignee: 'Ana', priority: 'urgent', version: 3 });
  });

  test('take theirs: Ben\'s change is dropped and nothing more is saved', async ({ browser, request }) => {
    const { ben } = await benGetsConflict(browser);

    await ben.page.getByRole('button', { name: 'Take theirs' }).click();
    await expect(ben.page.getByRole('status')).toContainText('dropped');

    await expect(ben.page.getByLabel('Assignee')).toHaveValue('Ana');
    expect(ben.puts).toHaveLength(1);
    expect(await storedTicket(request)).toMatchObject({ assignee: 'Ana', priority: 'high', version: 2 });
  });

  test('compare: both versions of every changed field are shown', async ({ browser }) => {
    const { ben } = await benGetsConflict(browser);

    await ben.page.getByRole('button', { name: 'Compare side by side' }).click();
    const table = ben.page.getByRole('table', { name: /fields that differ/i });
    await expect(table.getByRole('row', { name: /priority/i })).toContainText('urgent');
    await expect(table.getByRole('row', { name: /priority/i })).toContainText('high');
    await expect(table.getByRole('row', { name: /assignee/i })).toContainText('Ana');
    await expect(table.getByRole('row', { name: /title/i })).toHaveCount(0);
  });

  test('the conflict choices work from the keyboard', async ({ browser, request }) => {
    const { ben } = await benGetsConflict(browser);

    await expect(ben.page.getByRole('heading', { name: /someone else saved/i })).toBeFocused();
    await ben.page.keyboard.press('Tab');
    await expect(ben.page.getByRole('button', { name: 'Keep mine' })).toBeFocused();
    await ben.page.keyboard.press('Enter');
    await expect(ben.page.getByRole('status')).toContainText('version 3');
    expect(await storedTicket(request)).toMatchObject({ assignee: 'Ana', priority: 'urgent' });
  });
});

test('etag-412 across origins: saves work with no CORS error, a stale save gets 412', async ({ browser, request }) => {
  const ana = await openAs(browser, 'Ana', 'etag-412');
  const ben = await openAs(browser, 'Ben', 'etag-412');
  await openTicket(ana);
  await openTicket(ben);

  await ana.page.getByLabel('Assignee').fill('Ana');
  await save(ana);
  await expect(ana.page.getByRole('status')).toContainText('Saved');
  expect(ana.puts[0].headers()['if-match']).toBe('"1"');

  await ben.page.getByLabel('Priority').selectOption('urgent');
  await save(ben);
  await expect(ben.page.getByRole('alert')).toContainText('412');

  expect(unexpectedErrors(ana)).toEqual([]);
  expect(unexpectedErrors(ben)).toEqual([]);
  expect(await storedTicket(request)).toMatchObject({ assignee: 'Ana', priority: 'high' });
});

test.describe('the refetch trap, with a correct backend (conditional-409)', () => {
  async function run(browser: import('@playwright/test').Browser, trap: boolean) {
    const ana = await openAs(browser, 'Ana', 'conditional-409');
    const ben = await openAs(browser, 'Ben', 'conditional-409', trap);
    await openTicket(ana);
    await openTicket(ben);
    await ben.page.getByLabel('Priority').selectOption('urgent');

    await ana.page.getByLabel('Assignee').fill('Ana');
    await save(ana);
    await expect(ana.page.getByRole('status')).toContainText('Saved');

    // Ben comes back to his window: the ticket query refetches in the background.
    await refocus(ben);
    await expect(ben.page.getByText(/the server now has version 2/)).toBeVisible();

    await save(ben);
    return ben;
  }

  test('trap on: Ben\'s stale save returns 200 and Ana\'s change is lost', async ({ browser, request }) => {
    const ben = await run(browser, true);

    await expect(ben.page.getByRole('status')).toContainText('Saved');
    expect(JSON.parse(ben.puts[0].postData() ?? '{}').version).toBe(2);
    expect(await storedTicket(request)).toMatchObject({ priority: 'urgent', assignee: '' });
  });

  test('trap off: the same steps give a conflict, and Ana\'s change is kept', async ({ browser, request }) => {
    const ben = await run(browser, false);

    await expect(ben.page.getByRole('heading', { name: /someone else saved/i })).toBeVisible();
    expect(JSON.parse(ben.puts[0].postData() ?? '{}').version).toBe(1);
    expect(await storedTicket(request)).toMatchObject({ assignee: 'Ana', priority: 'high' });
  });
});
