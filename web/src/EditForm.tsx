import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FormEvent, useEffect, useId, useState } from 'react';
import { ApiError, getTicket, LoadedTicket, saveTicket, Ticket, TicketFields } from './api';
import type { User } from './settings';

const STATUSES = ['open', 'in-progress', 'closed'];
const PRIORITIES = ['low', 'normal', 'high', 'urgent'];

function fieldsOf(ticket: Ticket): TicketFields {
  const { title, description, status, priority, assignee } = ticket;
  return { title, description, status, priority, assignee };
}

interface EditFormProps {
  ticketId: number;
  strategy: string;
  user: User;
  onClose: () => void;
}

/**
 * Edits one ticket. The version (and ETag) the form saves against is copied
 * once, when editing starts, and changes only after this form saves. The live
 * query below keeps refetching (for example when the window regains focus), but
 * its newer version never leaks into the form's save.
 */
export function EditForm({ ticketId, strategy, user, onClose }: EditFormProps) {
  const queryClient = useQueryClient();
  const headingId = useId();

  // Live copy of the ticket on the server. TanStack Query refetches it in the background.
  const live = useQuery({ queryKey: ['ticket', ticketId], queryFn: () => getTicket(ticketId) });

  // What the form is based on: captured at edit start.
  const [base, setBase] = useState<LoadedTicket | null>(null);
  const [draft, setDraft] = useState<TicketFields | null>(null);

  // Wait for a fetch made by this form: a cached copy from an earlier edit may be old.
  useEffect(() => {
    if (!base && live.data && live.isFetchedAfterMount) {
      setBase(live.data);
      setDraft(fieldsOf(live.data.ticket));
    }
  }, [base, live.data, live.isFetchedAfterMount]);

  const save = useMutation({
    mutationFn: (fields: TicketFields) =>
      saveTicket({ id: ticketId, strategy, fields, version: base!.ticket.version, etag: base!.etag }),
    onSuccess: (saved) => {
      setBase(saved);
      setDraft(fieldsOf(saved.ticket));
      queryClient.setQueryData(['ticket', ticketId], saved);
      void queryClient.invalidateQueries({ queryKey: ['tickets'] });
    },
  });

  if (!base || !draft) {
    return live.isError ? <p role="alert">Could not load ticket {ticketId}.</p> : <p>Loading ticket…</p>;
  }

  const set = (field: keyof TicketFields) => (e: { target: { value: string } }) =>
    setDraft({ ...draft, [field]: e.target.value });

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate(draft);
  };

  const serverVersion = live.data?.ticket.version;

  return (
    <section className="edit" aria-labelledby={headingId}>
      <h2 id={headingId}>
        Ticket {ticketId} — {user} is editing
      </h2>
      <p className="versions">
        <span data-testid="form-version">Form is based on version {base.ticket.version}</span>
        {serverVersion !== undefined && serverVersion !== base.ticket.version && (
          <span className="newer"> · the server now has version {serverVersion}</span>
        )}
      </p>

      <form onSubmit={onSubmit}>
        <label>
          Title
          <input value={draft.title} onChange={set('title')} required />
        </label>
        <label>
          Description
          <textarea value={draft.description} onChange={set('description')} rows={3} />
        </label>
        <label>
          Status
          <select value={draft.status} onChange={set('status')}>
            {STATUSES.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        <label>
          Priority
          <select value={draft.priority} onChange={set('priority')}>
            {PRIORITIES.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        </label>
        <label>
          Assignee
          <input value={draft.assignee} onChange={set('assignee')} />
        </label>

        <div className="actions">
          <button type="submit" disabled={save.isPending}>
            Save
          </button>
          <button type="button" onClick={onClose}>
            Close
          </button>
        </div>
      </form>

      {save.isSuccess && <p role="status">Saved. The ticket is now at version {base.ticket.version}.</p>}
      {save.isError && (
        <p role="alert">
          Save failed
          {save.error instanceof ApiError ? ` (${save.error.status})` : ''}.
        </p>
      )}
    </section>
  );
}
