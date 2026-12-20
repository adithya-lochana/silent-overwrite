// Race: many writers save the same ticket at the same time with one strategy,
// then count how many accepted saves were lost.
//
// Each iteration is one person editing ticket 1:
//   1. GET /records/1 (the form, its version and its ETag)
//   2. PUT /records/1?strategy=<STRATEGY> with the description it read plus a
//      unique token " #<n>", sending the version in the body and the ETag in If-Match
//
// Counting rule:
//   accepted = PUTs answered 200; refused = PUTs answered 409, 412 or 428.
//   Every accepted save appended its own token to the description it read.
//   If no save is ever lost, the final description holds every accepted token.
//   A save based on an old read drops the tokens of saves that came in between,
//   so: lost = accepted - (accepted tokens found in the final description).
//
// Settings (environment variables):
//   STRATEGY    strategy name (default last-write-wins)
//   WRITERS     concurrent writers, k6 VUs (default 20)
//   ITERATIONS  saves attempted in total, shared by the writers (default 400)
//   DELAY_MS    the API's APP_COMPARE_DELAY_MS for this run; recorded here, set
//               on the API by the runner (affects app-compare only; default 0)
//   BASE_URL    API address (default http://api:3000)

import http from 'k6/http';
import exec from 'k6/execution';
import { Counter } from 'k6/metrics';

const STRATEGY = __ENV.STRATEGY || 'last-write-wins';
const WRITERS = Number(__ENV.WRITERS || 20);
const ITERATIONS = Number(__ENV.ITERATIONS || 400);
const DELAY_MS = Number(__ENV.DELAY_MS || 0);
const BASE_URL = __ENV.BASE_URL || 'http://api:3000';
const TICKET = `${BASE_URL}/records/1`;

const accepted = new Counter('saves_accepted');
const refused = new Counter('saves_refused');
const failed = new Counter('saves_failed');
const kept = new Counter('accepted_tokens_kept');

export const options = {
  scenarios: {
    race: {
      executor: 'shared-iterations',
      vus: WRITERS,
      iterations: ITERATIONS,
      maxDuration: '5m',
    },
  },
  // Quiet output: the result file is the record.
  summaryTrendStats: ['avg', 'p(95)', 'max'],
};

export function setup() {
  const reset = http.post(`${BASE_URL}/admin/reset`);
  if (reset.status !== 200) throw new Error(`reset failed: ${reset.status}`);
  // Start from an empty description so tokens are easy to count.
  const start = http.get(TICKET);
  const body = start.json();
  const cleared = http.put(
    `${TICKET}?strategy=conditional-409`,
    JSON.stringify({ description: '', version: body.version }),
    { headers: { 'Content-Type': 'application/json' } },
  );
  if (cleared.status !== 200) throw new Error(`clearing description failed: ${cleared.status}`);
}

export default function () {
  const token = `#${exec.scenario.iterationInTest}`;

  const read = http.get(TICKET, { tags: { step: 'read' } });
  if (read.status !== 200) {
    failed.add(1);
    return;
  }
  const ticket = read.json();

  const res = http.put(
    `${TICKET}?strategy=${STRATEGY}`,
    JSON.stringify({ description: `${ticket.description} ${token}`, version: ticket.version }),
    {
      headers: { 'Content-Type': 'application/json', 'If-Match': read.headers['Etag'] },
      tags: { step: 'save' },
      responseCallback: http.expectedStatuses(200, 409, 412, 428),
    },
  );

  if (res.status === 200) accepted.add(1, { token });
  else if (res.status === 409 || res.status === 412 || res.status === 428) refused.add(1);
  else failed.add(1);
}

export function teardown() {
  const final = http.get(TICKET).json();
  const tokens = new Set(final.description.match(/#\d+/g) || []);
  // Every token in the final text came from an accepted save.
  kept.add(tokens.size);
}

export function handleSummary(data) {
  const count = (name) => (data.metrics[name] ? data.metrics[name].values.count : 0);
  const acceptedCount = count('saves_accepted');
  const keptCount = count('accepted_tokens_kept');

  const result = {
    date: new Date().toISOString(),
    strategy: STRATEGY,
    parameters: { writers: WRITERS, iterations: ITERATIONS, delayMs: DELAY_MS },
    attempted: acceptedCount + count('saves_refused') + count('saves_failed'),
    accepted: acceptedCount,
    refused: count('saves_refused'),
    failed: count('saves_failed'),
    lost: acceptedCount - keptCount,
    durationMs: Math.round(data.state.testRunDurationMs),
  };

  const stamp = result.date.replace(/[:.]/g, '-');
  const line =
    `${STRATEGY}: attempted ${result.attempted}, accepted ${result.accepted}, ` +
    `refused ${result.refused}, failed ${result.failed}, lost ${result.lost} ` +
    `(writers ${WRITERS}, iterations ${ITERATIONS}, delay ${DELAY_MS} ms)\n`;

  return {
    stdout: line,
    [`/race/results/${stamp}-${STRATEGY}.json`]: JSON.stringify(result, null, 2) + '\n',
  };
}
