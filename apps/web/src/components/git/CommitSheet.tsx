import { useRef } from "react";
import { Copy, X } from "lucide-react";
import { useLocation, useNavigate } from "react-router";
import { toast } from "sonner";
import type { CommitDetails, CommitFile, GraphRef } from "@mojito/shared";
import { Button } from "@/components/ui/button";
import { CENTRED_ON_WIDE_CLASS, COMMIT_PANEL_ON_WIDE_CLASS } from "@/components/sheets/styles";
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { historyIndex, useCommit, useDiff } from "@/hooks/useGitGraph";
import { gitHref } from "@/lib/git/url";
import { closeMove } from "@/lib/git/sheetNav";
import { browserClipboard, copyText } from "@/lib/terminal/copySelection";
import { cn } from "@/lib/utils";
import { ChangesView } from "./ChangesView";
import { LoadError, Spinner } from "./DiffView";
import { RefChip } from "./RefChip";

interface Props {
  /** A peer's name; null is this instance. */
  host: string | null;
  project: string;
  ticket: string | null;
  hash: string;
  file: string | null;
  from: string | null;
  /** The commit's refs from the loaded graph; none when it is not loaded. */
  refs: GraphRef[];
  /**
   * From `xl`: a non-modal panel beside the graph (the page pads its right for it), where a tap on
   * another commit row switches the commit and anything else outside closes it.
   */
  beside: boolean;
}

/**
 * The open commit (`?commit=`): its details, then every file's diff in the same scroll; `&file=` is
 * the file last picked from the index (a replace, so the sheet stays one history entry). The url is
 * the state: closing it (✕, overlay, Escape) navigates to the graph, and the graph unmounts it.
 */
export function CommitSheet({ host, project, ticket, hash, file, from, refs, beside }: Props) {
  const navigate = useNavigate();
  const location = useLocation();
  const commit = useCommit(host, project, hash);
  const full = commit.data?.hash ?? (hash.length === 40 ? hash : null);

  // A second tap before the first navigation lands must not step back once more (out of the app).
  const closedAt = useRef<string | null>(null);
  const close = () => {
    if (closedAt.current === location.key) return;
    closedAt.current = location.key;
    const move = closeMove(historyIndex());
    if (move.kind === "back") void navigate(-move.steps);
    else void navigate(gitHref(project, { host, ticket }), { replace: true });
  };

  // A hook in all but place: `ChangesView` calls it once per section, on every render.
  const useFileDiff = (f: CommitFile, enabled: boolean) => useDiff(host, project, hash, f.path, f.from ?? null, enabled);
  const pick = (f: CommitFile) =>
    void navigate(gitHref(project, { host, ticket, commit: hash, file: f.path, from: f.from ?? null }), { replace: true });

  const copy = async () => {
    if (!full) return;
    if (await copyText(full, browserClipboard())) toast.success("Hash copied");
    else toast.error("Could not copy the hash");
  };

  return (
    <Sheet open modal={!beside} onOpenChange={(open) => !open && close()}>
      <SheetContent
        side="bottom"
        showCloseButton={false}
        className={cn(
          "h-[90dvh] gap-0 rounded-t-xl pr-[var(--sar)] pl-[var(--sal)] sm:h-[85dvh] sm:max-w-5xl",
          CENTRED_ON_WIDE_CLASS,
          COMMIT_PANEL_ON_WIDE_CLASS,
          "outline-none",
        )}
        // Focus the sheet itself: a ring on Copy, its first control, read as something pressed.
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          (e.currentTarget as HTMLElement | null)?.focus();
        }}
        onInteractOutside={(e) => {
          const target = e.target instanceof Element ? e.target : null;
          if (beside && target?.closest("[data-commit-row]")) e.preventDefault();
        }}
      >
        <SheetHeader className="shrink-0 flex-row items-center gap-1 border-b py-2 pr-2 pl-4">
          <SheetTitle className="font-mono text-sm">
            <span className="sr-only">Commit </span>
            {hash.slice(0, 7)}
          </SheetTitle>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Copy the full hash"
            disabled={!full}
            onClick={() => void copy()}
          >
            <Copy size={14} />
          </Button>
          <div className="flex-1" />
          <SheetClose asChild>
            <Button variant="ghost" size="icon-sm" aria-label="Close">
              <X size={16} />
            </Button>
          </SheetClose>
          <SheetDescription className="sr-only">
            The commit's message and every file's diff.
          </SheetDescription>
        </SheetHeader>
        {commit.data ? (
          <ChangesView
            // Another commit (a row tapped beside the graph) starts afresh: its own folds and scroll.
            key={hash}
            header={<Details details={commit.data} refs={refs} />}
            files={commit.data.files}
            moreFiles={commit.data.moreFiles}
            useFileDiff={useFileDiff}
            currentFile={file}
            currentFrom={from}
            onPick={pick}
          />
        ) : (
          <div className="min-h-0 flex-1 overflow-y-auto px-4 pt-3 pb-[max(1rem,var(--sab))]">
            {commit.isPending ? <Spinner /> : <LoadError error={commit.error} />}
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}

/** Who, when, the refs and the message, above the files. */
function Details({ details: d, refs }: { details: CommitDetails; refs: GraphRef[] }) {
  const message = d.message.trimEnd();
  const cut = message.indexOf("\n");
  const subject = cut < 0 ? message : message.slice(0, cut);
  const body = cut < 0 ? "" : message.slice(cut + 1).replace(/^\n+/, "");

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <p className="text-xs text-muted-foreground wrap-anywhere">
          {d.author} · {new Date(d.date).toLocaleString()}
        </p>
        {refs.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {refs.map((r) => (
              <RefChip key={`${r.kind}:${r.name}`} gitRef={r} highlighted={false} className="max-w-full" />
            ))}
          </div>
        )}
      </div>
      <div className="flex flex-col gap-2">
        <h2 className="text-sm font-medium wrap-anywhere">{subject}</h2>
        {body && <p className="text-sm wrap-anywhere whitespace-pre-wrap text-muted-foreground">{body}</p>}
      </div>
    </div>
  );
}
