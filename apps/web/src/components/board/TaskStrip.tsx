import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Check, ChevronRight, Loader2, RotateCcw, X, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import type { TaskRecord, TaskStatus, TicketSummary } from "@mojito/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { apiJson } from "@/lib/api";
import { taskTicket } from "@/lib/board";
import { qk } from "@/lib/queryKeys";
import { cn } from "@/lib/utils";
import { safeHref } from "@/lib/url";

/**
 * Neutral pills with a glyph: sky and emerald are a session's Starting and Running, and a task
 * wearing them read as one. Only Failed takes a colour, the danger tone.
 */
const STATUS: Record<TaskStatus, { label: string; className: string; Icon: LucideIcon | null }> = {
  queued: { label: "Queued", className: "text-muted-foreground", Icon: null },
  running: { label: "Writing", className: "text-muted-foreground", Icon: Loader2 },
  done: { label: "Created", className: "text-muted-foreground", Icon: Check },
  failed: { label: "Failed", className: "border-danger/50 text-danger", Icon: null },
};

interface TaskCardProps {
  task: TaskRecord;
  /** The ticket this task created, when it is on the board: the card then opens its sheet. */
  ticket: TicketSummary | null;
  selected: boolean;
  onOpenTicket: (ticket: TicketSummary) => void;
}

function TaskCard({ task, ticket, selected, onOpenTicket }: TaskCardProps) {
  const qc = useQueryClient();
  const action = useMutation({
    mutationFn: (verb: "retry" | "archive") => apiJson<unknown>(`/api/tasks/${encodeURIComponent(task.id)}/${verb}`, "POST"),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.tasks }),
    onError: (e) => toast.error(e instanceof Error ? e.message : "Action failed"),
  });
  const finished = task.status === "done" || task.status === "failed";
  const look = STATUS[task.status];

  return (
    <li data-ticket-card="" className={cn("rounded-lg border bg-card text-card-foreground", selected && "ring-2 ring-ring")}>
      <Collapsible>
        {/* The note's button stretches over this row; the link and Archive sit above it, each reachable on its own.
            `isolate` keeps their z-10 inside the row: in the page's stacking context they were drawn over the
            sticky toolbar (z-10 as well) when the card scrolled under it (RIC-564). */}
        <div className="relative isolate flex items-start gap-2 px-3 py-2">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge variant="outline" className={look.className}>
                {look.Icon && <look.Icon size={12} className={cn(task.status === "running" && "animate-spin")} />}
                {look.label}
              </Badge>
              <span className="text-xs text-muted-foreground">{task.input.project}</span>
              {task.result && (
                <a
                  href={safeHref(task.result.url)}
                  target="_blank"
                  rel="noreferrer"
                  className="relative z-10 -my-1 py-1 font-mono text-xs underline-offset-2 hover:underline"
                >
                  {task.result.identifier}
                </a>
              )}
            </div>
            {ticket ? (
              <button
                type="button"
                onClick={() => onOpenTicket(ticket)}
                className="cursor-pointer text-left text-sm outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:ring-[3px] focus-visible:after:ring-ring/50"
              >
                <span className="line-clamp-2 break-words">{task.input.note}</span>
              </button>
            ) : (
              <p className="line-clamp-2 text-sm break-words">{task.input.note}</p>
            )}
            {task.status === "failed" && task.error && (
              <p className="text-xs break-words text-danger">{task.error}</p>
            )}
          </div>
          {task.status === "failed" && (
            <Button variant="outline" size="xs" disabled={action.isPending} onClick={() => action.mutate("retry")}>
              <RotateCcw size={12} /> Retry
            </Button>
          )}
          {finished && (
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label="Archive"
              className="relative z-10"
              disabled={action.isPending}
              onClick={() => action.mutate("archive")}
            >
              <X size={14} />
            </Button>
          )}
        </div>
        {task.log.length > 0 && (
          <>
            <CollapsibleTrigger className="group flex w-full items-center gap-1 border-t px-3 py-1 text-xs text-muted-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
              <ChevronRight size={12} className="transition-transform group-data-[state=open]:rotate-90" />
              Log ({task.log.length})
            </CollapsibleTrigger>
            <CollapsibleContent>
              <pre className={cn("max-h-48 overflow-auto border-t px-3 py-2 font-mono text-xs whitespace-pre-wrap break-words")}>
                {task.log.join("\n")}
              </pre>
            </CollapsibleContent>
          </>
        )}
      </Collapsible>
    </li>
  );
}

