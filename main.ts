// The hand-in program: Node 22, standard library only. It copies game/ and screenshots/ beside
// this file into the output directory and writes dossier.json with the vendored make.fun library.
// The output comes from MAKEFUN_OUTPUT_DIR, or --out <dir>, and defaults to /output.

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const flagIndex = process.argv.indexOf('--out');
const fallback = flagIndex === -1 ? '/output' : process.argv[flagIndex + 1] ?? '/output';
const out = process.env.MAKEFUN_OUTPUT_DIR ?? fallback;

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

writeFileSync(
  join(out, 'dossier.json'),
  buildDossier(out, {
    text_max_bytes: 163840,
    screenshots: { max: 4, max_bytes: 262144 },
    game_max_files: 993,
    game_max_bytes: 50331648,
    game_path_max_bytes: 1000,
  }),
);

console.log(`Fulcrum Isle handed in to ${out}`);
