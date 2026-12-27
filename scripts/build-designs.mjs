#!/usr/bin/env node
/**
 * Builds one or more designs, each into its own folder: dist-designs/<name>/.
 *
 *   node scripts/build-designs.mjs              all designs
 *   node scripts/build-designs.mjs bold         one design
 *
 * The deployable build is still `yarn build`, which writes the design chosen in design.config.mjs to
 * dist/. These extra builds exist so every design can be checked and tested, not only the live one.
 *
 * Builds run one at a time, behind a lock folder, so two terminals (or two agents) never run
 * `astro build` in this project at the same moment.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { designs } from '../design.config.mjs';

const root = process.cwd();
const asked = process.argv.slice(2).filter((arg) => !arg.startsWith('-'));
const quiet = process.argv.includes('--quiet');
const ids = asked.length ? asked : designs;
for (const id of ids) {
  // "_contract" is the unstyled content page the content check compares every design against.
  if (id !== '_contract' && !designs.includes(id)) {
    console.error(`Unknown design "${id}". Use one of: ${designs.join(', ')}`);
    process.exit(2);
  }
}

const lock = path.join(root, 'node_modules', '.design-build.lock');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function takeLock() {
  const started = Date.now();
  for (;;) {
    try {
      fs.mkdirSync(lock);
      return;
    } catch {
      // A lock older than five minutes was left by a build that died: clear it.
      try {
        if (Date.now() - fs.statSync(lock).mtimeMs > 5 * 60_000) {
          fs.rmdirSync(lock);
          continue;
        }
      } catch {
        continue;
      }
      if (Date.now() - started > 15 * 60_000)
        throw new Error('timed out waiting for another build to finish');
      await sleep(500);
    }
  }
}
const dropLock = () => {
  try {
    fs.rmdirSync(lock);
  } catch {
    /* already gone */
  }
};
process.on('SIGINT', () => {
  dropLock();
  process.exit(130);
});

let failed = false;
for (const id of ids) {
  await takeLock();
  try {
    const out = path.join('dist-designs', id);
    const result = spawnSync(path.join('node_modules', '.bin', 'astro'), ['build', '--outDir', out], {
      cwd: root,
      env: { ...process.env, DESIGN: id, ASTRO_TELEMETRY_DISABLED: '1' },
      encoding: 'utf8',
    });
    if (result.status !== 0) {
      failed = true;
      console.error(`build FAILED: ${id}\n${result.stdout ?? ''}${result.stderr ?? ''}`);
    } else {
      if (!quiet) process.stdout.write(result.stdout ?? '');
      console.log(`built ${id} -> ${out}/`);
    }
  } finally {
    dropLock();
  }
}
process.exit(failed ? 1 : 0);
