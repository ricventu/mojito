import { stat } from "node:fs/promises";
import type { MojitoEvent, SessionMeta } from "@mojito/shared";
import type { SessionsRepo } from "../db/sessions";
import type { EventBus } from "../events/bus";
import { closingText } from "./closingText";
import { findConversation, readMessages } from "./conversation";

/** How far back in a conversation its last message is looked for: past it, the row keeps what it has. */
const READ_BYTES = 4 * 2 ** 20;

export interface LiveMessagesDeps {
  sessions: SessionsRepo;
  bus: EventBus;
  /** Where claude keeps its conversations (`claudeConfigDir`). */
  configDir: string;
}

/**
 * What claude is saying in the turn it is working on, as the session's `lastMessage`: no hook carries
 * it before the Stop, so each round of the pane poll reads it from the conversation's file. The prompt
 * that started the turn cleared the one before (hooks.ts), and only a message said after that prompt
 * counts: until claude writes its first, the file still ends with the previous turn's.
 */
export class LiveMessages {
  /** When the turn of a session with no message yet began (ms). None after a restart mid-turn: any message counts. */
  private readonly turns = new Map<string, number>();
  /** The file as last read, `path:size`: one that has not grown says nothing new. */
  private readonly read = new Map<string, string>();
  private readonly unsubscribe: () => void;

  constructor(private readonly deps: LiveMessagesDeps) {
    for (const row of deps.sessions.list()) this.note(row);
    this.unsubscribe = deps.bus.subscribe((e: MojitoEvent) => {
      if (e.type === "session.updated") this.note(e.session);
    });
  }

  stop(): void {
    this.unsubscribe();
  }

  /** One round over the sessions at work; one that cannot be read is logged and left as it is. */
  async refresh(): Promise<void> {
    const working = this.deps.sessions.list().filter((s) => s.state === "running" && s.claudeSessionId);
    await Promise.all(
      working.map((row) => this.refreshOne(row).catch((err) => console.error(`reading what ${row.id} says failed:`, err))),
    );
  }

  private note({ id, state, lastMessage, lastEventAt }: SessionMeta): void {
    if (state === "ended") this.read.delete(id);
    // A question keeps the turn open: what claude said before it is still this turn's.
    if (lastMessage || (state !== "running" && state !== "needs-input")) this.turns.delete(id);
    else if (!this.turns.has(id)) this.turns.set(id, lastEventAt);
  }

  private async refreshOne(before: SessionMeta): Promise<void> {
    const { id, claudeSessionId } = before;
    if (!claudeSessionId) return;
    const path = await findConversation(this.deps.configDir, claudeSessionId);
    if (path === null) return;
    const seen = `${path}:${(await stat(path)).size}`;
    if (this.read.get(id) === seen) return;
    const last = (await readMessages(path, { messages: 1, bytes: READ_BYTES })).messages[0];

    // As it is now: the turn may have ended, or another begun, while the file was read.
    const row = this.deps.sessions.get(id);
    if (row?.state !== "running" || row.claudeSessionId !== claudeSessionId) return;
    this.read.set(id, seen);
    if (!last || Date.parse(last.at) < (this.turns.get(id) ?? 0)) return;
    const lastMessage = closingText(last.text);
    if (lastMessage === null || lastMessage === row.lastMessage) return;
    const session = this.deps.sessions.patch(id, { lastMessage });
    if (session) this.deps.bus.emit({ type: "session.updated", session });
  }
}
