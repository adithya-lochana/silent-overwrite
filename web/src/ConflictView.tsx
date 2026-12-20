import { useEffect, useId, useRef, useState } from 'react';
import { TriangleAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import type { Ticket, TicketFields } from './api';

export const FIELDS: Array<{ key: keyof TicketFields; label: string }> = [
  { key: 'title', label: 'Title' },
  { key: 'description', label: 'Description' },
  { key: 'status', label: 'Status' },
  { key: 'priority', label: 'Priority' },
  { key: 'assignee', label: 'Assignee' },
];

/** The editable fields of a ticket. */
export function fieldsOf(ticket: Ticket): TicketFields {
  const { title, description, status, priority, assignee } = ticket;
  return { title, description, status, priority, assignee };
}

/** Fields whose values differ between a and b. */
export function differingFields(a: TicketFields, b: TicketFields): Array<keyof TicketFields> {
  return FIELDS.map((f) => f.key).filter((key) => a[key] !== b[key]);
}

interface ConflictViewProps {
  /** What this user has typed (kept as it is). */
  mine: TicketFields;
  /** The ticket as it is on the server now. */
  current: Ticket;
  /** Who saved first is not known; the status code tells which design refused the save. */
  status: number;
  busy: boolean;
  onKeepMine: () => void;
  onTakeTheirs: () => void;
}

/**
 * Shown when a save was refused (409 or 412). Nothing is saved until the user
 * chooses; the refused save is never retried automatically.
 */
export function ConflictView({ mine, current, status, busy, onKeepMine, onTakeTheirs }: ConflictViewProps) {
  const headingId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [comparing, setComparing] = useState(false);
  const changed = differingFields(mine, current);

  // Move keyboard focus to the message so the choices are next in Tab order.
  useEffect(() => headingRef.current?.focus(), [current.version]);

  return (
    <section
      className="conflict rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-950"
      aria-labelledby={headingId}
    >
      <div role="alert" className="flex gap-3">
        <TriangleAlert className="mt-0.5 size-5 shrink-0 text-amber-600" aria-hidden="true" />
        <div>
          <h3 id={headingId} ref={headingRef} tabIndex={-1} className="font-semibold outline-none">
            Someone else saved this ticket first
          </h3>
          <p className="text-sm">
            Your save was refused ({status}) because the ticket is now at version {current.version}. Your changes are
            still in the form. Choose what to do:
          </p>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        <Button type="button" onClick={onKeepMine} disabled={busy}>
          Keep mine
        </Button>
        <Button type="button" variant="outline" onClick={onTakeTheirs} disabled={busy}>
          Take theirs
        </Button>
        <Button type="button" variant="ghost" onClick={() => setComparing(!comparing)} aria-expanded={comparing}>
          {comparing ? 'Hide comparison' : 'Compare side by side'}
        </Button>
      </div>
      <p className="mt-2 text-xs text-amber-800">
        Keep mine reapplies your changes on top of version {current.version}. Take theirs drops your changes.
      </p>

      {comparing && (
        <Table className="compare mt-3 rounded-lg bg-background">
          <TableCaption className="caption-top text-left">Fields that differ</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead scope="col">Field</TableHead>
              <TableHead scope="col">Yours</TableHead>
              <TableHead scope="col">Theirs (version {current.version})</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {changed.length === 0 && (
              <TableRow>
                <TableCell colSpan={3}>No field differs: your form matches the current ticket.</TableCell>
              </TableRow>
            )}
            {FIELDS.filter((f) => changed.includes(f.key)).map((f) => (
              <TableRow key={f.key}>
                <TableHead scope="row">{f.label}</TableHead>
                <TableCell>{mine[f.key] || '—'}</TableCell>
                <TableCell>{current[f.key] || '—'}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </section>
  );
}
