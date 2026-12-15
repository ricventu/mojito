import { useLayoutEffect, useRef, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Loader2, RotateCw } from "lucide-react";
import { Link, Navigate, useParams, useSearchParams } from "react-router";
import type { DocEntry } from "@mojito/shared";
import { PagesMenu } from "@/components/PagesMenu";
import { TopBar } from "@/components/TopBar";
import { Button } from "@/components/ui/button";
import { WaitingPill } from "@/components/WaitingPill";
import { useDocFile, useDocList } from "@/hooks/useDocs";
import { useHost } from "@/hooks/useHost";
import { useBackOr } from "@/hooks/useGitGraph";
import { ApiError } from "@/lib/api";
import { boardHref } from "@/lib/boardReturn";
import { hostOf } from "@/lib/host";
import { docGroups, docLabel } from "@/lib/docs/list";
import { docsHref, parseDocsSearch } from "@/lib/docs/url";
import { relativeTime } from "@/lib/git/time";
import { docKeys } from "@/lib/queryKeys";
import { cn } from "@/lib/utils";
import { MarkdownView } from "./MarkdownView";

/** `/docs/:project`: a project's markdown, read-only. State lives in the url (`lib/docs/url.ts`). */
export function DocsPage() {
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
      <div className="flex min-h-dvh flex-col">
        <TopBar phone={false}>
          <div className="mx-auto flex w-full max-w-7xl items-center gap-2 px-3 pb-2 max-sm:pt-2">
            <h1 className="min-w-0 flex-1 truncate text-base font-semibold">
              {project}
              <span className="font-normal text-muted-foreground"> · docs</span>
            </h1>
            <PagesMenu actions className="sm:hidden" />
          </div>
        </TopBar>
        <main className="mx-auto flex w-full max-w-7xl min-w-0 flex-1 flex-col pr-[var(--sar)] pb-[var(--sab)] pl-[var(--sal)]">
          {host.kind === "loading" ? (
            <Spinner />
          ) : (
            <Centered>
              <p className="text-sm">Unknown host {host.name}</p>
              <Button variant="secondary" size="sm" onClick={() => back(boardHref())}>
                <ArrowLeft size={16} /> Back
              </Button>
            </Centered>
          )}
        </main>
      </div>
    );
  }
  return <DocsView host={hostOf(host)} project={project} />;
}

