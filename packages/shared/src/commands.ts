import { EFFORTS, MODELS, type Effort, type Model } from "./models";

/**
 * The icons a command may carry: lucide names, kebab-case. Here so the server can validate the
 * assistant's pick; the web maps each to its component in one table.
 */
export const COMMAND_ICONS = [
  "brush-cleaning", "zap", "package", "rocket", "bug", "wrench", "hammer", "terminal",
  "git-branch", "git-merge", "git-pull-request", "flask-conical", "shield-check", "shield",
  "search", "file-text", "book-open", "trash-2", "refresh-cw", "download", "upload",
  "database", "server", "cloud", "globe", "lock", "key", "bell", "mail", "message-square",
  "play", "list-checks", "sparkles", "wand-sparkles", "gauge", "bot", "code", "braces",
  "folder", "archive", "tag", "flag", "eye", "layers", "puzzle", "paintbrush", "settings",
] as const;
export type CommandIcon = (typeof COMMAND_ICONS)[number];

/** A quick command: a prompt that opens a session in a project (RIC-581). */
export interface Command {
  /** A default's plain word (`clean`), or `cmd-<hex6>` for a custom one. */
  id: string;
  name: string;
  prompt: string;
  icon: CommandIcon;
  /** Null = offered on every mapped project but those in `excluded`. */
  project: string | null;
  /**
   * The projects a general command is not offered on (RIC-587): unique, plain-`sort()`ed, and `[]`
   * for a project's own command — `CommandSchema` keeps it so.
   */
  excluded: string[];
  model: Model;
  effort: Effort;
  /**
   * Run in a git worktree of its own (RIC-622): the run sheet's switch starts here, and on it the
   * session's prompt ends with the ticket launch's worktree instruction. Absent before = off.
   */
  worktree: boolean;
  /**
   * The last change of what a sync compares (`syncedFieldsEqual`), stamped by the server on every
   * write (`stampEdits`); absent = never edited here.
   */
  editedAt?: string;
}

/** The stored form: custom commands and edited copies of defaults, plus the removed defaults' ids. */
export interface CommandsSetting {
  items: Command[];
  removed: string[];
}

/** Frozen, arrays too: it is shared, and a push into it would leak into every later read. */
export const EMPTY_COMMANDS: CommandsSetting = Object.freeze({
  items: Object.freeze([]) as unknown as Command[],
  removed: Object.freeze([]) as unknown as string[],
});

/**
 * A command's prompt is passed to claude as one argv entry of `tmux new-session`, and tmux refuses
 * a command over ~16 KB ("command too long"; 15 000 characters run, 17 000 fail on tmux 3.7c).
 * Half of that leaves room for the rest of the command line and for multi-byte characters.
 */
export const COMMAND_PROMPT_MAX = 8000;

/**
 * The whole prompt of a project's Clean session (`launchClean`): merged branches, local and on
 * origin, and the worktrees of merged branches, deleted only after the human confirms the list
 * in the terminal. "Merged" includes squash and rebase merges, which `git branch --merged` does
 * not see — the reason this is a Claude session and not a git command. Fixed, not a setting.
 * Ticket sessions share the checkout and live sessions hold their worktrees (Claude Code locks
 * them), hence the list of things never touched.
 */
export const CLEAN_PROMPT = [
  "Clean up this repository: delete the branches that have been merged, locally and on origin, and remove the git worktrees of merged branches.",
  "1. Run `git fetch --prune origin` so the remote-tracking branches are current, and find the default branch (origin/HEAD).",
  "2. Find the candidates: local branches merged into the default branch, branches on origin merged into it, and linked worktrees whose branch is merged. Merged includes squash and rebase merges, which `git branch --merged` does not see: check whether a branch's changes are already in the default branch (`git cherry`, or a merged pull request via `gh` if it is available).",
  "3. Never touch: the default branch; the branch checked out in this checkout; a branch with commits that are not in the default branch; a worktree that is locked (a running Claude session holds it) or has uncommitted or untracked changes, nor its branch. List these separately, each with the reason it stays.",
  "4. Show me the list grouped as worktrees, local branches and remote branches, then stop and wait for my confirmation before deleting anything. Delete only what I confirm.",
  "5. Then remove the worktrees with `git worktree remove` (never --force), delete the local branches with `git branch -d` (`-D` only for a branch you verified was squash- or rebase-merged), delete the remote ones with `git push origin --delete`, and finish with `git worktree prune`. Report what was deleted and what was left.",
  "Other Claude sessions may be working in this same checkout: never switch its branch, never stash, reset or discard changes, and never force-push. If something is unclear, ask me rather than guess.",
].join("\n");

