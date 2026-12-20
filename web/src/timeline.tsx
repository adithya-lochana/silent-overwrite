import { createContext, ReactNode, useCallback, useContext, useMemo, useRef, useState } from 'react';
import type { Ticket, TicketFields } from './api';
import { differingFields, FIELDS, fieldsOf } from './ConflictView';
import type { User } from './settings';

export type Outcome = 'saved' | 'overwrote' | 'refused' | 'failed' | 'refetched';

export interface TimelineEntry {
  id: number;
  person: User;
  outcome: Outcome;
  /** The version sent with a save. */
  versionSent?: number;
  /** The version the form's content came from, when it differs from the one sent. */
  formVersion?: number;
  status?: number;
  /** The version the ticket has after a save, or the one a refetch loaded. */
  versionAfter?: number;
  /** For an overwrite: whose change, and which fields. */
  overwrote?: { person: User; fields: string[] };
  /** For an accepted save: the fields this person changed, with the values saved. */
  changes?: Partial<TicketFields>;
}

/** A save as a browser reports it. */
export interface SaveReport {
  person: User;
  /** The fields sent, and the ticket the form took the version from. */
  fields: TicketFields;
  base: Ticket;
  /** The version this browser's form content was based on. */
  formVersion: number;
  /** The saved ticket, or the HTTP status of a refused or failed save. */
  saved?: Ticket;
  status: number;
}

interface Timeline {
  entries: TimelineEntry[];
  reportSave: (report: SaveReport) => void;
  reportRefetch: (person: User, version: number) => void;
}

interface AcceptedSave {
  person: User;
  version: number;
  /** The fields this person changed, with the values they saved. */
  changes: Partial<TicketFields>;
}

const TimelineContext = createContext<Timeline | null>(null);

/** Collects every save and refetch of the browsers inside it, in order. */
export function TimelineProvider({ children }: { children: ReactNode }) {
  const [entries, setEntries] = useState<TimelineEntry[]>([]);
  const accepted = useRef<AcceptedSave[]>([]);
  const nextId = useRef(1);

  const add = useCallback((entry: Omit<TimelineEntry, 'id'>) => {
    const id = nextId.current++;
    setEntries((list) => [...list, { ...entry, id }]);
  }, []);

  const reportSave = useCallback(
    (report: SaveReport) => {
      const versionSent = report.base.version;
      const formVersion = report.formVersion !== versionSent ? report.formVersion : undefined;
      if (!report.saved) {
        const refused = report.status === 409 || report.status === 412 || report.status === 428;
        add({ person: report.person, outcome: refused ? 'refused' : 'failed', versionSent, formVersion, status: report.status });
        return;
      }

      const saved = report.saved;
      // A change by the other person that this browser never saw, and that this save undid.
      let overwrote: TimelineEntry['overwrote'];
      for (const earlier of accepted.current) {
        if (earlier.person === report.person || earlier.version <= report.formVersion) continue;
        const lost = (Object.keys(earlier.changes) as Array<keyof TicketFields>).filter(
          (key) => saved[key] !== earlier.changes[key],
        );
        if (lost.length) {
          const labels = lost.map((key) => FIELDS.find((f) => f.key === key)?.label.toLowerCase() ?? key);
          overwrote = { person: earlier.person, fields: [...new Set([...(overwrote?.fields ?? []), ...labels])] };
        }
      }

      const changed = differingFields(report.fields, fieldsOf(report.base));
      const changes: Partial<TicketFields> = Object.fromEntries(changed.map((key) => [key, saved[key]]));
      accepted.current.push({ person: report.person, version: saved.version, changes });
      add({
        person: report.person,
        outcome: overwrote ? 'overwrote' : 'saved',
        versionSent,
        formVersion,
        status: report.status,
        versionAfter: saved.version,
        overwrote,
        changes,
      });
    },
    [add],
  );

  const reportRefetch = useCallback(
    (person: User, version: number) => add({ person, outcome: 'refetched', versionAfter: version }),
    [add],
  );

  const value = useMemo(() => ({ entries, reportSave, reportRefetch }), [entries, reportSave, reportRefetch]);
  return <TimelineContext.Provider value={value}>{children}</TimelineContext.Provider>;
}

/** The timeline of the surrounding split view, or null outside one. */
export function useTimeline(): Timeline | null {
  return useContext(TimelineContext);
}
