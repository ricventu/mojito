import { memo, useMemo } from "react";
import { Loader2 } from "lucide-react";
import type { CommitDiff } from "@mojito/shared";
import { ApiError } from "@/lib/api";
import { diffLines, type DiffLineKind } from "@/lib/git/diff";
import { cn } from "@/lib/utils";

const TINT: Record<DiffLineKind, string> = {
  add: "bg-success/10 text-success",
  del: "bg-danger/10 text-danger",
  hunk: "bg-info/10 text-info",
  ctx: "",
  note: "text-muted-foreground italic",
};

/**
 * One file's patch, as `ChangesView` lays it under the file's header; it scrolls sideways in its own
 * box, never widening the page. Memoised, and the patch parsed once: up to 256 KB of lines per file.
 */
export const PatchBody = memo(function PatchBody({ diff }: { diff: CommitDiff }) {
  const lines = useMemo(() => diffLines(diff.patch), [diff.patch]);
  if (diff.binary) return <Notice>Binary file — no diff.</Notice>;
  if (diff.patch === "") return <Notice>{diff.truncated ? "Diff truncated at 256 KB." : "No changes in this file."}</Notice>;
  return (
    <pre className="overflow-x-auto font-mono text-xs leading-5">
      <span className="block w-max min-w-full py-1">
        {lines.map((line, i) => (
          <span key={i} className={cn("block px-4 whitespace-pre", TINT[line.kind])}>
            {line.text || " "}
          </span>
        ))}
      </span>
      {diff.truncated && (
        <span className="block px-4 py-2 font-sans text-sm text-muted-foreground">Diff truncated at 256 KB.</span>
      )}
    </pre>
  );
});

function Notice({ children }: { children: string }) {
  return <p className="px-4 py-3 text-sm text-muted-foreground">{children}</p>;
}

export function Spinner() {
  return (
    <div className="flex justify-center py-8">
      <Loader2 size={20} className="animate-spin text-muted-foreground" aria-label="Loading" />
    </div>
  );
}

/** A 404 is a commit git does not know; anything else is the server's own message. The sheet stays open. */
export function LoadError({ error }: { error: Error | null }) {
  return (
    <p role="alert" className="text-sm wrap-anywhere whitespace-pre-wrap text-muted-foreground">
      {error instanceof ApiError && error.status === 404 ? "Commit not found" : (error?.message ?? "Could not load")}
    </p>
  );
}