/**
 * The dependency audit: one prompt for every project, written to run unattended (a schedule), so
 * it never asks: what needs a decision is left out and reported. What is particular to a project
 * (bootstrap, test commands, pinned package managers, what never to run) stays in that
 * repository's own instructions, which it reads first, never here.
 */
export const AUDIT_PROMPT = [
  "Audit this project's dependencies, update the vulnerable or outdated ones, run the full test suite on the updated code and open a merge request (a pull request on GitHub). This may run on a schedule with nobody watching: do not stop to ask. Leave out anything that needs a decision and list it in the report; if I answer it afterwards, carry on from there on the same branch.",
  "1. Read the repository's instructions (CLAUDE.md, AGENTS.md, README, and those of each package or app). They say how to bootstrap a worktree, which package managers and versions to use, how to run the tests and what never to touch: where they are more specific than these steps, follow them.",
  "2. Run `git fetch origin` and start a git worktree of your own from the latest default branch (origin/HEAD), on a branch named chore/deps-audit-YYYY-MM-DD (add a suffix if it is taken). Set it up with the project's own bootstrap command if it has one, otherwise install the dependencies. Change nothing in the main checkout.",
  "3. Find every package or app in the repository, each with its manifest, lockfile and package manager, and audit all of them with the matching tool (`npm audit`, `pnpm audit`, `yarn audit`, `composer audit`, `pip-audit`, `cargo audit`, `govulncheck`, …). Keep each package manager at the version the project pins. Note each vulnerability's severity, package, and whether it is a direct or a transitive dependency, plus packages that are deprecated, unmaintained or far behind.",
  "4. Update every package to its latest patch and minor release, and adapt the code where they need it. Hold one back only when the new version itself has a security advisory or a known problem recorded in a commit message or the project's instructions; say which in the report. An exact pin, or a version written in a doc or an earlier report, only records where a package was: it is not a reason to hold it back, so move it too, and keep it exact (use the package manager's add or install with the new version, since its update command leaves exact pins where they are). Where a framework matches its packages to its own version, update them with its installer (for Expo, `npx expo install`).",
  "5. Do not apply a major upgrade (a 0.x minor counts as one, and so does a new SDK of a framework), even when it is the only fix for a vulnerability: read its changelog and list it in the report with its breaking changes, for a decision.",
  "6. If nothing changed, skip to the report: no commit, no push, no merge request.",
  "7. Commit each package or app on its own, in the repository's commit style.",
  "8. Run the build, type-check and lint, then the full test suite: every test of every package or app, not only those that touch what changed, with the project's own command for all of them if it has one. Include the integration and end-to-end tests, except those the instructions call destructive, that would change the main checkout or stop something running outside your worktree, or that need something not available here; say which were left out and why. Fix the regressions the updates caused, commit the fixes, and run the full suite again until it passes, or until what still fails is clearly not caused by the updates.",
  "9. Run the audits again to confirm what is resolved and what remains.",
  "10. Push the branch and open a merge request into the default branch with the host's CLI (`glab` or `gh`), the report as its description. Never merge it, and never push to the default branch or to a release branch. If there is no remote or the CLI is not available, leave the branch as it is and say so.",
  "Rules: no destructive operations (do not delete lockfiles, force-push, reset or discard changes, or remove packages in bulk). Do not force a vulnerability that cannot be fixed safely (no patched version, or a breaking change that needs a product decision): leave it and report it. Make no changes beyond what the updates need. If an earlier audit branch or merge request is still unmerged, mention it in the report, but start from the default branch anyway.",
  "Report (in the merge request and as your last message): the vulnerabilities found, the packages updated (from version to version), the code changes made to adapt to them, the build and full test suite results (passed, failed and skipped, for each package or app), what remains unresolved and why, the upgrades that wait for a decision, and the merge request link.",
].join("\n");

