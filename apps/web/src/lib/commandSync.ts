import { ApiError } from "@/lib/api";
import { isDefaultCommandId, syncedFieldsEqual, type Command, type CommandSyncBody } from "@mojito/shared";

export type CellState = "same" | "differs" | "missing" | "notHere" | "offline";

export interface HostCommands {
  /** `null` = this node. */
  host: string | null;
  /** Display name (self's from /api/peers, "This node" without peers). */
  name: string;
  online: boolean;
  /** The host's mapped projects. */
  projects: string[];
  /** `null` = not loaded or failed (shown as offline). */
  commands: Command[] | null;
}

export interface SyncCell {
  host: string | null;
  name: string;
  state: CellState;
  command: Command | null;
}

/** One distinct version of a command and the names of the hosts holding it. */
export interface SyncVersion {
  command: Command;
  hosts: string[];
}

export interface SyncRow {
  id: string;
  command: Command;
  cells: SyncCell[];
  inSync: boolean;
  versions: SyncVersion[];
  /** Only `missing` cells to fill from one version: nothing to choose. */
  oneTap: boolean;
}

export interface HostWrite {
  host: string | null;
  name: string;
  body: CommandSyncBody;
}

const loaded = (h: HostCommands): Command[] | null => (h.online ? h.commands : null);

/** Rows in this node's order (hosts[0]), then ids only peers hold, in first-host order. */
export function compareCommands(hosts: HostCommands[]): SyncRow[] {
  const ids: string[] = [];
  for (const h of hosts) for (const c of loaded(h) ?? []) if (!ids.includes(c.id)) ids.push(c.id);
  const rows: SyncRow[] = [];
  for (const id of ids) {
    const held = hosts.map((h) => loaded(h)?.find((c) => c.id === id) ?? null);
    const command = held.find((c) => c !== null);
    if (!command) continue;
    const cells: SyncCell[] = hosts.map((h, i) => {
      const mine = held[i];
      const base = { host: h.host, name: h.name, command: mine };
      if (loaded(h) === null) return { ...base, state: "offline" };
      if (mine) return { ...base, state: syncedFieldsEqual(mine, command) ? "same" : "differs" };
      const unmapped = command.project !== null && !h.projects.includes(command.project);
      return { ...base, state: unmapped ? "notHere" : "missing" };
    });
    const versions: SyncVersion[] = [];
    for (const cell of cells) {
      const c = cell.command;
      if (!c) continue;
      const v = versions.find((x) => syncedFieldsEqual(x.command, c));
      if (v) v.hosts.push(cell.name);
      else versions.push({ command: c, hosts: [cell.name] });
    }
    const inSync = cells.every((c) => c.state === "same" || c.state === "notHere" || c.state === "offline");
    rows.push({ id, command, cells, inSync, versions, oneTap: !inSync && versions.length === 1 });
  }
  return rows;
}

/**
 * What to write so every reachable host ends with `choice` (null = Not there). Each write carries
 * what that host held as read, which the server checks before touching it.
 */
export function syncWrites(row: SyncRow, _hosts: HostCommands[], choice: Command | null): HostWrite[] {
  const writes: HostWrite[] = [];
  for (const cell of row.cells) {
    if (cell.state === "offline") continue;
    const current = cell.command;
    const base = { host: cell.host, name: cell.name };
    if (choice === null) {
      if (current) writes.push({ ...base, body: { upsert: [], remove: [row.id], expected: { [row.id]: current } } });
      continue;
    }
    if (cell.state === "notHere" || (current && syncedFieldsEqual(current, choice))) continue;
    writes.push({ ...base, body: { upsert: [choice], remove: [], expected: { [row.id]: current ?? null } } });
  }
  return writes;
}

/**
 * A default deleted on this node (its stored `removed`) is a choice, not a gap: filling it in from a
 * peer would undo the delete. Its row stops being one tap and goes to its Sync sheet, where keeping
 * it and "Not there" are both offered.
 */
