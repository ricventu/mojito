# Add an AWS profile from Settings

Follows `2026-12-20-aws-login-design.md` (RIC-661), which left creating a profile out.

## Why

The AWS login card lists the profiles that already use `aws login`. A new one still needed a terminal on
the machine, which a phone does not have.

## Decided with the human

- **Add profile** under each online machine's list, an empty one too: a name and a region, then the two
  steps of any login. The account one signs in with becomes the profile's.
- A name already taken is refused before AWS is opened: an existing profile is never overwritten.
- Left out: removing or renaming a profile, SSO and access-key profiles.

## Approaches

1. **`aws login` with the new name** (chosen): the CLI creates the profile itself, and only once the
   sign-in has succeeded. Given up halfway, nothing is left behind.
2. Writing the section to the config file first, then logging in: an abandoned login leaves half a profile.

## Facts (aws-cli 2.38.4: its source, and a throwaway config)

- `aws login --profile=<new> --region=<r>` prints its link as for a known profile; without a region it asks.
- It saves `login_session` alone: a region given as an option is **not** written. Hence the
  `aws configure set region <r> --profile=<new>` that Mojito runs after the sign-in.
- Its "agent toolkit" question after a new profile needs a terminal, so it is never asked here.
- It refuses a name that has SSO, key or role credentials, but takes over a section with none.
- A region that does not exist still gives a link, one that leads nowhere.

## Design

- `POST /api/aws/logins {profile, region, fresh?}`: `region` says the profile is new. Its name is a word of
  letters, digits and `. _ + @ -`, at most 64 (no quoting on a command line); the region has the shape of
  one. A name found in the config or in the credentials file, whatever its kind, is a 409.
- A waiting login is answered again as before, but only for the same region: with another one it is
  replaced, since both the link and what is saved depend on it.
- `POST …/:id/code` → `{ok: true, warning?}`: the sign-in worked, `warning` says the region was not saved,
  and with what command to do it. 4 s for that step: with the code's 25 it stays under the relay's 30.
- `AwsProfile` gains its `region`; the form starts from the first one of that machine.
- The sheet goes from the form to the steps and back ("Change name or region"), so a typo is no dead end.
- A phone may reload the app while its owner is on AWS's page: name and region are kept in this browser for
  10 minutes, as long as the login waits, and the form comes back filled, its Continue giving the same link.
