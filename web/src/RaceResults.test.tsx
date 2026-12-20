import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { allRuns, latestPerStrategy, RaceRun } from './race-results';
import { RaceResults } from './RaceResults';

// The committed files, read straight from disk, to compare with what the view bundles.
const dir = resolve(process.cwd(), '../race/results');
const onDisk: RaceRun[] = readdirSync(dir)
  .filter((f) => f.endsWith('.json'))
  .map((f) => JSON.parse(readFileSync(resolve(dir, f), 'utf8')));

describe('race results', () => {
  it('bundles every committed result file, newest first', () => {
    const runs = allRuns();
    expect(runs).toHaveLength(onDisk.length);
    expect(new Set(runs.map((r) => `${r.date} ${r.strategy}`))).toEqual(
      new Set(onDisk.map((r) => `${r.date} ${r.strategy}`)),
    );
    expect(runs.map((r) => r.date)).toEqual([...runs.map((r) => r.date)].sort().reverse());
  });

  it('the table shows every run with its parameters and counts, exactly as in the files', () => {
    render(<RaceResults />);
    const rows = within(screen.getByRole('table', { name: 'All race runs' })).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(onDisk.length);

    for (const [i, run] of allRuns().entries()) {
      const cells = within(rows[i]).getAllByRole('cell').map((c) => c.textContent);
      expect(cells).toEqual([
        `${run.date.slice(0, 10)} ${run.date.slice(11, 16)} UTC`,
        run.strategy,
        String(run.parameters.writers),
        String(run.parameters.iterations),
        `${run.parameters.delayMs} ms`,
        run.transactionIsolation,
        String(run.accepted),
        String(run.refused),
        String(run.lost),
      ]);
    }
  });

  it('the chart shows, per strategy, the newest run without delay', () => {
    render(<RaceResults />);
    const bars = within(screen.getByRole('list', { name: 'Lost writes per strategy' })).getAllByRole('listitem');
    const order = ['last-write-wins', 'app-compare', 'orm-version-column', 'conditional-409', 'etag-412'];
    const expected = order.map((strategy) =>
      onDisk
        .filter((r) => r.strategy === strategy && r.parameters.delayMs === 0)
        .sort((a, b) => b.date.localeCompare(a.date))[0],
    );

    expect(bars.map((b) => b.dataset.strategy)).toEqual(order);
    expected.forEach((run, i) =>
      expect(bars[i]).toHaveTextContent(`${run.lost} lost of ${run.accepted} accepted (${run.attempted} sent)`),
    );
  });

  it('skips delayed runs in the chart and shows nothing without results', () => {
    const run = (strategy: string, delayMs: number, date: string): RaceRun => ({
      date, strategy, parameters: { writers: 1, iterations: 1, delayMs },
      attempted: 1, accepted: 1, refused: 0, failed: 0, lost: delayMs, durationMs: 1, transactionIsolation: 'read committed',
    });
    const runs = [run('app-compare', 50, '2026-02-01'), run('app-compare', 0, '2026-01-01')];
    expect(latestPerStrategy(runs, ['app-compare'])).toEqual([runs[1]]);

    const { container } = render(<RaceResults runs={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