export function withRemovedHere(rows: SyncRow[], removedHere: readonly string[]): SyncRow[] {
  return rows.map((row) =>
    row.oneTap && removedHere.includes(row.id) && row.cells.some((c) => c.host === null && c.state === "missing")
      ? { ...row, oneTap: false }
      : row,
  );
}

const missingHosts = (row: SyncRow): string =>
  row.cells.filter((c) => c.state === "missing").map((c) => c.name).join(", ");

/** What Sync all is about to do, one line per one-tap command, for its confirmation. */
export function syncAllLines(rows: SyncRow[]): string[] {
  return rows
    .filter((r) => r.oneTap)
    .map((r) => `Add ${r.command.name} to ${missingHosts(r)}`);
}

/** The one-tap rows' writes, merged into one body per host. */
export function syncAllWrites(rows: SyncRow[], hosts: HostCommands[]): HostWrite[] {
  const merged: HostWrite[] = [];
  for (const row of rows) {
    if (!row.oneTap) continue;
    for (const w of syncWrites(row, hosts, row.command)) {
      const into = merged.find((m) => m.host === w.host);
      if (!into) merged.push(w);
      else {
        into.body.upsert.push(...w.body.upsert);
        into.body.remove.push(...w.body.remove);
        Object.assign(into.body.expected, w.body.expected);
      }
    }
  }
  return merged;
}

/** "default" / "unknown" when never stamped, else the day — with the year only when it is not this one. */
export function editedLabel(c: Command | null, now: Date): string {
  if (!c) return "unknown";
  if (!c.editedAt) return isDefaultCommandId(c.id) ? "default" : "unknown";
  const d = new Date(c.editedAt);
  if (Number.isNaN(d.getTime())) return "unknown";
  const opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" };
  if (d.getFullYear() !== now.getFullYear()) opts.year = "numeric";
  return d.toLocaleDateString("en-GB", opts);
}

export interface SyncChipView {
  text: string;
  /** `warning` = a version that differs; `dim` = not compared (not here, offline). */
  tone: "plain" | "warning" | "dim";
}

/** One host's chip on a command's row: ✓ same, ≠ differs (with that host's date), — missing. */
export function syncChip(cell: SyncCell, now: Date): SyncChipView {
  switch (cell.state) {
    case "same":
      return { text: `${cell.name} ✓ ${editedLabel(cell.command, now)}`, tone: "plain" };
    case "differs":
      return { text: `${cell.name} ≠ ${editedLabel(cell.command, now)}`, tone: "warning" };
    case "missing":
      return { text: `${cell.name} —`, tone: "plain" };
    case "notHere":
      return { text: `${cell.name} · not here`, tone: "dim" };
    case "offline":
      return { text: `${cell.name} · offline`, tone: "dim" };
  }
}

/** A one-tap row's button: the hosts it fills. */
export function addToLabel(row: SyncRow): string {
  return `Add to ${missingHosts(row)}`;
}

/** What Sync all leaves to resolve one by one, by name: the rows with versions to choose between, or null. */
export function conflictsLeftNote(rows: SyncRow[]): string | null {
  const names = rows.filter((r) => !r.inSync && !r.oneTap).map((r) => r.command.name);
  if (names.length === 0) return null;
  if (names.length === 1) return `${names[0]} differs — sync it one by one`;
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)} differ — sync them one by one`;
}

export const OLDER_MOJITO = "runs an older Mojito";

/** A peer on an older Mojito answers the relay's catch-all 404 to a route it does not have. */
export const isOlderPeer = (e: unknown, host: string | null): boolean =>
  host !== null && e instanceof ApiError && e.status === 404;

export function syncError(e: unknown, host: string | null): string {
  if (isOlderPeer(e, host)) return OLDER_MOJITO;
  return e instanceof Error ? e.message : "unknown error";
}
