/**
 * What each save strategy in the API does, for the strategy card. Kept in step
 * with api/src/strategies/: the SQL below is what each strategy's save runs.
 * "protects" matches the race results: only the strategies whose version check
 * is inside the UPDATE lost no writes.
 */
export interface StrategyInfo {
  /** One plain sentence: what the save does. */
  summary: string;
  /** The statements the save runs, in order. */
  sql: string[];
  /** What a save based on an old version gets back. */
  staleSave: string;
  protects: boolean;
  /** Why it protects, or where the change gets lost. */
  why: string;
}

export const STRATEGY_INFO: Record<string, StrategyInfo> = {
  'last-write-wins': {
    summary: 'Writes whatever arrives. The version goes up, but nothing compares it.',
    sql: ['UPDATE ticket SET …, version = version + 1 WHERE id = :id'],
    staleSave: '200 OK: the old copy replaces the newer one',
    protects: false,
    why: 'Nothing checks the version, so the last save erases any change made since it was read.',
  },
  'app-compare': {
    summary: 'Reads the ticket, compares the version in application code, then writes in a separate statement.',
    sql: ['SELECT * FROM ticket WHERE id = :id', 'UPDATE ticket SET …, version = version + 1 WHERE id = :id'],
    staleSave: '409 Conflict when the compare sees it, 200 OK when two saves pass the compare together',
    protects: false,
    why: 'Between the SELECT and the UPDATE another save can slip in; the UPDATE no longer checks the version.',
  },
  'orm-version-column': {
    summary: 'Loads the ticket and calls TypeORM save() on an entity with @VersionColumn.',
    sql: ['SELECT * FROM ticket WHERE id = :id', 'UPDATE ticket SET …, version = version + 1 WHERE id = :id'],
    staleSave: '200 OK: the old copy replaces the newer one',
    protects: false,
    why: 'save() bumps the version but filters on the primary key only, so it never compares versions.',
  },
  'conditional-409': {
    summary: 'The form sends the version it read in the body; one UPDATE writes only if that version is still current.',
    sql: ['UPDATE ticket SET …, version = version + 1 WHERE id = :id AND version = :expected'],
    staleSave: '409 Conflict, with the current ticket, so the user can choose',
    protects: true,
    why: 'The check and the write are one statement: no other save can come between them.',
  },
  'etag-412': {
    summary: 'The form sends the ETag it read in If-Match; one UPDATE writes only if that version is still current.',
    sql: ['UPDATE ticket SET …, version = version + 1 WHERE id = :id AND version = :expected'],
    staleSave: '412 Precondition Failed (428 when If-Match is missing)',
    protects: true,
    why: 'The same single conditional UPDATE, with the expected version taken from the HTTP header.',
  },
};
