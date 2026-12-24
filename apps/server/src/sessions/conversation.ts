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
  uuid?: unknown;
  timestamp?: unknown;
  message?: { content?: unknown } | null;
}

/**
 * What a line of the file has claude say to the human, or null: not a subagent's words, an API error,
 * its thinking or a tool call. The format is claude's own and undocumented (read on 2.1.358), and
 * the last line may be half written, so anything of another shape is skipped.
 */
function messageOf(line: string): SessionMessage | null {
  // Most lines are tool calls and results, some of them megabytes long: not worth parsing.
  if (!line.includes('"type":"assistant"') || !line.includes('"type":"text"')) return null;
  let row: ConversationLine | null;
  try {
    row = JSON.parse(line) as ConversationLine | null;
  } catch {
    return null;
  }
  if (row?.type !== "assistant" || row.isSidechain || row.isApiErrorMessage) return null;
  if (typeof row.uuid !== "string" || typeof row.timestamp !== "string") return null;
  const content = row.message?.content;
  if (!Array.isArray(content)) return null;
  const text = (content as ({ type?: unknown; text?: unknown } | null)[])
    .flatMap((b) => (b?.type === "text" && typeof b.text === "string" && b.text.trim() !== "" ? [b.text] : []))
    .join("\n\n");
  return text === "" ? null : { id: row.uuid, at: row.timestamp, text };
}

const NEWLINE = 10;

/**
 * claude's last messages, read from the end of the file: it reaches 90 MB, almost all of it tool
 * results, and the last 50 messages are in its last few. Whole lines only are decoded, so a chunk may
 * cut one anywhere, a UTF-8 character included.
 */
export async function readMessages(
  path: string,
  { messages: limit = 50, bytes = 64 * 2 ** 20, chunk = 2 ** 20 }: { messages?: number; bytes?: number; chunk?: number } = {},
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
        const message = messageOf(line);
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
