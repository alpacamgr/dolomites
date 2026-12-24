/** Content problems fail `astro build`; the dev server prints them so half-finished work can be looked at. */
export function report(what: string, problems: string[]): void {
  if (problems.length === 0) return;
  const message = `[${what}] ${problems.length} problem(s):\n  - ${problems.join('\n  - ')}`;
  if (!import.meta.env.DEV) throw new Error(message);
  // eslint-disable-next-line no-console
  console.error(message);
}
