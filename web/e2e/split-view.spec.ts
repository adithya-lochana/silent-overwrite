import { expect, Page, test } from '@playwright/test';
import { API } from './people';

// The same story as the two-window scenarios, with Ana and Ben side by side on
// one page. Each panel has its own query client, so it behaves like its own
// browser; "comes back to this tab" refetches only that panel.

test.beforeEach(async ({ request }) => {
  expect((await request.post(`${API}/admin/reset`)).status()).toBe(200);
});

const browserOf = (page: Page, person: 'Ana' | 'Ben') => page.getByRole('region', { name: `${person}'s browser` });

async function storedTicket(request: import('@playwright/test').APIRequestContext) {
  return (await request.get(`${API}/records/1`)).json();
}

/** Both open ticket 1; Ben raises the priority; Ana assigns it to herself and saves. */
async function anaSavesFirst(page: Page, query: string) {
  await page.goto(`/?${query}`);
  for (const person of ['Ana', 'Ben'] as const) {
    await browserOf(page, person).getByRole('button', { name: `Open ticket 1 as ${person}` }).click();
    await expect(browserOf(page, person).getByTestId('form-version')).toContainText('version 1');
  }
  const ana = browserOf(page, 'Ana');
  const ben = browserOf(page, 'Ben');
  await ben.getByLabel('Priority').selectOption('urgent');
  await ana.getByLabel('Assignee').fill('Ana');
  await ana.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(ana.getByRole('status')).toContainText('Saved');
  await expect(page.getByTestId('stored-version')).toHaveText('version 2');
  // Ben's browser has not heard of Ana's save.
  await expect(ben.getByTestId('form-version')).toContainText('version 1');
  await expect(ben.getByText(/behind the server \(version 2\)/)).toBeVisible();
  return { ana, ben };
}

const verdictOf = (page: Page) => page.getByRole('region', { name: 'Verdict' });
const timelineEntries = (page: Page) => page.getByRole('region', { name: 'Timeline' }).getByRole('listitem');

test("split view, last-write-wins: the timeline marks Ben's save as overwriting Ana's change", async ({ page, request }) => {
  const { ben } = await anaSavesFirst(page, 'strategy=last-write-wins');

  await ben.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(ben.getByRole('status')).toContainText('version 3');

  const entries = timelineEntries(page);
  await expect(entries).toHaveCount(2);
  await expect(entries.nth(0)).toHaveAttribute('data-outcome', 'saved');
  await expect(entries.nth(0)).toContainText('Ana saved: sent version 1 → 200');
  await expect(entries.nth(1)).toHaveAttribute('data-outcome', 'overwrote');
  // The outcome is written out, not shown by colour alone.
  await expect(entries.nth(1)).toContainText('Ben');
  await expect(entries.nth(1)).toContainText('Saved, overwrote a change');
  await expect(entries.nth(1)).toContainText('Ben saved: sent version 1 → 200, with no error.');
  await expect(entries.nth(1)).toContainText("It overwrote Ana's change to assignee.");
  await expect(verdictOf(page)).toHaveAttribute('data-verdict', 'lost');
  await expect(verdictOf(page)).toContainText('the server now has empty');
  expect(await storedTicket(request)).toMatchObject({ version: 3, assignee: '', priority: 'urgent' });
});

test('split view: Ben gets the conflict view in his own browser and keeps both changes', async ({ page, request }) => {
  const { ana, ben } = await anaSavesFirst(page, 'strategy=conditional-409');

  await ben.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(ben.getByRole('heading', { name: /someone else saved/i })).toBeVisible();
  await expect(ana.getByRole('heading', { name: /someone else saved/i })).toHaveCount(0);
  await expect(timelineEntries(page).nth(1)).toHaveAttribute('data-outcome', 'refused');
  await expect(timelineEntries(page).nth(1)).toContainText('Refused');
  await expect(timelineEntries(page).nth(1)).toContainText('Ben saved: sent version 1 → 409');

  await ben.getByRole('button', { name: 'Keep mine' }).click();
  await expect(ben.getByRole('status')).toContainText('version 3');
  await expect(timelineEntries(page).nth(2)).toHaveAttribute('data-outcome', 'saved');
  await expect(verdictOf(page)).toHaveAttribute('data-verdict', 'protected');
  expect(await storedTicket(request)).toMatchObject({ version: 3, assignee: 'Ana', priority: 'urgent' });
});

