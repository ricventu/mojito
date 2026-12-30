/* What was said in a session, read from claude's own conversation file, for the terminal's Copy. */

export interface SessionMessage {
  /** The line's uuid in the conversation file. */
  id: string;
  /** ISO, as claude wrote it. */
  at: string;
  /** The Markdown as claude wrote it, or the prompt as the human sent it. */
  text: string;
  /** Who said it; absent is claude (an older peer sends claude's messages only, without it). */
  author?: "human" | "claude";
}

export interface MessagesAnswer {
  /** Oldest first. */
  messages: SessionMessage[];
  /** There are older ones, not sent. */
  more: boolean;
}

/** The 404 of a session with nothing to read: a shell, or one that has said nothing yet. */
export const NO_CONVERSATION = "no conversation to read";
