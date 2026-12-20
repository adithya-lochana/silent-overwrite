import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { SAVE_STRATEGIES, SaveStrategy } from './save-strategy';

/** Looks up a strategy by the name in ?strategy=<name>. */
@Injectable()
export class StrategyRegistry {
  private readonly byName: Map<string, SaveStrategy>;

  constructor(@Inject(SAVE_STRATEGIES) strategies: SaveStrategy[]) {
    this.byName = new Map(strategies.map((s) => [s.name, s]));
  }

  list(): Array<{ name: string; description: string }> {
    return [...this.byName.values()].map(({ name, description }) => ({ name, description }));
  }

  get(name: string | undefined): SaveStrategy {
    if (!name) throw new BadRequestException('the strategy query parameter is required');
    const strategy = this.byName.get(name);
    if (!strategy) {
      throw new BadRequestException(
        `unknown strategy "${name}"; use one of: ${[...this.byName.keys()].join(', ')}`,
      );
    }
    return strategy;
  }
}
