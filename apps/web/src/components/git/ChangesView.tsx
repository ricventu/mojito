import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
  type RefObject,
} from "react";
import { ChevronDown, ChevronRight, Loader2 } from "lucide-react";
import type { UseQueryResult } from "@tanstack/react-query";
import type { CommitDiff, CommitFile } from "@mojito/shared";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  createCurrentStore,
  fileDomId,
  fileId,
  hasCounts,
  initialCollapse,
  statusOf,
  type CurrentStore,
} from "@/lib/git/changes";
import { cn } from "@/lib/utils";
import { LoadError, PatchBody } from "./DiffView";

interface Props {
  /** What sits above the files (a commit's message, a branch's summary); it scrolls with them. */
  header: ReactNode;
  files: CommitFile[];
  /** Files past the server's cap, not listed. */
  moreFiles: number;
  /** A hook: one file's diff, fetched only while `enabled`. Called once per section, on every render. */
  useFileDiff: (file: CommitFile, enabled: boolean) => UseQueryResult<CommitDiff>;
  /** The url's `file` (and `from`): scrolled to once, on mount. */
  currentFile: string | null;
  currentFrom?: string | null;
  /** A pick from the index: the caller replaces the url's `file`/`from`. */
  onPick: (file: CommitFile) => void;
}

/**
 * Every file's diff in one scroll, each under a sticky header that folds it. The files are an index
 * beside the diffs when the box is wide enough (its own width, `@3xl`), a menu above them otherwise.
 * A section fetches its diff only once it nears the viewport and while it is open.
 */
