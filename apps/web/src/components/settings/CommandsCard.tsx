import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { DEFAULT_COMMANDS, effectiveCommands, type Command, type CommandsSetting, type Settings } from "@mojito/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useHostCommands, useSyncCommands } from "@/hooks/useCommandSync";
import { usePeers } from "@/hooks/usePeers";
import { useSettings } from "@/hooks/useSettings";
import { apiJson } from "@/lib/api";
import { commandGroups, commandTag, excludedNote, restoreBlocked, restoreDefault } from "@/lib/commandForm";
import { CommandIconView } from "@/lib/commandIcons";
import {
  addToLabel,
  conflictsLeftNote,
  syncAllLines,
  syncAllWrites,
  syncWrites,
  withRemovedHere,
  type HostWrite,
  type SyncRow,
} from "@/lib/commandSync";
import { commandKeys, commandsMutationKey, qk } from "@/lib/queryKeys";
import { CommandDialog, type CommandsWrite } from "./CommandDialog";
import { SyncAllSheet } from "./SyncAllSheet";
import { SyncChips } from "./SyncChips";
import { SyncCommandSheet } from "./SyncCommandSheet";

/**
 * The commands writes, one at a time in one scope. Each reads the stored commands from the cache
 * when it runs — after the previous write's answer is in it — so two quick edits both land.
 * Settings are re-read once the queue drains, and this node's list with them, so its chips follow.
 */
function useCommandsWrite(): CommandsWrite {
  const qc = useQueryClient();
  const write = useMutation({
    mutationKey: commandsMutationKey,
    scope: { id: "commands" },
    mutationFn: async (update: (s: CommandsSetting) => CommandsSetting) => {
      const current = qc.getQueryData<Settings>(qk.settings)?.commands;
      if (!current) throw new Error("Settings have not loaded yet.");
      const settings = await apiJson<Settings>("/api/settings", "PUT", { commands: update(current) });
      qc.setQueryData(qk.settings, settings);
      return settings;
    },
    // This write is still counted: 1 means it is the last one queued.
    onSettled: () => {
      if (qc.isMutating({ mutationKey: commandsMutationKey }) !== 1) return;
      void qc.invalidateQueries({ queryKey: qk.settings });
      void qc.invalidateQueries({ queryKey: commandKeys.list(null) });
    },
  });
  return write.mutateAsync;
}

function shippedName(id: string): string {
  return DEFAULT_COMMANDS.find((d) => d.id === id)?.name ?? id;
}

const ROW_CLASS =
  "flex w-full min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1 rounded-md py-2 text-left outline-none hover:bg-accent/50 focus-visible:ring-[3px] focus-visible:ring-ring/50";
// Below `sm` the chips take a line of their own under the name, indented past the icon.
const CHIPS_CLASS = "basis-full pl-6 sm:basis-auto sm:pl-0";

/**
 * Settings → Commands: the quick commands in force, grouped by project, with add, edit and restore.
 * With peers each row shows its state on every node, and the commands only peers hold follow.
 */