/**
 * The tasks that created their ticket, folded into one row: each id opens its ticket's sheet once
 * it is on the board (else its Linear page), and Clear archives them all. One card each lingered
 * until each was closed by hand.
 */
function CreatedRow({
  tasks,
  tickets,
  onOpenTicket,
}: {
  tasks: TaskRecord[];
  tickets: TicketSummary[];
  onOpenTicket: (ticket: TicketSummary) => void;
}) {
  const qc = useQueryClient();
  const clear = useMutation({
    mutationFn: (ids: string[]) =>
      Promise.all(ids.map((id) => apiJson<unknown>(`/api/tasks/${encodeURIComponent(id)}/archive`, "POST"))),
    onError: (e) => toast.error(e instanceof Error ? e.message : "Clear failed"),
    onSettled: () => qc.invalidateQueries({ queryKey: qk.tasks }),
  });
  return (
    <li className="flex items-center gap-2 rounded-lg border bg-card px-3 py-1.5 text-sm">
      <Check size={14} className="shrink-0 text-muted-foreground" />
      <span className="shrink-0 text-muted-foreground">Created</span>
      <span className="flex min-w-0 flex-1 flex-wrap gap-x-2">
        {tasks.map((task) => {
          const result = task.result;
          if (!result) return null;
          const ticket = taskTicket(task, tickets);
          return ticket ? (
            <button
              key={task.id}
              type="button"
              data-ticket-card=""
              title={task.input.note}
              onClick={() => onOpenTicket(ticket)}
              className="-my-1 rounded-sm py-1 font-mono text-xs underline-offset-2 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              {result.identifier}
            </button>
          ) : (
            <a
              key={task.id}
              href={safeHref(result.url)}
              target="_blank"
              rel="noreferrer"
              title={task.input.note}
              className="-my-1 py-1 font-mono text-xs underline-offset-2 hover:underline"
            >
              {result.identifier}
            </a>
          );
        })}
      </span>
      <Button variant="ghost" size="xs" className="text-muted-foreground" disabled={clear.isPending} onClick={() => clear.mutate(tasks.map((t) => t.id))}>
        Clear
      </Button>
    </li>
  );
}

/**
 * Background create-ticket tasks that have not been archived: the ones at work or failed as a
 * card each, the created ones folded into one row. Renders nothing without any.
 */
export function TaskStrip({
  tasks,
  tickets,
  selectedTicket,
  onOpenTicket,
}: {
  tasks: TaskRecord[];
  tickets: TicketSummary[];
  selectedTicket?: string;
  onOpenTicket: (ticket: TicketSummary) => void;
}) {
  const unarchived = tasks.filter((t) => !t.archived);
  // A created task with no result cannot be listed by id: it keeps its card.
  const created = unarchived.filter((t) => t.status === "done" && t.result);
  const visible = unarchived.filter((t) => !created.includes(t));
  if (unarchived.length === 0) return null;
  return (
    <ul aria-label="Background tasks" className="flex flex-col gap-2">
      {created.length > 0 && <CreatedRow tasks={created} tickets={tickets} onOpenTicket={onOpenTicket} />}
      {visible.map((t) => {
        const ticket = taskTicket(t, tickets);
        return (
          <TaskCard
            key={t.id}
            task={t}
            ticket={ticket}
            selected={ticket !== null && ticket.identifier === selectedTicket}
            onOpenTicket={onOpenTicket}
          />
        );
      })}
    </ul>
  );
}
