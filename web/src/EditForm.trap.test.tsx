import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { Ticket } from './api';
import { EditForm } from './EditForm';
import { stubFetch, ticket } from './test/fake-api';

/** Real conflict rule for the body-based strategy: version must match. */
function server() {
  const state = { current: ticket() as Ticket, sentVersions: [] as number[] };
  stubFetch((_url, init) => {
    const etag = { ETag: `"${state.current.version}"` };
    if (init?.method !== 'PUT') return { body: state.current, headers: etag };
    const { version, ...fields } = JSON.parse(String(init.body));
    state.sentVersions.push(version);
    if (version !== state.current.version) {
      return { status: 409, body: { statusCode: 409, message: 'changed', current: state.current } };
    }
    state.current = { ...state.current, ...fields, version: state.current.version + 1 };
    return { body: state.current, headers: { ETag: `"${state.current.version}"` } };
  });
  return state;
}

function renderForm(refetchTrap: boolean) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <EditForm ticketId={1} strategy="conditional-409" user="Ben" refetchTrap={refetchTrap} onClose={() => {}} />
    </QueryClientProvider>,
  );
  return client;
}

/** Ben edits; Ana saves elsewhere; Ben's window refetches (window focus); Ben saves. */
async function scenario(refetchTrap: boolean) {
  const state = server();
  const client = renderForm(refetchTrap);

  await userEvent.selectOptions(await screen.findByLabelText('Priority'), 'urgent');
  state.current = { ...state.current, assignee: 'Ana', version: 2 };
  await act(() => client.refetchQueries({ queryKey: ['ticket', 1] }));
  await screen.findByText(/the server now has version 2/);

  await userEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(state.sentVersions).toHaveLength(1));
  return state;
}

describe('refetch trap', () => {
  it('trap on: sends the refetched version, the save passes, and Ana\'s change is lost', async () => {
    const state = await scenario(true);

    expect(state.sentVersions).toEqual([2]);
    expect(await screen.findByRole('status')).toHaveTextContent('version 3');
    // The whole form was saved on top of version 2: Ana's assignee is gone.
    expect(state.current).toMatchObject({ priority: 'urgent', assignee: '', version: 3 });
  });

  it('trap off: sends the edit-start version and gets the conflict view', async () => {
    const state = await scenario(false);

    expect(state.sentVersions).toEqual([1]);
    expect(await screen.findByRole('heading', { name: /someone else saved/i })).toBeInTheDocument();
    expect(state.current).toMatchObject({ assignee: 'Ana', priority: 'high', version: 2 });
  });

  it('says on the form when the trap is on', async () => {
    server();
    renderForm(true);

    expect(await screen.findByTestId('trap-warning')).toHaveTextContent(/latest background refetch/);
  });
});
