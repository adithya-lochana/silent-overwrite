import { useEffect, useId, useRef, useState } from 'react';
import type { Ticket, TicketFields } from './api';

export const FIELDS: Array<{ key: keyof TicketFields; label: string }> = [
  { key: 'title', label: 'Title' },
  { key: 'description', label: 'Description' },
  { key: 'status', label: 'Status' },
  { key: 'priority', label: 'Priority' },
  { key: 'assignee', label: 'Assignee' },
];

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
    <section className="conflict" aria-labelledby={headingId}>
      <div role="alert">
        <h3 id={headingId} ref={headingRef} tabIndex={-1}>
          Someone else saved this ticket first
        </h3>
        <p>
          Your save was refused ({status}) because the ticket is now at version {current.version}. Your changes are
          still in the form. Choose what to do:
        </p>
      </div>

      <div className="actions">
        <button type="button" onClick={onKeepMine} disabled={busy}>
          Keep mine
        </button>
        <button type="button" onClick={onTakeTheirs} disabled={busy}>
          Take theirs
        </button>
        <button type="button" onClick={() => setComparing(!comparing)} aria-expanded={comparing}>
          {comparing ? 'Hide comparison' : 'Compare side by side'}
        </button>
      </div>
      <p className="hint">
        Keep mine reapplies your changes on top of version {current.version}. Take theirs drops your changes.
      </p>

      {comparing && (
        <table className="compare">
          <caption>Fields that differ</caption>
          <thead>
            <tr>
              <th scope="col">Field</th>
              <th scope="col">Yours</th>
              <th scope="col">Theirs (version {current.version})</th>
            </tr>
          </thead>
          <tbody>
            {changed.length === 0 && (
              <tr>
                <td colSpan={3}>No field differs: your form matches the current ticket.</td>
              </tr>
            )}
            {FIELDS.filter((f) => changed.includes(f.key)).map((f) => (
              <tr key={f.key}>
                <th scope="row">{f.label}</th>
                <td>{mine[f.key] || '—'}</td>
                <td>{current[f.key] || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
