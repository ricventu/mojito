import { useState } from "react";
import { syncedFieldsEqual, type Command } from "@mojito/shared";
import { SHEET_CONTENT_CLASS } from "@/components/sheets/styles";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { CommandIconView } from "@/lib/commandIcons";
import { editedLabel, syncWrites, type HostCommands, type HostWrite, type SyncRow } from "@/lib/commandSync";

interface Props {
  /** The row as last read: after a refused write and the refetch, the versions shown are the new ones. */
  row: SyncRow;
  hosts: HostCommands[];
  sync: (writes: HostWrite[]) => Promise<boolean>;
  onClose: () => void;
}

const OPTION_CLASS =
  "flex w-full flex-col gap-1 rounded-md border p-3 text-left outline-none hover:bg-accent/50 focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-pressed:border-primary aria-pressed:bg-accent";

/** Pick the version every online node should hold, or none of them: mounted per opening. */
export function SyncCommandSheet({ row, hosts, sync, onClose }: Props) {
  // `undefined` = nothing picked yet, `null` = Not there.
  const [picked, setPicked] = useState<Command | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const now = new Date();
  // Deleting everywhere is offered only when some node already lacks it: versions that merely differ
  // are resolved by picking one, never by wiping the command from every node.
  const offerNone = row.cells.some((c) => c.state === "missing");
  // A pick the refetched row no longer offers is dropped: the human chooses again among what is there.
  const stillOffered =
    picked === null ? offerNone : picked === undefined || row.versions.some((v) => syncedFieldsEqual(v.command, picked));
  const choice = stillOffered ? picked : undefined;

  async function run() {
    if (choice === undefined) return;
    setBusy(true);
    try {
      if (await sync(syncWrites(row, hosts, choice))) onClose();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent side="bottom" className={SHEET_CONTENT_CLASS}>
        <SheetHeader className="pr-12">
          <SheetTitle className="flex items-center gap-2">
            <CommandIconView icon={row.command.icon} size={16} /> Sync {row.command.name}
          </SheetTitle>
          <SheetDescription>Every online node gets the version you pick.</SheetDescription>
        </SheetHeader>
        <div className="flex flex-col gap-2 px-4 pb-4">
          {row.versions.map((v) => (
            <button
              key={v.hosts.join(",")}
              type="button"
              aria-pressed={choice !== undefined && choice !== null && syncedFieldsEqual(choice, v.command)}
              onClick={() => setPicked(v.command)}
              className={OPTION_CLASS}
            >
              <span className="flex flex-wrap items-baseline justify-between gap-x-2">
                <span className="text-sm font-medium">{v.hosts.join(", ")}</span>
                <span className="text-xs text-muted-foreground">{editedLabel(v.command, now)}</span>
              </span>
              <span className="text-sm">
                {v.command.name} <span className="text-muted-foreground">· {v.command.model} · {v.command.effort}</span>
              </span>
              <span className="line-clamp-3 text-xs whitespace-pre-wrap text-muted-foreground">{v.command.prompt}</span>
            </button>
          ))}
          {offerNone && (
            <button type="button" aria-pressed={choice === null} onClick={() => setPicked(null)} className={OPTION_CLASS}>
              <span className="text-sm font-medium">Not there (delete everywhere)</span>
            </button>
          )}
          <SheetFooter className="flex-row justify-end gap-2 p-0 pt-2">
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="button" disabled={choice === undefined || busy} onClick={() => void run()}>
              {busy ? "Syncing…" : "Sync"}
            </Button>
          </SheetFooter>
        </div>
      </SheetContent>
    </Sheet>
  );
}
