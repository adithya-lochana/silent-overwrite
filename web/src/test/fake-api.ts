import { vi } from 'vitest';
import type { Strategy, Ticket } from '../api';

export const strategies: Strategy[] = [
  { name: 'last-write-wins', description: 'No check: the last save replaces whatever is stored.' },
  { name: 'conditional-409', description: 'Version in the body, checked inside the UPDATE; a stale save gets 409.' },
];

export function ticket(overrides: Partial<Ticket> = {}): Ticket {
  return {
    id: 1,
    title: 'Customer cannot reset password',
    description: 'Reset link expired.',
    status: 'open',
    priority: 'high',
    assignee: '',
    version: 1,
    ...overrides,
  };
}

type Handler = (url: URL, init: RequestInit | undefined) => { status?: number; body?: unknown; headers?: Record<string, string> };

/** Replaces fetch with a function that answers from the given handler. */
export function stubFetch(handler: Handler) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const { status = 200, body, headers = {} } = handler(url, init);
    return new Response(body === undefined ? null : JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json', ...headers },
    });
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}
