import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { App } from './App';
import { strategies, stubFetch, ticket } from './test/fake-api';

function renderApp() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <App />
    </QueryClientProvider>,
  );
}

describe("a person's own window (?user=)", () => {
  it('lists tickets from the API with their version', async () => {
    window.history.replaceState(null, '', '/?user=Ana');
    stubFetch((url) =>
      url.pathname === '/strategies'
        ? { body: strategies }
        : { body: [ticket(), ticket({ id: 2, title: 'Export to CSV times out', assignee: 'Ben', version: 4 })] },
    );
    renderApp();

    const rows = await screen.findAllByRole('row');
    expect(rows).toHaveLength(3); // header + 2 tickets
    expect(within(rows[2]).getByText('Export to CSV times out')).toBeInTheDocument();
    expect(within(rows[2]).getByText('4')).toBeInTheDocument();
  });

  it('loads the strategy picker from the API and defaults to conditional-409', async () => {
    stubFetch((url) => (url.pathname === '/strategies' ? { body: strategies } : { body: [] }));
    renderApp();

    const picker = screen.getByRole('radiogroup', { name: /save strategy/i });
    await within(picker).findByRole('radio', { name: 'last-write-wins' });
    expect(within(picker).getByRole('radio', { name: 'conditional-409' })).toBeChecked();
    expect(screen.getByText(/checked inside the UPDATE/)).toBeInTheDocument();

    await userEvent.click(within(picker).getByRole('radio', { name: 'last-write-wins' }));
    expect(window.location.search).toContain('strategy=last-write-wins');
  });

  it('takes the person and strategy from the address bar, with no way to switch person', async () => {
    window.history.replaceState(null, '', '/?user=Ben&strategy=last-write-wins');
    stubFetch((url) => (url.pathname === '/strategies' ? { body: strategies } : { body: [] }));
    renderApp();

    const option = await screen.findByRole('radio', { name: 'last-write-wins' });
    expect(option).toBeChecked();
    expect(screen.getByTestId('person-badge')).toHaveTextContent('You are Ben');
    expect(screen.queryByLabelText(/editing as/i)).not.toBeInTheDocument();
    expect(window.location.search).toContain('user=Ben');
  });

  it('resets the tickets', async () => {
    window.history.replaceState(null, '', '/?user=Ana');
    let resetCalls = 0;
    let stored = [ticket({ assignee: 'Ana', version: 7 })];
    stubFetch((url, init) => {
      if (url.pathname === '/strategies') return { body: strategies };
      if (url.pathname === '/admin/reset' && init?.method === 'POST') {
        resetCalls++;
        stored = [ticket()];
        return { body: stored };
      }
      return { body: stored };
    });
    renderApp();
    await screen.findByText('Ana');

    await userEvent.click(screen.getByRole('button', { name: /reset tickets/i }));

    expect(await screen.findByText('—')).toBeInTheDocument();
    expect(resetCalls).toBe(1);
  });

  it('says so when the API cannot be reached', async () => {
    window.history.replaceState(null, '', '/?user=Ana');
    stubFetch(() => ({ status: 500, body: { message: 'down' } }));
    renderApp();

    expect(await screen.findByRole('alert')).toHaveTextContent(/could not load tickets/i);
  });
});

describe('refetch trap toggle', () => {
  it('is off by default and kept in the address bar when switched on', async () => {
    stubFetch((url) => (url.pathname === '/strategies' ? { body: strategies } : { body: [] }));
    renderApp();

    const toggle = screen.getByRole('switch', { name: /refetch trap/i });
    expect(toggle).not.toBeChecked();
    await userEvent.click(toggle);
    expect(window.location.search).toContain('trap=on');
  });
});
