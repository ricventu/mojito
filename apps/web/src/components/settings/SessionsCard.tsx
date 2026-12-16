import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type { Settings } from "@mojito/shared";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useSettings } from "@/hooks/useSettings";
import { apiJson } from "@/lib/api";
import { qk } from "@/lib/queryKeys";

/** Whether this machine's sessions come back by themselves after a reboot. Written at once, no Save. */
export function SessionsCard() {
  const qc = useQueryClient();
  const settings = useSettings();
  const write = useMutation({
    mutationFn: (resumeAfterReboot: boolean) => apiJson<Settings>("/api/settings", "PUT", { resumeAfterReboot }),
    onSuccess: (next) => qc.setQueryData(qk.settings, next),
    onError: (e) => toast.error(e.message),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Sessions</CardTitle>
        <CardDescription>When this machine restarts, its Claude sessions reopen and wait for you.</CardDescription>
      </CardHeader>
      <CardContent>
        {settings.isError ? (
          <p className="text-sm text-destructive">{settings.error.message}</p>
        ) : !settings.data ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : (
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="resume-after-reboot">Resume sessions after a reboot</Label>
            <Switch
              id="resume-after-reboot"
              checked={write.isPending ? write.variables : settings.data.resumeAfterReboot}
              disabled={write.isPending}
              onCheckedChange={(on) => write.mutate(on)}
            />
          </div>
        )}
      </CardContent>
    </Card>
  );
}
