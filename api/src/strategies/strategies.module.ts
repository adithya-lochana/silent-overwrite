import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Ticket } from '../records/ticket.entity';
import { AppCompareStrategy } from './app-compare.strategy';
import { Conditional409Strategy } from './conditional-409.strategy';
import { Etag412Strategy } from './etag-412.strategy';
import { LastWriteWinsStrategy } from './last-write-wins.strategy';
import { OrmVersionColumnStrategy } from './orm-version-column.strategy';
import { SAVE_STRATEGIES, SaveStrategy } from './save-strategy';
import { StrategyRegistry } from './strategy-registry';

/** Every strategy, in the order the UI lists them. Add a new strategy here. */
const strategies = [
  LastWriteWinsStrategy,
  AppCompareStrategy,
  OrmVersionColumnStrategy,
  Conditional409Strategy,
  Etag412Strategy,
];

@Module({
  imports: [TypeOrmModule.forFeature([Ticket])],
  providers: [
    ...strategies,
    {
      provide: SAVE_STRATEGIES,
      useFactory: (...all: SaveStrategy[]) => all,
      inject: strategies,
    },
    StrategyRegistry,
  ],
  exports: [StrategyRegistry],
})
export class StrategiesModule {}
