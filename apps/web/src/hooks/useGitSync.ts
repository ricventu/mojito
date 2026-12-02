import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { toast } from "sonner";
import type { GitOp, GitSyncResult } from "@mojito/shared";
import { apiJson } from "@/lib/api";
import { gitSyncAction } from "@/lib/gitSync";
import { gitKeys, qk } from "@/lib/queryKeys";

/**
 * A project's Pull and Push, for its buttons and its menu. A conflict comes back as the project's
 * git session, already started by the server, whose terminal opens. One operation at a time per
 * project (the server refuses a second), so callers wait on whichever runs (`isPending`).
 */
export function useGitSync(project: string) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (op: GitOp) => apiJson<GitSyncResult>(`/api/projects/${encodeURIComponent(project)}/${op}`, "POST"),
    onSuccess: (result, op) => {
      // Every outcome moved (or may have moved) the repo, a conflict included: the graph is a
      // snapshot, so this is what keeps an open one honest.
      void qc.invalidateQueries({ queryKey: gitKeys.graphs(null, project) });
      const action = gitSyncAction(op, result);
      if (action.kind === "toast") {
        toast.success(action.message);
        return;
      }
      void qc.invalidateQueries({ queryKey: qk.sessions });
      toast.info(action.message);
      navigate(`/session/${encodeURIComponent(action.sessionId)}`);
    },
    onError: (e, op) => toast.error(`${op === "pull" ? "Pull" : "Push"} failed: ${e instanceof Error ? e.message : String(e)}`),
  });
}
