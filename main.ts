// The hand-in program for Fulcrum Isle (Node 22, standard library only). It copies game/ and
// screenshots/ from beside this file to the output directory and writes dossier.json, the summary
// the judge reads, with the vendored make.fun library. The game itself is plain static files a
// desktop browser loads offline: game/index.html plus its ES modules, with three.js vendored under
// game/vendor/ and no network request.
//
// Serve it locally with `node serve.ts`, then open http://localhost:8080.
// Outside the grader's container, `npm run dossier` (node main.ts --out out) writes to out/; a
// grader that sets MAKEFUN_OUTPUT_DIR still gets its directory.

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
// The grader reads /output; MAKEFUN_OUTPUT_DIR or `--out <dir>` stands in for it elsewhere.
const outFlag = process.argv.indexOf('--out');
const out = process.env.MAKEFUN_OUTPUT_DIR ?? (outFlag === -1 ? '/output' : process.argv[outFlag + 1] ?? '/output');

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });

// The scorer's own caps (gate.json): only text_max_bytes shapes the bytes; the others refuse an
// entry the scorer would refuse (at most 4 screenshots or one over 256 KiB; at most 993 files in
// game/ or 48 MiB of game files, and no path under game/ over 1000 bytes).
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
