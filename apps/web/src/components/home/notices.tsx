import { RotateCcw, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";

export const errorText = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

/**
 * Something is behind or missing. A neutral box with the warning tone on its icon only: amber
 * fills are a waiting session's, and a banner wearing them competed with one.
 */
export function Banner({ text, onRetry }: { text: string; onRetry?: () => void }) {
  return (
    <div role="status" className="flex items-center gap-2 rounded-lg border bg-card px-3 py-2 text-sm">
      <TriangleAlert size={16} className="shrink-0 text-warning" />
      <span className="min-w-0 flex-1 break-words">{text}</span>
      {onRetry && (
        <Button variant="outline" size="xs" onClick={onRetry}>
          <RotateCcw size={12} /> Retry
        </Button>
      )}
    </div>
  );
}

/** A part of Home that never loaded: what failed, what it means, and a way to try again. */
export function LoadError({ what, error, onRetry }: { what: string; error: unknown; onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-start gap-2">
      <p className="text-sm">
        {what} could not load: <span className="text-danger">{errorText(error, "unknown error")}</span>.
      </p>
      <p className="text-sm text-muted-foreground">Sessions keep running; nothing is lost. Check that Mojito is up, then retry.</p>
      <Button variant="outline" size="sm" onClick={onRetry}>
        <RotateCcw size={14} /> Retry
      </Button>
    </div>
  );
}
