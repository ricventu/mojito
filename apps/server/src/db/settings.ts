import { DEFAULT_PROMPTS, EMPTY_COMMANDS, FavoritesBody, normalizeCommands, quickPromptsFromTexts, readCommandsSetting, readQuickPromptsState, readTouchKeys, type CommandsSetting, type PromptKey, type QuickPromptsState, type Settings, type SettingsBody, type StatusDefault, type TouchKeys } from "@mojito/shared";
import type { Db } from "./db";

const STATUSES = ["Backlog", "Todo", "In Progress", "In Review"] as const;

export function defaultSettings(): Settings {
  const statusDefaults: Record<string, StatusDefault> = {};
  for (const s of STATUSES) statusDefaults[s] = { model: "opus", effort: "high" };
  return { statusDefaults, prompts: { ...DEFAULT_PROMPTS }, favorites: [], commands: EMPTY_COMMANDS, resumeAfterReboot: true, touchKeys: null };
}

const PROMPT_KEYS = Object.keys(DEFAULT_PROMPTS) as PromptKey[];

/** The machine's boot id while Mojito last ran, and when it was told to stop (null: it was not, a power cut). */
export interface LastRun {
  bootId: string;
  stoppedAt: number | null;
}

export class SettingsRepo {
  /** A corrupt favourites row is reported once, not on every read. */
  private warnedFavorites = false;

  /** Same for a corrupt commands row. */
  private warnedCommands = false;

  /** Same for a corrupt quick prompts row. */
  private warnedQuickPrompts = false;

  constructor(private db: Db) {}

  private read(key: string): unknown {
    const r = this.db.prepare("SELECT value FROM settings WHERE key = ?").get(key) as { value: string } | undefined;
    if (!r) return undefined;
    try {
      return JSON.parse(r.value);
    } catch {
      return undefined;
    }
  }

  get(): Settings {
    const out = defaultSettings();
    const stored = this.read("statusDefaults");
    if (stored && typeof stored === "object") Object.assign(out.statusDefaults, stored);
    const prompts = this.read("prompts") as Record<string, unknown> | undefined;
    for (const k of PROMPT_KEYS) {
      const p = prompts?.[k];
      if (typeof p === "string") out.prompts[k] = p;
    }
    const storedFavorites = this.read("favorites");
    if (storedFavorites !== undefined) {
      const favorites = FavoritesBody.safeParse(storedFavorites);
      if (favorites.success) out.favorites = favorites.data;
      else if (!this.warnedFavorites) {
        this.warnedFavorites = true;
        const why = favorites.error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`).join("; ");
        console.warn(`settings: stored favorites are invalid, serving none (${why})`);
      }
    }
    const storedCommands = this.read("commands");
    if (storedCommands !== undefined) {
      // Lenient, not the write schema: a stored item a later version no longer accepts is dropped
      // alone, never the whole setting (served empty, the next write would wipe it).
      out.commands = readCommandsSetting(storedCommands, (why) => {
        if (this.warnedCommands) return;
        this.warnedCommands = true;
        console.warn(`settings: stored commands: dropped what no longer validates (${why})`);
      });
    }
    const resumeAfterReboot = this.read("resumeAfterReboot");
    if (typeof resumeAfterReboot === "boolean") out.resumeAfterReboot = resumeAfterReboot;
    out.touchKeys = readTouchKeys(this.read("touchKeys"));
    return out;
  }

  /**
   * The quick prompts, which have routes of their own (`http/routes/quickPrompts.ts`), not `get()`.
   * Until their first write they are RIC-660's plain texts, under the `quickPrompts` key: left there.
   */
  quickPrompts(): QuickPromptsState {
    const stored = this.read("quickPromptList");
    if (stored === undefined) return quickPromptsFromTexts(this.read("quickPrompts"));
    return readQuickPromptsState(stored, (why) => {
      if (this.warnedQuickPrompts) return;
      this.warnedQuickPrompts = true;
      console.warn(`settings: stored quick prompts: dropped what is not valid (${why})`);
    });
  }

  setQuickPrompts(state: QuickPromptsState): void {
    this.put("quickPromptList", state);
  }

  /** Mojito's own bookkeeping beside the settings, never part of `get()`; null when absent or unreadable. */
  lastRun(): LastRun | null {
    const stored = this.read("lastRun") as Partial<LastRun> | null | undefined;
    if (typeof stored?.bootId !== "string") return null;
    const { bootId, stoppedAt } = stored;
    return stoppedAt === null || typeof stoppedAt === "number" ? { bootId, stoppedAt } : null;
  }

  setLastRun(run: LastRun): void {
    this.put("lastRun", run);
  }

  setCommands(commands: CommandsSetting): void {
    this.set({ commands });
  }

  /**
   * The touch keys' order with its date, as given: the settings route stamps an edit, a peer link
   * stores a newer peer's as it came (the same date on every node, so none re-adopts it).
   */
  setTouchKeys(touchKeys: TouchKeys): void {
    this.put("touchKeys", touchKeys);
  }

  /** Replaces each part `s` carries and keeps the others; `touchKeys` is `setTouchKeys`'s. */
  set(s: SettingsBody): void {
    if (s.statusDefaults) this.put("statusDefaults", s.statusDefaults);
    if (s.prompts) {
      // Only the edits are stored: a prompt equal to its default keeps following the shipped
      // text when a later version changes it.
      const edited = Object.fromEntries(PROMPT_KEYS.flatMap((k) => (s.prompts![k] === DEFAULT_PROMPTS[k] ? [] : [[k, s.prompts![k]]])));
      this.put("prompts", edited);
    }
    if (s.favorites) this.put("favorites", s.favorites);
    if (s.commands) this.put("commands", normalizeCommands(s.commands));
    if (s.resumeAfterReboot !== undefined) this.put("resumeAfterReboot", s.resumeAfterReboot);
  }

  private put(key: string, value: unknown): void {
    this.db
      .prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
      .run(key, JSON.stringify(value));
  }
}
