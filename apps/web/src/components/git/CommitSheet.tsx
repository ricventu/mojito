import { useCallback, useEffect, useRef, type ReactNode } from "react";
import { Copy, X } from "lucide-react";
import { useLocation, useNavigate } from "react-router";
import { toast } from "sonner";
import type { BranchChanges, CommitDetails, CommitFile, GraphHighlight, GraphRef } from "@mojito/shared";
import { Button } from "@/components/ui/button";
import { CENTRED_ON_WIDE_CLASS, COMMIT_PANEL_ON_WIDE_CLASS } from "@/components/sheets/styles";
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { historyIndex, useBranchChanges, useBranchDiff, useCommit, useDiff } from "@/hooks/useGitGraph";
import { changesError, changesRange, noChangesText, noRangeText } from "@/lib/git/changes";
import { gitHref } from "@/lib/git/url";
import { closeMove } from "@/lib/git/sheetNav";
import { browserClipboard, copyText } from "@/lib/terminal/copySelection";
import { cn } from "@/lib/utils";
import { ChangesView } from "./ChangesView";
import { LoadError, Spinner } from "./DiffView";
import { RefChip } from "./RefChip";

/** What the sheet shows: one commit (`?commit=`), or the highlighted branch's changes (`?changes=1`). */
export type SheetBody =
  | {
      kind: "commit";
      hash: string;
      /** The commit's refs from the loaded graph; none when it is not loaded. */
      refs: GraphRef[];
    }
  | {
      kind: "branch";
      /** The highlight of the graph's first page; null for none. */
      highlight: GraphHighlight | null;
      /** The graph's first page is still loading: the highlight is not known yet. */
      loading: boolean;
      /** Why the graph could not load (it then has no highlight), or null. */
      error: unknown;
    };

interface Props {
  /** A peer's name; null is this instance. */
  host: string | null;
  project: string;
  ticket: string | null;
  /** A branch picked by name (`?branch=`); never together with a ticket. */
  branch: string | null;
  file: string | null;
  from: string | null;
  body: SheetBody;
  /**
   * From `xl`: a non-modal panel beside the graph (the page pads its right for it), where a tap on
   * another commit row switches the commit and anything else outside closes it.
   */
  beside: boolean;
}

/**
 * The open commit (`?commit=`) or branch (`?changes=1`): a summary, then every file's diff in the
 * same scroll; `&file=` is the file last picked from the index (a replace, so the sheet stays one
 * history entry). The url is the state: closing it (✕, overlay, Escape) goes back one entry — the
 * graph, or the board when the ticket sheet opened it — and a cold link replaces it with the graph,
 * which unmounts it. One container for both bodies, so a merged branch turning into its merge
 * commit stays the same open sheet.
 */
export function CommitSheet({ host, project, ticket, branch, file, from, body, beside }: Props) {
  const navigate = useNavigate();
  const location = useLocation();

  // A second tap before the first navigation lands must not step back once more (out of the app).
  const closedAt = useRef<string | null>(null);
  const close = () => {
    if (closedAt.current === location.key) return;
    closedAt.current = location.key;
    const move = closeMove(historyIndex());
    if (move.kind === "back") void navigate(-move.steps);
    else void navigate(gitHref(project, { host, ticket, branch }), { replace: true });
  };

  const where = { host, project, ticket, branch, file, from };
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
        {body.kind === "commit" ? (
          <CommitBody {...where} hash={body.hash} refs={body.refs} />
        ) : (
          <BranchBody {...where} highlight={body.highlight} loading={body.loading} graphError={body.error} />
        )}
      </SheetContent>
    </Sheet>
  );
}

interface BodyProps {
  host: string | null;
  project: string;
  ticket: string | null;
  /** A branch picked by name (`?branch=`); never together with a ticket. */
  branch: string | null;
  file: string | null;
  from: string | null;
}

/** The sheet's top bar: the title and its actions, then ✕. */
function Bar({ children, description }: { children: ReactNode; description: string }) {
  return (
    <SheetHeader className="shrink-0 flex-row items-center gap-1 border-b py-2 pr-2 pl-4">
      {children}
      <div className="flex-1" />
      <SheetClose asChild>
        <Button variant="ghost" size="icon-sm" aria-label="Close">
          <X size={16} />
        </Button>
      </SheetClose>
      <SheetDescription className="sr-only">{description}</SheetDescription>
    </SheetHeader>
  );
}

/** What fills the sheet while there are no files to show: a spinner, an error, a sentence. */
function Filler({ children }: { children: ReactNode }) {
  return <div className="min-h-0 flex-1 overflow-y-auto px-4 pt-3 pb-[max(1rem,var(--sab))]">{children}</div>;
}

function Message({ children }: { children: string }) {
  return <p className="text-sm wrap-anywhere whitespace-pre-wrap text-muted-foreground">{children}</p>;
}

