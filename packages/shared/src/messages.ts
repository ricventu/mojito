/* What claude said in a session, read from its own conversation file, for the terminal's Copy. */

export interface SessionMessage {
  /** The line's uuid in the conversation file. */
  id: string;
  /** ISO, as claude wrote it. */
  at: string;
  /** The Markdown as claude wrote it. */
  text: string;
}

export interface MessagesAnswer {
  /** Oldest first. */
  messages: SessionMessage[];
  /** There are older ones, not sent. */
  more: boolean;
}

/** The 404 of a session with nothing to read: a shell, or one that has said nothing yet. */
export const NO_CONVERSATION = "no conversation to read";
