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
