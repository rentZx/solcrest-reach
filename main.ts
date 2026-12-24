// Solcrest Reach — make.fun program/v1 entrypoint (Node 22+, stdlib only).
// Copies static offline browser files from game/ and verified screenshots from screenshots/
// into MAKEFUN_OUTPUT_DIR (or /output in the sealed grader) and emits deterministic dossier.json.

import { cpSync, existsSync, lstatSync, mkdirSync, openSync, readdirSync, readSync, closeSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildDossier,
  DOSSIER_MAX_BYTES,
  DOSSIER_MAX_IMAGES,
  DossierError,
  GAME_PATH_MAX_BYTES,
  INDEX_HTML_MAX_BYTES,
  type DossierCaps,
} from './vendor/makefun-game.ts';

const REPO_ROOT = fileURLToPath(new URL('.', import.meta.url));
const OUTPUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const GATE_CAPS: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function copyEntryAssets(repoRoot: string, outputDir: string): void {
  mkdirSync(outputDir, { recursive: true });
  cpSync(join(repoRoot, 'game'), join(outputDir, 'game'), { recursive: true });
  mkdirSync(join(outputDir, 'screenshots'), { recursive: true });
  const shotsSource = join(repoRoot, 'screenshots');
  if (existsSync(shotsSource)) {
    cpSync(shotsSource, join(outputDir, 'screenshots'), { recursive: true });
  }
}

function collectDossierRefusals(dir: string, caps: DossierCaps): string[] {
  const issues: string[] = [];
  const fmt = (v: number): string => v.toLocaleString('en-US');
  const gameDir = join(dir, 'game');

  const safeIsDir = (p: string): boolean => {
    try {
      return lstatSync(p).isDirectory();
    } catch {
      return false;
    }
  };

  if (!safeIsDir(gameDir)) {
    issues.push('dossier: game/ directory is missing');
  } else {
    const maxFiles = caps.game_max_files ?? Infinity;
    const maxBytes = caps.game_max_bytes ?? Infinity;
    const maxPath = caps.game_path_max_bytes ?? GAME_PATH_MAX_BYTES;
    let count = 0;
    let totalBytes = 0;
    let indexBytes: number | null = null;
    const stack = [''];

    while (stack.length > 0) {
      const rel = stack.pop()!;
      const full = rel === '' ? gameDir : join(gameDir, rel);
      for (const entry of readdirSync(full, { withFileTypes: true })) {
        const path = rel === '' ? entry.name : `${rel}/${entry.name}`;
        const pathBytes = Buffer.byteLength(path);
        if (pathBytes > maxPath) {
          issues.push(`dossier cap: game/${path} path is ${fmt(pathBytes)} bytes (max ${fmt(maxPath)})`);
        }
        count += 1;
        const st = lstatSync(join(gameDir, path));
        if (st.isDirectory()) {
          stack.push(path);
        } else if (st.isFile()) {
          totalBytes += st.size;
          if (path === 'index.html') indexBytes = st.size;
        } else {
          issues.push(`dossier: game/${path} is a symlink or non-regular file`);
        }
      }
    }

    if (count > maxFiles) issues.push(`dossier cap: game/ has ${fmt(count)} entries (max ${fmt(maxFiles)})`);
    if (totalBytes > maxBytes) issues.push(`dossier cap: game/ is ${fmt(totalBytes)} bytes (max ${fmt(maxBytes)})`);
    if (indexBytes === null) issues.push('dossier: game/index.html is missing');
    else if (indexBytes > INDEX_HTML_MAX_BYTES) {
      issues.push(`dossier cap: game/index.html is ${fmt(indexBytes)} bytes (max ${fmt(INDEX_HTML_MAX_BYTES)})`);
    }
  }

  const shotsDir = join(dir, 'screenshots');
  const maxShots = Math.min(caps.screenshots?.max ?? DOSSIER_MAX_IMAGES, DOSSIER_MAX_IMAGES);
  const maxShotBytes = Math.min(caps.screenshots?.max_bytes ?? DOSSIER_MAX_BYTES, DOSSIER_MAX_BYTES);
  const pngMagic = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  if (!safeIsDir(shotsDir)) {
    issues.push('dossier: screenshots/ directory is missing');
  } else {
    const names = readdirSync(shotsDir, { withFileTypes: true })
      .filter((e) => e.isFile() && !e.name.startsWith('.'))
      .map((e) => e.name)
      .sort();
    if (names.length < 3) issues.push(`dossier: screenshots/ needs 3 or 4 images, found ${names.length}`);
    if (names.length > maxShots) issues.push(`dossier cap: screenshots/ has ${names.length} files (max ${maxShots})`);
    for (const name of names) {
      const fullPath = join(shotsDir, name);
      if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) {
        issues.push(`dossier: invalid screenshot filename screenshots/${name}`);
      }
      const size = lstatSync(fullPath).size;
      if (size > maxShotBytes) {
        issues.push(`dossier cap: screenshots/${name} is ${fmt(size)} bytes (max ${fmt(maxShotBytes)})`);
      }
      const head = Buffer.alloc(8);
      const fd = openSync(fullPath, 'r');
      try {
        readSync(fd, head, 0, 8, 0);
      } finally {
        closeSync(fd);
      }
      const isPng = head.equals(pngMagic);
      const isJpg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
      if (!isPng && !isJpg) {
        issues.push(`dossier: screenshots/${name} is neither a PNG nor a JPEG`);
      }
    }
  }

  return issues;
}

copyEntryAssets(REPO_ROOT, OUTPUT_DIR);

try {
  const dossierBytes = buildDossier(OUTPUT_DIR, GATE_CAPS);
  writeFileSync(join(OUTPUT_DIR, 'dossier.json'), dossierBytes);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  const issues = collectDossierRefusals(OUTPUT_DIR, GATE_CAPS);
  console.error(`main.ts: failed to write dossier.json (${err.message})`);
  for (const line of issues) console.error(`  ${line}`);
  process.exitCode = 1;
}
