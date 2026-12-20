/**
 * Who is editing and with which strategy. Kept in the address bar, so two
 * windows can be two people: /?user=Ana and /?user=Ben.
 */

export const USERS = ['Ana', 'Ben'] as const;
export type User = (typeof USERS)[number];

/** Version in the body with 409: the recommended design for this app. */
export const DEFAULT_STRATEGY = 'conditional-409';

export interface Settings {
  user: User;
  strategy: string;
  /** The refetch trap: the form reads the version from the live query at save time. */
  refetchTrap: boolean;
}

export function readSettings(search: string = window.location.search): Settings {
  const params = new URLSearchParams(search);
  const user = params.get('user');
  return {
    user: (USERS as readonly string[]).includes(user ?? '') ? (user as User) : USERS[0],
    strategy: params.get('strategy') || DEFAULT_STRATEGY,
    refetchTrap: params.get('trap') === 'on',
  };
}

export function writeSettings(settings: Settings): void {
  const params = new URLSearchParams(window.location.search);
  params.set('user', settings.user);
  params.set('strategy', settings.strategy);
  if (settings.refetchTrap) params.set('trap', 'on');
  else params.delete('trap');
  window.history.replaceState(null, '', `${window.location.pathname}?${params}`);
}
