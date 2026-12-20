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

describe('App skeleton', () => {
  it('lists tickets from the API with their version', async () => {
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

    const picker = screen.getByLabelText(/save strategy/i);
    await screen.findByRole('option', { name: 'last-write-wins' });
    expect(picker).toHaveValue('conditional-409');
    expect(screen.getByText(/checked inside the UPDATE/)).toBeInTheDocument();
  });

  it('takes user and strategy from the address bar and keeps them there', async () => {
    window.history.replaceState(null, '', '/?user=Ben&strategy=last-write-wins');
    stubFetch((url) => (url.pathname === '/strategies' ? { body: strategies } : { body: [] }));
    renderApp();

    await screen.findByRole('option', { name: 'last-write-wins' });
    expect(screen.getByLabelText(/editing as/i)).toHaveValue('Ben');
    expect(screen.getByLabelText(/save strategy/i)).toHaveValue('last-write-wins');

    await userEvent.selectOptions(screen.getByLabelText(/editing as/i), 'Ana');
    expect(window.location.search).toContain('user=Ana');
  });

  it('resets the tickets', async () => {
    let resetCalls = 0;
    stubFetch((url, init) => {
      if (url.pathname === '/strategies') return { body: strategies };
      if (url.pathname === '/admin/reset' && init?.method === 'POST') {
        resetCalls++;
        return { body: [ticket()] };
      }
      return { body: [ticket({ assignee: 'Ana', version: 7 })] };
    });
    renderApp();
    await screen.findByText('Ana');

    await userEvent.click(screen.getByRole('button', { name: /reset tickets/i }));

    expect(await screen.findByText('—')).toBeInTheDocument();
    expect(resetCalls).toBe(1);
  });

  it('says so when the API cannot be reached', async () => {
    stubFetch(() => ({ status: 500, body: { message: 'down' } }));
    renderApp();

    expect(await screen.findByRole('alert')).toHaveTextContent(/could not load tickets/i);
  });
});

describe('refetch trap toggle', () => {
  it('is off by default and kept in the address bar when switched on', async () => {
    stubFetch((url) => (url.pathname === '/strategies' ? { body: strategies } : { body: [] }));
    renderApp();

    const toggle = screen.getByRole('checkbox', { name: /refetch trap/i });
    expect(toggle).not.toBeChecked();
    await userEvent.click(toggle);
    expect(window.location.search).toContain('trap=on');
  });
});
