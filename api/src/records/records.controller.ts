import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Query,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { StrategyRegistry } from '../strategies/strategy-registry';
import { etagFor } from './etag';
import { RecordsService } from './records.service';
import { parseSaveBody } from './save-body';
import { Ticket } from './ticket.entity';

@Controller()
export class RecordsController {
  constructor(
    private readonly records: RecordsService,
    private readonly strategies: StrategyRegistry,
  ) {}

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

  /** Saves with the strategy named in ?strategy=<name>. */
  @Put('records/:id')
  async save(
    @Param('id', ParseIntPipe) id: number,
    @Query('strategy') strategyName: string | undefined,
    @Headers('if-match') ifMatch: string | undefined,
    @Body() body: unknown,
    @Res({ passthrough: true }) res: Response,
  ): Promise<Ticket> {
    const strategy = this.strategies.get(strategyName);
    const { changes, version } = parseSaveBody(body);
    const saved = await strategy.save({ id, changes, version, ifMatch });
    res.setHeader('ETag', etagFor(saved.version));
    return saved;
  }

  @Get('strategies')
  listStrategies(): Array<{ name: string; description: string }> {
    return this.strategies.list();
  }

  /** Restores the seed data. Local demo use only. */
  @Post('admin/reset')
  @HttpCode(200)
  reset(): Promise<Ticket[]> {
    return this.records.reset();
  }
}
