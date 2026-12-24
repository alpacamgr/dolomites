/** Escape a bibliography reference and render its *Journal* emphasis. */
export function referenceHtml(s: string): string {
  const esc = s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  return esc.replace(/\*([^*]+)\*/g, '<em>$1</em>');
}
