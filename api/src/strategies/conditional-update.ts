import { ConflictException, HttpException, HttpStatus, NotFoundException } from '@nestjs/common';
import { Repository } from 'typeorm';
import { Ticket, TicketChanges } from '../records/ticket.entity';

/**
 * The check and the write in one statement:
 *
 *   UPDATE tickets SET ..., version = version + 1
 *   WHERE id = :id AND version = :expected
 *
 * PostgreSQL locks the row for the UPDATE. Under Read Committed, a second
 * UPDATE waiting on that lock re-checks its WHERE against the newly committed
 * row, so it matches nothing once the first one has bumped the version.
 * No window exists between reading the version and writing.
 *
 * Returns the stored ticket, or undefined when no row matched.
 */
export async function updateIfVersionMatches(
  tickets: Repository<Ticket>,
  id: number,
  expected: number,
  changes: TicketChanges,
): Promise<Ticket | undefined> {
  const result = await tickets
    .createQueryBuilder()
    .update(Ticket)
    .set({ ...changes, version: () => 'version + 1' })
    .where('id = :id AND version = :expected', { id, expected })
    .returning('*')
    .execute();

  return result.affected === 0 ? undefined : tickets.create(result.raw[0] as Ticket);
}

/**
 * Called when the conditional UPDATE matched no row: tells "the ticket is gone"
 * (404) apart from "someone saved first" (409 or 412), and sends the current
 * ticket so the client can show what changed.
 */
export async function refuseStaleSave(
  tickets: Repository<Ticket>,
  id: number,
  status: HttpStatus.CONFLICT | HttpStatus.PRECONDITION_FAILED,
): Promise<never> {
  const current = await tickets.findOneBy({ id });
  if (!current) throw new NotFoundException(`ticket ${id} not found`);
  throw staleSaveError(current, status);
}

/** The 409 or 412 response for a stale save, carrying the current ticket. */
export function staleSaveError(
  current: Ticket,
  status: HttpStatus.CONFLICT | HttpStatus.PRECONDITION_FAILED,
): HttpException {
  const body = {
    statusCode: status,
    message: `ticket ${current.id} was changed by someone else; it is now at version ${current.version}`,
    current,
  };
  return status === HttpStatus.CONFLICT ? new ConflictException(body) : new HttpException(body, status);
}
