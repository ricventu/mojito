import { useState } from "react";
import { Loader2, Trash2 } from "lucide-react";
import { SHEET_CONTENT_CLASS } from "@/components/sheets/styles";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";

interface Props {
  label: string;
  /** "5 containers", or the container's image. */
  detail: string;
  /** What "Also delete volumes" would take; `kept` = another container mounts it. */
  volumes: { name: string; kept: boolean }[];
  pending: boolean;
  onCancel: () => void;
  onConfirm: (volumes: boolean) => void;
}

/**
 * Asks before a Delete, the first destructive control Mojito offers. Volumes (a Supabase stack's
 * database lives in one) go only when ticked, and the box starts unticked.
 */
export function DeleteDockerDialog({ label, detail, volumes, pending, onCancel, onConfirm }: Props) {
  const [withVolumes, setWithVolumes] = useState(false);
  return (
    <Sheet open onOpenChange={(open) => !open && !pending && onCancel()}>
      <SheetContent side="bottom" className={SHEET_CONTENT_CLASS}>
        <SheetHeader className="pr-12">
          <SheetTitle className="wrap-anywhere">Delete {label}?</SheetTitle>
          <SheetDescription>{detail}</SheetDescription>
        </SheetHeader>
        {volumes.length > 0 && (
          <div className="flex items-start gap-3 px-4">
            <Checkbox
              id="docker-delete-volumes"
              className="mt-0.5"
              checked={withVolumes}
              onCheckedChange={(v) => setWithVolumes(v === true)}
              disabled={pending}
            />
            <div className="flex min-w-0 flex-col gap-1.5">
              <Label htmlFor="docker-delete-volumes">Also delete volumes</Label>
              <ul className="flex flex-col gap-0.5 text-xs text-muted-foreground">
                {volumes.map((v) => (
                  <li key={v.name} className="wrap-anywhere">
                    <span className="font-mono">{v.name}</span>
                    {v.kept && <span> · in use, kept</span>}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
        <SheetFooter className="flex-row justify-end">
          <Button variant="outline" onClick={onCancel} disabled={pending}>
            Cancel
          </Button>
          <Button variant="destructive" onClick={() => onConfirm(withVolumes)} disabled={pending}>
            {pending ? <Loader2 size={16} className="animate-spin" /> : <Trash2 size={16} />} Delete
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
