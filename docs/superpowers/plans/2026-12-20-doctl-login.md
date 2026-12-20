# DigitalOcean login Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Settings → DigitalOcean login: each host's doctl contexts with their state, Log in, Add account, from a phone.

**Architecture:** mirrors the AWS login: a server module keeps one `doctl auth login --no-browser` per context alive
between requests; the pasted callback address is checked against the link's `state` and Mojito calls the link's
`redirect_uri` itself; four routes, all on the peer relay; a card and a two-step sheet in Settings.

**Spec:** `docs/superpowers/specs/2026-12-20-doctl-login-design.md`

## Global Constraints

- Tests never run the real `doctl` (an injected `DoctlSys`); link, address and code never logged.
- Checks run one at a time; a sign-in restores the context current at its start (`doctl auth switch --context`).
- Waiting login killed 10 min after it was last asked for; same address again → same answer for 10 min.
- New account name: `/^[a-z0-9][a-z0-9._-]{0,63}$/`; taken → 409, unknown existing → 404.
- Copy in English; colours through tokens; shadcn components only.

## Review Focus

- A paste with another `state` must never reach doctl (it would end the login).
- The callback is always the link's own `redirect_uri`, never a host from the paste.
- A login finished in a browser on the machine itself (no paste) is seen by the sheet and restores the context.
- Two logins at once each restore the context current at their own start.
- A peer on an older Mojito answers the relay's 404: the card says so.

### Task 1: Shared types and bodies
Files: `packages/shared/src/doctl.ts`, `doctlSchemas.ts`, `index.ts`; test `packages/shared/test/doctl.test.ts`.
Produces: `DoctlState` (`active|expired|signed-out|unknown`), `DoctlAccount {name, current, email, team, state, detail?}`,
`DoctlAnswer`, `DoctlLogin {id,url}`, `DoctlLoginResult {ok:true, email, team, warning?}`,
`DoctlLoginStatus` (`{state:"waiting"} | {state:"signed-in", result} | {state:"failed", error}`), `isDoctlLoginId`,
`isNewDoctlAccountName`; `DoctlLoginBody {account, fresh?, new?}` (new ⇒ plain name), `DoctlCallbackBody {address}`.

### Task 2: Parsing (`apps/server/src/doctl/parse.ts`, test `apps/server/test/doctl/parse.test.ts`)
`parseContexts(json)`, `parseAccount(json)`, `accountState(exit)`, `parseLoginUrl(stdout)`,
`callbackUrl(pasted, link)` (null unless state matches and code or error present; built on the link's redirect_uri),
`signedInAs(stdout)`, `doctlError(output, fallback)` (drops "Error: Unable to authenticate with DigitalOcean: " and the
"→ run" hint; access_denied and an unknown `login` command get plain words).

### Task 3: Service (`apps/server/src/doctl/service.ts`, test `apps/server/test/doctl/service.test.ts`)
`doctlService(sys)` → `{list, start(account, {fresh, isNew}), status(id), finish(id, address)}`, `DoctlError(status, msg)`,
`systemDoctlSys()`. Timeouts: list 10 s, check 8 s, link 15 s, callback 5 s, outcome 25 s, switch 4 s, wait 10 min.

### Task 4: Routes and relay
`apps/server/src/http/routes/doctl.ts`, `AppDeps.doctl`, relay entries; tests `test/http/doctl.test.ts`, relay test.

### Task 5: Web logic (`apps/web/src/lib/doctlLogin.ts`, test `apps/web/test/lib/doctlLogin.test.ts`)
`doctlError`, `doctlStateLabel`, `doctlIdentity`, `newAccountProblem`, `accountChanged`, `writeDoctlDraft`/`readDoctlDraft`.

### Task 6: Web UI
`doctlKeys`, `hooks/useDoctlLogin.ts`, `DoctlLoginCard.tsx`, `DoctlLoginSheet.tsx`, Settings section `doctl-login`.
Verified by typecheck, build and a browser walkthrough (simulated doctl against a fake DigitalOcean).

### Task 7: CLAUDE.md
Shared types list, a server bullet, the relay table, the Settings card.
