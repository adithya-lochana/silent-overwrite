import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ExternalLink, RefreshCw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ApiError, LoadedTicket, TicketFields } from './api';
import { EditForm } from './EditForm';
import type { User } from './settings';
import { useTimeline } from './timeline';

const BAR: Record<User, string> = {
  Ana: 'bg-sky-50 border-sky-200',
  Ben: 'bg-violet-50 border-violet-200',
};

interface PersonPanelProps {
  person: User;
  ticketId: number;
  strategy: string;
  refetchTrap: boolean;
  /** The version stored on the server, to show when this browser is behind. */
  storedVersion?: number;
  /** Address of this person's own window. */
  ownWindowHref: string;
  /** Called when a save from this panel has an answer (success or error). */
  onSaveSettled: () => void;
}

/**
 * One person's browser. It has its own QueryClient, so it caches and refetches
 * on its own, like a separate browser: another person's save does not reach it.
 *
 * Both panels live in one window, so a window-focus refetch would refresh both at
 * once. That is switched off here; refreshing one person's view is a separate step.
 */
export function PersonPanel(props: PersonPanelProps) {
  const { person, ticketId, strategy, refetchTrap, storedVersion, ownWindowHref, onSaveSettled } = props;
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { refetchOnWindowFocus: false } } }),
  );
  const [editing, setEditing] = useState(false);
  const [held, setHeld] = useState<number | null>(null);
  const timeline = useTimeline();

  useEffect(
    () =>
      client.getMutationCache().subscribe((event) => {
        if (event.type !== 'updated') return;
        const { mutation, action } = event;
        if (action.type !== 'success' && action.type !== 'error') return;

        const sent = mutation.state.variables as
          | { fields: TicketFields; base: LoadedTicket; formVersion: number }
          | undefined;
        if (sent && timeline) {
          const error = mutation.state.error;
          timeline.reportSave({
            person,
            fields: sent.fields,
            base: sent.base.ticket,
            formVersion: sent.formVersion,
            saved: action.type === 'success' ? (mutation.state.data as LoadedTicket).ticket : undefined,
            status: action.type === 'success' ? 200 : error instanceof ApiError ? error.status : 0,
          });
        }
        onSaveSettled();
      }),
    [client, onSaveSettled, person, timeline],
  );

  const behind = held !== null && storedVersion !== undefined && storedVersion > held;
  const [refreshing, setRefreshing] = useState(false);

  /**
   * What happens when a person switches back to their browser tab: TanStack Query
   * refetches the data on the page in the background. Only this browser refetches.
   */
  const comeBack = async () => {
    setRefreshing(true);
    try {
      await client.refetchQueries({ type: 'active' });
      const loaded = client.getQueryData<LoadedTicket>(['ticket', ticketId]);
      if (loaded) timeline?.reportRefetch(person, loaded.ticket.version);
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <section
      aria-label={`${person}'s browser`}
      className="flex flex-col overflow-hidden rounded-xl border bg-background shadow-sm"
    >
      <div className={`flex flex-wrap items-center gap-2 border-b px-3 py-2 ${BAR[person]}`}>
        <span aria-hidden="true" className="flex gap-1">
          <span className="size-2.5 rounded-full bg-red-300" />
          <span className="size-2.5 rounded-full bg-amber-300" />
          <span className="size-2.5 rounded-full bg-emerald-300" />
        </span>
        <span className="text-sm font-semibold">{person}'s browser</span>
        {held !== null && (
          <Badge variant="secondary" data-testid="holds-version">
            holds version {held}
          </Badge>
        )}
        {behind && (
          <Badge variant="outline" className="border-amber-500 bg-amber-50 text-amber-800">
            behind the server (version {storedVersion})
          </Badge>
        )}
        <a
          href={ownWindowHref}
          target="_blank"
          rel="noopener"
          className="ml-auto inline-flex items-center gap-1 text-xs text-muted-foreground underline-offset-2 hover:underline"
        >
          Open in own window
          <ExternalLink className="size-3" aria-hidden="true" />
        </a>
      </div>

      <QueryClientProvider client={client}>
        <div className="flex-1 p-4">
          {editing ? (
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-dashed px-3 py-2 text-xs text-muted-foreground">
                <Button size="sm" variant="secondary" onClick={comeBack} disabled={refreshing}>
                  <RefreshCw aria-hidden="true" className={refreshing ? 'animate-spin' : undefined} />
                  {person} comes back to this tab
                </Button>
                <span>
                  Simulated: like switching back to a browser tab, the page refetches the ticket in the background.
                  Only {person}'s browser refetches.
                </span>
              </div>
              <EditForm
                ticketId={ticketId}
                strategy={strategy}
                user={person}
                refetchTrap={refetchTrap}
                onBaseVersion={setHeld}
                onClose={() => {
                  setEditing(false);
                  setHeld(null);
                }}
              />
            </div>
          ) : (
            <div className="flex h-full flex-col items-start justify-center gap-3 py-6 text-sm text-muted-foreground">
              <p>{person} has not opened ticket {ticketId} yet.</p>
              <Button onClick={() => setEditing(true)}>
                Open ticket {ticketId} as {person}
              </Button>
            </div>
          )}
        </div>
      </QueryClientProvider>
    </section>
  );
}
