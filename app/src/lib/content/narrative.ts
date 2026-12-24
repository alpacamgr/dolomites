/**
 * Load chapter narrative markdown per locale. The content agent will fill
 * content/narrative/{en,de,it}/<chapter-id>.md; until then this reads
 * whatever exists and returns null for missing ones (the page falls back
 * to the chapter summary).
 *
 * We render markdown ourselves with a tiny, deterministic parser that
 * covers exactly what the editorial style guide allows: headings, paragraphs,
 * bold, italic, links, and citations of the form [@key]. This keeps the
 * shell bundle free of a markdown dependency and keeps citation lookup
 * inside our own control flow.
 */
import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import { CONTENT_DIR } from './paths';
import type { Locale } from './schema';

export interface NarrativeDoc {
  chapterId: string;
  locale: Locale;
  frontmatter: Record<string, unknown>;
  /** rendered HTML with [@key] citations turned into superscript anchor tags */
  html: string;
  /** citation keys, in order of first appearance */
  citations: string[];
  /** markdown of each `<!-- beat:<id> -->` part, in file order; empty for texts without beats */
  beats: { id: string; text: string }[];
  /** text before the first beat marker */
  lead: string;
}

const BEAT_MARKER = /^<!--\s*beat:([a-z0-9-]+)\s*-->$/;

function splitBeats(body: string): { lead: string; beats: { id: string; text: string }[] } {
  const parts = [{ id: '', lines: [] as string[] }];
  for (const line of body.split(/\r?\n/)) {
    const m = BEAT_MARKER.exec(line.trim());
    if (m) parts.push({ id: m[1], lines: [] });
    else parts[parts.length - 1].lines.push(line);
  }
  const [lead, ...beats] = parts.map((p) => ({ id: p.id, text: p.lines.join('\n').trim() }));
  return { lead: lead.text, beats };
}

const cache = new Map<string, NarrativeDoc | null>();

function extractFrontmatter(raw: string): { data: Record<string, unknown>; body: string } {
  if (!raw.startsWith('---')) return { data: {}, body: raw };
  const end = raw.indexOf('\n---', 3);
  if (end < 0) return { data: {}, body: raw };
  const fmRaw = raw.slice(3, end).trim();
  const body = raw.slice(end + 4).replace(/^\r?\n/, '');
  let data: Record<string, unknown> = {};
  try {
    const parsed = YAML.parse(fmRaw);
    if (parsed && typeof parsed === 'object') data = parsed as Record<string, unknown>;
  } catch {
    /* leave data empty */
  }
  return { data, body };
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => {
    switch (c) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      default:
        return '&#39;';
    }
  });
}

function renderInline(line: string, cites: string[]): string {
  // 1. escape HTML first
  let out = escapeHtml(line);
  // 2. citations [@key] -> superscript link (anchor is resolved by the drawer)
  //    also grouped citations [@a; @b] -> one superscript with comma-separated links
  //    the number stays on the line of its word
  out = out.replace(/( ?)\[((?:@[a-z0-9][a-z0-9._-]*\s*;?\s*)+)\]/gi, (_m, space: string, group: string) => {
    const links = group.split(';').map((part) => part.trim().replace(/^@/, '')).filter(Boolean).map((key) => {
      if (!cites.includes(key)) cites.push(key);
      const n = cites.indexOf(key) + 1;
      return `<a href="#src-${key}" data-cite="${key}">${n}</a>`;
    });
    return `${space && "\u00a0"}<sup class="cite">${links.join(',')}</sup>`;
  });
  // 3. links [text](url)
  out = out.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_m, text, url) => {
    const safeUrl = /^https?:|^\//.test(url) ? url : '#';
    return `<a href="${safeUrl}" rel="noopener">${text}</a>`;
  });
  // 4. bold **x**
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  // 5. italic *x* or _x_
  out = out.replace(/(?<!\*)\*([^*\s][^*]*[^*\s]|[^*\s])\*(?!\*)/g, '<em>$1</em>');
  out = out.replace(/(?<!_)_([^_\s][^_]*[^_\s]|[^_\s])_(?!_)/g, '<em>$1</em>');
  return out;
}

/** `known`: citation keys that already have a number, so [@key] links count on from them */
export function renderMarkdown(body: string, known: string[] = []): { html: string; citations: string[] } {
  const cites = [...known];
  const lines = body.split(/\r?\n/);
  const out: string[] = [];
  let para: string[] = [];
  const flush = () => {
    if (para.length === 0) return;
    out.push(`<p>${renderInline(para.join(' '), cites)}</p>`);
    para = [];
  };
  for (const raw of lines) {
    const line = raw.trim();
    if (line.length === 0 || BEAT_MARKER.test(line)) {
      flush();
      continue;
    }
    const h = /^(#{1,4})\s+(.+)$/.exec(line);
    if (h) {
      flush();
      const level = h[1].length + 1; // start at h2 (h1 is the page title)
      out.push(`<h${level}>${renderInline(h[2], cites)}</h${level}>`);
      continue;
    }
    para.push(line);
  }
  flush();
  return { html: out.join('\n'), citations: cites };
}

/** chapter id -> file path per locale, from front matter `chapter` (fallback: file name without NN- prefix) */
const indexCache = new Map<string, Map<string, string>>();

function narrativeIndex(locale: Locale, root: string): Map<string, string> {
  const dir = path.join(root, 'narrative', locale);
  const cached = indexCache.get(dir);
  if (cached && !import.meta.env.DEV) return cached;
  const map = new Map<string, string>();
  if (fs.existsSync(dir)) {
    for (const f of fs.readdirSync(dir).filter((n: string) => n.endsWith('.md')).sort()) {
      const file = path.join(dir, f);
      const { data } = extractFrontmatter(fs.readFileSync(file, 'utf8'));
      const id = typeof data.chapter === 'string' ? data.chapter : f.replace(/\.md$/, '').replace(/^\d+-/, '');
      map.set(id, file);
    }
  }
  indexCache.set(dir, map);
  return map;
}

/** `root`: folder that holds `narrative/`; the fixtures pass their own */
export function loadNarrative(chapterId: string, locale: Locale, root = CONTENT_DIR): NarrativeDoc | null {
  const key = `${root}/${locale}/${chapterId}`;
  if (cache.has(key) && !import.meta.env.DEV) return cache.get(key) ?? null;
  const file = narrativeIndex(locale, root).get(chapterId);
  if (!file) {
    cache.set(key, null);
    return null;
  }
  const raw = fs.readFileSync(file, 'utf8');
  const { data, body } = extractFrontmatter(raw);
  const { html, citations } = renderMarkdown(body);
  const doc: NarrativeDoc = { chapterId, locale, frontmatter: data, html, citations, ...splitBeats(body) };
  cache.set(key, doc);
  return doc;
}
