import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type { ScheduleBody, ScheduleView, SchedulesAnswer } from "@mojito/shared";
import { apiFetch, apiJson } from "@/lib/api";
import { hostApi } from "@/lib/host";
import { scheduleKeys } from "@/lib/queryKeys";
import { moveSchedule, scheduleError, schedulePath, schedulesPath } from "@/lib/schedules";
import { usePeers } from "@/hooks/usePeers";

const POLL_MS = 30_000;

/** One host's schedules, re-read every 30 s while visible. Off (`enabled` false) for an offline peer. */
export function useScheduleList(host: string | null, enabled: boolean) {
  return useQuery({
    queryKey: scheduleKeys.list(host),
    queryFn: () => apiFetch<SchedulesAnswer>(hostApi(host, schedulesPath)),
    enabled,
    refetchInterval: POLL_MS,
    refetchIntervalInBackground: false,
    retry: false,
  });
}

export interface SaveScheduleVars {
  /** Absent = create. */
  id?: string;
  body: ScheduleBody;
}

/** Create or update on one host. */
export function useSaveSchedule(host: string | null) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, SaveScheduleVars>({
    mutationFn: ({ id, body }) => apiJson(hostApi(host, id ? schedulePath(id) : schedulesPath), "POST", body),
    onError: (e) => toast.error(scheduleError(e, host)),
    onSettled: () => qc.invalidateQueries({ queryKey: scheduleKeys.list(host) }),
  });
}

/** The row's switch: the same update with `enabled` flipped. */
export function useToggleSchedule(host: string | null) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, ScheduleView>({
    mutationFn: (s) =>
      apiJson(hostApi(host, schedulePath(s.id)), "POST", {
        project: s.project,
        commandId: s.commandId,
        time: s.time,
        days: s.days,
        enabled: !s.enabled,
      }),
    onError: (e) => toast.error(scheduleError(e, host)),
    onSettled: () => qc.invalidateQueries({ queryKey: scheduleKeys.list(host) }),
  });
}

export function useRemoveSchedule(host: string | null) {
  const qc = useQueryClient();
  return useMutation<unknown, Error, string>({
    mutationFn: (id) => apiJson(hostApi(host, `${schedulePath(id)}/remove`), "POST"),
    onError: (e) => toast.error(scheduleError(e, host)),
    onSettled: () => qc.invalidateQueries({ queryKey: scheduleKeys.list(host) }),
  });
}

export interface MoveScheduleVars {
  schedule: ScheduleView;
  from: string | null;
  to: string | null;
}

/** Move to another node: create there, then remove here. Both lists are re-read whatever happens. */
export function useMoveSchedule() {
  const qc = useQueryClient();
  const self = usePeers().data?.self;
  const name = (host: string | null) => host ?? self ?? "This node";
  return useMutation<"moved" | "copied", Error, MoveScheduleVars>({
    mutationFn: ({ schedule, from, to }) =>
      moveSchedule(schedule, from, to, (path, body) => apiJson(path, "POST", body)),
    onSuccess: (result, { from, to }) => {
      if (result === "copied") toast.warning(`Now on ${name(to)}, but still on ${name(from)}: delete it there`);
      else toast.success(`Moved to ${name(to)}`);
    },
    onError: (e, { to }) => toast.error(scheduleError(e, to)),
    onSettled: (_r, _e, { from, to }) => {
      qc.invalidateQueries({ queryKey: scheduleKeys.list(from) });
      qc.invalidateQueries({ queryKey: scheduleKeys.list(to) });
    },
  });
}
