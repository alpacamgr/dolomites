/**
 * Load chapter YAML at build time, validate against the schema, and sort
 * by file name. If `content/timeline/` is empty we fall back to fixtures
 * under `src/lib/content/fixtures/timeline/` and log which source is in
 * use so it is obvious in the terminal. Files that start with "_" are not chapters.
 */
import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import { z } from 'zod';
import { chapterSchema, type Chapter } from './schema';
import { checkContent } from './beats';
import { CONTENT_DIR, FIXTURES_DIR } from './paths';

export interface LoadedChapter extends Chapter {
  /** file basename, used to keep insertion order stable */
  file: string;
  /** true when this came from the fixture folder, not the editorial content */
  fixture: boolean;
}

let cache: LoadedChapter[] | null = null;

function readDir(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f: string) => !f.startsWith('_') && (f.endsWith('.yaml') || f.endsWith('.yml')))
    .sort();
}

function parseFile(dir: string, file: string, fixture: boolean): LoadedChapter {
  const raw = fs.readFileSync(path.join(dir, file), 'utf8');
  const parsed = YAML.parse(raw);
  const result = chapterSchema.safeParse(parsed);
  if (!result.success) throw new Error(`[content] ${file}\n${z.prettifyError(result.error)}`);
  return { ...result.data, file, fixture };
}

export function loadChapters(): LoadedChapter[] {
  if (cache && !import.meta.env.DEV) return cache;
  const timelineDir = path.join(CONTENT_DIR, 'timeline');
  const files = readDir(timelineDir);
  if (files.length > 0) {
    // eslint-disable-next-line no-console
    console.log(`[content] loading ${files.length} chapter(s) from content/timeline/`);
    const chapters = files.map((f) => parseFile(timelineDir, f, false));
    checkContent(chapters);
    cache = chapters;
    return cache;
  }
  cache = loadFixtureChapters();
  // eslint-disable-next-line no-console
  console.warn(
    `[content] content/timeline/ is empty; using ${cache.length} fixture chapter(s) from src/lib/content/fixtures/timeline/`,
  );
  return cache;
}

/** The placeholder chapters, also shown on /en/dev/foundations/. */
export function loadFixtureChapters(): LoadedChapter[] {
  const dir = path.join(FIXTURES_DIR, 'timeline');
  const chapters = readDir(dir).map((f) => parseFile(dir, f, true));
  checkContent(chapters);
  return chapters;
}

export function anyFixtureInUse(): boolean {
  return loadChapters().some((c) => c.fixture);
}
