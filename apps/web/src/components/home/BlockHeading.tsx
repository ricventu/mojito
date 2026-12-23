import type { ReactNode } from "react";
import { ChevronRight, SquareTerminal } from "lucide-react";
import type { Command } from "@mojito/shared";
import { useNewSession } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import type { HomeBlock } from "@/lib/homeBlocks";
import { cn } from "@/lib/utils";
import { HeadingActions } from "./ProjectActions";

interface Props {
  block: HomeBlock;
  /** The only project on the page, by the human's pick. */
  alone: boolean;
  /** Whether there is anything under it to fold. */
  foldable: boolean;
  folded: boolean;
  onToggleFold: () => void;
  onPick: () => void;
  onRun: (project: string, command: Command) => void;
  /** A one-line project's ended sessions and backlog, opened from here. */
  children?: ReactNode;
}

/**
 * A project's name over all that is its own, under the top bar for as long as any of it is on
 * screen: one always knows whose tickets these are. Folded, it still says how much is inside and
 * whether a session there waits for the human. What can be done to the project is at its right edge.
 */
export function BlockHeading({ block, alone, foldable, folded, onToggleFold, onPick, onRun, children }: Props) {
  const newSession = useNewSession();
  const { project, mapped, count, live } = block;
  const name = project ?? "General";
  return (
    <div className="@container/heading sticky top-[var(--top-bar)] z-[2] border-t bg-background">
      <div className="flex items-start justify-between gap-2 py-2">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4">
          <div className="flex min-w-0 items-start">
            {foldable ? (
              <Button
                variant="ghost"
                size="icon-sm"
                className="-ml-2 shrink-0 text-muted-foreground"
                aria-expanded={!folded}
                aria-label={`${folded ? "Unfold" : "Fold"} ${name}`}
                onClick={onToggleFold}
              >
                <ChevronRight size={16} className={cn("transition-transform motion-reduce:transition-none", !folded && "rotate-90")} />
              </Button>
            ) : (
              // The names stay in one line down the page, with or without something to fold.
              <span aria-hidden className="-ml-2 size-8 shrink-0 pointer-coarse:size-10" />
            )}
            <div className="flex min-h-8 min-w-0 items-center gap-2 pointer-coarse:min-h-10">
              <h3 className="min-w-0 text-base font-semibold break-words">
                {project === null ? (
                  name
                ) : (
                  <button
                    type="button"
                    aria-pressed={alone}
                    title={alone ? "Show every project" : `Show only ${name}`}
                    onClick={onPick}
                    className="max-w-full rounded-sm text-left break-words underline-offset-4 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50 pointer-coarse:min-h-10"
                  >
                    {name}
                  </button>
                )}
              </h3>
              {count > 0 && <span className="shrink-0 text-sm text-muted-foreground tabular-nums">{count}</span>}
            </div>
          </div>
          {folded && live.length > 0 && (
            <span className="flex min-h-8 items-center gap-2 text-sm text-muted-foreground">
              {live.some((s) => s.state === "needs-input") && (
                <span role="img" aria-label="Needs you" title="Needs you" className="size-2 shrink-0 rounded-full bg-attention" />
              )}
              {live.length} active {live.length === 1 ? "session" : "sessions"}
            </span>
          )}
          {children}
        </div>
        {mapped && project !== null && (
          <div className="-mr-2 flex shrink-0">
            <HeadingActions project={project} onRun={onRun} />
          </div>
        )}
        {project === null && (
          <Button
            variant="ghost"
            size="icon-sm"
            className="-mr-2 shrink-0 text-muted-foreground"
            aria-label="New session"
            onClick={() => newSession(null)}
          >
            <SquareTerminal />
          </Button>
        )}
      </div>
    </div>
  );
}
