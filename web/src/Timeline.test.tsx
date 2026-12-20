import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { Ticket } from './api';
import { App } from './App';
import type { TimelineEntry } from './timeline';
import { verdictFor } from './verdict';
import { strategies, stubFetch, ticket } from './test/fake-api';

/** One stored ticket; each save follows the rule of the strategy in the URL. */
function server() {
  const state = { current: ticket() as Ticket };
  stubFetch((url, init) => {
    if (url.pathname === '/strategies') return { body: strategies };
    if (url.pathname === '/records') return { body: [state.current] };
    const etag = { ETag: `"${state.current.version}"` };
    if (init?.method !== 'PUT') return { body: state.current, headers: etag };

    const { version, ...fields } = JSON.parse(String(init.body));
    const strategy = url.searchParams.get('strategy');
    const stale = { current: state.current };
    if (strategy === 'conditional-409' && version !== state.current.version) return { status: 409, body: stale };
    if (strategy === 'etag-412') {
      const ifMatch = new Headers(init.headers).get('If-Match');
      if (ifMatch !== `"${state.current.version}"`) return { status: 412, body: stale };
    }
    state.current = { ...state.current, ...fields, version: state.current.version + 1 };
    return { body: state.current, headers: { ETag: `"${state.current.version}"` } };
  });
  return state;
}

function renderAt(query: string) {
  window.history.replaceState(null, '', `/?${query}`);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <App />
    </QueryClientProvider>,
  );
}

const browserOf = (person: string) => screen.getByRole('region', { name: `${person}'s browser` });
const timeline = () => screen.getByRole('region', { name: 'Timeline' });
const entries = () => within(timeline()).queryAllByRole('listitem');

/** Both open ticket 1; Ben raises the priority; Ana assigns it to herself and saves; Ben saves. */
async function story({ benComesBack = false } = {}) {
  for (const person of ['Ana', 'Ben']) {
    await userEvent.click(within(browserOf(person)).getByRole('button', { name: `Open ticket 1 as ${person}` }));
    await within(browserOf(person)).findByTestId('form-version');
  }
  await userEvent.selectOptions(within(browserOf('Ben')).getByLabelText('Priority'), 'urgent');
  await userEvent.type(within(browserOf('Ana')).getByLabelText('Assignee'), 'Ana');
  await userEvent.click(within(browserOf('Ana')).getByRole('button', { name: 'Save' }));
  await within(browserOf('Ana')).findByText(/now at version 2/);
  if (benComesBack) {
    await userEvent.click(within(browserOf('Ben')).getByRole('button', { name: 'Ben comes back to this tab' }));
    await within(browserOf('Ben')).findByText(/the server now has version 2/);
  }
  await userEvent.click(within(browserOf('Ben')).getByRole('button', { name: 'Save' }));
}