export function ChangesView({ header, files, moreFiles, useFileDiff, currentFile, currentFrom, onPick }: Props) {
  const boxRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const columnRef = useRef<HTMLDivElement>(null);
  const sections = useRef(new Map<string, HTMLElement>());
  const heads = useRef(new Map<string, HTMLButtonElement>());
  // The scroll-spy's file, outside React state: only the index and the menu re-render for it.
  const [store] = useState(createCurrentStore);
  // The section last scrolled to, held at the top while diffs above it load and grow, until the
  // reader scrolls: Safari has no scroll anchoring, and a sticky header makes a poor anchor anyway.
  const pinned = useRef<string | null>(null);
  // The `scrollTop` the view last set. Find-in-page or VoiceOver scroll with no input event: the box
  // having moved from it means the reader did, and the pin lets go.
  const wrote = useRef<number | null>(null);
  // A section folded from its stuck header, to bring back under the sticky line once it is short.
  const refold = useRef<string | null>(null);
  const [initial] = useState(() => {
    const f =
      files.find((f) => f.path === currentFile && (f.from ?? null) === (currentFrom ?? null)) ??
      files.find((f) => f.path === currentFile);
    return f ? fileId(f) : null;
  });
  const [open, setOpen] = useState(() => {
    const countsKnown = hasCounts(files);
    return new Set(files.filter((f) => fileId(f) === initial || initialCollapse(f, countsKnown) === null).map(fileId));
  });
  const openRef = useRef(open);
  openRef.current = open;
  const onPickRef = useRef(onPick);
  onPickRef.current = onPick;
  const total = files.length + moreFiles;
  const countsKnown = hasCounts(files);

  /** Where a section's top sits under the sticky bar (only shown below `@3xl`). */
  const stickyTop = (el: HTMLElement) => el.offsetTop - (barRef.current?.offsetHeight ?? 0);
  // From offsets, not rects: the sheet may still be scaling in, and a rect would be off by as much.
  const scrollTo = useCallback((id: string) => {
    const box = boxRef.current;
    const el = sections.current.get(id);
    if (!box || !el) return;
    box.scrollTop = stickyTop(el);
    // Read back: the browser clamps a target past the end.
    wrote.current = box.scrollTop;
  }, []);
  // While pinned, the browser's own scroll anchoring is off: it would anchor in the section above
  // (under the sticky bar), move `scrollTop` itself and read as the reader scrolling. Only the view
  // or the reader moves the box then; after the release, anchoring serves the reading again.
  const scrollAndPin = useCallback(
    (id: string) => {
      pinned.current = id;
      if (boxRef.current) boxRef.current.style.overflowAnchor = "none";
      scrollTo(id);
    },
    [scrollTo],
  );
  const unpin = useCallback(() => {
    pinned.current = null;
    if (boxRef.current) boxRef.current.style.overflowAnchor = "";
  }, []);

  useLayoutEffect(() => {
    // Once, on mount: a later pick scrolls by itself.
    if (initial) scrollAndPin(initial);
  }, []);

  useLayoutEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const ro = new ResizeObserver(() => {
      // The index's sticky column is as tall as the box, which only the box knows.
      box.style.setProperty("--changes-h", `${box.clientHeight}px`);
      if (!pinned.current) return;
      if (box.scrollTop === wrote.current) scrollTo(pinned.current);
      else unpin();
    });
    ro.observe(box);
    if (columnRef.current) ro.observe(columnRef.current);
    const release = () => {
      if (pinned.current) unpin();
    };
    const events = ["wheel", "touchstart", "pointerdown", "keydown"] as const;
    for (const e of events) box.addEventListener(e, release, { passive: true });
    return () => {
      ro.disconnect();
      for (const e of events) box.removeEventListener(e, release);
    };
  }, [scrollTo, unpin]);

  // Folding a section read from its stuck header takes its patch out from under the reader: put its
  // header back under the sticky line, so the next file follows it instead of a file further on.
  useLayoutEffect(() => {
    const id = refold.current;
    refold.current = null;
    if (id) scrollTo(id);
  }, [open, scrollTo]);

  // Scroll-spy: the current file is the last one whose section top has reached the box's top.
  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    let frame = 0;
    const spy = () => {
      frame = 0;
      const line = box.getBoundingClientRect().top + (barRef.current?.offsetHeight ?? 0) + 1;
      let found: string | null = null;
      for (const f of files) {
        const el = sections.current.get(fileId(f));
        if (!el || el.getBoundingClientRect().top > line) break;
        found = fileId(f);
      }
      store.set(found);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(spy);
    };
    box.addEventListener("scroll", onScroll, { passive: true });
    spy();
    return () => {
      box.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(frame);
    };
  }, [files, open, store]);

  const toggle = useCallback((id: string) => {
    const box = boxRef.current;
    const el = sections.current.get(id);
    if (openRef.current.has(id) && box && el && stickyTop(el) < box.scrollTop) refold.current = id;
    setOpen((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }, []);

  const pick = useCallback(
    (f: CommitFile) => {
      const id = fileId(f);
      if (!openRef.current.has(id)) setOpen((prev) => new Set(prev).add(id));
      scrollAndPin(id);
      onPickRef.current(f);
    },
    [scrollAndPin],
  );

  const register = useCallback((kind: "section" | "head", id: string, el: HTMLElement | null) => {
    const map = (kind === "section" ? sections.current : heads.current) as Map<string, HTMLElement>;
    if (el) map.set(id, el);
    else map.delete(id);
  }, []);

  return (
    <div ref={boxRef} className="@container relative min-h-0 flex-1 overflow-y-auto pb-[max(1rem,var(--sab))]">
      <div className="px-4 pt-3 pb-4">{header}</div>
      {total === 0 ? (
        <p className="px-4 text-sm text-muted-foreground">No files changed.</p>
      ) : (
        <>
          <div
            ref={barRef}
            className="sticky top-0 z-20 flex h-10 items-center border-y bg-background px-2 [overflow-anchor:none] @3xl:hidden"
          >
            <FilesMenu files={files} moreFiles={moreFiles} total={total} store={store} heads={heads} onPick={pick} />
          </div>
          <div className="flex items-start border-t @max-3xl:border-t-0">
            <nav
              aria-label="Files"
              className="sticky top-0 hidden max-h-(--changes-h) w-64 shrink-0 overflow-y-auto border-r py-1 [overflow-anchor:none] @3xl:block"
            >
              <ul>
                {files.map((f) => (
                  <IndexRow key={fileId(f)} file={f} store={store} onPick={pick} />
                ))}
              </ul>
              {moreFiles > 0 && <p className="px-3 py-1 text-xs text-muted-foreground">…and {moreFiles} more</p>}
            </nav>
            <div ref={columnRef} className="min-w-0 flex-1">
              {files.map((f) => {
                const id = fileId(f);
                return (
                  <FileSection
                    key={id}
                    id={id}
                    file={f}
                    reason={open.has(id) ? null : initialCollapse(f, countsKnown)}
                    open={open.has(id)}
                    onToggle={toggle}
                    useFileDiff={useFileDiff}
                    root={boxRef}
                    register={register}
                  />
                );
              })}
              {moreFiles > 0 && <p className="px-4 pt-3 text-xs text-muted-foreground">…and {moreFiles} more</p>}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

/** Whether `id` is the scroll-spy's file; re-renders only when that answer changes. */
function useIsCurrent(store: CurrentStore, id: string): boolean {
  return useSyncExternalStore(store.subscribe, () => store.get() === id);
}

/** Below `@3xl`: the index as a "N files ▾" menu in the sticky bar. */
function FilesMenu({
  files,
  moreFiles,
  total,
  store,
  heads,
  onPick,
}: {
  files: CommitFile[];
  moreFiles: number;
  total: number;
  store: CurrentStore;
  heads: RefObject<Map<string, HTMLButtonElement>>;
  onPick: (f: CommitFile) => void;
}) {
  const picked = useRef<string | null>(null);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm">
          {total === 1 ? "1 file" : `${total} files`} <ChevronDown size={14} />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        className="max-w-[min(32rem,calc(100vw-2rem))]"
        onCloseAutoFocus={(e) => {
          // A pick hands focus to its section's header, not back to the trigger.
          const head = picked.current ? heads.current.get(picked.current) : null;
          picked.current = null;
          if (!head) return;
          e.preventDefault();
          head.focus({ preventScroll: true });
        }}
      >
        {files.map((f) => (
          <MenuRow
            key={fileId(f)}
            file={f}
            store={store}
            onPick={() => {
              picked.current = fileId(f);
              onPick(f);
            }}
          />
        ))}
        {moreFiles > 0 && (
          // A menu holds items only: a disabled one, read in full (no dimming), never picked.
          <DropdownMenuItem disabled className="text-xs text-muted-foreground data-[disabled]:opacity-100">
            …and {moreFiles} more
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function MenuRow({ file, store, onPick }: { file: CommitFile; store: CurrentStore; onPick: () => void }) {
  const current = useIsCurrent(store, fileId(file));
  return (
    <DropdownMenuItem aria-current={current ? "true" : undefined} className={cn(current && "bg-selection")} onSelect={onPick}>
      <FileLabel file={file} />
    </DropdownMenuItem>
  );
}

/** Memoised with stable callbacks: a fold, a pick or the spy never re-renders the other sections. */
const FileSection = memo(function FileSection({
  id,
  file: f,
  reason,
  open,
  onToggle,
  useFileDiff,
  root,
  register,
}: {
  id: string;
  file: CommitFile;
  /** Why it started closed, shown in its header while it is closed. */
  reason: string | null;
  open: boolean;
  onToggle: (id: string) => void;
  useFileDiff: Props["useFileDiff"];
  root: RefObject<HTMLDivElement | null>;
  register: (kind: "section" | "head", id: string, el: HTMLElement | null) => void;
}) {
  const ref = useRef<HTMLElement | null>(null);
  // Once near the viewport, for good: scrolling back never drops a diff already read.
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (near || !el) return;
    const io = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && setNear(true), {
      root: root.current,
      rootMargin: "600px 0px",
    });
    io.observe(el);
    return () => io.disconnect();
  }, [near, root]);
  const diff = useFileDiff(f, near && open);
  const sectionRef = useCallback(
    (el: HTMLElement | null) => {
      ref.current = el;
      register("section", id, el);
    },
    [id, register],
  );
  const headRef = useCallback((el: HTMLButtonElement | null) => register("head", id, el), [id, register]);
  const bodyId = `${fileDomId(f)}-diff`;

  return (
    <section id={fileDomId(f)} ref={sectionRef} className="border-b">
      <h3 className={cn("sticky top-10 z-10 bg-background [overflow-anchor:none] @3xl:top-0", open && "border-b")}>
        <button
          ref={headRef}
          type="button"
          aria-expanded={open}
          // The body exists only while open.
          aria-controls={open ? bodyId : undefined}
          onClick={() => onToggle(id)}
          className="flex min-h-10 w-full items-center gap-2 px-3 py-1.5 text-left outline-none hover:bg-accent/60 focus-visible:bg-accent"
        >
          {open ? <ChevronDown size={14} className="shrink-0" /> : <ChevronRight size={14} className="shrink-0" />}
          <span className="min-w-0 flex-1">
            <FileLabel file={f} />
          </span>
          {reason && <span className="shrink-0 text-xs text-muted-foreground">{reason}</span>}
          <Counts file={f} />
        </button>
      </h3>
      {open && (
        <div id={bodyId}>
          {diff.data ? (
            <PatchBody diff={diff.data} />
          ) : diff.isError ? (
            <div className="px-4 py-3">
              <LoadError error={diff.error} />
            </div>
          ) : (
            <div className="flex h-24 items-center justify-center">
              {diff.isFetching && <Loader2 size={16} className="animate-spin text-muted-foreground" aria-label="Loading" />}
            </div>
          )}
        </div>
      )}
    </section>
  );
});

const IndexRow = memo(function IndexRow({
  file,
  store,
  onPick,
}: {
  file: CommitFile;
  store: CurrentStore;
  onPick: (f: CommitFile) => void;
}) {
  const current = useIsCurrent(store, fileId(file));
  return (
    <li>
      <button
        type="button"
        aria-current={current ? "true" : undefined}
        onClick={() => onPick(file)}
        className={cn(
          "flex min-h-9 w-full items-center px-3 py-1 text-left outline-none hover:bg-accent focus-visible:bg-accent",
          current && "bg-selection hover:bg-selection",
        )}
      >
        <FileLabel file={file} />
      </button>
    </li>
  );
});

/** Its status letter and path (`from → path` for a rename or copy). */
function FileLabel({ file: f }: { file: CommitFile }) {
  const status = statusOf(f);
  return (
    <span className="flex min-w-0 items-baseline gap-2">
      <span className={cn("w-3 shrink-0 font-mono text-xs font-semibold", status.className)} title={status.label}>
        <span aria-hidden>{f.status}</span>
        <span className="sr-only">{status.label}:</span>
      </span>
      <span className="min-w-0 font-mono text-xs wrap-anywhere">
        {f.from && (
          <>
            <span className="text-muted-foreground">{f.from}</span>
            <span className="text-muted-foreground" aria-hidden>
              {" → "}
            </span>
            <span className="sr-only"> to </span>
          </>
        )}
        {f.path}
      </span>
    </span>
  );
}

function Counts({ file: f }: { file: CommitFile }) {
  if (f.added === undefined || f.removed === undefined) return null;
  return (
    <span className="shrink-0 font-mono text-xs tabular-nums">
      <span aria-hidden>
        {f.added > 0 && <span className="text-success">+{f.added}</span>}
        {f.added > 0 && f.removed > 0 && " "}
        {f.removed > 0 && <span className="text-danger">−{f.removed}</span>}
      </span>
      <span className="sr-only">
        , {f.added} added, {f.removed} removed
      </span>
    </span>
  );
}
