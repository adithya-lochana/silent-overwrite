import { Column, Entity, PrimaryGeneratedColumn, VersionColumn } from 'typeorm';

/** The shared record two people edit at the same time. */
@Entity('tickets')
export class Ticket {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ type: 'varchar', length: 200 })
  title!: string;

  @Column({ type: 'text', default: '' })
  description!: string;

  @Column({ type: 'varchar', length: 20, default: 'open' })
  status!: string;

  @Column({ type: 'varchar', length: 20, default: 'normal' })
  priority!: string;

  @Column({ type: 'varchar', length: 100, default: '' })
  assignee!: string;

  /**
   * Starts at 1 and goes up by one on every write. Every save strategy bumps it;
   * only some of them check it.
   */
  @VersionColumn({ default: 1 })
  version!: number;
}

/** Fields a client may change. */
export const editableFields = ['title', 'description', 'status', 'priority', 'assignee'] as const;
export type EditableField = (typeof editableFields)[number];
export type TicketChanges = Partial<Pick<Ticket, EditableField>>;
