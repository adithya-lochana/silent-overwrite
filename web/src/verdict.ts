import type { Ticket, TicketFields } from './api';
import { FIELDS } from './ConflictView';
import type { TimelineEntry } from './timeline';

export interface Verdict {
  kind: 'waiting' | 'lost' | 'protected';
  title: string;
  details: string[];
}

const label = (key: keyof TicketFields) => FIELDS.find((f) => f.key === key)?.label.toLowerCase() ?? key;
const shown = (value: string | undefined) => (value ? `"${value}"` : 'empty');

/**
 * The outcome of a scenario, read from the ticket as stored on the server:
 * every change a person saved either is still there, or was replaced. A
 * replaced change counts as lost when the save that replaced it was made
 * without seeing it (the timeline marks that save as an overwrite).
 */
export function verdictFor(entries: TimelineEntry[], stored: Ticket | undefined): Verdict {
  const saves = entries.filter((e) => e.outcome !== 'refetched');
  const people = new Set(saves.map((e) => e.person));
  if (!stored || people.size < 2) {
    return {
      kind: 'waiting',
      title: 'No verdict yet',
      details: ['Let both Ana and Ben save the same ticket; the verdict then checks what the server kept.'],
    };
  }

  const lost: string[] = [];
  const kept: string[] = [];
  entries.forEach((entry, i) => {
    if (!entry.changes) return;
    for (const key of Object.keys(entry.changes) as Array<keyof TicketFields>) {
      const savedValue = entry.changes[key];
      if (stored[key] === savedValue) {
        kept.push(`${entry.person}'s ${label(key)} (${shown(savedValue)}) is stored.`);
        continue;
      }
      const overwrittenBy = entries
        .slice(i + 1)
        .find((later) => later.outcome === 'overwrote' && later.overwrote?.person === entry.person);
      if (overwrittenBy) {
        lost.push(
          `${entry.person} saved ${label(key)} ${shown(savedValue)}; the server now has ${shown(stored[key])}. ` +
            `${overwrittenBy.person}'s save got ${overwrittenBy.status} and nobody saw an error.`,
        );
      } else {
        kept.push(`${entry.person}'s ${label(key)} was replaced by a save made after seeing it.`);
      }
    }
  });

  if (lost.length) {
    return { kind: 'lost', title: 'A change was lost, silently', details: lost };
  }
  const refused = saves.filter((e) => e.outcome === 'refused');
  return {
    kind: 'protected',
    title: 'No change was lost',
    details: [
      ...kept,
      ...refused.map((e) => `${e.person}'s stale save was refused (${e.status}), so ${e.person} could decide what to do.`),
    ],
  };
}
