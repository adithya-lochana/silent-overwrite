import { render, screen, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { STRATEGY_INFO } from './strategy-info';
import { StrategyCard } from './StrategyCard';

const STRATEGIES = ['last-write-wins', 'app-compare', 'orm-version-column', 'conditional-409', 'etag-412'];

/** The strategies' source in the API, next to this web app (tests run from web/). */
const apiSource = (file: string) => readFileSync(resolve(process.cwd(), '../api/src/strategies', file), 'utf8');

describe('strategy card', () => {
  it.each(STRATEGIES)('%s shows its WHERE clause and a protects label', (name) => {
    render(<StrategyCard name={name} />);
    const card = screen.getByRole('region', { name: `How ${name} saves` });

    expect(within(card).getByText(/WHERE id = :id/)).toBeInTheDocument();
    expect(within(card).getByTestId('protects-label')).toHaveTextContent(
      STRATEGY_INFO[name].protects ? 'Protects saves' : 'Does not protect saves',
    );
  });

  it('says only the strategies that check the version inside the UPDATE protect (as the race measured)', () => {
    const protecting = STRATEGIES.filter((name) => STRATEGY_INFO[name].protects);
    expect(protecting).toEqual(['conditional-409', 'etag-412']);
    for (const name of protecting) expect(STRATEGY_INFO[name].sql.join()).toContain('AND version = :expected');
    for (const name of STRATEGIES.filter((n) => !protecting.includes(n))) {
      expect(STRATEGY_INFO[name].sql.join()).not.toContain('version = :expected');
    }
  });

  it('matches the WHERE clauses in the API code', () => {
    expect(apiSource('last-write-wins.strategy.ts')).toContain(".where('id = :id', { id })");
    expect(apiSource('app-compare.strategy.ts')).toContain(".where('id = :id', { id })");
    expect(apiSource('app-compare.strategy.ts')).toContain('findOneBy({ id })');
    // TypeORM's save() filters on the primary key only.
    expect(apiSource('orm-version-column.strategy.ts')).toContain('this.tickets.save(ticket)');
    expect(apiSource('conditional-update.ts')).toContain(".where('id = :id AND version = :expected'");
    expect(apiSource('conditional-409.strategy.ts')).toContain('updateIfVersionMatches(');
    expect(apiSource('etag-412.strategy.ts')).toContain('updateIfVersionMatches(');
  });

  it('shows nothing for a strategy it does not know', () => {
    const { container } = render(<StrategyCard name="unknown" />);
    expect(container).toBeEmptyDOMElement();
  });
});
