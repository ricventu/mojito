# AWS login from Settings (RIC-661)

## Why

When the AWS CLI session of a machine expires, every `aws` command of its sessions fails until someone
runs `aws login` there. From a phone that is out of reach. Settings gets the login: open AWS's page in
the browser, paste the code it shows, done.

## Decided with the human

- It lives in **Settings**: nothing on Services, nothing in the terminal.
- Nothing is sent to a session after a login: the human tells it to continue.
- **Several profiles** are handled side by side, each with its own state and login.

## Goals

- Every profile that uses `aws login`, on this machine and on each online peer, with its state and a
  Log in button.
- The whole login from a phone, the installed app reloading halfway through included.
- A profile never changes account, and neither the code nor a credential is ever logged or shown.

## Left out

SSO and access-key profiles, creating a profile, logging out, telling the human that a session expired.

## Approaches

1. **Mojito runs `aws login --remote` and relays its two steps** (chosen): the CLI keeps doing the
   cryptography, the cache and the config file. The command waits for the code on its input, so it
   stays alive between the two requests.
2. A shell session opened on `aws login --remote`: almost no code, but a terminal, a wrapped link and a
   long paste on a phone, which is what the ticket complains about.
3. `aws login` without `--remote`: no code to paste, but it redirects to `127.0.0.1` on the machine
   itself, which a phone cannot reach.

## Facts (aws-cli 2.38.4, its source and a throwaway profile)

- The link is printed at once, also with no terminal. The command then reads one line: the code.
- The code is base64 of `state=…&code=…`; `state` is the one in the link. Any wrong code ends the command.
- Signed in with another account, the CLI asks "Profile X is already configured to use session A. Do you
  want to overwrite it to use B instead? (y/n)" **before** saving anything. With its input closed after
  the code it fails there, nothing written.
- An expired session: `aws sts get-caller-identity` exits non-zero with "Your session has expired.
  Please reauthenticate using 'aws login'."

## Design

- **Profiles** are the sections of the AWS config file (`AWS_CONFIG_FILE`, else `~/.aws/config`) that
  have a `login_session`; its ARN gives the account id and the name (`root`) the row shows, since the
  same account must sign in.
- **Several profiles**: each has its own login, and two can be under way at once. Profiles with the same
  `login_session` share the CLI's cached credentials, so one login signs them all in: the whole list is
  re-read after each.
- **State**: `sts get-caller-identity` per profile, in parallel, 10 s each: `active`, `expired`, or
  `unknown` with the CLI's words (offline, for one). Read when the card opens, when the page comes back to
  the foreground and after a login; never in the background.
- **API**, all on the peer relay's table:
  - `GET /api/aws` → `AwsAnswer`: no CLI is a 200 `{available: false, reason}`, no config file an empty list.
  - `POST /api/aws/logins {profile}` → `{id, url}`. A profile not in the list is a 404. A login still
    waiting for that profile is **answered again**: a double tap is one login, and a phone that reloaded
    the app while the human was on AWS's page gets the same link back, so the code it holds still works.
    `fresh: true` (the sheet's "Get a new link") drops the waiting login for a new one, its link having gone
    stale at AWS; one whose code is already in is waited for instead, never handed back.
  - `POST /api/aws/logins/:id/code {code}` → `{ok: true}`. Whitespace is dropped (a copied code may
    wrap); one that does not decode, or whose `state` is another link's, is a 400 that leaves the login
    waiting. Then the code is written, the input closed, and the exit code is the answer, within 25 s
    (the relay allows 30). Another account is a 409 naming both, the CLI's own error a 502. Either way
    that login is over, but the same code sent again gets the same answer for 10 minutes: a phone whose
    connection dropped meanwhile learns what became of it.
- A login nobody finishes is killed 10 minutes after it was last asked for. Logins live in memory: a restart of Mojito ends them.
- **Web**: an "AWS login" card after Commands. With peers, a heading per machine, an offline one saying
  so. A row is the profile, `account · name`, its state ("Signed in", "Expired" in the warning tone, "Could
  not check") and Log in. The sheet: 1. Open AWS sign-in (a link, new tab), 2. the code and Log in. A
  refused paste keeps the sheet as it is; a login that is over shows why and offers "Get a new link".
- A profile with no region gets `--region us-east-1`, the CLI's own default: it would ask otherwise.
