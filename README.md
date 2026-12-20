# Silent Overwrite

Two people open the same support ticket. One assigns it, the other raises its priority. Both press Save, both see "Saved", and one of the changes is gone. Nobody gets an error.

This project shows that **lost update** happening in a small React + NestJS + PostgreSQL app, measures it under load, and shows the fixes that work and the ones that only look like they work.

You can switch between five save strategies while the app runs:

| Strategy | What it does | Loses writes? |
|---|---|---|
| `last-write-wins` | no check at all | yes |
| `app-compare` | reads the version, compares it in code, then writes | yes, under concurrency |
| `orm-version-column` | TypeORM `save()` on an entity with `@VersionColumn` | yes |
| `conditional-409` | version in the body, checked inside the `UPDATE`; stale save gets 409 | no |
| `etag-412` | ETag sent back in `If-Match`, checked inside the `UPDATE`; stale gets 412, missing gets 428 | no |

## What a lost update is

Loading a form and saving it are two separate HTTP requests. Between them, the person holding the form can't see what anyone else saved. If the server accepts whatever the form sends, the later save writes the whole form back, including the old values of fields someone else just changed.

```mermaid
sequenceDiagram
  participant Ana
  participant Ben
  participant API
  participant DB as PostgreSQL
  Ana->>API: GET /records/1
  API-->>Ana: ticket, version 1
  Ben->>API: GET /records/1
  API-->>Ben: ticket, version 1
  Ana->>API: PUT /records/1 {assignee: Ana, version: 1}
  API->>DB: UPDATE ... WHERE id = 1
  API-->>Ana: 200, version 2
  Ben->>API: PUT /records/1 {assignee: "", priority: urgent, version: 1}
  alt no check (last-write-wins, orm-version-column)
    API->>DB: UPDATE ... WHERE id = 1
    API-->>Ben: 200, version 3 (Ana's assignee is gone)
  else version checked in the UPDATE (conditional-409, etag-412)
    API->>DB: UPDATE ... WHERE id = 1 AND version = 1
    DB-->>API: 0 rows
    API-->>Ben: 409 / 412 with the current ticket
  end
```

Database transactions and row locks don't prevent this: each save is a correct transaction on its own. The problem lies between the two requests, so the fix has to carry the version the user read from the first request into the second one.

## Quick start

You need Docker. To run the race and the web unit tests on your machine, you also need Node 22.12 or newer.

```bash
docker compose up -d --build
```

Open two windows, one for each person:

- http://localhost:5173/?user=Ana
- http://localhost:5173/?user=Ben

Pick a strategy at the top, click **Edit** on the same ticket in both windows, change a different field in each, and save Ana first.

| Service | Address |
|---|---|
| Web app | http://localhost:5173 |
| API | http://localhost:3000 |
| PostgreSQL | `localhost:55432` (user `demo`, password `demo`, database `silent_overwrite`; local demo only) |

The web app and the API run on different origins on purpose, so the browser applies CORS just as it would in a real deployment.

![Ticket list with the user picker, strategy picker, refetch trap toggle and reset button](docs/screenshots/01-ticket-list.png)

## Walkthrough

Every scenario below is also an automated browser test with two separate browser contexts: [web/e2e/two-windows.spec.ts](web/e2e/two-windows.spec.ts).

Last full run on 2026-12-20, from a fresh clone, following this README:

