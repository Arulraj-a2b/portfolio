#!/usr/bin/env node
/**
 * Builds every design and runs the three build checks on each: content, weight budget, metadata.
 *
 *   node scripts/check-designs.mjs              all designs
 *   node scripts/check-designs.mjs cinematic    one design
 *
 * This is what keeps the designs that are not live ready to switch on: a design that would fail a check
 * fails here today, not on the day the flag is flipped.
 */
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { designs } from '../design.config.mjs';

const asked = process.argv.slice(2).filter((arg) => !arg.startsWith('-'));
const ids = asked.length ? asked : designs;
const run = (script, args) =>
  spawnSync('node', [path.join('scripts', script), ...args], { encoding: 'utf8' });

const CHECKS = [
  ['content', 'check-content.mjs'],
  ['budget', 'check-budget.mjs'],
  ['seo', 'check-seo.mjs'],
];
const table = [];
let failed = false;

for (const id of ids) {
  console.log(`\n=== ${id}`);
  const build = run('build-designs.mjs', [id, '--quiet']);
  if (build.status !== 0) {
    failed = true;
    process.stdout.write(`${build.stdout ?? ''}${build.stderr ?? ''}`);
    table.push({ id, build: 'FAILED', content: '-', budget: '-', seo: '-' });
    continue;
  }
  const row = { id, build: 'ok' };
  for (const [name, script] of CHECKS) {
    const result = run(script, [path.join('dist-designs', id)]);
    process.stdout.write(`${result.stdout ?? ''}${result.stderr ?? ''}`);
    row[name] = result.status === 0 ? 'ok' : 'FAILED';
    if (result.status !== 0) failed = true;
  }
  table.push(row);
}

console.log('\ndesign       build   content  budget  seo');
for (const row of table) {
  console.log(
    `${row.id.padEnd(12)} ${row.build.padEnd(7)} ${row.content.padEnd(8)} ${row.budget.padEnd(7)} ${row.seo}`,
  );
}
if (failed) {
  console.error('\nFAILED: at least one design does not pass its checks.');
  process.exit(1);
}
console.log('\nevery design passes its checks');
