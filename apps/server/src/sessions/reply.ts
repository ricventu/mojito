import type { SessionMeta } from "@mojito/shared";
import { captureScreen, hasSession, pasteText, sendKeys } from "../tmux/tmux";

export interface ReplyTmux {
  hasSession(name: string): Promise<boolean>;
  captureScreen(name: string): Promise<string>;
  pasteText(name: string, text: string): Promise<void>;
  sendKeys(name: string, keys: string): Promise<void>;
  wait(ms: number): Promise<void>;
}

const realTmux: ReplyTmux = {
  hasSession,
  captureScreen,
  pasteText,
  sendKeys,
  wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
};

/** Between the paste and Enter: claude takes the paste in before the key that sends it. */
const SETTLE_MS = 150;

const SGR = /\u001b\[([\d;:]*)m/g;
/** One of the input box's two rules, which may carry a title. */
const RULE = /^─{3,}( .+ ─+)?$/;
/** The box's first row: a no-break space follows the mark, unlike a menu's `❯ 1.`. */
const PROMPT = /^❯\u00a0/;

/** A row's text, and the same without what is drawn dim: claude's own suggestion, typed by nobody. */
function readRow(row: string): { text: string; typed: string } {
  let typed = "";
  let dim = false;
  let at = 0;
  for (const m of row.matchAll(SGR)) {
    if (!dim) typed += row.slice(at, m.index);
    at = m.index + m[0].length;
    const codes = m[1].split(/[;:]/);
    // `38;5;2` and `38;2;…` are colours: their numbers are not attributes.
    for (let i = 0; i < codes.length; i++) {
      const code = Number(codes[i]);
      if (code === 38 || code === 48 || code === 58) i += codes[i + 1] === "5" ? 2 : 4;
      else if (code === 2) dim = true;
      else if (code === 0 || code === 22) dim = false;
    }
  }
  if (!dim) typed += row.slice(at);
  return { text: row.replace(SGR, ""), typed };
}

/**
 * Whether claude's input box is on the screen with nothing typed in it. A reply pasted over a draft would be sent
 * with it, and one pasted into a menu or a dialog could pick an option: the session's state alone says
 * neither (`/model` opens a menu in an idle session). Drawn otherwise than 2.1.358 does, it is not
 * ready: the human answers in the terminal.
 */
export function promptIsEmpty(screen: string): boolean {
  const rows = screen.split("\n").map(readRow);
  const rules = rows.flatMap((r, y) => (RULE.test(r.text.trimEnd()) ? [y] : []));
  const [top, bottom] = rules.slice(-2);
  // One row between the rules: a second one is a draft's.
  if (bottom === undefined || bottom - top !== 2) return false;
  const { text, typed } = rows[top + 1];
  return PROMPT.test(text) && typed.slice(2).trim() === "";
}

const inFlight = new Set<string>();

const IN_TERMINAL = "answer in the terminal";

/** Types `text` into a session waiting at its empty prompt and sends it, as the human would. */
export async function sendReply(
  session: Pick<SessionMeta, "id" | "kind" | "state">,
  text: string,
  tmux: ReplyTmux = realTmux,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { id } = session;
  if (session.kind === "shell") return { ok: false, error: `a shell takes no reply: ${id}` };
  if (session.state === "needs-input") return { ok: false, error: `claude is asking to choose: ${IN_TERMINAL}` };
  if (session.state !== "idle") return { ok: false, error: `claude is not waiting for a reply (${session.state})` };
  // A double tap is one prompt: the second finds the first on its way.
  if (inFlight.has(id)) return { ok: false, error: "a reply is already on its way" };
  inFlight.add(id);
  try {
    if (!(await tmux.hasSession(id))) return { ok: false, error: `session ended: ${id}` };
    if (!promptIsEmpty(await tmux.captureScreen(id))) {
      return { ok: false, error: `claude's prompt is not empty, or not on screen: ${IN_TERMINAL}` };
    }
    await tmux.pasteText(id, text);
    await tmux.wait(SETTLE_MS);
    await tmux.sendKeys(id, "Enter");
    return { ok: true };
  } finally {
    inFlight.delete(id);
  }
}
