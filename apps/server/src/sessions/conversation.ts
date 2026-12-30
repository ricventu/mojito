import { open, readdir, stat } from "node:fs/promises";
import { basename, join } from "node:path";
import type { MessagesAnswer, SessionMessage } from "@mojito/shared";

/** Where claude keeps its conversations (`projects/<folder>/<conversation id>.jsonl`). */
export function claudeConfigDir(home: string, env: NodeJS.ProcessEnv = process.env): string {
  return env.CLAUDE_CONFIG_DIR || join(home, ".claude");
}

/**
 * The file of a conversation, or null. Looked for by name in every project folder: the folder is
 * named after a path that `EnterWorktree` changes, taking the file along. The newest of several.
 */
export async function findConversation(configDir: string, claudeSessionId: string): Promise<string | null> {
  if (basename(claudeSessionId) !== claudeSessionId) return null;
  const projects = join(configDir, "projects");
  const folders = await readdir(projects).catch(() => []);
  const found = await Promise.all(
    folders.map(async (folder) => {
      const path = join(projects, folder, `${claudeSessionId}.jsonl`);
      const st = await stat(path).catch(() => null);
      return st?.isFile() ? { path, mtime: st.mtimeMs } : null;
    }),
  );
  const newest = found.filter((f) => f !== null).sort((a, b) => b.mtime - a.mtime)[0];
  return newest?.path ?? null;
}

/** The half of a line this reads, none of it promised. */
interface ConversationLine {
  type?: unknown;
  isSidechain?: unknown;
  isApiErrorMessage?: unknown;
  isMeta?: unknown;
  isCompactSummary?: unknown;
  promptSource?: unknown;
  origin?: { kind?: unknown } | null;
  uuid?: unknown;
  timestamp?: unknown;
  message?: { content?: unknown } | null;
}

type Block = { type?: unknown; text?: unknown } | null;

/** A message's text blocks, joined; its other blocks (thinking, a tool call, an image) are not text. */
function textOf(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return (content as Block[])
    .flatMap((b) => (b?.type === "text" && typeof b.text === "string" && b.text.trim() !== "" ? [b.text] : []))
    .join("\n\n");
}

/** What claude says to the human: not an API error, nor its thinking or a tool call. */
function claudeSaid(row: ConversationLine): string {
  return row.isApiErrorMessage || !Array.isArray(row.message?.content) ? "" : textOf(row.message.content);
}

/** The prompt sources that are the human's own (2.1.358); the others are claude's harness. */
const HUMAN_SOURCES = ["typed", "suggestion_accepted", "queued"];

/** A slash command as claude records it, sent back as the human typed it. */
const COMMAND = /^<command-message>[^<]*<\/command-message>\s*<command-name>(\/[^<\s]+)<\/command-name>(?:\s*<command-args>([\s\S]*)<\/command-args>)?\s*$/;

/**
 * What the human sent claude: a prompt, or a slash command. claude writes much else as the human's
 * (tool results, skills it loaded, summaries, its subagents' reports, a command's output), told apart by
 * the line's marks: `origin.kind` and `promptSource` on 2.1.358. A line with neither, from another claude,
 * counts unless it looks like the harness's (a tag of its own, an interruption).
 */
function humanSaid(row: ConversationLine): string | null {
  if (row.isMeta || row.isCompactSummary) return null;
  const content = row.message?.content;
  if (Array.isArray(content) && (content as Block[]).some((b) => b?.type === "tool_result")) return null;
  const text = textOf(content).trim();
  if (!text) return null;
  const command = COMMAND.exec(text);
  if (command) return [command[1], command[2]?.trim()].filter(Boolean).join(" ");
  const kind = row.origin && typeof row.origin === "object" ? row.origin.kind : undefined;
  if (kind !== undefined) return kind === "human" ? text : null;
  if (row.promptSource !== undefined) return HUMAN_SOURCES.includes(String(row.promptSource)) ? text : null;
  return text.startsWith("<") || text.startsWith("[Request interrupted by user") ? null : text;
}

/**
 * What a line of the file has claude say to the human, or with `prompts` the human to claude, or null.
 * The format is claude's own and undocumented (read on 2.1.358), and the last line may be half
 * written, so anything of another shape is skipped.
 */
function messageOf(line: string, prompts: boolean): SessionMessage | null {
  // Most lines are tool calls and results, some of them megabytes long: not worth parsing. Inside a
  // JSON string a quote is escaped, so these only match the line's own structure.
  if (line.includes('"tool_result"')) return null;
  const maybeClaude = line.includes('"assistant"') && line.includes('"text"');
  if (!maybeClaude && !(prompts && line.includes('"user"'))) return null;
  let row: ConversationLine | null;
  try {
    row = JSON.parse(line) as ConversationLine | null;
  } catch {
    return null;
  }
  if (row?.isSidechain || typeof row?.uuid !== "string" || typeof row.timestamp !== "string") return null;
  const author = row.type === "assistant" ? "claude" : prompts && row.type === "user" ? "human" : null;
  if (author === null) return null;
  const text = author === "claude" ? claudeSaid(row) : humanSaid(row);
  return text ? { id: row.uuid, at: row.timestamp, text, author } : null;
}

const NEWLINE = 10;

/**
 * claude's last messages, and with `prompts` the human's too, read from the end of the file: it reaches 90 MB, almost all of it tool
 * results, and the last 50 messages are in its last few. Whole lines only are decoded, so a chunk may
 * cut one anywhere, a UTF-8 character included.
 */
export async function readMessages(
  path: string,
  {
    messages: limit = 50,
    bytes = 64 * 2 ** 20,
    chunk = 2 ** 20,
    prompts = false,
  }: { messages?: number; bytes?: number; chunk?: number; prompts?: boolean } = {},
): Promise<MessagesAnswer> {
  const file = await open(path, "r");
  try {
    const { size } = await file.stat();
    const newestFirst: SessionMessage[] = [];
    // The start of the line the last chunk cut, in file order; its beginning is still to be read.
    let cut: Buffer[] = [];
    let at = size;
    while (at > 0) {
      if (size - at >= bytes) return { messages: newestFirst.reverse(), more: true };
      const length = Math.min(chunk, at);
      const part = Buffer.alloc(length);
      const { bytesRead } = await file.read(part, 0, length, at - length);
      // Shorter than it was: rewritten under us. What was read so far is still what claude said.
      if (bytesRead < length) break;
      at -= length;
      const first = at === 0 ? -1 : part.indexOf(NEWLINE);
      if (at > 0 && first < 0) {
        cut.unshift(part);
        continue;
      }
      const lines = Buffer.concat([part.subarray(first + 1), ...cut]).toString("utf8").split("\n");
      cut = [part.subarray(0, first + 1)];
      for (const line of lines.reverse()) {
        const message = messageOf(line, prompts);
        if (!message) continue;
        if (newestFirst.length === limit) return { messages: newestFirst.reverse(), more: true };
        newestFirst.push(message);
      }
    }
    return { messages: newestFirst.reverse(), more: false };
  } finally {
    await file.close();
  }
}
