#!/usr/bin/env node
// Runs the k6 race against one or more strategies with the same settings and
// adds the database's transaction isolation level to each result file.
//
//   node race/run.mjs                      all five strategies
//   node race/run.mjs app-compare etag-412 only these
//
// Settings come from the environment: WRITERS, ITERATIONS, DELAY_MS
// (see race.js). DELAY_MS is applied to the API as APP_COMPARE_DELAY_MS, so the
// API container is recreated when it changes. Needs Docker; run from anywhere.

import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const raceDir = dirname(fileURLToPath(import.meta.url));
const root = dirname(raceDir);
const resultsDir = join(raceDir, 'results');

const all = ['last-write-wins', 'app-compare', 'orm-version-column', 'conditional-409', 'etag-412'];
const strategies = process.argv.slice(2).length ? process.argv.slice(2) : all;
for (const s of strategies) {
  if (!all.includes(s)) {
    console.error(`unknown strategy "${s}"; use one of: ${all.join(', ')}`);
    process.exit(2);
  }
}

const env = {
  ...process.env,
  WRITERS: process.env.WRITERS ?? '20',
  ITERATIONS: process.env.ITERATIONS ?? '400',
  DELAY_MS: process.env.DELAY_MS ?? '0',
};

function compose(args, { capture = false } = {}) {
  const res = spawnSync('docker', ['compose', ...args], {
    cwd: root,
    env,
    encoding: 'utf8',
    stdio: capture ? ['ignore', 'pipe', 'inherit'] : 'inherit',
  });
  if (res.status !== 0) {
    console.error(`docker compose ${args.join(' ')} failed (exit ${res.status})`);
    process.exit(1);
  }
  return capture ? res.stdout.trim() : '';
}

async function waitForApi() {
  for (let i = 0; i < 60; i++) {
    try {
      const res = await fetch('http://localhost:3000/health');
      if (res.ok) return;
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  console.error('the API did not become healthy on http://localhost:3000');
  process.exit(1);
}

// Start db and api with this run's delay (recreates the api if it changed).
compose(['up', '-d', '--build', 'db', 'api']);
await waitForApi();

const isolation = compose(
  ['exec', '-T', 'db', 'psql', '-U', 'demo', '-d', 'silent_overwrite', '-tAc', 'SHOW transaction_isolation'],
  { capture: true },
);

// On Linux and macOS, run k6 as the calling user: the k6 image's own user may
// not be allowed to write into race/results (for example on a CI runner).
const asUser = process.getuid ? ['--user', `${process.getuid()}:${process.getgid()}`] : [];

for (const strategy of strategies) {
  const started = Date.now();
  compose(['--profile', 'race', 'run', '--rm', ...asUser, '-e', `STRATEGY=${strategy}`, 'race']);

  // Add the isolation level to the result file this run wrote. k6 exits 0 even
  // when it cannot write the file, so a missing file is an error here.
  let written = 0;
  for (const name of readdirSync(resultsDir)) {
    const file = join(resultsDir, name);
    if (!name.endsWith(`-${strategy}.json`) || statSync(file).mtimeMs < started) continue;
    const result = JSON.parse(readFileSync(file, 'utf8'));
    result.transactionIsolation = isolation;
    writeFileSync(file, JSON.stringify(result, null, 2) + '\n');
    written++;
  }
  if (written === 0) {
    console.error(`${strategy}: k6 wrote no result file to ${resultsDir}`);
    process.exit(1);
  }
}

console.log(`transaction isolation: ${isolation}`);
