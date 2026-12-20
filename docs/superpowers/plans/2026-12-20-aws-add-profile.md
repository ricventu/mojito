# Add an AWS profile: implementation plan

**Goal:** create an `aws login` profile from Settings → AWS login.
**Spec:** `docs/superpowers/specs/2026-12-20-aws-add-profile-design.md`. Executed inline, tests first.

1. **Shared** (`aws.ts`, `awsSchemas.ts`): `AwsProfile.region`, `AwsLoginResult {ok, warning?}`,
   `isNewAwsProfileName`, `isAwsRegion`; `AwsLoginBody.region?`, with which the name must be a new one's.
2. **Server** (`aws/parse.ts`, `aws/service.ts`, `routes/aws.ts`): `profileNames(config, credentials)`;
   `start(profile, {fresh?, region?})`; the region saved after the code; `AwsSys.readCredentials`.
3. **Web** (`lib/awsLogin.ts`, `hooks/useAwsLogin.ts`, `AwsLoginCard`, `AwsLoginSheet`): `newProfileProblems`,
   `firstRegion`, `awsDraft`; the form step; the warning.
4. **Docs, walkthrough** in a browser against a throwaway config, a fresh reviewer, then merge and deploy.

**Review focus:** a name taken by a key or SSO profile; a second request with another region; the region not
saved; the app reloaded during the sign-in; an older peer.
