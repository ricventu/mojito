import { ChevronDown, FolderGit2 } from "lucide-react";
import type { GraphBranch } from "@mojito/shared";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

/** The checkout item's value: no branch name can be empty. */
const CHECKOUT = "";
/** A value no item has (no branch name holds a NUL), for a menu with nothing checked. */
const NONE = "\0";

/**
 * The strip's branch name as a menu of every branch: the checkout first (it clears the pick), then
 * the local branches, then those on `origin`. `current` null checks the checkout, undefined nothing;
 * `onPick(null)` picks the checkout.
 */
export function BranchMenu({
  label,
  branches,
  current,
  onPick,
  className,
}: {
  label: string;
  branches: GraphBranch[];
  current: string | null | undefined;
  onPick: (branch: string | null) => void;
  className?: string;
}) {
  const checkedOut = branches.find((b) => b.checkedOut);
  const local = branches.filter((b) => b.kind === "local");
  const remote = branches.filter((b) => b.kind === "remote");
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="xs" className={cn("max-w-full min-w-0 font-mono font-normal", className)}>
          <span className="truncate">{label}</span>
          <ChevronDown size={12} className="shrink-0" aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        className="max-h-[min(24rem,var(--radix-dropdown-menu-content-available-height))] max-w-[min(32rem,calc(100vw-1rem))] overflow-y-auto"
      >
        <DropdownMenuRadioGroup value={current === undefined ? NONE : (current ?? CHECKOUT)} onValueChange={(v) => onPick(v === CHECKOUT ? null : v)}>
          <DropdownMenuRadioItem value={CHECKOUT}>
            <span className="truncate">
              {checkedOut ? (
                <>
                  Checked out: <span className="font-mono">{checkedOut.name}</span>
                </>
              ) : (
                "Checked out"
              )}
            </span>
          </DropdownMenuRadioItem>
          <Group title="Local" branches={local} />
          <Group title="On origin" branches={remote} />
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Group({ title, branches }: { title: string; branches: GraphBranch[] }) {
  if (branches.length === 0) return null;
  return (
    <>
      <DropdownMenuSeparator />
      <DropdownMenuLabel className="text-xs font-medium text-muted-foreground">{title}</DropdownMenuLabel>
      {branches.map((b) => (
        <DropdownMenuRadioItem key={`${b.kind}:${b.name}`} value={b.name} className="font-mono text-xs">
          {b.worktree && <FolderGit2 size={12} className="shrink-0" aria-label="checked out in a worktree" />}
          <span className="truncate">{b.name}</span>
        </DropdownMenuRadioItem>
      ))}
    </>
  );
}
