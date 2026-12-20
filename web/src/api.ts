/** Calls to the Silent Overwrite API. */

export const API_URL: string = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';

export interface Ticket {
  id: number;
  title: string;
  description: string;
  status: string;
  priority: string;
  assignee: string;
  version: number;
}

export interface Strategy {
  name: string;
  description: string;
}

/** An HTTP error with the status and the parsed body, when there is one. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly body: unknown,
  ) {
    super(`request failed with ${status}`);
  }
}

async function call<T>(path: string, init?: RequestInit): Promise<{ data: T; response: Response }> {
  const response = await fetch(`${API_URL}${path}`, init);
  const text = await response.text();
  const data = text ? JSON.parse(text) : undefined;
  if (!response.ok) throw new ApiError(response.status, data);
  return { data: data as T, response };
}

export async function listTickets(): Promise<Ticket[]> {
  return (await call<Ticket[]>('/records')).data;
}

export async function listStrategies(): Promise<Strategy[]> {
  return (await call<Strategy[]>('/strategies')).data;
}

export async function resetTickets(): Promise<Ticket[]> {
  return (await call<Ticket[]>('/admin/reset', { method: 'POST' })).data;
}

/** A ticket as loaded, with the ETag the server sent for it. */
export interface LoadedTicket {
  ticket: Ticket;
  etag: string | null;
}

export async function getTicket(id: number): Promise<LoadedTicket> {
  const { data, response } = await call<Ticket>(`/records/${id}`);
  // Readable across origins only because the API exposes ETag (CORS).
  return { ticket: data, etag: response.headers.get('ETag') };
}

export type TicketFields = Pick<Ticket, 'title' | 'description' | 'status' | 'priority' | 'assignee'>;

export interface SaveInput {
  id: number;
  strategy: string;
  fields: TicketFields;
  /** The version the form is based on, sent in the body. */
  version: number;
  /** The ETag the form is based on, sent as If-Match for the ETag strategy. */
  etag: string | null;
}

export async function saveTicket({ id, strategy, fields, version, etag }: SaveInput): Promise<LoadedTicket> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (strategy === 'etag-412' && etag) headers['If-Match'] = etag;

  const { data, response } = await call<Ticket>(`/records/${id}?strategy=${encodeURIComponent(strategy)}`, {
    method: 'PUT',
    headers,
    body: JSON.stringify({ ...fields, version }),
  });
  return { ticket: data, etag: response.headers.get('ETag') };
}