function CommitBody({ host, project, ticket, branch, file, from, hash, refs }: BodyProps & { hash: string; refs: GraphRef[] }) {
  const navigate = useNavigate();
  const commit = useCommit(host, project, hash);
  const full = commit.data?.hash ?? (hash.length === 40 ? hash : null);

  // A hook in all but place: `ChangesView` calls it once per section, on every render. Stable, so a
  // pick (a url change, a render here) leaves the memoised sections alone.
  const useFileDiff = useCallback(
    (f: CommitFile, enabled: boolean) => useDiff(host, project, hash, f.path, f.from ?? null, enabled),
    [host, project, hash],
  );
  const pick = (f: CommitFile) =>
    void navigate(gitHref(project, { host, ticket, branch, commit: hash, file: f.path, from: f.from ?? null }), { replace: true });

  const copy = async () => {
    if (!full) return;
    if (await copyText(full, browserClipboard())) toast.success("Hash copied");
    else toast.error("Could not copy the hash");
  };

  return (
    <>
      <Bar description="The commit's message and every file's diff.">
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
      </Bar>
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
        <Filler>{commit.isPending ? <Spinner /> : <LoadError error={commit.error} />}</Filler>
      )}
    </>
  );
}

/**
 * The highlighted branch's own changes against its base. A merged branch is its merge commit's
 * view: the url's `changes=1` is replaced with `commit=<merge>`, so closing lands where it would have.
 */
function BranchBody({
  host,
  project,
  ticket,
  branch,
  file,
  from,
  highlight,
  loading,
  graphError,
}: BodyProps & { highlight: GraphHighlight | null; loading: boolean; graphError: unknown }) {
  const navigate = useNavigate();
  const range = loading ? null : changesRange(highlight);
  const base = range?.base ?? null;
  const head = range?.head ?? null;
  const changes = useBranchChanges(host, project, base, head);
  const merge = changes.data?.kind === "merged" ? changes.data.commit : null;

  const redirected = useRef(false);
  useEffect(() => {
    if (!merge || redirected.current) return;
    redirected.current = true;
    void navigate(gitHref(project, { host, ticket, branch, commit: merge }), { replace: true });
  }, [merge, navigate, project, host, ticket, branch]);

  // As the commit body's: stable, so the memoised sections hold across a pick.
  const useFileDiff = useCallback(
    (f: CommitFile, enabled: boolean) => useBranchDiff(host, project, base, head, f.path, f.from ?? null, enabled),
    [host, project, base, head],
  );
  const pick = (f: CommitFile) =>
    void navigate(gitHref(project, { host, ticket, branch, changes: true, file: f.path, from: f.from ?? null }), {
      replace: true,
    });

  // The branch is named in the summary under it, and in the strip behind.
  const title = <SheetTitle className="text-sm">Changes</SheetTitle>;
  const description = "The branch's own changes against its base, every file's diff.";

  if (!loading && highlight && changes.data?.kind === "open") {
    return (
      <>
        <Bar description={description}>{title}</Bar>
        <ChangesView
          // Another range (a Reload moved a tip) starts afresh: its own folds and scroll.
          key={`${base}..${head}`}
          header={<BranchSummary changes={changes.data} branch={highlight.branch} base={highlight.base} />}
          files={changes.data.files}
          moreFiles={changes.data.moreFiles}
          useFileDiff={useFileDiff}
          currentFile={file}
          currentFrom={from}
          onPick={pick}
        />
      </>
    );
  }

  let content: ReactNode;
  if (loading) content = <Spinner />;
  // A failed graph has no highlight: say why, not "No branch" (below xl the sheet hides the page).
  else if (graphError) content = <Message>{changesError(graphError, host)}</Message>;
  else if (!highlight || !range) content = <Message>{noRangeText(highlight) ?? "No branch to compare"}</Message>;
  else if (changes.isPending || merge) content = <Spinner />;
  else if (changes.data?.kind === "none") content = <Message>{noChangesText(changes.data.reason, highlight.base)}</Message>;
  else content = <Message>{changesError(changes.error, host)}</Message>;

  return (
    <>
      <Bar description={description}>{title}</Bar>
      <Filler>{content}</Filler>
    </>
  );
}

const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`;

/** The branch, how much it holds, and what it is measured against, above the files. */
function BranchSummary({
  changes,
  branch,
  base,
}: {
  changes: Extract<BranchChanges, { kind: "open" }>;
  branch: string;
  base: string;
}) {
  return (
    <div className="flex flex-col gap-1">
      <h2 className="font-mono text-sm font-medium wrap-anywhere">{branch}</h2>
      <p className="text-xs text-muted-foreground">
        {count(changes.commits, "commit")} · {count(changes.files.length + changes.moreFiles, "file")}
      </p>
      <p className="text-xs wrap-anywhere text-muted-foreground">
        against {base} from <span className="font-mono">{changes.mergeBase.slice(0, 7)}</span>
      </p>
    </div>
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
