/**
 * Strategy, trap and (in a person's own window) who is editing. Kept in the
 * address bar. Without a user the page shows both people side by side;
 * /?user=Ana and /?user=Ben open one person in their own window.
 */

export const USERS = ['Ana', 'Ben'] as const;
export type User = (typeof USERS)[number];

/** Version in the body with 409: the recommended design for this app. */
export const DEFAULT_STRATEGY = 'conditional-409';

export interface Settings {
  /** Set only in a person's own window; null shows both people side by side. */
  user: User | null;
  strategy: string;
  /** The refetch trap: the form reads the version from the live query at save time. */
  refetchTrap: boolean;
}

export function readSettings(search: string = window.location.search): Settings {
  const params = new URLSearchParams(search);
  const user = params.get('user');
  return {
    user: (USERS as readonly string[]).includes(user ?? '') ? (user as User) : null,
    strategy: params.get('strategy') || DEFAULT_STRATEGY,
    refetchTrap: params.get('trap') === 'on',
  };
}

export function writeSettings(settings: Settings): void {
  const params = new URLSearchParams(window.location.search);
  if (settings.user) params.set('user', settings.user);
  else params.delete('user');
  params.set('strategy', settings.strategy);
  if (settings.refetchTrap) params.set('trap', 'on');
  else params.delete('trap');
  window.history.replaceState(null, '', `${window.location.pathname}?${params}`);
}

/** Address of one person's own window, with the same strategy and trap. */
export function ownWindowHref(user: User, settings: Settings): string {
  const params = new URLSearchParams({ user, strategy: settings.strategy });
  if (settings.refetchTrap) params.set('trap', 'on');
  return `/?${params}`;
}
