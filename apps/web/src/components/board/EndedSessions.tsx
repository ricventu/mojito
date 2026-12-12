import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import type { SessionMeta } from "@mojito/shared";
import { Button } from "@/components/ui/button";
import { apiFetch } from "@/lib/api";
import { byProject, looseKey } from "@/lib/board";
import { qk } from "@/lib/queryKeys";
import { cn } from "@/lib/utils";
import { LooseSessionRow } from "./LooseSessionRow";
import { ProjectGroupHeading } from "./ProjectGroupHeading";
import { SECTION_HEADING } from "./styles";

/** How long "Remove all" waits for the confirming second tap. */
const CONFIRM_MS = 4000;

/**
 * Ended sessions under a heading that removes them all — two taps, since a removed session can
 * no longer be resumed. `label` names the group for assistive tech ("Ended sessions in Mojito").
 */
export function EndedSessions({
  ended,
  label,
  compact = false,
  groupByProject = false,
}: {
  ended: SessionMeta[];
  label: string;
  compact?: boolean;
  /** Under project headings: the desk's Sessions list mixes every project's. */
  groupByProject?: boolean;
}) {
  const qc = useQueryClient();
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    if (!confirming) return;
    const timer = setTimeout(() => setConfirming(false), CONFIRM_MS);
    return () => clearTimeout(timer);
  }, [confirming]);

  const removeAll = useMutation({
    mutationFn: async (ids: string[]) => {
      const results = await Promise.allSettled(
        ids.map((id) => apiFetch<unknown>(`/api/sessions/${encodeURIComponent(id)}`, { method: "DELETE" })),
      );
      return results.filter((r) => r.status === "rejected").length;
    },
    onSuccess: (failed, ids) => {
      if (failed > 0) toast.error(`${failed} of ${ids.length} sessions could not be removed`);
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Remove failed"),
    onSettled: () => {
      setConfirming(false);
      return qc.invalidateQueries({ queryKey: qk.sessions });
    },
  });

  if (ended.length === 0) return null;
  const rows = (sessions: SessionMeta[]) => (
    <ul className="flex flex-col gap-2">
      {sessions.map((s) => (
        <LooseSessionRow key={looseKey(s)} session={s} compact={compact} />
      ))}
    </ul>
  );
  return (
    <section aria-label={label} className="flex flex-col gap-2">
      <header className="flex items-center gap-2 pt-1">
        {/* On the desk a part of its own, headed like Sessions and Backlog; in a project, like its Backlog. */}
        {groupByProject ? (
          <h3 className={cn(SECTION_HEADING, "flex-1")}>
            Ended <span className="font-normal text-muted-foreground tabular-nums">{ended.length}</span>
          </h3>
        ) : (
          <h3 className="flex-1 text-xs font-medium text-muted-foreground">
            Ended <span className="tabular-nums">{ended.length}</span>
          </h3>
        )}
        <Button
          variant={confirming ? "destructive" : "ghost"}
          size="sm"
          className={confirming ? undefined : "text-muted-foreground"}
          disabled={removeAll.isPending}
          onClick={() => (confirming ? removeAll.mutate(ended.map((s) => s.id)) : setConfirming(true))}
        >
          <Trash2 size={14} />
          {confirming ? `Remove ${ended.length}?` : "Remove all"}
        </Button>
      </header>
      {groupByProject ? (
        <div className="flex flex-col gap-6">
          {byProject(ended).map((group) => (
            <section key={group.project ?? ""} aria-label={`Ended in ${group.project ?? "General"}`} className="flex flex-col gap-2">
              <ProjectGroupHeading as="h4" project={group.project ?? "General"} count={group.sessions.length} />
              {rows(group.sessions)}
            </section>
          ))}
        </div>
      ) : (
        rows(ended)
      )}
    </section>
  );
}
