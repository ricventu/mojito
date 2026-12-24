import type { SessionKind, SessionMeta } from "@mojito/shared";
import type { SessionsRepo } from "../db/sessions";
import type { EventBus } from "../events/bus";
import type { TicketCache } from "../tickets/cache";
import { PREFIX } from "../tmux/tmux";
import { hookPayload, isHookEvent, isNoiseHook, mapHook, type HookEventName, type HookPayload } from "./hookMap";
import { worktreeBranch } from "./worktreeBranch";

const TICKET_ID = /^[A-Z][A-Z0-9]*-\d+$/;

/** The ticket a tmux name belongs to (`mj-RIC-12` -> `RIC-12`), or null for a free session. */
export function ticketFromId(id: string): string | null {
  if (!id.startsWith(PREFIX)) return null;
  const rest = id.slice(PREFIX.length);
  return TICKET_ID.test(rest) ? rest : null;
}

/**
 * The kind is not stored anywhere but the id once a row is gone, so adoption reads it from
 * there. A shell cannot be told from a claude session by its name; it is adopted as claude.
 */
export function kindFromId(id: string): SessionKind {
  return ticketFromId(id) ? "ticket" : "claude";
}

export interface HookDeps {
  sessions: SessionsRepo;
  bus: EventBus;
  tickets: TicketCache;
  now(): number;
  /** Injectable so the hooks are tested without a repo on disk. */
  branchAt?: typeof worktreeBranch;
}

/**
 * A hook that starts another conversation in the same claude: a `/clear`, or a `/resume` of another
 * one — not Mojito's own Resume (the row is `starting`), which comes back to the same one.
 */
function startsConversation(event: HookEventName, payload: HookPayload, before: SessionMeta): boolean {
  if (event !== "SessionStart") return false;
  if (payload.source === "clear") return true;
  return (
    payload.source === "resume" &&
    before.state !== "starting" &&
    before.claudeSessionId !== null &&
    payload.sessionId !== undefined &&
    payload.sessionId !== before.claudeSessionId
  );
}

/**
 * Apply one Claude Code hook to its session. Never throws: it runs behind an endpoint whose
 * `curl` ends in `|| true`, and a bad hook must not be able to fail claude or the server.
 * Unknown ids and unknown events are ignored, and so is any event for an `ended` session and
 * any hook `isNoiseHook` rules out (a `/clear`'s SessionEnd, an idle Notification). `body` is
 * the hook's own JSON; missing or unparseable, it reads as an empty payload.
 *
 * A hook that maps to the state and alert the row already has (PostToolUse fires on every
 * tool call) refreshes `lastEventAt` but emits nothing: no client-visible field but the
 * timestamp changed, and a broadcast per tool call is noise for every open board.
 */
export function handleHook(id: string, event: string, deps: HookDeps, body?: unknown): void {
  try {
    if (!isHookEvent(event)) return;
    const payload = hookPayload(body);
    if (isNoiseHook(event, payload)) return;
    const before = deps.sessions.get(id);
    if (!before || before.state === "ended") return;
    const next = mapHook(event, before.state, payload, before.alert);
    // A new conversation id (the first hook, a `/clear`) is news too: it is what Resume needs.
    const newId = payload.sessionId !== undefined && payload.sessionId !== before.claudeSessionId;
    // What belongs to a conversation goes with it: claude's last message and the worktree it worked in.
    // A prompt drops the message too: it answers it, and the turn's own come next (liveMessages.ts).
    const fresh = startsConversation(event, payload, before);
    const message = event === "Stop" ? payload.lastMessage : fresh || event === "UserPromptSubmit" ? null : undefined;
    const newMessage = message !== undefined && message !== before.lastMessage;
    const lastBranch = before.branch ?? null;
    const kept = fresh ? null : lastBranch;
    const branch = payload.cwd === undefined ? kept : (deps.branchAt ?? worktreeBranch)(before.cwd, payload.cwd, kept);
    const newBranch = branch !== lastBranch;
    const changed = next.state !== before.state || next.alert !== before.alert || newId || newMessage || newBranch;
    const session = deps.sessions.patch(id, {
      state: next.state,
      alert: next.alert,
      lastEventAt: deps.now(),
      ...(next.endReason ? { endReason: next.endReason } : {}),
      ...(newId ? { claudeSessionId: payload.sessionId } : {}),
      ...(newMessage ? { lastMessage: message } : {}),
      ...(newBranch ? { branch } : {}),
    });
    if (changed && session) deps.bus.emit({ type: "session.updated", session });
    // The session moves its own ticket in Linear; a finished turn is when that may have happened.
    if (event === "Stop" && before.kind === "ticket") void deps.tickets.refresh();
  } catch (err) {
    console.error("hook handling failed", err);
  }
}
