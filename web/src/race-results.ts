/** One run of the race script, as written to race/results/<date>-<strategy>.json. */
export interface RaceRun {
  date: string;
  strategy: string;
  parameters: { writers: number; iterations: number; delayMs: number };
  attempted: number;
  accepted: number;
  refused: number;
  failed: number;
  lost: number;
  durationMs: number;
  transactionIsolation: string;
}

// The committed result files, bundled at build time. Nothing is measured in the browser.
const files = import.meta.glob<RaceRun>('../../race/results/*.json', { eager: true, import: 'default' });

/** Every run, newest first. */
export function allRuns(source: Record<string, RaceRun> = files): RaceRun[] {
  return Object.values(source).sort((a, b) => b.date.localeCompare(a.date));
}

/** For each strategy, its newest run with no artificial delay, in the order given. */
export function latestPerStrategy(runs: RaceRun[], order: string[]): RaceRun[] {
  return order.flatMap((strategy) => {
    const run = runs.find((r) => r.strategy === strategy && r.parameters.delayMs === 0);
    return run ? [run] : [];
  });
}
