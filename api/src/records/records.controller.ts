import { Controller, Get, HttpCode, Param, ParseIntPipe, Post, Res } from '@nestjs/common';
import type { Response } from 'express';
import { etagFor } from './etag';
import { RecordsService } from './records.service';
import { Ticket } from './ticket.entity';

@Controller()
export class RecordsController {
  constructor(private readonly records: RecordsService) {}

  @Get('records')
  list(): Promise<Ticket[]> {
    return this.records.list();
  }

  @Get('records/:id')
  async get(
    @Param('id', ParseIntPipe) id: number,
    @Res({ passthrough: true }) res: Response,
  ): Promise<Ticket> {
    const ticket = await this.records.get(id);
    res.setHeader('ETag', etagFor(ticket.version));
    return ticket;
  }

  /** Restores the seed data. Local demo use only. */
  @Post('admin/reset')
  @HttpCode(200)
  reset(): Promise<Ticket[]> {
    return this.records.reset();
  }
}
