import { SHEET_CONTENT_CLASS } from "@/components/sheets/styles";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";

interface Props {
  /** `syncAllLines`: one "Add <command> to <nodes>" per command, from the rows as last read. */
  lines: string[];
  /** `conflictsLeftNote`: what Sync all leaves to sync one by one, or null. */
  note: string | null;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

/** Sync all asks first, naming what it adds and where: in one tap it writes to every node. */
export function SyncAllSheet({ lines, note, busy, onCancel, onConfirm }: Props) {
  return (
    <Sheet open onOpenChange={(open) => !open && !busy && onCancel()}>
      <SheetContent side="bottom" className={SHEET_CONTENT_CLASS}>
        <SheetHeader className="pr-12">
          <SheetTitle>Sync all?</SheetTitle>
          <SheetDescription>Each command goes where it is missing, as it is.</SheetDescription>
        </SheetHeader>
        <div className="flex flex-col gap-2 px-4 text-sm">
          <ul className="flex flex-col gap-1">
            {lines.map((line) => (
              <li key={line} className="wrap-anywhere">
                {line}
              </li>
            ))}
          </ul>
          {note && <p className="text-xs text-muted-foreground">{note}</p>}
        </div>
        <SheetFooter className="flex-row justify-end">
          <Button variant="ghost" onClick={onCancel} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={onConfirm} disabled={busy || lines.length === 0}>
            {busy ? "Syncing…" : "Sync"}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
