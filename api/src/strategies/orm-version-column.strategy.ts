import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Ticket } from '../records/ticket.entity';
import { SaveRequest, SaveStrategy } from './save-strategy';

/**
 * The ORM trap: the entity has a @VersionColumn, so it feels protected.
 * Load the ticket, apply the client's fields, then repository.save(), trusting
 * the version column to protect the write.
 *
 * TypeORM's save() builds its UPDATE with WHERE on the primary key only and
 * bumps the version in SET. It never compares the version, so a save from an
 * old form still succeeds and overwrites newer data. (TypeORM only checks a
 * version when you ask for one on a locked read, which this flow does not do.)
 *
 * The client's version is deliberately not copied onto the entity: TypeORM
 * would then write that old number back (SET version = <old>), so the version
 * would go backwards instead of protecting anything.
 */
@Injectable()
export class OrmVersionColumnStrategy implements SaveStrategy {
  readonly name = 'orm-version-column';
  readonly description = 'TypeORM save() with @VersionColumn: the version goes up but is never checked.';

  constructor(@InjectRepository(Ticket) private readonly tickets: Repository<Ticket>) {}

  async save({ id, changes }: SaveRequest): Promise<Ticket> {
    const ticket = await this.tickets.findOneBy({ id });
    if (!ticket) throw new NotFoundException(`ticket ${id} not found`);

    Object.assign(ticket, changes);
    return this.tickets.save(ticket);
  }
}
