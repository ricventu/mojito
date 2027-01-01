import type { PeersAnswer, SessionMeta } from "@mojito/shared";
import { ApiError } from "@/lib/api";

/** As the server's `REPLY_MAX_CHARS`; its schema module would bring zod to Home. */
export const REPLY_MAX = 4000;

/**
 * Whether a session can be answered from its row: claude has finished its turn and waits at its prompt. A
 * blocked one is showing a menu, where typed text could pick an option: it is answered in the terminal.
 */
export const canReply = (s: Pick<SessionMeta, "kind" | "state">): boolean => s.kind !== "shell" && s.state === "idle";

/** The sessions that have stopped for the human, those blocked first, each part in the list's own order. */
export function answerOrder<T extends Pick<SessionMeta, "kind" | "state">>(live: T[]): { blocked: number; order: T[] } {
  const blocked = live.filter((s) => s.state === "needs-input");
  return { blocked: blocked.length, order: [...blocked, ...live.filter(canReply)] };
}

/** Answered: at work again, before its own event says so. What it had said is the previous turn's. */
const answered = (s: SessionMeta): SessionMeta => ({ ...s, state: "running", lastMessage: null });

export function withReply(list: SessionMeta[] | undefined, id: string): SessionMeta[] | undefined {
  return list?.map((s) => (s.id === id && s.state === "idle" ? answered(s) : s));
}

export function withPeerReply(answer: PeersAnswer | undefined, host: string, id: string): PeersAnswer | undefined {
  return answer && { ...answer, peers: answer.peers.map((p) => (p.name === host ? { ...p, sessions: withReply(p.sessions, id) ?? [] } : p)) };
}

/** Why a reply was not sent. A peer on an older Mojito has no such route: its catch-all 404. */
export function replyError(e: unknown, host: string | null): string {
  if (e instanceof ApiError && e.status === 404 && e.message === "not found") {
    return `${host ?? "This Mojito"} runs an older version, answer in the terminal`;
  }
  return e instanceof Error ? e.message : "unknown error";
}

const drafts = new Map<string, string>();

/** What was being typed to a session, kept while its row comes and goes (`looseKey`). */
export const replyDraft = (key: string): string => drafts.get(key) ?? "";

export function keepReplyDraft(key: string, text: string): void {
  if (text === "") drafts.delete(key);
  else drafts.set(key, text);
}
