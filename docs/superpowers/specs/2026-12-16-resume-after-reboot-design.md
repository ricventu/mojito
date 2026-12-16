# Resume sessions after a reboot

## Why

A restart of Mojito leaves its sessions running, but a reboot of the machine (an OS update on
ai-tonic) kills tmux and every claude in it. Each session then needs its own Resume tap. Mojito
should bring them back by itself, with a switch in Settings to turn that off.

## Decided with the human

- A resumed session **only reopens and waits**. No message is sent to it, even when it was in the
  middle of a turn: nothing runs with nobody watching. It shows as "Your turn", like any idle session.
- The sessions to resume are worked out from what Mojito already records (approach 1).

## Approaches

1. **From the rows and the time Mojito stopped** (chosen): after a reboot, resume the rows still live
   and those that ended without being quit in the last minute before the stop. No new table, the same
   on Linux and macOS. A session that crashed by itself in that minute is reopened too.
2. A saved list of live sessions, refreshed by the 5 s pane poll: a slow shutdown lets a poll run
   after the sessions have closed, which empties the list in the one case it exists for.
3. Asking the system whether it is shutting down when a session ends: precise with systemd, but macOS
   needs another mechanism and the answer races Mojito's own stop.

## Design

- **What is a reboot**: the machine's boot id differs from the stored one. Linux:
  `/proc/sys/kernel/random/boot_id`. macOS: `sysctl -n kern.bootsessionuuid`. `make deploy` and a
  crash of Mojito keep the id, so they never resume anything. With no stored id (the first start of
  this version) or an unreadable one, nothing is resumed; an unreadable id is logged and the stored
  one kept.
- **What is stored**: one internal key of the `settings` table, `lastRun` = `{bootId, stoppedAt}`,
  never served by `/api/settings`. At boot it is read, then written with the current id and
  `stoppedAt: null`, before any resume, so a crash halfway never repeats the round. SIGTERM/SIGINT
  write `stoppedAt`.
- **Which sessions**, read after the boot reconcile:
  - the rows the reconcile has just ended (still live when Mojito stopped);
  - the rows ended `other` or `gone` with `lastEventAt` from 60 s before `stoppedAt` on: in a clean
    shutdown claude's SessionEnd may reach Mojito before it stops. With no `stoppedAt` (a power cut)
    this rule is skipped.

  Never one ended `exited` (the human quit it) or `oom`. Of these, only what Resume can reopen: not a
  shell, with a `claudeSessionId`.
- **How**: the existing `resumeSession`, called once the server is listening (claude's first hook
  needs it). Oldest `createdAt` first, since a resume sets a new one and Home sorts by it. One at a
  time: the next starts when the previous leaves `starting`, or after 30 s. Mojito's own stop ends
  the round.
- **Failures**: a session that cannot be resumed (folder gone, tmux refusing) stays ended with its
  Resume button, and the round goes on. One already live (tapped meanwhile, or a schedule) is skipped.
  Each session logs one line, `resume after reboot: <id> <outcome>`.
- **Setting**: `Settings.resumeAfterReboot`, boolean, default **true**, `PUT /api/settings` partial
  like the rest. Read once, when the round starts. Off, the boot id is still stored, so turning it on
  later does not resume an old reboot's sessions.
- **Web**: a "Sessions" card in Settings, before Theme, with one switch, "Resume sessions after a
  reboot", and the line "When this machine restarts, its Claude sessions reopen and wait for you."
  It is this machine's own setting: a peer's is in the peer's Settings. No toast or banner after a
  reboot: the sessions are simply back on Home.

## Tests

- Choosing the sessions is a pure function: still live, ended in the window, ended before it, quit,
  OOM, a shell, no conversation id, no stop time, the order.
- The round with fakes: same boot id, first start, switch off, one at a time, a failure in the
  middle, a stop midway.
- The boot id reader per platform, and its failure. Settings: the default, the write, `lastRun` not
  served.
- Once on ai-tonic, at a reboot the human chooses: a session at its prompt, one mid-turn and one
  blocked on a question. The last is the one unknown: whether claude shows the question again.

## Left out

Continuing interrupted work, resuming shells and dev servers, a per-session opt-out, a catch-up of
schedules missed while the machine was down.
