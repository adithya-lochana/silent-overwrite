import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FormEvent, useEffect, useId, useState } from 'react';
import { ApiError, getTicket, LoadedTicket, saveTicket, Ticket, TicketFields } from './api';
import { ConflictView, differingFields } from './ConflictView';
import type { User } from './settings';

const STATUSES = ['open', 'in-progress', 'closed'];
const PRIORITIES = ['low', 'normal', 'high', 'urgent'];

function fieldsOf(ticket: Ticket): TicketFields {
  const { title, description, status, priority, assignee } = ticket;
  return { title, description, status, priority, assignee };
}

/** The base for a form that starts from the server's current ticket. */
function baseFrom(current: Ticket): LoadedTicket {
  return { ticket: current, etag: `"${current.version}"` };
}

/** The current ticket from a refused save (409 or 412), if that is what the error is. */
function conflictOf(error: unknown): { status: number; current: Ticket } | null {
  if (!(error instanceof ApiError) || (error.status !== 409 && error.status !== 412)) return null;
  const current = (error.body as { current?: Ticket } | undefined)?.current;
  return current ? { status: error.status, current } : null;
}

interface EditFormProps {
  ticketId: number;
  strategy: string;
  user: User;
  /**
   * The bug this demo shows: take the version from the live query at save time.
   * That query refetches in the background (on window focus, for example), so it
   * may already hold the other person's newer version. The save then passes the
   * server's check, and the other person's change is overwritten.
   */
  refetchTrap?: boolean;
  onClose: () => void;
}

interface SaveCall {
  fields: TicketFields;
  base: LoadedTicket;
}

/**
 * Edits one ticket. The version (and ETag) the form saves against is copied
 * once, when editing starts, and changes only after this form saves or the user
 * resolves a conflict. The live query below keeps refetching (for example when
 * the window regains focus), but its newer version never leaks into the save.
 */
export function EditForm({ ticketId, strategy, user, refetchTrap = false, onClose }: EditFormProps) {
  const queryClient = useQueryClient();
  const headingId = useId();

  // Live copy of the ticket on the server. TanStack Query refetches it in the background.
  const live = useQuery({ queryKey: ['ticket', ticketId], queryFn: () => getTicket(ticketId) });

  // What the form is based on: captured at edit start.
  const [base, setBase] = useState<LoadedTicket | null>(null);
  const [draft, setDraft] = useState<TicketFields | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Wait for a fetch made by this form: a cached copy from an earlier edit may be old.
  useEffect(() => {
    if (!base && live.data && live.isFetchedAfterMount) {
      setBase(live.data);
      setDraft(fieldsOf(live.data.ticket));
    }
  }, [base, live.data, live.isFetchedAfterMount]);

  // Mutations are not retried (TanStack Query's default, kept): a refused save
  // waits for the user's choice in the conflict view.
  const save = useMutation({
    mutationFn: ({ fields, base }: SaveCall) =>
      saveTicket({ id: ticketId, strategy, fields, version: base.ticket.version, etag: base.etag }),
    onSuccess: (saved) => {
      setBase(saved);
      setDraft(fieldsOf(saved.ticket));
      setNotice(`Saved. The ticket is now at version ${saved.ticket.version}.`);
      queryClient.setQueryData(['ticket', ticketId], saved);
      void queryClient.invalidateQueries({ queryKey: ['tickets'] });
    },
    onError: (error) => {
      // Keep the typed input; show the server's current ticket in the live query too.
      const conflict = conflictOf(error);
      if (conflict) queryClient.setQueryData(['ticket', ticketId], baseFrom(conflict.current));
    },
  });

  if (!base || !draft) {
    return live.isError ? <p role="alert">Could not load ticket {ticketId}.</p> : <p>Loading ticket…</p>;
  }

  const conflict = save.isError ? conflictOf(save.error) : null;

  const set = (field: keyof TicketFields) => (e: { target: { value: string } }) =>
    setDraft({ ...draft, [field]: e.target.value });

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    setNotice(null);
    // Trap on: whatever the background refetch last loaded. Trap off: the edit-start base.
    const versionSource = refetchTrap && live.data ? live.data : base;
    save.mutate({ fields: draft, base: versionSource });
  };

  /** Reapply only the fields this user changed, on top of the current ticket. */
  const keepMine = (current: Ticket) => {
    const mine = differingFields(draft, fieldsOf(base.ticket));
    const merged = { ...fieldsOf(current) };
    for (const key of mine) merged[key] = draft[key];
    const newBase = baseFrom(current);
    setBase(newBase);
    setDraft(merged);
    setNotice(null);
    save.mutate({ fields: merged, base: newBase });
  };

  /** Drop this user's changes and continue from the current ticket. */
  const takeTheirs = (current: Ticket) => {
    setBase(baseFrom(current));
    setDraft(fieldsOf(current));
    save.reset();
    setNotice(`Your changes were dropped. The form now shows version ${current.version}.`);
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
      {refetchTrap && (
        <p className="trap-warning" data-testid="trap-warning">
          Refetch trap is on: Save will send the version from the latest background refetch
          {serverVersion !== undefined ? ` (version ${serverVersion})` : ''}, not the one this form started from.
        </p>
      )}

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
          {/* While a conflict is open, saving again would only repeat the refused save. */}
          <button type="submit" disabled={save.isPending || conflict !== null}>
            Save
          </button>
          <button type="button" onClick={onClose}>
            Close
          </button>
        </div>
      </form>

      {conflict && (
        <ConflictView
          mine={draft}
          current={conflict.current}
          status={conflict.status}
          busy={save.isPending}
          onKeepMine={() => keepMine(conflict.current)}
          onTakeTheirs={() => takeTheirs(conflict.current)}
        />
      )}
      {notice && !conflict && <p role="status">{notice}</p>}
      {save.isError && !conflict && (
        <p role="alert">
          Save failed
          {save.error instanceof ApiError ? ` (${save.error.status})` : ''}.
        </p>
      )}
    </section>
  );
}
