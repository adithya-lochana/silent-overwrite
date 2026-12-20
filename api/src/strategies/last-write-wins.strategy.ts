import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Ticket } from '../records/ticket.entity';
import { SaveRequest, SaveStrategy } from './save-strategy';

/**
 * No check at all: UPDATE ... WHERE id = :id.
 * Whatever the client sends replaces what is stored, even if the client's copy
 * is older than the stored one. Two people saving one after the other means the
 * second silently erases the first person's change.
 */
@Injectable()
export class LastWriteWinsStrategy implements SaveStrategy {
  readonly name = 'last-write-wins';
  readonly description = 'No check: the last save replaces whatever is stored.';

  constructor(@InjectRepository(Ticket) private readonly tickets: Repository<Ticket>) {}

  async save({ id, changes }: SaveRequest): Promise<Ticket> {
    const result = await this.tickets
      .createQueryBuilder()
      .update(Ticket)
      // The version still goes up, so readers can see a write happened;
      // it is just never compared.
      .set({ ...changes, version: () => 'version + 1' })
      .where('id = :id', { id })
      .returning('*')
      .execute();

    if (result.affected === 0) throw new NotFoundException(`ticket ${id} not found`);
    return this.tickets.create(result.raw[0] as Ticket);
  }
}
