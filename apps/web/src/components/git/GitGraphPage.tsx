import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, FileDiff, Loader2, RotateCw, TriangleAlert } from "lucide-react";
import { Link, Navigate, useNavigate, useParams, useSearchParams } from "react-router";
import type { GraphCommit } from "@mojito/shared";
import { PagesMenu } from "@/components/PagesMenu";
import { TopBar } from "@/components/TopBar";
import { Button } from "@/components/ui/button";
import { WaitingPill } from "@/components/WaitingPill";
import { fetchRemote, useBackOr, useGitGraph } from "@/hooks/useGitGraph";
import { useHost } from "@/hooks/useHost";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { ApiError } from "@/lib/api";
import { boardHref } from "@/lib/boardReturn";
import { hostOf } from "@/lib/host";
import { changesRange } from "@/lib/git/changes";
import { fetchFailure } from "@/lib/git/fetch";
import { highlightedCommits, highlightSummary, menuCurrent, pickChanges } from "@/lib/git/highlight";
import { layoutGraph, type GraphRow } from "@/lib/git/layout";
import { pageCommits, refsOf } from "@/lib/git/pages";
import { relativeTime } from "@/lib/git/time";
import { gitHref, parseGitSearch } from "@/lib/git/url";
import { gitKeys } from "@/lib/queryKeys";
import { cn } from "@/lib/utils";
import { BranchMenu } from "./BranchMenu";
import { CommitSheet } from "./CommitSheet";
import { GraphLanes } from "./GraphLanes";
import { RefChip } from "./RefChip";

/** A ticket's tip is scrolled into view on first load only when it is past this many rows. */
const SCROLL_PAST = 10;

/** `/git/:project`: a project's commits, branches and tags, read-only. State lives in the url (`lib/git/url.ts`). */
export function GitGraphPage() {
  const { project } = useParams();
  if (!project) return <Navigate to="/" replace />;
  return <HostGate project={project} />;
}

/**
 * `?host=` names a peer only once `/api/peers` has answered: until then nothing is fetched (a
 * guess would hit this instance's own API), and an unknown name is not found, never this instance.
 */
function HostGate({ project }: { project: string }) {
  const host = useHost();
  const back = useBackOr();
  if (host.kind === "loading" || host.kind === "unknown") {
    return (
      <div className="ml-[var(--dock-width)] flex min-h-dvh flex-col">
        <TopBar phone={false}>
          <div className="mx-auto flex w-full max-w-5xl items-center gap-2 px-3 pb-2 max-sm:pt-2">
            <h1 className="min-w-0 flex-1 truncate text-base font-semibold">
              {project}
              <span className="font-normal text-muted-foreground"> · git</span>
            </h1>
            <PagesMenu actions className="sm:hidden" />
          </div>
        </TopBar>
        <main className="mx-auto flex w-full max-w-5xl min-w-0 flex-1 flex-col pr-[var(--sar)] pb-[var(--sab)] pl-[var(--sal)]">
          <Centered>
            {host.kind === "loading" ? (
              <Loader2 size={20} className="animate-spin text-muted-foreground" aria-label="Loading" />
            ) : (
              <>
                <p className="text-sm">Unknown host {host.name}</p>
                <Button variant="secondary" size="sm" onClick={() => back(boardHref())}>
                  <ArrowLeft size={16} /> Back
                </Button>
              </>
            )}
          </Centered>
        </main>
      </div>
    );
  }
  return <GraphView host={hostOf(host)} project={project} />;
}

