import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Ticket } from '../records/ticket.entity';
import { refuseStaleSave, staleSaveError, updateIfVersionMatches } from './conditional-update';
import { SaveRequest, SaveStrategy } from './save-strategy';

/**
 * HTTP conditional request: the client sends back the ETag it got from
 * GET /records/:id in an If-Match header. The same one-statement conditional
 * UPDATE as conditional-409 does the check.
 *
 * - If-Match missing: 428 Precondition Required (the server insists on it).
 * - If-Match does not match the current version: 412 Precondition Failed.
 * - Weak ETags (W/"...") never match: If-Match uses strong comparison.
 */
@Injectable()
export class Etag412Strategy implements SaveStrategy {
  readonly name = 'etag-412';
  readonly description = 'ETag sent back in If-Match, checked inside the UPDATE; stale gets 412, missing gets 428.';

  constructor(@InjectRepository(Ticket) private readonly tickets: Repository<Ticket>) {}

  async save({ id, changes, ifMatch }: SaveRequest): Promise<Ticket> {
    const expected = parseIfMatch(ifMatch);

    if (expected === 'weak') {
      // A weak tag cannot pass a strong comparison, whatever its value.
      const current = await this.tickets.findOneBy({ id });
      if (!current) throw new NotFoundException(`ticket ${id} not found`);
      throw staleSaveError(current, HttpStatus.PRECONDITION_FAILED);
    }

    const saved = await updateIfVersionMatches(this.tickets, id, expected, changes);
    return saved ?? refuseStaleSave(this.tickets, id, HttpStatus.PRECONDITION_FAILED);
  }
}

/** Reads one entity tag from If-Match: a version number, or 'weak'. */
function parseIfMatch(header: string | undefined): number | 'weak' {
  if (header === undefined || header.trim() === '') {
    throw new HttpException(
      {
        statusCode: HttpStatus.PRECONDITION_REQUIRED,
        message: 'etag-412 needs an If-Match header with the ETag you read',
      },
      HttpStatus.PRECONDITION_REQUIRED,
    );
  }

  const value = header.trim();
  if (/^W\/"[^"]*"$/.test(value)) return 'weak';

  const strong = /^"(\d+)"$/.exec(value);
  if (!strong) {
    throw new BadRequestException('If-Match must be one entity tag, for example "3"');
  }
  return Number(strong[1]);
}
