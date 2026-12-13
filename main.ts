/**
 * Mooncreel Cove — make.fun entry bundler and dossier generator.
 *
 * Uses only the Node 22 standard library and erasable TypeScript so it runs
 * directly via `node main.ts` with no install or build step. Copies Mooncreel
 * Cove's static `game/` bundle and `screenshots/` renders in deterministic
 * code-unit order into `MAKEFUN_OUTPUT_DIR` (or `/output`), then compiles
 * `dossier.json` through `vendor/makefun-game.ts`.
 */

import {
  copyFileSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildDossier,
  DossierError,
  type DossierCaps,
} from './vendor/makefun-game.ts';

/** Gate caps enforced when packaging Mooncreel Cove for make.fun scoring. */
const MOONCREEL_CAPS: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: {
    max: 4,
    max_bytes: 262144,
  },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

interface CopyTotals {
  files: number;
  directories: number;
  bytes: number;
}

/** Deterministic UTF-16 code-unit comparator matching vendor/makefun-game.ts. */
function byCodeUnit(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Safely stats a path without following symlinks, returning null if absent. */
function safeLstat(targetPath: string) {
  try {
    return lstatSync(targetPath);
  } catch {
    return null;
  }
}

/**
 * Recursively copies Mooncreel Cove's static `game/` tree in deterministic
 * code-unit order. Plain files and directories only: symlinks and special
 * files are rejected with DossierError so the refusal matches readGameTree.
 */
function copyGameTreeSorted(
  srcDir: string,
  dstDir: string,
  relPrefix: string,
  totals: CopyTotals,
): void {
  mkdirSync(dstDir, { recursive: true });
  const entries = readdirSync(srcDir, { withFileTypes: true }).sort((a, b) =>
    byCodeUnit(a.name, b.name),
  );

  for (const entry of entries) {
    const relPath = relPrefix === '' ? entry.name : `${relPrefix}/${entry.name}`;
    const srcPath = join(srcDir, entry.name);
    const dstPath = join(dstDir, entry.name);
    const stat = lstatSync(srcPath);

    if (stat.isDirectory()) {
      totals.directories += 1;
      copyGameTreeSorted(srcPath, dstPath, relPath, totals);
    } else if (stat.isFile()) {
      copyFileSync(srcPath, dstPath);
      totals.files += 1;
      totals.bytes += stat.size;
    } else {
      throw new DossierError(
        `game/${relPath}: symbolic link or special file is not allowed in Mooncreel Cove output`,
      );
    }
  }
}

/**
 * Copies non-hidden screenshot files from `screenshots/` in code-unit name
 * order so cover ordering (e.g. 1-cover.jpg first) is deterministic.
 */
function copyScreenshotsSorted(srcDir: string, dstDir: string): CopyTotals {
  const totals: CopyTotals = { files: 0, directories: 0, bytes: 0 };
  const rootStat = safeLstat(srcDir);
  if (rootStat === null) {
    return totals;
  }
  if (!rootStat.isDirectory()) {
    throw new DossierError(
      'screenshots/: expected a directory holding Mooncreel Cove PNG/JPEG renders',
    );
  }

  mkdirSync(dstDir, { recursive: true });
  const entries = readdirSync(srcDir, { withFileTypes: true }).sort((a, b) =>
    byCodeUnit(a.name, b.name),
  );

  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    const srcPath = join(srcDir, entry.name);
    const stat = lstatSync(srcPath);
    if (!stat.isFile()) continue;

    copyFileSync(srcPath, join(dstDir, entry.name));
    totals.files += 1;
    totals.bytes += stat.size;
  }

  return totals;
}

/** Formats a clear stderr refusal report whenever buildDossier rejects input. */
function printRefusalReport(outputDir: string, err: DossierError): void {
  const shotCaps = MOONCREEL_CAPS.screenshots;
  const lines = [
    '====================================================================',
    'Mooncreel Cove — Dossier Refusal Report',
    '====================================================================',
    `Output directory : ${outputDir}`,
    `Refused cap      : ${err.limit ?? 'input-validation'}`,
    `Reason           : ${err.message}`,
    'Configured caps  :',
    `  - text_max_bytes      : ${MOONCREEL_CAPS.text_max_bytes}`,
    `  - screenshots.max     : ${shotCaps?.max ?? 0}`,
    `  - screenshots.max_bytes: ${shotCaps?.max_bytes ?? 0}`,
    `  - game_max_files      : ${MOONCREEL_CAPS.game_max_files}`,
    `  - game_max_bytes      : ${MOONCREEL_CAPS.game_max_bytes}`,
    `  - game_path_max_bytes : ${MOONCREEL_CAPS.game_path_max_bytes}`,
    'Action required  : Fix game/ or screenshots/ to satisfy the caps and',
    '                   re-run `node main.ts` (no dossier.json was written).',
    '====================================================================',
  ];
  process.stderr.write(`${lines.join('\n')}\n`);
}

function main(): void {
  const repoRoot = dirname(fileURLToPath(import.meta.url));
  const rawOutDir = process.env.MAKEFUN_OUTPUT_DIR?.trim();
  const outputDir = resolve(rawOutDir && rawOutDir.length > 0 ? rawOutDir : '/output');

  const srcGameDir = join(repoRoot, 'game');
  const srcShotsDir = join(repoRoot, 'screenshots');
  const dstGameDir = join(outputDir, 'game');
  const dstShotsDir = join(outputDir, 'screenshots');
  const dossierPath = join(outputDir, 'dossier.json');

  mkdirSync(outputDir, { recursive: true });
  rmSync(dossierPath, { force: true });

  const sameAsRepo = resolve(outputDir) === resolve(repoRoot);
  const gameTotals: CopyTotals = { files: 0, directories: 0, bytes: 0 };
  let shotTotals: CopyTotals = { files: 0, directories: 0, bytes: 0 };

  try {
    if (!sameAsRepo) {
      // Clear stale output copies before staging Mooncreel Cove deterministically.
      rmSync(dstGameDir, { recursive: true, force: true });
      rmSync(dstShotsDir, { recursive: true, force: true });

      const gameStat = safeLstat(srcGameDir);
      if (gameStat !== null) {
        if (!gameStat.isDirectory()) {
          throw new DossierError(
            'game/: not a directory (Mooncreel Cove expects static files under game/)',
          );
        }
        copyGameTreeSorted(srcGameDir, dstGameDir, '', gameTotals);
      }

      shotTotals = copyScreenshotsSorted(srcShotsDir, dstShotsDir);
    }

    const dossierBytes = buildDossier(outputDir, MOONCREEL_CAPS);
    writeFileSync(dossierPath, dossierBytes);

    process.stdout.write(
      [
        `Mooncreel Cove staged to ${outputDir}`,
        `  game/        : ${gameTotals.files} files, ${gameTotals.directories} dirs (${gameTotals.bytes} bytes)`,
        `  screenshots/ : ${shotTotals.files} files (${shotTotals.bytes} bytes)`,
        `  dossier.json : ${dossierBytes.byteLength} bytes`,
      ].join('\n') + '\n',
    );
  } catch (err: unknown) {
    rmSync(dossierPath, { force: true });
    if (err instanceof DossierError) {
      printRefusalReport(outputDir, err);
      process.exitCode = 1;
      return;
    }
    const message = err instanceof Error ? err.stack ?? err.message : String(err);
    process.stderr.write(`Mooncreel Cove packaging error: ${message}\n`);
    process.exitCode = 1;
  }
}

main();