export const DEFAULT_COMMANDS: readonly Command[] = [
  { id: "clean", name: "Clean", icon: "brush-cleaning", project: null, excluded: [], model: "sonnet", effort: "high", worktree: false, prompt: CLEAN_PROMPT },
  { id: "audit", name: "Security audit and package updates", icon: "shield-check", project: null, excluded: [], model: "opus", effort: "high", worktree: true, prompt: AUDIT_PROMPT },
];

const CUSTOM_ID = /^cmd-[0-9a-f]{6}$/;

export const isDefaultCommandId = (id: string): boolean => DEFAULT_COMMANDS.some((c) => c.id === id);
export const isCustomCommandId = (id: string): boolean => CUSTOM_ID.test(id);

export function newCommandId(
  random: () => string = () => Math.floor(Math.random() * 0x1000000).toString(16).padStart(6, "0"),
): string {
  return `cmd-${random()}`;
}

/** Unique and plain-`sort()`ed (never the device's locale: the stored form compares as strings). */
export const canonicalExcluded = (names: readonly string[]): string[] => [...new Set(names)].sort();

/**
 * An id a run may carry: a plain word (a default, perhaps one this version does not ship) or a
 * `cmd-<hex6>`. It becomes the session id's suffix, which reaches tmux and the hook commands.
 */
export const isRunnableCommandId = (id: string): boolean => /^[a-z]+$/.test(id) || isCustomCommandId(id);

export const commandNameKey = (name: string): string => name.trim().toLowerCase();

/**
 * The commands in force: each default in shipped order (its stored edit if any, none if removed),
 * then the custom items in stored order. An unedited default (no stored copy) whose shipped name a
 * stored command already uses is left out: the human's own command wins. An edited default is
 * never hidden by a name — it is the human's too, and hidden it could not be edited, reset or
 * restored; a clash with it is refused on write instead (`CommandsSettingBody`).
 */
export function effectiveCommands(s: CommandsSetting): Command[] {
  const customs = s.items.filter((c) => isCustomCommandId(c.id));
  const defaults = DEFAULT_COMMANDS.flatMap((d) => {
    if (s.removed.includes(d.id)) return [];
    const edited = s.items.find((c) => c.id === d.id);
    if (edited) return [edited];
    return s.items.some((c) => commandNameKey(c.name) === commandNameKey(d.name)) ? [] : [d];
  });
  return [...defaults, ...customs];
}

/** The commands offered in a project: the general ones that do not exclude it, and the project's own. */
export function commandsFor(effective: Command[], project: string): Command[] {
  return effective.filter((c) => (c.project === null ? !c.excluded.includes(project) : c.project === project));
}

/** What a sync compares: everything but `excluded` (per instance, it names local projects) and `editedAt`. */
export const syncedFieldsEqual = (a: Command, b: Command): boolean =>
  a.id === b.id && a.name === b.name && a.prompt === b.prompt && a.icon === b.icon &&
  a.project === b.project && a.model === b.model && a.effort === b.effort && a.worktree === b.worktree;

const sameCommand = (a: Command, b: Command): boolean =>
  syncedFieldsEqual(a, b) && a.excluded.length === b.excluded.length && a.excluded.every((p, i) => p === b.excluded[i]);

/**
 * Dates the commands of a write: one whose synced fields equal the same id in force before keeps
 * its date (absent stays absent), a new or changed one gets `now`. An `excluded`-only change is no
 * edit — it is not synced. `removed` is untouched.
 */
export function stampEdits(before: CommandsSetting, after: CommandsSetting, now: string): CommandsSetting {
  const prior = effectiveCommands(before);
  const items = after.items.map((item) => {
    const { editedAt: _drop, ...rest } = item;
    const prev = prior.find((c) => c.id === item.id);
    if (prev && syncedFieldsEqual(prev, item)) return prev.editedAt === undefined ? rest : { ...rest, editedAt: prev.editedAt };
    return { ...rest, editedAt: now };
  });
  return { items, removed: after.removed };
}

