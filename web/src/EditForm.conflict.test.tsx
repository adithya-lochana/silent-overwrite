import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { Ticket } from './api';
import { EditForm } from './EditForm';
import { stubFetch, ticket } from './test/fake-api';

/**
 * A server with real conflict rules: a save based on an old version is refused
 * with 409 (version in body) or 412 (If-Match) and the current ticket.
 */
function conflictServer() {
  const server = { current: ticket() as Ticket, puts: 0 };
  stubFetch((url, init) => {
    const etag = { ETag: `"${server.current.version}"` };
    if (init?.method !== 'PUT') return { body: server.current, headers: etag };

    server.puts++;
    const body = JSON.parse(String(init.body));
    const strategy = url.searchParams.get('strategy');
    const sent =
      strategy === 'etag-412' ? Number(new Headers(init.headers).get('If-Match')?.replace(/"/g, '')) : body.version;
    if (sent !== server.current.version) {
      const status = strategy === 'etag-412' ? 412 : 409;
      return { status, body: { statusCode: status, message: 'changed', current: server.current } };
    }
    const { version: _ignored, ...fields } = body;
    server.current = { ...server.current, ...fields, version: server.current.version + 1 };
    return { body: server.current, headers: { ETag: `"${server.current.version}"` } };
  });
  return server;
}

function renderForm(strategy = 'conditional-409') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <EditForm ticketId={1} strategy={strategy} user="Ben" onClose={() => {}} />
    </QueryClientProvider>,
  );
}

/** Ben opens the form and raises the priority; Ana assigns the ticket meanwhile; Ben saves. */
async function benHitsAConflict(server: ReturnType<typeof conflictServer>) {
  await userEvent.selectOptions(await screen.findByLabelText('Priority'), 'urgent');
  server.current = { ...server.current, assignee: 'Ana', version: 2 };
  await userEvent.click(screen.getByRole('button', { name: 'Save' }));
  await screen.findByRole('heading', { name: /someone else saved this ticket first/i });
}

describe('conflict view', () => {
  it('keeps the typed values and does not retry the refused save', async () => {
    const server = conflictServer();
    renderForm();
    await benHitsAConflict(server);

    expect(screen.getByLabelText('Priority')).toHaveValue('urgent');
    expect(screen.getByRole('alert')).toHaveTextContent('409');
    expect(screen.getByRole('alert')).toHaveTextContent('version 2');
    // Give a retry the chance to happen: it must not.
    await new Promise((r) => setTimeout(r, 200));
    expect(server.puts).toBe(1);
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  });

  it('keep mine: reapplies only my change on the latest version, with one more save', async () => {
    const server = conflictServer();
    renderForm();
    await benHitsAConflict(server);

    await userEvent.click(screen.getByRole('button', { name: 'Keep mine' }));

    expect(await screen.findByRole('status')).toHaveTextContent('version 3');
    expect(server.puts).toBe(2);
    // Both changes survive: Ana's assignee and Ben's priority.
    expect(server.current).toMatchObject({ assignee: 'Ana', priority: 'urgent', version: 3 });
    expect(screen.getByLabelText('Assignee')).toHaveValue('Ana');
  });

  it('take theirs: drops my change, saves nothing, and continues from the current ticket', async () => {
    const server = conflictServer();
    renderForm();
    await benHitsAConflict(server);

    await userEvent.click(screen.getByRole('button', { name: 'Take theirs' }));

    expect(await screen.findByRole('status')).toHaveTextContent('dropped');
    expect(server.puts).toBe(1);
    expect(server.current).toMatchObject({ assignee: 'Ana', priority: 'high', version: 2 });
    expect(screen.getByLabelText('Priority')).toHaveValue('high');
    expect(screen.getByLabelText('Assignee')).toHaveValue('Ana');
    expect(screen.getByTestId('form-version')).toHaveTextContent('version 2');

    // The next save is based on version 2 and goes through.
    await userEvent.type(screen.getByLabelText('Title'), '!');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(server.current.version).toBe(3));
  });

  it('compare: shows both values of every field that differs', async () => {
    const server = conflictServer();
    renderForm();
    await benHitsAConflict(server);

    await userEvent.click(screen.getByRole('button', { name: 'Compare side by side' }));

    const table = screen.getByRole('table', { name: /fields that differ/i });
    const priority = within(table).getByRole('row', { name: /priority/i });
    expect(within(priority).getByText('urgent')).toBeInTheDocument();
    expect(within(priority).getByText('high')).toBeInTheDocument();
    const assignee = within(table).getByRole('row', { name: /assignee/i });
    expect(within(assignee).getByText('—')).toBeInTheDocument();
    expect(within(assignee).getByText('Ana')).toBeInTheDocument();
    expect(within(table).queryByRole('row', { name: /title/i })).toBeNull();
    expect(server.puts).toBe(1);
  });

  it('works for the ETag design too (412)', async () => {
    const server = conflictServer();
    renderForm('etag-412');
    await benHitsAConflict(server);

    expect(screen.getByRole('alert')).toHaveTextContent('412');
    await userEvent.click(screen.getByRole('button', { name: 'Keep mine' }));
    await screen.findByRole('status');
    expect(server.current).toMatchObject({ assignee: 'Ana', priority: 'urgent', version: 3 });
  });

  it('is usable with the keyboard: focus moves to the message, choices follow in Tab order', async () => {
    const server = conflictServer();
    renderForm();
    await benHitsAConflict(server);

    expect(screen.getByRole('heading', { name: /someone else saved/i })).toHaveFocus();
    await userEvent.tab();
    expect(screen.getByRole('button', { name: 'Keep mine' })).toHaveFocus();
    await userEvent.tab();
    expect(screen.getByRole('button', { name: 'Take theirs' })).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    expect(await screen.findByRole('status')).toHaveTextContent('dropped');
  });
});