function GraphView({ host, project }: { host: string | null; project: string }) {
  const [params] = useSearchParams();
  const view = parseGitSearch(params);
  const { ticket, branch } = view;
  const back = useBackOr();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const graph = useGitGraph(host, project, ticket, branch);
  const narrow = useMediaQuery("(max-width: 479px)");
  // From `xl` the open commit (or branch) is a panel beside the graph, which keeps the rest of the width.
  const split = useMediaQuery("(min-width: 1280px)");
  const sheetOpen = view.commit !== null || view.changes;
  const beside = split && sheetOpen;
  const rowHeight = narrow ? 44 : 32;
  const maxLanes = narrow ? 5 : 12;

  const pages = graph.data?.pages;
  const first = pages?.[0];
  const commits = useMemo(() => (pages ? pageCommits(pages) : []), [pages]);
  const layout = useMemo(() => layoutGraph(commits, { maxLanes }), [commits, maxLanes]);
  const cols = Math.max(1, Math.min(layout.laneCount, maxLanes));
  // A pick the answer does not carry (an older peer ignores `branch=` and answers its checkout) is no
  // highlight at all: neither its chain nor its Changes may pass for the branch asked for.
  const answered = first?.highlight ?? null;
  const highlight = branch !== null && answered?.branch !== branch ? null : answered;
  const branches = first?.branches ?? [];
  const chain = useMemo(() => highlightedCommits(commits, highlight), [commits, highlight]);
  const summary = first ? highlightSummary(highlight, { ticket, branch }) : null;
  const range = changesRange(highlight);
  const openRefs = useMemo(() => (view.commit ? refsOf(commits, view.commit) : []), [commits, view.commit]);

  // On first load, bring a ticket's or a picked branch's tip into view when it is not among the first
  // rows. The plain project view opens at the top: the checkout's branch can sit far below the newest commits.
  const scrolledFor = useRef<string | null>(null);
  const queryId = `${host ?? ""}\0${project}\0${ticket ?? ""}\0${branch ?? ""}`;
  useEffect(() => {
    if (!first || scrolledFor.current === queryId) return;
    scrolledFor.current = queryId;
    const tip = first.highlight?.tip;
    if ((!ticket && !branch) || !tip) return;
    if (commits.findIndex((c) => c.hash === tip) > SCROLL_PAST) {
      document.getElementById(`git-${tip}`)?.scrollIntoView({ block: "center" });
    }
  }, [first, commits, queryId, ticket, branch]);

  // Reload fetches first, so the remote branches are where the remote has them; a failed fetch
  // (offline, a credential) still reloads, from what the last fetch saw, and says why.
  const [fetching, setFetching] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const reload = async () => {
    if (fetching) return;
    setFetching(true);
    try {
      await fetchRemote(host, project);
      setFetchError(null);
    } catch (e) {
      setFetchError(fetchFailure(e, host));
    } finally {
      setFetching(false);
    }
    scrolledFor.current = null;
    window.scrollTo({ top: 0 });
    void qc.resetQueries({ queryKey: gitKeys.graph(host, project, ticket, branch) });
  };

  // A pick is a new entry (Back returns to the previous one) and a fresh view: whatever was open
  // showed the previous branch. Null is the checkout.
  const current = menuCurrent({ ticket, branch }, highlight);
  const pickBranch = (name: string | null) => {
    if (!pickChanges(current, name)) return;
    window.scrollTo({ top: 0 });
    void navigate(gitHref(project, { host, branch: name }));
  };

  return (
    // It starts after a docked session sidebar (AppShell), which pays the left inset there.
    <div className={cn("ml-[var(--dock-width)] flex min-h-dvh flex-col", beside && "pr-(--commit-panel)")}>
      {/* Sticky, so Back and Reload stay in reach down a long log: the bar above pays the top inset. */}
      <TopBar project={project} host={host} phone={false}>
        <div className="mx-auto flex w-full max-w-5xl items-center gap-2 px-3 pb-2 max-sm:pt-2">
          <Button variant="ghost" size="sm" className="shrink-0" onClick={() => back(boardHref())}>
            <ArrowLeft size={16} /> <span className="max-[480px]:sr-only">Back</span>
          </Button>
          <h1 className="min-w-0 flex-1 truncate text-base font-semibold">
            {project}
            <span className="font-normal text-muted-foreground"> · git</span>
            {host !== null && <span className="font-normal text-muted-foreground"> on {host}</span>}
          </h1>
          {layout.hiddenLanes > 0 && (
            <span className="shrink-0 text-xs whitespace-nowrap text-muted-foreground">+{layout.hiddenLanes} lanes</span>
          )}
          <Button variant="ghost" size="icon-sm" className="shrink-0" aria-label="Reload" onClick={() => void reload()}>
            <RotateCw
              size={16}
              className={cn((fetching || (graph.isFetching && !graph.isFetchingNextPage)) && "animate-spin")}
            />
          </Button>
          {/* A phone has no bar above this row: what it would hold stands here. */}
          <WaitingPill className="sm:hidden" />
          <PagesMenu project={project} host={host} actions className="sm:hidden" />
        </div>
        {fetchError && (
          <p className="mx-auto flex w-full max-w-5xl items-start gap-1.5 px-4 pb-2 text-xs text-muted-foreground">
            <TriangleAlert size={14} className="mt-px shrink-0 text-warning" aria-hidden />
            <span className="min-w-0 wrap-anywhere">Could not fetch, showing the last fetched state: {fetchError}</span>
          </p>
        )}
        {(summary || branches.length > 0) && (
          <div className="mx-auto flex w-full max-w-5xl flex-col items-start gap-1.5 px-4 pb-2">
            {branches.length > 0 ? (
              // The branch name is the menu; without a branch shown, what is missing comes first.
              <div className="flex max-w-full min-w-0 flex-wrap items-center gap-x-1 font-mono text-xs text-muted-foreground">
                {summary?.branch == null && summary?.detail && <span className="wrap-anywhere">{summary.detail}</span>}
                <BranchMenu
                  // Leading, it lines its text up with the line's start; after a message, it keeps its padding.
                  className={summary?.branch == null && summary?.detail ? undefined : "-ml-2"}
                  label={summary?.branch ?? "Pick a branch"}
                  branches={branches}
                  current={current}
                  onPick={pickBranch}
                />
                {summary?.branch != null && summary.detail && (
                  <span className="wrap-anywhere">{summary.detail.trimStart()}</span>
                )}
              </div>
            ) : (
              summary && (
                <p className="font-mono text-xs wrap-anywhere text-muted-foreground">
                  {(summary.branch ?? "") + summary.detail}
                </p>
              )
            )}
            {range && (
              <Button variant="outline" size="xs" asChild>
                <Link
                  to={gitHref(project, { host, ticket, branch, changes: true })}
                  // Beside an open sheet it takes the sheet's place, as a commit row does (`CommitSheet`).
                  replace={beside}
                  data-commit-row=""
                >
                  <FileDiff size={12} /> Changes
                </Link>
              </Button>
            )}
          </div>
        )}
      </TopBar>

      <main className="flex min-w-0 flex-1 flex-col pr-[var(--sar)] pb-[var(--sab)] pl-[var(--sal)]">
        <div className="mx-auto flex w-full max-w-5xl min-w-0 flex-1 flex-col">
          {graph.isPending ? (
            <Centered>
              <Loader2 size={20} className="animate-spin text-muted-foreground" aria-label="Loading" />
            </Centered>
          ) : !graph.data ? (
            graph.error instanceof ApiError && graph.error.status === 404 ? (
              <Centered>
                <p className="text-sm">Unknown project</p>
                <Button variant="secondary" size="sm" onClick={() => back(boardHref())}>
                  <ArrowLeft size={16} /> Back
                </Button>
              </Centered>
            ) : (
              <Centered>
                <p className="max-w-md text-sm wrap-anywhere whitespace-pre-wrap text-muted-foreground">
                  {graph.error?.message ?? "Could not read the graph"}
                </p>
                <Button variant="secondary" size="sm" disabled={fetching} onClick={() => void reload()}>
                  <RotateCw size={16} /> Reload
                </Button>
              </Centered>
            )
          ) : commits.length === 0 ? (
            <Centered>
              <p className="text-sm text-muted-foreground">No commits yet.</p>
            </Centered>
          ) : (
            <>
              <ol className="flex flex-col py-1">
                {commits.map((c, i) => (
                  <li key={c.hash}>
                    <CommitRow
                      commit={c}
                      row={layout.rows[i]!}
                      cols={cols}
                      height={rowHeight}
                      narrow={narrow}
                      href={gitHref(project, { host, ticket, branch, commit: c.hash })}
                      current={c.hash === view.commit}
                      // Beside an open commit, another one takes its place: closing still lands on the graph.
                      replace={beside}
                      inChain={chain.has(c.hash)}
                      dimmed={chain.size > 0 && !chain.has(c.hash)}
                      highlightBranch={highlight?.branch ?? null}
                    />
                  </li>
                ))}
              </ol>
              {graph.isFetchNextPageError ? (
                <div className="flex justify-center py-3">
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={graph.isFetchingNextPage}
                    onClick={() => void graph.fetchNextPage()}
                  >
                    <RotateCw size={16} /> Retry
                  </Button>
                </div>
              ) : (
                graph.hasNextPage && (
                  <Sentinel loading={graph.isFetchingNextPage} onVisible={graph.fetchNextPage} />
                )
              )}
            </>
          )}
        </div>
      </main>
      {sheetOpen && (
        <CommitSheet
          host={host}
          project={project}
          ticket={ticket}
          branch={branch}
          file={view.file}
          from={view.from}
          body={
            view.commit
              ? { kind: "commit", hash: view.commit, refs: openRefs }
              : { kind: "branch", highlight, loading: graph.isPending, error: graph.data ? null : graph.error }
          }
          beside={split}
        />
      )}
    </div>
  );
}

