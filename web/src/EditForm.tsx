import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FormEvent, useEffect, useId, useState } from 'react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Textarea } from '@/components/ui/textarea';
import { ApiError, getTicket, LoadedTicket, saveTicket, Ticket, TicketFields } from './api';
import { ConflictView, differingFields, fieldsOf } from './ConflictView';
import type { User } from './settings';

const STATUSES = ['open', 'in-progress', 'closed'];
const PRIORITIES = ['low', 'normal', 'high', 'urgent'];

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
  /** Told the version the form is based on, whenever it changes. */
  onBaseVersion?: (version: number) => void;
}

interface SaveCall {
  fields: TicketFields;
  /** Where the version (and ETag) sent with the save comes from. */
  base: LoadedTicket;
  /** The version the form's content was based on (differs from base only with the refetch trap). */
  formVersion: number;
}

/**
 * Edits one ticket. The version (and ETag) the form saves against is copied
 * once, when editing starts, and changes only after this form saves or the user
 * resolves a conflict. The live query below keeps refetching (for example when
 * the window regains focus), but its newer version never leaks into the save.
 */
export function EditForm({ ticketId, strategy, user, refetchTrap = false, onClose, onBaseVersion }: EditFormProps) {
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

  const baseVersion = base?.ticket.version;
  useEffect(() => {
    if (baseVersion !== undefined) onBaseVersion?.(baseVersion);
  }, [baseVersion, onBaseVersion]);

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
    save.mutate({ fields: draft, base: versionSource, formVersion: base.ticket.version });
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
    save.mutate({ fields: merged, base: newBase, formVersion: current.version });
  };

  /** Drop this user's changes and continue from the current ticket. */
  const takeTheirs = (current: Ticket) => {
    setBase(baseFrom(current));
    setDraft(fieldsOf(current));
    save.reset();
    setNotice(`Your changes were dropped. The form now shows version ${current.version}.`);
  };

  const serverVersion = live.data?.ticket.version;
  const fieldId = (name: string) => `${headingId}-${name}`;

  return (
    <section className="edit flex flex-col gap-4" aria-labelledby={headingId}>
      <header className="flex flex-col gap-1 pr-6">
        <h2 id={headingId} className="text-base font-semibold">
          Ticket {ticketId} — {user} is editing
        </h2>
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <span data-testid="form-version">Form is based on version {base.ticket.version}</span>
          {serverVersion !== undefined && serverVersion !== base.ticket.version && (
            <Badge variant="outline" className="border-amber-500 text-amber-700">
              the server now has version {serverVersion}
            </Badge>
          )}
        </div>
      </header>
        {refetchTrap && (
          <Alert variant="destructive" data-testid="trap-warning">
            <AlertDescription>
              Refetch trap is on: Save will send the version from the latest background refetch
              {serverVersion !== undefined ? ` (version ${serverVersion})` : ''}, not the one this form started from.
            </AlertDescription>
          </Alert>
        )}

        <form onSubmit={onSubmit} className="grid gap-4">
          <div className="grid gap-1.5">
            <Label htmlFor={fieldId('title')}>Title</Label>
            <Input id={fieldId('title')} value={draft.title} onChange={set('title')} required />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor={fieldId('description')}>Description</Label>
            <Textarea id={fieldId('description')} value={draft.description} onChange={set('description')} rows={3} />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="grid gap-1.5">
              <Label htmlFor={fieldId('status')}>Status</Label>
              <NativeSelect id={fieldId('status')} value={draft.status} onChange={set('status')} className="w-full">
                {STATUSES.map((s) => (
                  <NativeSelectOption key={s}>{s}</NativeSelectOption>
                ))}
              </NativeSelect>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={fieldId('priority')}>Priority</Label>
              <NativeSelect id={fieldId('priority')} value={draft.priority} onChange={set('priority')} className="w-full">
                {PRIORITIES.map((p) => (
                  <NativeSelectOption key={p}>{p}</NativeSelectOption>
                ))}
              </NativeSelect>
            </div>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor={fieldId('assignee')}>Assignee</Label>
            <Input id={fieldId('assignee')} value={draft.assignee} onChange={set('assignee')} />
          </div>

          <div className="flex gap-2">
            {/* While a conflict is open, saving again would only repeat the refused save. */}
            <Button type="submit" disabled={save.isPending || conflict !== null}>
              Save
            </Button>
            <Button type="button" variant="outline" onClick={onClose}>
              Close
            </Button>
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
        {notice && !conflict && (
          <p role="status" className="text-sm text-emerald-700">
            {notice}
          </p>
        )}
        {save.isError && !conflict && (
          <p role="alert" className="text-sm text-destructive">
            Save failed
            {save.error instanceof ApiError ? ` (${save.error.status})` : ''}.
          </p>
        )}
    </section>
  );
}
