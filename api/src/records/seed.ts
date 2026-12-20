import { Ticket } from './ticket.entity';

/** The known starting state restored on start and by POST /admin/reset. */
export const seedTickets: Array<Omit<Ticket, 'id' | 'version'>> = [
  {
    title: 'Customer cannot reset password',
    description: 'Reset email arrives, but the link says it has expired.',
    status: 'open',
    priority: 'high',
    assignee: '',
  },
  {
    title: 'Invoice shows the wrong billing address',
    description: 'The March invoice still uses the old office address.',
    status: 'open',
    priority: 'normal',
    assignee: '',
  },
  {
    title: 'Export to CSV times out',
    description: 'Exports over 50,000 rows stop after 30 seconds.',
    status: 'in-progress',
    priority: 'normal',
    assignee: 'Ben',
  },
  {
    title: 'Typo on the pricing page',
    description: '"Anual" should be "Annual".',
    status: 'open',
    priority: 'low',
    assignee: 'Ana',
  },
];
