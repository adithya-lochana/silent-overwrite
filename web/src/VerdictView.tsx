import { useQuery } from '@tanstack/react-query';
import { CircleCheck, CircleHelp, TriangleAlert } from 'lucide-react';
import { getTicket } from './api';
import { useTimeline } from './timeline';
import { verdictFor } from './verdict';

const LOOK = {
  waiting: { Icon: CircleHelp, className: 'border-zinc-200 bg-background', iconClass: 'text-muted-foreground' },
  lost: { Icon: TriangleAlert, className: 'border-red-300 bg-red-50', iconClass: 'text-red-600' },
  protected: { Icon: CircleCheck, className: 'border-emerald-300 bg-emerald-50', iconClass: 'text-emerald-600' },
} as const;

/** The outcome so far, checked against the ticket stored on the server. */
export function VerdictView({ ticketId }: { ticketId: number }) {
  const timeline = useTimeline();
  const stored = useQuery({ queryKey: ['stored', ticketId], queryFn: () => getTicket(ticketId) });
  if (!timeline) return null;

  const verdict = verdictFor(timeline.entries, stored.data?.ticket);
  const { Icon, className, iconClass } = LOOK[verdict.kind];

  return (
    <section
      aria-label="Verdict"
      data-verdict={verdict.kind}
      className={`flex gap-3 rounded-xl border p-4 shadow-sm ${className}`}
    >
      <Icon className={`mt-0.5 size-5 shrink-0 ${iconClass}`} aria-hidden="true" />
      <div className="flex flex-col gap-1">
        <h2 className="text-sm font-semibold">
          Verdict: {verdict.title}
        </h2>
        <ul className="flex flex-col gap-0.5 text-sm">
          {verdict.details.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </div>
    </section>
  );
}
