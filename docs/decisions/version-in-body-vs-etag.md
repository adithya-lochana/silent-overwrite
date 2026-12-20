# Decision: version in the body (409) or ETag and If-Match (412)?

**Status:** decided, 2026-12-20

## Context

This project builds both correct ways to stop lost updates over HTTP, because comparing them is part of the point. A real app still needs a default, and the web UI's conflict flow was designed around one of them first.

Both designs end in the same place in the database: one `UPDATE ... WHERE id = :id AND version = :expected`. They differ only in how the client tells the server which version it read.

## Options

| | Version in the body, 409 Conflict | ETag and If-Match, 412 / 428 |
|---|---|---|
| How the client sends the version | a `version` field in the JSON it already sends | the `ETag` from the GET, sent back in an `If-Match` header |
| Stale save | 409 Conflict, with the current record | 412 Precondition Failed, with the current record |
| No version sent | must be refused by your own validation (here: 400) | 428 Precondition Required (the server insists on If-Match) |
| Standard | an application convention | HTTP's own mechanism for preventing lost updates (RFC 9110, section 13.1.1; 428 from RFC 6585) |
| Cross-origin web app | nothing extra | CORS must allow the `If-Match` request header and expose the `ETag` response header |
| Pitfalls | forgetting to send or check the version | weak ETags (`W/"..."`) never match If-Match; Express adds weak body-hash ETags by default and they must be turned off; the ETag must come from the version, not the body |

## Decision

Use **version in the body with 409** as the default for a form-based app like this one: the version is already in the JSON the form holds, there are no extra headers, and no CORS changes.

Build **ETag and If-Match** fully alongside it, as the HTTP-standard option, with its CORS and strong-ETag requirements shown in the code. The web UI's conflict view treats 409 and 412 the same way.

## When to choose ETag and If-Match instead

- A public API used by clients you do not control: 428 makes the check mandatory, and the mechanism is the one HTTP clients and tools already know.
- Generic clients and caches that understand ETags.
- APIs where the representation, not a single version column, is what clients compare.

Neither choice is "wrong": the database check is identical, so neither loses writes (0 lost in every race run in the README).
