import { RotateCcw, SquareTerminal, Trash2 } from "lucide-react";
import { useNavigate } from "react-router";
import { StateBadge } from "@/components/StateBadge";
import { Button } from "@/components/ui/button";
import { usePeers } from "@/hooks/usePeers";
import { useRemoveSession } from "@/hooks/useRemoveSession";
import { useResume } from "@/hooks/useResume";
import { startedLabel, type BoardSession } from "@/lib/board";
import { canResume, endLook } from "@/lib/endReason";
import { sessionHref } from "@/lib/host";
import { HERE } from "@/lib/peers";
import { sessionName } from "@/lib/sidebar";
import { cn } from "@/lib/utils";

/**
 * A session with no ticket card to live under — a free session, or a ticket session whose
 * ticket has left the board — tapping it opens its terminal. An ended one offers Resume (claude
 * started again on its conversation, then its terminal) and Remove, with an Undo while its toast
 * lasts (`useRemoveSession`): Remove sits one tap from Resume. A live one has nothing to
 * press: there is no Kill, claude is quit in its terminal. A peer's session (`host`, always live)
 * opens in this client; with peers every row's pill names its host, `here` for this instance.
 */
export function LooseSessionRow({
  session,
  compact = false,
  showProject = false,
}: {
  session: BoardSession;
  compact?: boolean;
  /** Its project before the time: in a list across projects (the desk's strip). */
  showProject?: boolean;
}) {
  const navigate = useNavigate();
  const peered = (usePeers().data?.peers.length ?? 0) > 0;
  const href = sessionHref(session.host ?? null, session.id);
  const remove = useRemoveSession();
  const resume = useResume(session.id, () => navigate(href));
  const waiting = session.state === "needs-input";
  const ended = session.state === "ended";
  const label = session.kind === "ticket" && session.ticket ? session.ticket : sessionName(session);
  // An ended row sits under its "Ended N" heading: its badge only speaks when the end was abnormal.
  const badge = !ended || endLook(session.endReason).abnormal;

  return (
    <li className={cn("flex items-stretch rounded-lg border bg-card", waiting && "border-attention/60")}>
      <button
        type="button"
        onClick={() => navigate(href)}
        className="flex min-w-0 flex-1 items-center gap-2 rounded-lg px-3 py-2 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        <SquareTerminal size={16} className="shrink-0 text-muted-foreground" />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          {/* A long name gives way, the time stays: beside it from sm, under it on a phone, where
              the row's buttons leave the name too little width to share. */}
          <span className={cn("flex min-w-0 flex-col text-sm font-medium", !compact && "sm:flex-row")}>
            <span className={cn("truncate", session.kind === "ticket" && "font-mono")}>{label}</span>
            <span className={cn("shrink-0 text-xs font-normal whitespace-pre text-muted-foreground", !compact && "sm:text-sm")}>
              {!compact && <span className="hidden sm:inline"> · </span>}
              {showProject && `${session.project ?? "General"} · `}
              {startedLabel(session.createdAt)}
            </span>
          </span>
          {waiting && session.alert && (
            <span className="text-xs text-warning">{session.alert}</span>
          )}
        </span>
        {badge && <StateBadge state={session.state} endReason={session.endReason} host={peered ? (session.host ?? HERE) : null} />}
      </button>
      {ended ? (
        <>
          {canResume(session) && (
            <Button
              variant="ghost"
              size="sm"
              className="h-auto self-center text-muted-foreground pointer-coarse:min-w-10"
              disabled={resume.isPending}
              aria-label="Resume"
              title="Resume"
              onClick={() => resume.mutate()}
            >
              <RotateCcw size={14} />
              {!compact && <span className="hidden sm:inline">Resume</span>}
            </Button>
          )}
          <Button
            variant="ghost"
            size="sm"
            className="h-auto self-center text-muted-foreground pointer-coarse:min-w-10"
            aria-label="Remove"
            title="Remove"
            onClick={() => remove(session)}
          >
            <Trash2 size={14} />
            {!compact && <span className="hidden sm:inline">Remove</span>}
          </Button>
        </>
      ) : null}
    </li>
  );
}
