# DigitalOcean login from Settings

Date: 2026-12-20. Follows the AWS login (`2026-12-20-aws-login-design.md`, `2026-12-20-aws-add-profile-design.md`).

## Why

A session that runs `doctl` stops when the account's session is revoked or its token is gone, and signing in again
needs a browser on the machine. From the phone, Mojito should show each machine's DigitalOcean accounts and their
state, sign one in again, and add another — as the AWS card does.

## What `doctl` does (2.0.0, verified on the box)

- Accounts are **auth contexts**: `doctl auth list -o json` → `[{name, current}]`, `default` always listed, names
  lower-cased. `doctl account get --context X -o json` → `email`, `team.name`, `status`; a bad token exits 1 with
  "Unable to authenticate you" (401), no token with "access token is required", an OAuth session that cannot renew
  with "session has expired".
- `doctl auth login --context X --no-browser --timeout 10m` prints an `…/v1/oauth/authorize?…` link whose
  `redirect_uri` is `http://127.0.0.1:<port>/callback`, and listens there. DigitalOcean shows no code: after the
  approval the browser goes to that address, which on a phone does not load, but carries `code` and `state`.
  Whoever calls that callback on the machine finishes the login. A wrong `state` ends it (400); a bad code or
  `error=access_denied` exits 1 with the reason; a failed login writes nothing. On success it prints
  `Signed in as <email>` and makes the context the **current** one for every later `doctl` on the machine.
  The session then renews itself (a refresh token); no login is needed until it is revoked.
- No `--scopes`: the human chooses the permissions on DigitalOcean's page.
- `doctl auth init` (paste a token) needs a terminal for a named context.

## Approaches

1. **Browser sign-in, the address pasted back** (picked): the same two steps as AWS; Mojito calls the callback
   itself. Renews itself; no long-lived secret passes through Mojito.
2. Paste an API token (`auth init`): easier to copy, but a long-lived secret through the phone and Mojito, no
   renewal, and a pty for named contexts.
3. Proxy the callback port through Mojito: the redirect goes to `127.0.0.1`, which the phone cannot reach whatever
   Mojito does.

## Design

- Settings → **DigitalOcean login**, under AWS login: every host's accounts (name, email · team, Signed in / Expired /
  Not signed in / Could not check, and which one doctl uses by default), **Log in** on each, **Add account** (a name
  only: lower-case letters, digits, `.` `_` `-`). Read on opening and on each return to the page, never polled.
- Server (`doctl/`): `GET /api/doctl` → `DoctlAnswer`; checks run **one at a time** (a check may renew a token and
  rewrite the config file; two at once could lose a refresh token). `POST /api/doctl/logins {account, fresh?, new?}`
  → `{id, url}`: one waiting login per account, answered again (double tap, reload), `fresh` replaces it; `new`
  refuses a taken name (409), otherwise an unknown account is a 404. `GET /api/doctl/logins/:id` → its status
  (waiting / signed in / failed): a login finished by a browser on the machine itself needs no paste, and the sheet
  polls this every 2 s. `POST /api/doctl/logins/:id/callback {address}`: the pasted address must carry this link's
  `state` and a `code` (or DigitalOcean's `error`), else a 400 that leaves the login waiting; Mojito then calls the
  link's own `redirect_uri` (never a host from the paste) and answers the CLI's outcome. The same address again gets
  the same answer for 10 minutes. All four are on the peer relay.
- After a sign-in, Mojito switches doctl back to the context that was current when the login started
  (`doctl auth switch`); its failure is a `warning` in a 200, with the command to run.
- doctl replaces a context's credentials with whichever account signs in. The answer carries the email (and team
  when printed); the sheet says so when it differs from the one listed before.
- Logins live in memory, killed 10 minutes after last asked for; link, address and code are never logged. No
  `doctl` → `available: false`; a `doctl` without `auth login` says it needs updating.

## Non-goals

Token paste, removing an account, choosing scopes in Mojito, switching the current context from the UI.

## Left to the builder

Names of modules and components; the exact copy beyond the above.
