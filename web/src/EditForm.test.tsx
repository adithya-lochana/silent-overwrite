import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { EditForm } from './EditForm';
import { stubFetch, ticket } from './test/fake-api';

function renderForm(strategy = 'conditional-409') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = render(
    <QueryClientProvider client={client}>
      <EditForm ticketId={1} strategy={strategy} user="Ben" onClose={() => {}} />
    </QueryClientProvider>,
  );
  return { client, ...view };
}

/** A server whose ticket can change "elsewhere" between requests. */
function fakeServer() {
  const server = { current: ticket(), puts: [] as Array<{ body: Record<string, unknown>; ifMatch: string | null }> };
  const fetchMock = stubFetch((url, init) => {
    if (init?.method === 'PUT') {
      const body = JSON.parse(String(init.body));
      const ifMatch = new Headers(init.headers).get('If-Match');
      server.puts.push({ body, ifMatch });
      server.current = { ...server.current, ...body, version: server.current.version + 1 };
      return { body: server.current, headers: { ETag: `"${server.current.version}"` } };
    }
    return { body: server.current, headers: { ETag: `"${server.current.version}"` } };
  });
  return { server, fetchMock };
}

describe('EditForm', () => {
  it('captures the version at edit start and sends it on save', async () => {
    const { server } = fakeServer();
    renderForm();

    const priority = await screen.findByLabelText('Priority');
    expect(screen.getByTestId('form-version')).toHaveTextContent('version 1');

    await userEvent.selectOptions(priority, 'urgent');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    await screen.findByRole('status');
    expect(server.puts).toHaveLength(1);
    expect(server.puts[0].body).toMatchObject({ priority: 'urgent', version: 1 });
  });

  it('keeps the edit-start version and the typed input when a refetch brings a newer version', async () => {
    const { server } = fakeServer();
    const { client } = renderForm();

    const priority = await screen.findByLabelText('Priority');
    await userEvent.selectOptions(priority, 'urgent');

    // Ana saves elsewhere; then this window refetches (as on window focus).
    server.current = ticket({ assignee: 'Ana', version: 2 });
    await act(() => client.refetchQueries({ queryKey: ['ticket', 1] }));

    expect(await screen.findByText(/the server now has version 2/)).toBeInTheDocument();
    expect(screen.getByTestId('form-version')).toHaveTextContent('version 1');
    expect(screen.getByLabelText('Priority')).toHaveValue('urgent');
    expect(screen.getByLabelText('Assignee')).toHaveValue('');

    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(server.puts).toHaveLength(1));
    expect(server.puts[0].body.version).toBe(1);
  });

  it('sends the edit-start ETag as If-Match for the ETag strategy', async () => {
    const { server } = fakeServer();
    renderForm('etag-412');

    await userEvent.type(await screen.findByLabelText('Assignee'), 'Ben');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(server.puts).toHaveLength(1));
    expect(server.puts[0].ifMatch).toBe('"1"');
  });

  it('does not send If-Match for body-based strategies', async () => {
    const { server } = fakeServer();
    renderForm('conditional-409');

    await userEvent.type(await screen.findByLabelText('Assignee'), 'Ben');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(server.puts).toHaveLength(1));
    expect(server.puts[0].ifMatch).toBeNull();
  });

  it('moves to the saved version after a successful save', async () => {
    fakeServer();
    renderForm();

    await userEvent.type(await screen.findByLabelText('Assignee'), 'Ben');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByRole('status')).toHaveTextContent('version 2');
    expect(screen.getByTestId('form-version')).toHaveTextContent('version 2');
  });

  it('waits for a fresh fetch instead of using an old cached copy', async () => {
    const { server } = fakeServer();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    // An earlier edit left version 1 in the cache; the server has moved on.
    client.setQueryData(['ticket', 1], { ticket: ticket(), etag: '"1"' });
    server.current = ticket({ assignee: 'Ana', version: 3 });

    render(
      <QueryClientProvider client={client}>
        <EditForm ticketId={1} strategy="conditional-409" user="Ben" onClose={() => {}} />
      </QueryClientProvider>,
    );

    await waitFor(() => expect(screen.getByTestId('form-version')).toHaveTextContent('version 3'));
    expect(screen.getByLabelText('Assignee')).toHaveValue('Ana');
  });
});
