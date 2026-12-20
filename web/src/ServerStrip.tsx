import { useQuery } from '@tanstack/react-query';
import { Database } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { getTicket, Ticket, TicketFields } from './api';
import { differingFields, FIELDS, fieldsOf } from './ConflictView';

interface LastChange {
  from: Ticket;
  to: Ticket;
  fields: Array<keyof TicketFields>;
}

/**
 * The ticket as stored on the server: the truth both browsers are compared with.
 * Fields changed by the last save are highlighted, with their old value, so an
 * overwritten change is visible when it happens.
 */
export function ServerStrip({ ticketId }: { ticketId: number }) {
  const headingId = useId();
  const stored = useQuery({ queryKey: ['stored', ticketId], queryFn: () => getTicket(ticketId) });
  const previous = useRef<Ticket | null>(null);
  const [change, setChange] = useState<LastChange | null>(null);

  const ticket = stored.data?.ticket;
  const lastChange = change && ticket && change.to.version === ticket.version ? change : null;
  useEffect(() => {
    if (!ticket) return;
    const before = previous.current;
    if (before && before.version !== ticket.version) {
      setChange({ from: before, to: ticket, fields: differingFields(fieldsOf(before), fieldsOf(ticket)) });
    }
    previous.current = ticket;
  }, [ticket]);

  return (
    <section aria-labelledby={headingId} className="rounded-xl border bg-background p-4 shadow-sm">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Database className="size-4 text-muted-foreground" aria-hidden="true" />
        <h2 id={headingId} className="text-sm font-semibold">
          Stored on the server
        </h2>
        {ticket && (
          <Badge variant="secondary" data-testid="stored-version">
            version {ticket.version}
          </Badge>
        )}
        <span className="text-xs text-muted-foreground">What the database holds now, whatever each browser shows.</span>
      </div>

      {stored.isError && (
        <p role="alert" className="text-sm text-destructive">
          Could not load the stored ticket.
        </p>
      )}

      {ticket && (
        <>
          <dl className="grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] gap-2">
            {FIELDS.map((f) => {
              const changed = lastChange?.fields.includes(f.key) ?? false;
              return (
                <div
                  key={f.key}
                  data-changed={changed || undefined}
                  className={
                    'rounded-lg border px-3 py-2 ' + (changed ? 'border-amber-400 bg-amber-50' : 'bg-muted/30')
                  }
                >
                  <dt className="text-xs text-muted-foreground">{f.label}</dt>
                  <dd className="truncate text-sm font-medium" title={ticket[f.key]}>
                    {ticket[f.key] || '—'}
                  </dd>
                  {changed && lastChange && (
                    <dd className="text-xs text-amber-800">was: {lastChange.from[f.key] || '—'}</dd>
                  )}
                </div>
              );
            })}
          </dl>
          {lastChange && (
            <p role="status" className="mt-3 text-xs text-muted-foreground">
              Last save moved the ticket from version {lastChange.from.version} to {lastChange.to.version}
              {lastChange.fields.length
                ? ` and changed ${lastChange.fields.map((k) => FIELDS.find((f) => f.key === k)?.label.toLowerCase()).join(', ')}.`
                : ' without changing any field.'}
            </p>
          )}
        </>
      )}
    </section>
  );
}
