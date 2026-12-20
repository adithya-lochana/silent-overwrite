import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { Ticket } from './api';
import { App } from './App';
import { strategies, stubFetch, ticket } from './test/fake-api';

/** A server with one stored ticket and the version check of conditional-409. */
function server() {
  const state = { current: ticket() as Ticket };
  stubFetch((url, init) => {
    if (url.pathname === '/strategies') return { body: strategies };
    if (url.pathname === '/records') return { body: [state.current] };
    const etag = { ETag: `"${state.current.version}"` };
    if (init?.method !== 'PUT') return { body: state.current, headers: etag };
    const { version, ...fields } = JSON.parse(String(init.body));
    if (version !== state.current.version) {
      return { status: 409, body: { statusCode: 409, message: 'changed', current: state.current } };
    }
    state.current = { ...state.current, ...fields, version: state.current.version + 1 };
    return { body: state.current, headers: { ETag: `"${state.current.version}"` } };
  });
  return state;
}

function renderApp() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <App />
    </QueryClientProvider>,
  );
}

const browserOf = (person: string) => screen.getByRole('region', { name: `${person}'s browser` });

async function open(person: string) {
  await userEvent.click(within(browserOf(person)).getByRole('button', { name: `Open ticket 1 as ${person}` }));
  await within(browserOf(person)).findByTestId('form-version');
}

describe('split view: two browsers and the stored ticket', () => {
  it('shows Ana and Ben side by side, with no person picker', async () => {
    server();
    renderApp();

    expect(browserOf('Ana')).toBeInTheDocument();
    expect(browserOf('Ben')).toBeInTheDocument();
    expect(screen.queryByLabelText(/editing as/i)).not.toBeInTheDocument();
    expect(within(browserOf('Ben')).getByRole('link', { name: /open in own window/i })).toHaveAttribute(
      'href',
      '/?user=Ben&strategy=conditional-409',
    );
  });

  it("keeps Ben's browser on version 1 with his input after Ana saves, while the server moves to version 2", async () => {
    const state = server();
    renderApp();
    await open('Ana');
    await open('Ben');

    await userEvent.type(within(browserOf('Ben')).getByLabelText('Assignee'), 'Ben');

    const ana = browserOf('Ana');
    await userEvent.type(within(ana).getByLabelText('Assignee'), 'Ana');
    await userEvent.click(within(ana).getByRole('button', { name: 'Save' }));
    await within(ana).findByText(/now at version 2/);
    expect(state.current.version).toBe(2);

    const ben = browserOf('Ben');
    expect(within(ben).getByTestId('form-version')).toHaveTextContent('version 1');
    expect(within(ben).getByTestId('holds-version')).toHaveTextContent('holds version 1');
    expect(within(ben).getByLabelText('Assignee')).toHaveValue('Ben');
    expect(await within(ben).findByText(/behind the server \(version 2\)/)).toBeInTheDocument();

    const stored = screen.getByRole('region', { name: 'Stored on the server' });
    expect(await within(stored).findByTestId('stored-version')).toHaveTextContent('version 2');
    expect(within(stored).getByText('was: —')).toBeInTheDocument();
    expect(within(stored).getByRole('status')).toHaveTextContent(/from version 1 to 2 and changed assignee/);
  });

  it("shows Ben's stale save refused inside his browser, and the stored ticket unchanged", async () => {
    const state = server();
    renderApp();
    await open('Ana');
    await open('Ben');

    const ana = browserOf('Ana');
    await userEvent.type(within(ana).getByLabelText('Assignee'), 'Ana');
    await userEvent.click(within(ana).getByRole('button', { name: 'Save' }));
    await within(ana).findByText(/now at version 2/);

    const ben = browserOf('Ben');
    await userEvent.selectOptions(within(ben).getByLabelText('Priority'), 'urgent');
    await userEvent.click(within(ben).getByRole('button', { name: 'Save' }));

    expect(await within(ben).findByRole('heading', { name: /someone else saved/i })).toBeInTheDocument();
    expect(within(ana).queryByRole('heading', { name: /someone else saved/i })).not.toBeInTheDocument();
    expect(state.current).toMatchObject({ version: 2, assignee: 'Ana', priority: 'high' });
  });
});