function DocsView({ host, project }: { host: string | null; project: string }) {
  const [params] = useSearchParams();
  const { ticket, branch, path } = parseDocsSearch(params);
  const back = useBackOr();
  const qc = useQueryClient();
  // Read under an open document too: from `@5xl` the list stays beside it.
  const list = useDocList(host, project, ticket, branch);
  const file = useDocFile(host, project, ticket, branch, path);
  const fetching = path ? file.isFetching : list.isFetching;
  const label = path ? docLabel(path) : null;

  const reload = () => void qc.resetQueries({ queryKey: docKeys.project(host, project) });

  // Side by side, the document scrolls in its own pane: a new one starts at its top.
  const pane = useRef<HTMLDivElement>(null);
  // A block body: newer Chromes return a promise from `scrollTo`, which React would call as a cleanup.
  useLayoutEffect(() => {
    pane.current?.scrollTo({ top: 0 });
  }, [path]);

  return (
    // From `lg` the page is one screen tall and its panes scroll; a phone scrolls the page (iOS).
    <div className="flex min-h-dvh flex-col lg:h-dvh">
      {/* Sticky, so Back and Reload stay in reach down a long document: the bar above pays the top inset. */}
      <TopBar project={project} host={host} phone={false}>
        <div className="mx-auto flex w-full max-w-7xl items-center gap-2 px-3 pb-2 max-sm:pt-2">
          <Button variant="ghost" size="sm" className="shrink-0" onClick={() => back(path ? docsHref(project, { host, ticket, branch }) : boardHref())}>
            <ArrowLeft size={16} /> <span className="max-[480px]:sr-only">Back</span>
          </Button>
          <h1 className="min-w-0 flex-1 truncate text-base font-semibold">
            {label ? (
              label.name
            ) : (
              <>
                {project}
                <span className="font-normal text-muted-foreground"> · docs</span>
                {host !== null && <span className="font-normal text-muted-foreground"> on {host}</span>}
              </>
            )}
          </h1>
          <Button variant="ghost" size="icon-sm" className="shrink-0" aria-label="Reload" onClick={reload}>
            <RotateCw size={16} className={cn(fetching && "animate-spin")} />
          </Button>
          {/* A phone has no bar above this row: what it would hold stands here. */}
          <WaitingPill className="sm:hidden" />
          <PagesMenu project={project} host={host} actions className="sm:hidden" />
        </div>
        {label?.dir && <Dir className="mx-auto w-full max-w-7xl px-4 pb-2">{label.dir}</Dir>}
        {/* Which worktree the list is of, as the server answered: a branch in none reads the checkout. */}
        {!label && branch && list.data?.branch && (
          <p className="mx-auto w-full max-w-7xl truncate px-4 pb-2 font-mono text-xs text-muted-foreground">{list.data.branch}</p>
        )}
      </TopBar>

      {/*
        * Below `@5xl` one pane: the document when one is open, else the list. From `@5xl` (by the
        * column's own width, which a docked sidebar narrows) the list stays beside the document.
        */}
      <main className="flex min-w-0 flex-1 flex-col pr-[var(--sar)] pb-[var(--sab)] pl-[var(--sal)] lg:min-h-0">
        <div className="@container mx-auto flex w-full max-w-7xl min-w-0 flex-1 flex-col lg:min-h-0">
          <div className="flex min-h-0 flex-1 flex-col @5xl:grid @5xl:grid-cols-[20rem_minmax(0,1fr)]">
            <nav
              aria-label="Documents"
              className={cn("flex min-h-0 flex-col lg:overflow-y-auto @5xl:border-r", path !== null && "hidden @5xl:flex")}
            >
              {list.isPending ? (
                <Spinner />
              ) : !list.data ? (
                <Failure error={list.error} path={null} onReload={reload} onBack={() => back(boardHref())} />
              ) : list.data.docs.length === 0 ? (
                <Centered>
                  <p className="text-sm text-muted-foreground">No markdown documents.</p>
                </Centered>
              ) : (
                <DocLists groups={docGroups(list.data, ticket)} ticket={ticket} branch={branch} host={host} project={project} current={path} />
              )}
            </nav>
            <div ref={pane} className={cn("flex min-h-0 flex-1 flex-col lg:overflow-y-auto", path === null && "hidden @5xl:flex")}>
              {path === null ? (
                <Centered>
                  <p className="text-sm text-muted-foreground">Pick a document</p>
                </Centered>
              ) : file.isPending ? (
                <Spinner />
              ) : file.data ? (
                <article className="w-full max-w-3xl px-4 py-4 @5xl:px-8 @5xl:py-6">
                  <MarkdownView content={file.data.content} host={host} project={project} ticket={ticket} branch={branch} path={path} />
                </article>
              ) : (
                <Failure error={file.error} path={path} onReload={reload} onBack={() => back(boardHref())} />
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

function DocLists({
  groups,
  ticket,
  branch,
  host,
  project,
  current,
}: {
  groups: ReturnType<typeof docGroups>;
  ticket: string | null;
  branch: string | null;
  host: string | null;
  project: string;
  /** The open document's path, marked in the list beside it. */
  current: string | null;
}) {
  const rows = (docs: DocEntry[]) => (
    <ul className="flex flex-col">
      {docs.map((d) => (
        <li key={d.path}>
          <DocRow doc={d} href={docsHref(project, { host, ticket, branch, path: d.path })} current={d.path === current} />
        </li>
      ))}
    </ul>
  );
  if (!groups.ticket) return <div className="py-1">{rows(groups.all)}</div>;
  return (
    <div className="flex flex-col gap-2 py-2">
      <section>
        <GroupHeading>{ticket}</GroupHeading>
        {groups.ticket.length > 0 ? (
          rows(groups.ticket)
        ) : (
          <p className="px-4 py-2 text-sm text-muted-foreground">No documents for {ticket}</p>
        )}
      </section>
      <section>
        <GroupHeading>All documents</GroupHeading>
        {rows(groups.all)}
      </section>
    </div>
  );
}

function GroupHeading({ children }: { children: ReactNode }) {
  return <h2 className="px-4 py-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{children}</h2>;
}

function DocRow({ doc, href, current }: { doc: DocEntry; href: string; current: boolean }) {
  const { name, dir } = docLabel(doc.path);
  return (
    <Link
      to={href}
      aria-current={current ? "page" : undefined}
      className={cn("flex min-h-11 flex-col justify-center px-4 py-1.5 hover:bg-accent", current && "bg-selection hover:bg-selection")}
    >
      <span className="truncate text-sm font-medium">{name}</span>
      <span className="flex min-w-0 gap-1 text-xs text-muted-foreground">
        {dir && (
          <>
            <Dir className="min-w-0">{dir}</Dir>
            <span aria-hidden>·</span>
          </>
        )}
        <span className="shrink-0">{relativeTime(doc.mtime)}</span>
      </span>
    </Link>
  );
}

/** A directory, ellipsized on the left: the end of a path tells more than its start. */
function Dir({ children, className }: { children: string; className?: string }) {
  return (
    <span className={cn("truncate text-left text-xs text-muted-foreground [direction:rtl]", className)}>
      <bdi>{children}</bdi>
    </span>
  );
}

function Failure(props: { error: Error | null; path: string | null; onReload: () => void; onBack: () => void }) {
  const status = props.error instanceof ApiError ? props.error.status : null;
  if (status === 404 && props.path === null) {
    return (
      <Centered>
        <p className="text-sm">Unknown project</p>
        <Button variant="secondary" size="sm" onClick={props.onBack}>
          <ArrowLeft size={16} /> Back
        </Button>
      </Centered>
    );
  }
  const message =
    props.path !== null && status === 404
      ? "Document not found"
      : status === 413
        ? "Too large to display (over 512 KB)."
        : status === 400 && props.path !== null
          ? "Not a markdown file in this project."
          : (props.error?.message ?? "Could not read the documents");
  return (
    <Centered>
      <p className="max-w-md text-sm wrap-anywhere whitespace-pre-wrap text-muted-foreground">{message}</p>
      {props.path !== null && status === 404 && <p className="font-mono text-xs wrap-anywhere">{props.path}</p>}
      <Button variant="secondary" size="sm" onClick={props.onReload}>
        <RotateCw size={16} /> Reload
      </Button>
    </Centered>
  );
}

function Spinner() {
  return (
    <Centered>
      <Loader2 size={20} className="animate-spin text-muted-foreground" aria-label="Loading" />
    </Centered>
  );
}

function Centered({ children }: { children: ReactNode }) {
  return <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">{children}</div>;
}
