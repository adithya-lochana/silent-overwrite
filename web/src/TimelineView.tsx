import { History } from 'lucide-react';
import { useId } from 'react';
import { Outcome, TimelineEntry, useTimeline } from './timeline';

const OUTCOME: Record<Outcome, { label: string; className: string }> = {
  saved: { label: 'Saved', className: 'bg-emerald-100 text-emerald-800 border-emerald-300' },
  overwrote: { label: 'Saved, overwrote a change', className: 'bg-red-100 text-red-800 border-red-300' },
  refused: { label: 'Refused', className: 'bg-amber-100 text-amber-800 border-amber-300' },
  failed: { label: 'Failed', className: 'bg-zinc-100 text-zinc-700 border-zinc-300' },
  refetched: { label: 'Refetched', className: 'bg-sky-100 text-sky-800 border-sky-300' },
};

const PERSON_DOT = { Ana: 'bg-sky-500', Ben: 'bg-violet-500' } as const;

function describe(entry: TimelineEntry): string {
  if (entry.outcome === 'refetched') {
    return `${entry.person}'s browser refetched the ticket in the background and now holds version ${entry.versionAfter}.`;
  }
  const sent =
    entry.formVersion !== undefined
      ? `sent version ${entry.versionSent} (the form's content came from version ${entry.formVersion})`
      : `sent version ${entry.versionSent}`;
  const status = entry.status ? `${entry.status}` : 'no answer';
  switch (entry.outcome) {
    case 'saved':
      return `${entry.person} saved: ${sent} → ${status}. The ticket is now at version ${entry.versionAfter}.`;
    case 'overwrote':
      return (
        `${entry.person} saved: ${sent} → ${status}, with no error. ` +
        `It overwrote ${entry.overwrote?.person}'s change to ${entry.overwrote?.fields.join(', ')}.`
      );
    case 'refused':
      return `${entry.person} saved: ${sent} → ${status}. The server refused the stale save; nothing was written.`;
    default:
      return `${entry.person} saved: ${sent} → ${status}. The save failed.`;
  }
}

/** Every save and refetch of the two browsers, in order. */
export function TimelineView() {
  const timeline = useTimeline();
  const headingId = useId();
  if (!timeline) return null;

  return (
    <section aria-labelledby={headingId} className="rounded-xl border bg-background p-4 shadow-sm">
      <div className="mb-3 flex items-center gap-2">
        <History className="size-4 text-muted-foreground" aria-hidden="true" />
        <h2 id={headingId} className="text-sm font-semibold">
          Timeline
        </h2>
        <span className="text-xs text-muted-foreground">Every save and refetch, in order.</span>
      </div>
      {timeline.entries.length === 0 ? (
        <p className="text-sm text-muted-foreground">No saves yet. Each save from either browser appears here.</p>
      ) : (
        <ol className="flex flex-col gap-2">
          {timeline.entries.map((entry, i) => {
            const outcome = OUTCOME[entry.outcome];
            return (
              <li
                key={entry.id}
                data-outcome={entry.outcome}
                className="flex flex-wrap items-start gap-3 rounded-lg border px-3 py-2 text-sm"
              >
                <span className="w-5 text-right font-mono text-xs text-muted-foreground">{i + 1}</span>
                <span className="flex items-center gap-1.5 font-medium">
                  <span aria-hidden="true" className={`size-2 rounded-full ${PERSON_DOT[entry.person]}`} />
                  {entry.person}
                </span>
                <span className={`rounded-full border px-2 py-0.5 text-xs font-medium ${outcome.className}`}>
                  {outcome.label}
                </span>
                <span className="min-w-0 flex-1 basis-64">{describe(entry)}</span>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
