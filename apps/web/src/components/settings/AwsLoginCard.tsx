import { useState, type ReactNode } from "react";
import { Plus } from "lucide-react";
import type { AwsProfile } from "@mojito/shared";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useAwsProfiles } from "@/hooks/useAwsLogin";
import { usePeers } from "@/hooks/usePeers";
import { awsError, awsIdentity, awsStateLabel } from "@/lib/awsLogin";
import { cn } from "@/lib/utils";
import { AwsLoginSheet } from "./AwsLoginSheet";

/** Settings → AWS login (RIC-661): every profile that uses `aws login`, on this machine and its peers, and new ones. */
export function AwsLoginCard() {
  const peers = usePeers().data;
  const withPeers = (peers?.peers.length ?? 0) > 0;
  return (
    <Card>
      <CardHeader>
        <CardTitle>AWS login</CardTitle>
        <CardDescription>When an AWS CLI session expires, sign in again from here. Then tell the session that needed it to go on.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <Host host={null} machine={withPeers && peers ? peers.self : null} online />
        {peers?.peers.map((p) => (
          <Host key={p.name} host={p.name} machine={p.name} online={p.online} />
        ))}
      </CardContent>
    </Card>
  );
}

interface HostProps {
  host: string | null;
  /** Its name, with peers only: alone there is no other to tell it from. */
  machine: string | null;
  online: boolean;
}

function Host({ host, machine, online }: HostProps) {
  const list = useAwsProfiles(host, online);
  const [open, setOpen] = useState<AwsProfile | "new" | null>(null);

  let body: ReactNode;
  if (!online) body = <Note>Offline</Note>;
  else if (!list.data) body = <Note>{list.error ? awsError(list.error, host) : "Loading…"}</Note>;
  else if (!list.data.available) body = <Note>{list.data.reason}</Note>;
  else if (list.data.profiles.length === 0) body = <Note>No profile here uses aws login.</Note>;
  else {
    body = (
      <>
        {list.error && <Note>Could not refresh: {awsError(list.error, host)}</Note>}
        <ul className="flex flex-col divide-y">
          {list.data.profiles.map((p) => (
            <li key={p.name} className="flex items-center gap-3 py-2">
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-sm font-medium">{p.name}</span>
                <span className="text-xs break-words text-muted-foreground">
                  <span className={cn(p.state === "expired" && "text-warning")}>{awsStateLabel(p)}</span>
                  {p.detail && `: ${p.detail}`}
                  {awsIdentity(p) && ` · ${awsIdentity(p)}`}
                </span>
              </span>
              <Button
                size="sm"
                variant={p.state === "expired" ? "default" : "outline"}
                aria-label={`Log in to ${p.name}${machine ? ` on ${machine}` : ""}`}
                onClick={() => setOpen(p)}
              >
                Log in
              </Button>
            </li>
          ))}
        </ul>
      </>
    );
  }

  return (
    <section aria-label={machine ? `AWS profiles on ${machine}` : "AWS profiles"} className="flex flex-col gap-1">
      {machine && <h3 className="text-xs font-medium text-muted-foreground">{machine}</h3>}
      {body}
      {online && list.data?.available && (
        <Button size="sm" variant="outline" className="mt-1 self-start" aria-label={machine ? `Add profile on ${machine}` : undefined} onClick={() => setOpen("new")}>
          <Plus size={16} /> Add profile
        </Button>
      )}
      {open && (
        <AwsLoginSheet host={host} machine={machine} profile={open === "new" ? null : open} listed={list.data?.available ? list.data.profiles : []} onClose={() => setOpen(null)} />
      )}
    </section>
  );
}

function Note({ children }: { children: ReactNode }) {
  return <p className="text-sm text-muted-foreground">{children}</p>;
}