test.describe('split view: the refetch trap with "Ben comes back to this tab" (conditional-409)', () => {
  async function run(page: Page, trap: boolean) {
    const puts: string[] = [];
    page.on('request', (r) => {
      if (r.method() === 'PUT') puts.push(r.postData() ?? '');
    });
    const { ben } = await anaSavesFirst(page, `strategy=conditional-409${trap ? '&trap=on' : ''}`);

    await ben.getByRole('button', { name: 'Ben comes back to this tab' }).click();
    await expect(ben.getByText(/the server now has version 2/)).toBeVisible();
    await ben.getByRole('button', { name: 'Save', exact: true }).click();
    return { ben, benPut: () => JSON.parse(puts[1] ?? '{}') };
  }

  test("trap on: Ben's stale save returns 200 and Ana's change is lost", async ({ page, request }) => {
    const { ben, benPut } = await run(page, true);

    await expect(ben.getByRole('status')).toContainText('Saved');
    expect(benPut().version).toBe(2);
    expect(await storedTicket(request)).toMatchObject({ priority: 'urgent', assignee: '' });
    await expect(page.getByText('was: Ana')).toBeVisible();
    await expect(verdictOf(page)).toHaveAttribute('data-verdict', 'lost');
  });

  test("trap off: the same steps give a conflict, and Ana's change is kept", async ({ page, request }) => {
    const { ben, benPut } = await run(page, false);

    await expect(ben.getByRole('heading', { name: /someone else saved/i })).toBeVisible();
    expect(benPut().version).toBe(1);
    expect(await storedTicket(request)).toMatchObject({ assignee: 'Ana', priority: 'high' });
    await expect(verdictOf(page)).toHaveAttribute('data-verdict', 'protected');
  });
});

test("split view: a save in one browser does not change the other browser's form", async ({ page }) => {
  const { ben } = await anaSavesFirst(page, 'strategy=conditional-409');

  // The server and Ana's browser are at version 2 with Ana's assignee; Ben's form is unchanged.
  await expect(page.getByTestId('stored-version')).toHaveText('version 2');
  await expect(ben.getByLabel('Assignee')).toHaveValue('');
  await expect(ben.getByLabel('Priority')).toHaveValue('urgent');
  await expect(ben.getByTestId('holds-version')).toHaveText('holds version 1');
});

test.describe('strategy card: what each strategy runs and whether it protects saves', () => {
  const cases = [
    ['last-write-wins', 'Does not protect saves', 'WHERE id = :id'],
    ['app-compare', 'Does not protect saves', 'SELECT * FROM ticket WHERE id = :id'],
    ['orm-version-column', 'Does not protect saves', 'WHERE id = :id'],
    ['conditional-409', 'Protects saves', 'WHERE id = :id AND version = :expected'],
    ['etag-412', 'Protects saves', 'WHERE id = :id AND version = :expected'],
  ] as const;

  for (const [name, protects, where] of cases) {
    test(name, async ({ page }) => {
      await page.goto('/?strategy=last-write-wins');
      await page.getByRole('radio', { name }).click();
      const card = page.getByRole('region', { name: `How ${name} saves` });
      await expect(card.getByTestId('protects-label')).toHaveText(protects);
      await expect(card.locator('pre')).toContainText(where);
      await expect(page).toHaveURL(new RegExp(`strategy=${name}`));
    });
  }
});
