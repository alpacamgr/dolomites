#!/usr/bin/env node
/**
 * Write app/public/THIRD-PARTY-NOTICES.txt: the licence texts of every npm package whose code ends up in the
 * browser bundles, copied from app/node_modules. Run it after every change of a dependency.
 *
 *   node tools/build_third_party_notices.mjs
 *
 * A trial build into a temporary folder lists the modules that are really in the browser files. A package that
 * ships as one finished file (maplibre-gl) names what it contains in its own source maps.
 */
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const app = resolve(fileURLToPath(new URL('../app', import.meta.url)));
const modules = join(app, 'node_modules');
const out = join(app, 'public', 'THIRD-PARTY-NOTICES.txt');
const packageOf = (id) => /^(?:@[^/]+\/)?[^/?]+/.exec(id.replaceAll('\\', '/').split('node_modules/').pop())[0];

const found = new Set(['astro']); // its small island loader stands in the pages themselves, outside the bundles
const collect = {
  name: 'collect-packages',
  generateBundle(_, bundle) {
    if (this.environment.name !== 'client') return;
    for (const chunk of Object.values(bundle)) {
      for (const [id, m] of Object.entries(chunk.modules ?? {})) {
        if (!m.renderedLength) continue;
        if (id.includes('node_modules')) found.add(packageOf(id));
        else if (id.startsWith('\0') && existsSync(join(modules, packageOf(id.slice(1))))) found.add(packageOf(id.slice(1)));
      }
    }
  },
};

const temp = join(app, '.astro', 'notices'); // same drive as app/: Astro moves files into it
process.chdir(app);
const { build } = await import(pathToFileURL(join(modules, 'astro', 'dist', 'core', 'index.js')).href);
await build({ root: app, outDir: join(temp, 'dist'), publicDir: join(temp, 'public'), logLevel: 'error', vite: { plugins: [collect] } });
rmSync(temp, { recursive: true, force: true });

const maplibre = join(modules, 'maplibre-gl', 'dist');
for (const f of readdirSync(maplibre).filter((n) => n.endsWith('.map') && !n.includes('-dev'))) {
  for (const s of JSON.parse(readFileSync(join(maplibre, f), 'utf8')).sources) if (s.includes('node_modules')) found.add(packageOf(s));
}

const parts = [...found].sort().map((name) => {
  const dir = join(modules, name);
  const { version, license } = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
  const files = readdirSync(dir).filter((f) => /^(licen[cs]e|copying|notice)/i.test(f));
  // vite's file goes on with the packages inside the build tool itself; of vite only a small loader reaches the browser
  const texts = files.map((f) => readFileSync(join(dir, f), 'utf8').split(/^# Licenses of bundled dependencies/m)[0]);
  if (!texts.length) texts.push(readFileSync(join(dir, 'README.md'), 'utf8').split(/^#+ licen[cs]e.*$/im)[1] ?? ''); // murmurhash-js
  if (!/copyright/i.test(texts.join())) throw new Error(`${name} ${version} (${license}): no licence text in the package`);
  return `${'='.repeat(78)}\n${name} ${version} (${license})\n${'='.repeat(78)}\n\n${texts.map((t) => t.replaceAll('\r\n', '\n').trim()).join('\n\n')}\n`;
});

writeFileSync(out, `Third-party software in the browser files of this website

Each entry gives the package, its version and its licence text as the package ships it.
Written by tools/build_third_party_notices.mjs from the installed packages.
The Source Serif 4 font files have their own licence text: /fonts/OFL.txt

${parts.join('\n')}`);
console.log(`${out}: ${found.size} packages\n${[...found].sort().join(', ')}`);