| Scenario | Strategy | Result |
|---|---|---|
| 1. Silent overwrite | `last-write-wins` | both saves 200, no error shown, Ana's change gone |
| 2. ORM trap | `orm-version-column` | stale save 200, version 1 → 2 → 3; copying the client's version writes it backwards |
| 3. App-level compare | `app-compare` | 409 when saving by hand; in the race, 82 lost writes with no delay, 216 with a 50 ms delay |
| 4. Conditional UPDATE | `conditional-409` | stale save 409 with the current ticket; one request until Ben chooses; keep mine, take theirs and compare all end in the right state |
| 5. ETag across origins | `etag-412` | stale 412, missing 428, weak ETag refused, no CORS error |
| 6. Refetch trap | `conditional-409` + trap | trap on: stale save 200, Ana's change lost; trap off: 409 |
| Race, 400 saves each | all five | 0 lost for `conditional-409` and `etag-412` (see [Race results](#race-results)) |

### 1. The silent overwrite (`last-write-wins`)

Ana assigns ticket 1 to herself and saves. Ben, whose form was loaded before her save, raises the priority and saves.

Both windows say "Saved". The ticket now has Ben's priority and **no assignee**: Ana's change has been overwritten, and nothing on screen says so.

![Ben's window after his save: "Saved. The ticket is now at version 3", priority urgent, no assignee](docs/screenshots/02-silent-overwrite.png)

### 2. The ORM trap (`orm-version-column`)

The entity has `@VersionColumn`, so it feels protected. It isn't. TypeORM's `save()` sends:

```sql
UPDATE "tickets" SET "priority" = $1, "version" = "version" + 1 WHERE "id" = $2
```

The version goes up on every save (1 → 2 → 3), but it is never compared, so Ben's stale save still returns 200.

The tempting fix, copying the client's version onto the entity before `save()`, makes things worse. TypeORM then writes that old number back (`SET "version" = $2` with `1`). The stale save is accepted, and **the version goes backwards** from 2 to 1. Both behaviours were measured on TypeORM 1.1.4 and are pinned by tests in [api/test/orm-version-column.spec.ts](api/test/orm-version-column.spec.ts).

### 3. Comparing in application code (`app-compare`)

The strategy reads the ticket, compares the version in TypeScript, and then runs `UPDATE ... WHERE id = :id`. When Ana and Ben save a few seconds apart, Ben gets a 409, so it looks correct.

Under concurrency it isn't. Two saves can both pass the check before either one writes, and the second write then erases the first. The race below shows this happens with **no artificial delay**. `APP_COMPARE_DELAY_MS` can widen the window on purpose, and any result produced with it says so.

### 4. The fix: a conditional UPDATE with 409 (`conditional-409`)

```sql
UPDATE tickets SET ..., version = version + 1
WHERE id = :id AND version = :expected
RETURNING *
```

The check and the write are one statement. PostgreSQL locks the row for the update. Under Read Committed, an update waiting on that lock re-checks its `WHERE` against the newly committed row, so it matches nothing once the first save has bumped the version. When no row matches, the API looks the ticket up again: if it's gone, the answer is 404; if not, it's **409 with the current ticket**.

In the browser, Ben keeps everything he typed, sees what changed, and decides:

- **Keep mine** reapplies only the fields Ben changed on top of the current version, with one more save. Both changes survive.
- **Take theirs** drops Ben's changes without saving.
- **Compare side by side** lists every field that differs, with both values.

The refused save is never retried automatically. The message is in a live region, focus moves to it, and the choices work from the keyboard.

![Conflict view: "Someone else saved this ticket first", refused (409), with Keep mine, Take theirs and the comparison of Priority and Assignee](docs/screenshots/03-conflict-view.png)

### 5. ETag and If-Match across origins (`etag-412`)

`GET /records/:id` returns a strong ETag built from the version (`ETag: "3"`). The form sends it back as `If-Match`. A stale tag gets 412, and a missing one gets 428, so the server insists on the check.

Getting this to work from a browser on another origin takes three details:

- CORS must allow the `If-Match` request header and expose the `ETag` response header.
- Weak ETags (`W/"..."`) never match `If-Match`.
- Express adds weak body-hash ETags by default, so they are turned off.

### 6. The refetch trap: a correct backend defeated by the frontend

TanStack Query refetches a query when the window regains focus. That's a useful default, but if the form reads the version **from that live query at save time** instead of keeping the one it started from, the refetch quietly hands it the other person's newer version.

Turn on **Refetch trap**, with the correct `conditional-409` strategy:

- **Trap on:** Ana saves; Ben comes back to his window and the ticket refetches; Ben saves. His request carries version 2, passes the server's check, and returns 200. Ana's change is lost.
- **Trap off:** the same steps send version 1 from when the form opened, and Ben gets the conflict view.

The form keeps its own copy of the version it started from, and shows when the server has moved on: "Form is based on version 1 · the server now has version 2".

![Refetch trap on: the form warns that Save will send version 2 from the background refetch](docs/screenshots/04-refetch-trap.png)

## Race results

[race/race.js](race/race.js) (k6) runs many writers against one ticket with one strategy. Each iteration reads the ticket and saves it with a unique token appended to the description it read.

How lost writes are counted:

- `accepted` = saves answered 200;
- `refused` = 409, 412 or 428;
- `lost` = accepted saves whose token is missing from the final description, meaning a later save based on an older read wrote over them.

Measured on 2026-12-20 on a local Docker Desktop machine, with 20 writers, 400 save attempts per strategy, no delay, and PostgreSQL at `read committed`:

| Strategy | Run 1 (2026-12-20 08:20 UTC) accepted / lost | Run 2 (2026-12-20 08:20 UTC) accepted / lost | Run 3 (2026-12-20 08:23 UTC) accepted / lost |
|---|---|---|---|
| `last-write-wins` | 400 / **361** | 400 / **360** | 400 / **360** |
| `app-compare` | 74 / **47** | 121 / **100** | 132 / **111** |
| `orm-version-column` | 400 / **375** | 400 / **375** | 400 / **375** |
| `conditional-409` | 41 / **0** | 41 / **0** | 41 / **0** |
| `etag-412` | 41 / **0** | 41 / **0** | 41 / **0** |

No run had a failed request. With `DELAY_MS=50` (a labelled delay inside `app-compare`), `app-compare` accepted 257 saves and lost **242**.

The correct strategies accept far fewer saves because they refuse every save based on an old read; 359 of the 400 were refused with a conflict. Refusing is the point: each of those writers would see the conflict view instead of silently erasing someone.

Each run is a dated JSON file in [race/results/](race/results/), with its parameters and the isolation level. Numbers depend on the machine; the shape doesn't.

To run it yourself:

```bash
node race/run.mjs                    # all five strategies
node race/run.mjs app-compare        # one strategy
WRITERS=40 ITERATIONS=800 node race/run.mjs
DELAY_MS=50 node race/run.mjs app-compare
```

In PowerShell, set a variable first, for example `$env:DELAY_MS=50; node race/run.mjs app-compare; Remove-Item Env:DELAY_MS`.

## Which API design to choose

Use the **version in the body with 409** for a form-based app like this one. The version is already in the JSON the form holds, and it needs no extra headers and no CORS changes.

Choose **ETag and If-Match** for a public API or for generic clients and caches. It's HTTP's own mechanism, and 428 makes the check mandatory.

Both use the same conditional `UPDATE`, so neither loses writes. The full comparison is in [docs/decisions/version-in-body-vs-etag.md](docs/decisions/version-in-body-vs-etag.md).

## Tests

| What | Command |
|---|---|
| API tests (Jest + supertest, real PostgreSQL in a separate test database) | `docker compose --profile test run --rm api-test` |
| Web unit tests (Vitest + React Testing Library) | `cd web && npm ci && npm test` |
| Browser scenarios with two windows (Playwright; stack must be running) | `docker compose --profile e2e run --rm e2e` |
| Race (k6) | `node race/run.mjs` |

The API tests run in a Node 26 container, so they don't depend on your local Node. NestJS 12 is published as ES modules only, and Jest loads it with `--experimental-vm-modules`; on Node 22 the tests could not load it.

[CI](.github/workflows/ci.yml) runs all of these. It ends with a short race for every strategy, and [race/gate.mjs](race/gate.mjs) fails the build if `conditional-409` or `etag-412` loses a single write.

To update the screenshots:

```bash
docker compose --profile e2e run --rm -e SCREENSHOTS=1 -v ./docs/screenshots:/screenshots e2e
```

## How it is built

```text
api/                  NestJS 12, TypeORM 1.1, PostgreSQL 19
  src/records/        ticket entity, seed data, controller, PUT body parsing
  src/strategies/     one provider per strategy behind a SaveStrategy interface
  test/               API tests against real PostgreSQL
web/                  React 19, Vite 8, TanStack Query 5
  src/                ticket list, edit form, conflict view, pickers
  e2e/                Playwright scenarios (and the screenshot script)
race/                 k6 script, runner, CI gate, dated results
docs/                 decision note, screenshots
docker-compose.yml    db, api, web (+ test, e2e and race profiles)
```

Each strategy is its own Nest provider, and the controller picks one by the `?strategy=` name. Adding a strategy means one class and one entry in `strategies.module.ts`.

The API:

| Endpoint | Purpose |
|---|---|
| `GET /records`, `GET /records/:id` | list, or read one (with `ETag: "<version>"`) |
| `PUT /records/:id?strategy=<name>` | save: the form's fields and `version` in the body; `If-Match` for `etag-412` |
| `GET /strategies` | strategy names for the picker |
| `POST /admin/reset` | restore the seed data |

## Limitations

- **Demo only.** There's no authentication, and `POST /admin/reset` can be called by anyone who can reach the API. The database credentials are local defaults.
- **One table, whole-record versions.** A conflict on any field refuses the whole save, even if the two people changed different fields. Per-field merging and JSON Patch `test` operations are out of scope.
- **The window refocus is simulated in the browser tests.** Playwright pages never lose focus, so the tests send the `visibilitychange` event that TanStack Query listens for.
- **The ORM findings are version-specific.** They were measured on TypeORM 1.1.4; a later release could change `save()`.
- **Race numbers depend on the machine** (CPU, Docker Desktop). The zero-loss result for the correct strategies doesn't.
- **The PostgreSQL port is 55432**, not 5432, to avoid clashing with a local PostgreSQL. Change it with `DB_HOST_PORT`.

## License

[MIT](LICENSE)
