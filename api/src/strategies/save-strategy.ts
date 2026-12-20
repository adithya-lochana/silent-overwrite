import { Ticket, TicketChanges } from '../records/ticket.entity';

/** What a client sent for one save. */
export interface SaveRequest {
  id: number;
  /** The fields the client's form holds; for a stale form, these may be old values. */
  changes: TicketChanges;
  /** The version the client read, sent in the body by body-based strategies. */
  version?: number;
  /** The raw If-Match header, used by header-based strategies. */
  ifMatch?: string;
}

/**
 * One way of saving a ticket. Each strategy is its own provider; the controller
 * picks one by name, so strategies can be added without changing the controller.
 */
export interface SaveStrategy {
  /** Name used in ?strategy=<name>. */
  readonly name: string;
  /** One line for the UI picker. */
  readonly description: string;
  /** Saves and returns the ticket as stored, or throws an HTTP exception (404, 409, 412, 428). */
  save(request: SaveRequest): Promise<Ticket>;
}

/** Injection token for the list of all strategies. */
export const SAVE_STRATEGIES = Symbol('SAVE_STRATEGIES');
