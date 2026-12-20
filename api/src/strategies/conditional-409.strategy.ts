import { BadRequestException, HttpStatus, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Ticket } from '../records/ticket.entity';
import { refuseStaleSave, updateIfVersionMatches } from './conditional-update';
import { SaveRequest, SaveStrategy } from './save-strategy';

/**
 * The client sends the version it read in the body. One UPDATE with the version
 * in the WHERE clause; if no row matched, the save is refused with 409 Conflict
 * and the current ticket.
 */
@Injectable()
export class Conditional409Strategy implements SaveStrategy {
  readonly name = 'conditional-409';
  readonly description = 'Version in the body, checked inside the UPDATE; a stale save gets 409.';

  constructor(@InjectRepository(Ticket) private readonly tickets: Repository<Ticket>) {}

  async save({ id, changes, version }: SaveRequest): Promise<Ticket> {
    if (version === undefined) {
      throw new BadRequestException('conditional-409 needs the version you read, in the body');
    }
    const saved = await updateIfVersionMatches(this.tickets, id, version, changes);
    return saved ?? refuseStaleSave(this.tickets, id, HttpStatus.CONFLICT);
  }
}
