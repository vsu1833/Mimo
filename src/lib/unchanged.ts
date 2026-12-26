/**
 * Names of the fields that still say what they said when a form opened, for
 * the server to leave alone: what's stored may have moved on since then.
 */
export function unchangedFields<T extends object>(opened: T, now: T): string[] {
  return Object.keys(opened).filter(
    (key) => JSON.stringify(opened[key as keyof T]) === JSON.stringify(now[key as keyof T]),
  );
}
