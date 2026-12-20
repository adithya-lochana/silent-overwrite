/**
 * Strong ETag derived from the version column, for example "7" for version 7.
 * Strong (no W/ prefix) because If-Match must use strong comparison.
 */
export function etagFor(version: number): string {
  return `"${version}"`;
}
