import { BadRequestException, HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { setTimeout as sleep } from 'node:timers/promises';
import { Repository } from 'typeorm';
import { Ticket } from '../records/ticket.entity';
import { staleSaveError } from './conditional-update';
import { SaveRequest, SaveStrategy } from './save-strategy';

/**
 * Looks right, is not: read the ticket, compare versions in TypeScript, then
 * UPDATE ... WHERE id = :id in a separate statement.
 *
 * It refuses a stale save that arrives after the other save has finished. But
 * between the read and the write, another request can pass the same check and
 * write first; this one then overwrites it. The window is usually a few
 * milliseconds. APP_COMPARE_DELAY_MS (default 0) widens it on purpose, so the
 * race can be seen; any result produced with a delay must say so.
 */
@Injectable()
export class AppCompareStrategy implements SaveStrategy {
  readonly name = 'app-compare';
  readonly description = 'Reads, compares the version in code, then writes: a race window remains.';

  constructor(@InjectRepository(Ticket) private readonly tickets: Repository<Ticket>) {}

  async save({ id, changes, version }: SaveRequest): Promise<Ticket> {
    if (version === undefined) {
      throw new BadRequestException('app-compare needs the version you read, in the body');
    }

    // 1. Read.
    const current = await this.tickets.findOneBy({ id });
    if (!current) throw new NotFoundException(`ticket ${id} not found`);

    // 2. Compare, in application code.
    if (current.version !== version) throw staleSaveError(current, HttpStatus.CONFLICT);

    // The race window: nothing stops another save from passing step 2 now.
    const delayMs = Number(process.env.APP_COMPARE_DELAY_MS ?? 0);
    if (delayMs > 0) await sleep(delayMs);

    // 3. Write, without the version in the WHERE clause.
    const result = await this.tickets
      .createQueryBuilder()
      .update(Ticket)
      .set({ ...changes, version: () => 'version + 1' })
      .where('id = :id', { id })
      .returning('*')
      .execute();

    if (result.affected === 0) throw new NotFoundException(`ticket ${id} not found`);
    return this.tickets.create(result.raw[0] as Ticket);
  }
}