function Centered({ children }: { children: ReactNode }) {
  return <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">{children}</div>;
}

/** Loads the next page as it nears the viewport; re-armed after every page, so a short page keeps loading. */
function Sentinel({ loading, onVisible }: { loading: boolean; onVisible: () => unknown }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || loading) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) void onVisible();
      },
      { rootMargin: "400px 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [loading, onVisible]);
  return (
    <div ref={ref} className="flex h-11 items-center justify-center">
      {loading && <Loader2 size={16} className="animate-spin text-muted-foreground" aria-label="Loading more commits" />}
    </div>
  );
}

interface RowProps {
  commit: GraphCommit;
  row: GraphRow;
  cols: number;
  height: number;
  narrow: boolean;
  href: string;
  current: boolean;
  replace: boolean;
  inChain: boolean;
  dimmed: boolean;
  highlightBranch: string | null;
}

/** Below 480px two lines (refs + subject, then hash · date), above one; always the lanes' height. */
function CommitRow({ commit: c, row, cols, height, narrow, href, current, replace, inChain, dimmed, highlightBranch }: RowProps) {
  const short = c.hash.slice(0, 7);
  const when = relativeTime(c.date);
  const chips = c.refs.length > 0 && (
    // Capped, so the chips ellipsize before the subject loses its room.
    <span className="flex max-w-[60%] min-w-0 shrink items-center gap-1">
      {c.refs.map((r) => (
        <RefChip key={`${r.kind}:${r.name}`} gitRef={r} highlighted={r.kind !== "tag" && r.name === highlightBranch} />
      ))}
    </span>
  );
  return (
    <Link
      to={href}
      replace={replace}
      // The commit panel beside the graph lets a tap here through (`CommitSheet`).
      data-commit-row=""
      id={`git-${c.hash}`}
      aria-current={current ? "true" : undefined}
      className={cn(
        "flex min-w-0 items-center gap-2 pr-3 pl-1 outline-none hover:bg-accent/60 focus-visible:bg-accent",
        narrow ? "h-11" : "h-8",
        current && "bg-accent",
        dimmed && "opacity-50",
      )}
    >
      <GraphLanes row={row} cols={cols} height={height} highlighted={inChain} />
      {narrow ? (
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex min-w-0 items-center gap-1.5">
            {chips}
            <span className="min-w-0 flex-1 truncate text-sm">{c.subject}</span>
          </span>
          <span className="truncate text-xs text-muted-foreground">
            <span className="font-mono">{short}</span> · {when}
          </span>
        </span>
      ) : (
        <>
          {chips}
          <span className="min-w-0 flex-1 truncate text-sm">{c.subject}</span>
          <span className="shrink-0 font-mono text-xs text-muted-foreground">{short}</span>
          <span className="w-28 shrink-0 truncate text-right text-xs text-muted-foreground">{when}</span>
        </>
      )}
    </Link>
  );
}
