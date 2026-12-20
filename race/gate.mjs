#!/usr/bin/env node
// Fails (exit 1) if a correct strategy lost a write, or if any run had failed
// requests, in the race results written since a given time.
//
//   node race/gate.mjs <since-ISO-time>
//
// Used by CI after `node race/run.mjs`. Every strategy must have a result.

import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const resultsDir = join(dirname(fileURLToPath(import.meta.url)), 'results');
const mustNotLose = ['conditional-409', 'etag-412'];
const all = ['last-write-wins', 'app-compare', 'orm-version-column', ...mustNotLose];

const since = process.argv[2] ? new Date(process.argv[2]) : null;
if (!since || Number.isNaN(since.getTime())) {
  console.error('usage: node race/gate.mjs <since-ISO-time>');
  process.exit(2);
}

const results = readdirSync(resultsDir)
  .filter((name) => name.endsWith('.json'))
  .map((name) => JSON.parse(readFileSync(join(resultsDir, name), 'utf8')))
  .filter((r) => new Date(r.date) >= since);

const problems = [];
for (const strategy of all) {
  const runs = results.filter((r) => r.strategy === strategy);
  if (runs.length === 0) problems.push(`${strategy}: no result since ${since.toISOString()}`);
  for (const r of runs) {
    console.log(`${strategy.padEnd(20)} accepted ${r.accepted}, refused ${r.refused}, failed ${r.failed}, lost ${r.lost}`);
    if (r.failed > 0) problems.push(`${strategy}: ${r.failed} failed requests`);
    if (mustNotLose.includes(strategy) && r.lost > 0) problems.push(`${strategy}: lost ${r.lost} writes`);
  }
}

if (problems.length) {
  console.error('\nRace gate FAILED:\n' + problems.map((p) => `  - ${p}`).join('\n'));
  process.exit(1);
}
console.log('\nRace gate passed: the correct strategies lost no writes.');