/** Drops items equal to their default, then removed ids that are no default or still have an item. */
export function normalizeCommands(s: CommandsSetting): CommandsSetting {
  const items = s.items.filter((c) => !DEFAULT_COMMANDS.some((d) => sameCommand(c, d)));
  const removed = s.removed.filter((id, i) => isDefaultCommandId(id) && !items.some((c) => c.id === id) && s.removed.indexOf(id) === i);
  return { items, removed };
}

/**
 * The first id whose command in force no longer matches what the client saw when it built a sync
 * (`expected`: null = absent). A conflict is the current command, or the id when it is gone.
 * `excluded` is not compared: it is per instance and never synced.
 */
export function syncConflict(effective: Command[], expected: Record<string, Command | null>): Command | string | null {
  for (const [id, seen] of Object.entries(expected)) {
    const current = effective.find((c) => c.id === id) ?? null;
    if (current === null && seen === null) continue;
    if (current === null) return id;
    if (seen === null || !syncedFieldsEqual(current, seen)) return current;
  }
  return null;
}

/**
 * Applies a sync by id. `excluded` names this instance's projects, so a command already here keeps
 * its own and a new one takes the incoming ones this instance maps. `editedAt` is the sender's, as is.
 */
export function applyCommandSync(
  local: CommandsSetting,
  body: { upsert: Command[]; remove: string[] },
  mappedProjects: string[],
): CommandsSetting {
  const inForce = effectiveCommands(local);
  let items = [...local.items];
  let removed = [...local.removed];
  for (const incoming of body.upsert) {
    const here = inForce.find((c) => c.id === incoming.id);
    const excluded = incoming.project !== null
      ? []
      : here ? here.excluded : incoming.excluded.filter((p) => mappedProjects.includes(p));
    const next = { ...incoming, excluded };
    const at = items.findIndex((c) => c.id === incoming.id);
    if (at >= 0) items[at] = next;
    else items.push(next);
    removed = removed.filter((id) => id !== incoming.id);
  }
  for (const id of body.remove) {
    items = items.filter((c) => c.id !== id);
    if (isDefaultCommandId(id) && !removed.includes(id)) removed.push(id);
  }
  return normalizeCommands({ items, removed });
}

/** A project's own commands move with its rename, and its name is renamed where it is excluded. */
export function renameCommandsProject(s: CommandsSetting, from: string, to: string): CommandsSetting {
  const items = s.items.map((c) => {
    if (c.project === from) return { ...c, project: to };
    if (c.excluded.includes(from)) return { ...c, excluded: canonicalExcluded(c.excluded.map((p) => (p === from ? to : p))) };
    return c;
  });
  return { ...s, items };
}

/**
 * Deletes the project's custom commands and drops its edited defaults (the shipped one returns);
 * its name leaves every `excluded`, so a default edited only to skip it is the default again.
 */
export function removeCommandsProject(s: CommandsSetting, project: string): CommandsSetting {
  const items = s.items
    .filter((c) => c.project !== project)
    .map((c) => (c.excluded.includes(project) ? { ...c, excluded: c.excluded.filter((p) => p !== project) } : c));
  return normalizeCommands({ ...s, items });
}

/** The system prompt of the command form's AI help: fixed, not a setting. One line per paragraph. */
export const ASSIST_PROMPT = [
  "You help write a quick command for Mojito: a prompt that starts a Claude Code session working in a project's git repository.",
  "The user gives you a rough idea or a finished prompt. Rewrite it as a clear, self-contained instruction in English for that session.",
  "When the message holds a current prompt, the text is a change to it: answer the whole revised prompt, keeping everything the current prompt says that the change does not alter or remove.",
  "Keep the user's intent and every constraint they state; do not add goals they did not ask for.",
  "Where the work could be destructive (deleting, force-pushing, resetting, discarding changes), tell the session to stop and ask the human before doing it.",
  `Keep the prompt under ${COMMAND_PROMPT_MAX} characters.`,
  "Propose a short name for the command (at most 40 characters) and pick exactly one icon from the list in the message.",
  'Answer with JSON only, no prose and no code fence: {"name": string, "prompt": string, "icon": string}.',
].join("\n");

export interface AssistAnswer {
  name: string;
  prompt: string;
  icon: CommandIcon;
}