describe('timeline', () => {
  it('starts empty', () => {
    server();
    renderAt('strategy=last-write-wins');
    expect(within(timeline()).getByText(/no saves yet/i)).toBeInTheDocument();
  });

  it("last-write-wins: Ben's save is marked as overwriting Ana's change, not as a plain success", async () => {
    server();
    renderAt('strategy=last-write-wins');
    await story();

    await within(browserOf('Ben')).findByText(/now at version 3/);
    const [first, second] = entries();
    expect(first).toHaveAttribute('data-outcome', 'saved');
    expect(first).toHaveTextContent('Ana saved: sent version 1 → 200. The ticket is now at version 2.');
    expect(second).toHaveAttribute('data-outcome', 'overwrote');
    expect(second).toHaveTextContent('Saved, overwrote a change');
    expect(second).toHaveTextContent("Ben saved: sent version 1 → 200, with no error. It overwrote Ana's change to assignee.");
  });

  it('conditional-409: the second save is refused (409)', async () => {
    server();
    renderAt('strategy=conditional-409');
    await story();

    await within(browserOf('Ben')).findByRole('heading', { name: /someone else saved/i });
    const second = entries()[1];
    expect(second).toHaveAttribute('data-outcome', 'refused');
    expect(second).toHaveTextContent('Ben saved: sent version 1 → 409. The server refused the stale save');
  });

  it('etag-412: the second save is refused (412)', async () => {
    server();
    renderAt('strategy=etag-412');
    await story();

    await within(browserOf('Ben')).findByRole('heading', { name: /someone else saved/i });
    const second = entries()[1];
    expect(second).toHaveAttribute('data-outcome', 'refused');
    expect(second).toHaveTextContent('→ 412');
  });

  it("refetch trap: shows Ben's refetch, then a save that sent version 2 from a version 1 form and overwrote Ana", async () => {
    server();
    renderAt('strategy=conditional-409&trap=on');
    await story({ benComesBack: true });

    await within(browserOf('Ben')).findByText(/now at version 3/);
    const [, refetch, save] = entries();
    expect(refetch).toHaveAttribute('data-outcome', 'refetched');
    expect(refetch).toHaveTextContent("Ben's browser refetched the ticket in the background and now holds version 2.");
    expect(save).toHaveAttribute('data-outcome', 'overwrote');
    expect(save).toHaveTextContent("sent version 2 (the form's content came from version 1) → 200");
    expect(save).toHaveTextContent("overwrote Ana's change to assignee");
  });

  it('keep mine after a conflict is a plain save: Ben saw Ana\'s change before choosing', async () => {
    server();
    renderAt('strategy=conditional-409');
    await story();

    await userEvent.click(await within(browserOf('Ben')).findByRole('button', { name: 'Keep mine' }));
    await within(browserOf('Ben')).findByText(/now at version 3/);
    const third = entries()[2];
    expect(third).toHaveAttribute('data-outcome', 'saved');
    expect(third).toHaveTextContent('Ben saved: sent version 2 → 200. The ticket is now at version 3.');
  });
});

const verdict = () => screen.getByRole('region', { name: 'Verdict' });

describe('verdict, read from the stored ticket', () => {
  it('waits until both people have saved', () => {
    server();
    renderAt('strategy=last-write-wins');
    expect(verdict()).toHaveAttribute('data-verdict', 'waiting');
  });

  it.each(['last-write-wins', 'orm-version-column'])('%s: a change was lost, silently', async (strategy) => {
    server();
    renderAt(`strategy=${strategy}`);
    await story();

    await within(browserOf('Ben')).findByText(/now at version 3/);
    await waitForVerdict('lost');
    expect(verdict()).toHaveTextContent(
      'Ana saved assignee "Ana"; the server now has empty. Ben\'s save got 200 and nobody saw an error.',
    );
  });

  it.each([
    ['conditional-409', 409],
    ['etag-412', 412],
  ])('%s: no change was lost', async (strategy, status) => {
    server();
    renderAt(`strategy=${strategy}`);
    await story();

    await within(browserOf('Ben')).findByRole('heading', { name: /someone else saved/i });
    await waitForVerdict('protected');
    expect(verdict()).toHaveTextContent('Ana\'s assignee ("Ana") is stored.');
    expect(verdict()).toHaveTextContent(`Ben's stale save was refused (${status})`);
  });

  it('refetch trap on: lost; off: protected', async () => {
    server();
    renderAt('strategy=conditional-409&trap=on');
    await story({ benComesBack: true });
    await within(browserOf('Ben')).findByText(/now at version 3/);
    await waitForVerdict('lost');

    cleanup();
    server();
    renderAt('strategy=conditional-409');
    await story({ benComesBack: true });
    await within(browserOf('Ben')).findByRole('heading', { name: /someone else saved/i });
    await waitForVerdict('protected');
  });

  it('follows the stored ticket, not the strategy or the timeline alone', () => {
    const entries: TimelineEntry[] = [
      { id: 1, person: 'Ana', outcome: 'saved', versionSent: 1, status: 200, versionAfter: 2, changes: { assignee: 'Ana' } },
      { id: 2, person: 'Ben', outcome: 'overwrote', versionSent: 1, status: 200, versionAfter: 3, overwrote: { person: 'Ana', fields: ['assignee'] } },
    ];
    expect(verdictFor(entries, ticket({ assignee: '', version: 3 })).kind).toBe('lost');
    // Same saves, but the server still holds Ana's value: nothing was lost.
    expect(verdictFor(entries, ticket({ assignee: 'Ana', version: 3 })).kind).toBe('protected');
  });
});

async function waitForVerdict(kind: string) {
  await waitFor(() => expect(verdict()).toHaveAttribute('data-verdict', kind));
}
