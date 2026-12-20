import { Injectable, NotFoundException, OnApplicationBootstrap } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { seedTickets } from './seed';
import { Ticket } from './ticket.entity';

@Injectable()
export class RecordsService implements OnApplicationBootstrap {
  constructor(@InjectRepository(Ticket) private readonly tickets: Repository<Ticket>) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.reset();
  }

  list(): Promise<Ticket[]> {
    return this.tickets.find({ order: { id: 'ASC' } });
  }

  async get(id: number): Promise<Ticket> {
    const ticket = await this.tickets.findOneBy({ id });
    if (!ticket) throw new NotFoundException(`ticket ${id} not found`);
    return ticket;
  }

  /** Removes every ticket and restores the seed data, ids from 1 and version 1. */
  async reset(): Promise<Ticket[]> {
    await this.tickets.manager.transaction(async (em) => {
      await em.query('TRUNCATE TABLE tickets RESTART IDENTITY');
      await em.getRepository(Ticket).insert(seedTickets);
    });
    return this.list();
  }
}
