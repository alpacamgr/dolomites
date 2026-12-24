/**
 * Project directories. `__APP_DIR__` is set by astro.config.mjs: neither process.cwd() nor this
 * module's own location is reliable, because the build runs it from a chunk inside `--outDir`.
 */
import path from 'node:path';

declare const __APP_DIR__: string;

export const APP_DIR = path.resolve(__APP_DIR__);
export const REPO_DIR = path.resolve(APP_DIR, '..');
export const CONTENT_DIR = path.resolve(REPO_DIR, 'content');
export const RESEARCH_DIR = path.resolve(REPO_DIR, 'research');
export const PUBLIC_DATA_DIR = path.resolve(APP_DIR, 'public', 'data');
export const FIXTURES_DIR = path.resolve(APP_DIR, 'src', 'lib', 'content', 'fixtures');