export function CommandsCard() {
  const settings = useSettings();
  const write = useCommandsWrite();
  // `undefined` = closed, `null` = adding, a command = editing it.
  const [editing, setEditing] = useState<Command | null | undefined>(undefined);
  const stored = settings.data?.commands;
  const withPeers = (usePeers().data?.peers.length ?? 0) > 0;
  const { hosts, rows: compared, loading } = useHostCommands();
  const rows = withRemovedHere(compared, stored?.removed ?? []);
  const sync = useSyncCommands();
  // The row whose Sync sheet is open, by id: the sheet always shows the row as last read.
  const [syncing, setSyncing] = useState<string | null>(null);
  const [confirmAll, setConfirmAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const showSync = withPeers && !loading;
  const now = new Date();

  const effective = stored ? effectiveCommands(stored) : [];
  const rowOf = (id: string): SyncRow | undefined => (showSync ? rows.find((r) => r.id === id) : undefined);
  const peerOnly = showSync && stored ? rows.filter((r) => !effective.some((c) => c.id === r.id)) : [];
  const syncRow = syncing === null ? undefined : rowOf(syncing);
  // Gone from every node (deleted everywhere, here or elsewhere): nothing left to sync.
  if (syncing !== null && showSync && !syncRow) setSyncing(null);

  function restore(id: string) {
    write((s) => restoreDefault(s, id)).then(
      () => toast.success(`Restored ${shippedName(id)}`),
      (e: unknown) => toast.error(e instanceof Error ? e.message : "Restoring the command failed."),
    );
  }

  /** Answers whether every write landed; a refusal has its own toast per host. */
  async function runSync(writes: HostWrite[]): Promise<boolean> {
    setBusy(true);
    try {
      return await sync(writes);
    } finally {
      setBusy(false);
    }
  }

  /** Asks first; with only conflicts there is nothing to add, so it just names them. */
  function syncAll() {
    if (syncAllLines(rows).length > 0) setConfirmAll(true);
    else {
      const note = conflictsLeftNote(rows);
      if (note) toast(note);
    }
  }

  function syncButton(row: SyncRow | undefined) {
    if (!row || row.inSync) return null;
    return (
      <Button
        variant="outline"
        size="sm"
        disabled={busy}
        onClick={() => (row.oneTap ? void runSync(syncWrites(row, hosts, row.command)) : setSyncing(row.id))}
      >
        <RefreshCw size={14} /> {row.oneTap ? addToLabel(row) : "Sync"}
      </Button>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Commands</CardTitle>
        <CardDescription>Saved prompts, run from a project's heading on Home. Each opens one session per project.</CardDescription>
        {stored && (
          <CardAction className="flex flex-wrap justify-end gap-2">
            {/* One-tap rows only, confirmed first; with conflicts alone it writes nothing and names them. */}
            {showSync && rows.some((r) => !r.inSync) && (
              <Button variant="outline" size="sm" disabled={busy} onClick={syncAll}>
                <RefreshCw size={14} /> Sync all
              </Button>
            )}
            <Button variant="outline" size="sm" onClick={() => setEditing(null)}>
              <Plus size={14} /> Add command
            </Button>
          </CardAction>
        )}
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {settings.isError ? (
          <p className="text-sm text-destructive">{settings.error.message}</p>
        ) : !stored ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : (
          <>
            {commandGroups(effective).map((group) => (
              <section key={group.project ?? ""} className="flex flex-col gap-1">
                <h3 className="text-xs font-medium text-muted-foreground">{group.project ?? "All projects"}</h3>
                <ul className="flex flex-col divide-y">
                  {group.commands.map((c) => {
                    const tag = commandTag(stored, c.id);
                    const note = excludedNote(c);
                    const row = rowOf(c.id);
                    return (
                      <li key={c.id} className="flex items-center gap-2">
                        <button type="button" onClick={() => setEditing(c)} className={ROW_CLASS}>
                          <CommandIconView icon={c.icon} size={16} />
                          <span className="flex min-w-24 flex-1 flex-col">
                            <span className="truncate text-sm font-medium">{c.name}</span>
                            {note && <span className="truncate text-xs text-muted-foreground">{note}</span>}
                          </span>
                          {tag && <Badge variant={tag === "Edited" ? "outline" : "secondary"}>{tag}</Badge>}
                          {row && <SyncChips cells={row.cells} now={now} className={CHIPS_CLASS} />}
                        </button>
                        {syncButton(row)}
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
            {effective.length === 0 && peerOnly.length === 0 && (
              <p className="text-sm text-muted-foreground">No commands. Add one, or restore a default.</p>
            )}
            {peerOnly.length > 0 && (
              <section className="flex flex-col gap-1">
                <h3 className="text-xs font-medium text-muted-foreground">Only on other nodes</h3>
                <ul className="flex flex-col divide-y">
                  {peerOnly.map((row) => (
                    // No Edit here: a command is edited on a node that holds it, so tapping opens its Sync.
                    <li key={row.id} className="flex items-center gap-2">
                      <button type="button" onClick={() => setSyncing(row.id)} className={ROW_CLASS}>
                        <CommandIconView icon={row.command.icon} size={16} />
                        <span className="flex min-w-24 flex-1 flex-col">
                          <span className="truncate text-sm font-medium">{row.command.name}</span>
                          <span className="truncate text-xs text-muted-foreground">{row.command.project ?? "All projects"}</span>
                        </span>
                        <SyncChips cells={row.cells} now={now} className={CHIPS_CLASS} />
                      </button>
                      {syncButton(row)}
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {stored.removed.length > 0 && (
              <p className="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
                Removed defaults:
                {stored.removed.map((id) => {
                  const blocked = restoreBlocked(stored, id);
                  return (
                    // A disabled button gets no pointer events, so the reason sits on its wrapper.
                    <span
                      key={id}
                      className="inline-flex items-center gap-1"
                      title={blocked ? `A command of yours is named ${shippedName(id)}: rename it to restore this one.` : undefined}
                    >
                      {shippedName(id)} —
                      <Button
                        variant="link"
                        size="sm"
                        className="h-auto p-0"
                        disabled={blocked}
                        onClick={() => restore(id)}
                      >
                        Restore
                      </Button>
                    </span>
                  );
                })}
              </p>
            )}
          </>
        )}
      </CardContent>
      {editing !== undefined && settings.data && (
        <CommandDialog command={editing} settings={settings.data} write={write} onClose={() => setEditing(undefined)} />
      )}
      {syncRow && <SyncCommandSheet row={syncRow} hosts={hosts} sync={sync} onClose={() => setSyncing(null)} />}
      {confirmAll && (
        <SyncAllSheet
          lines={syncAllLines(rows)}
          note={conflictsLeftNote(rows)}
          busy={busy}
          onCancel={() => setConfirmAll(false)}
          onConfirm={() => void runSync(syncAllWrites(rows, hosts)).then((ok) => ok && setConfirmAll(false))}
        />
      )}
    </Card>
  );
}
