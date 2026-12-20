import { useState, type ReactNode } from "react";
import { Plus } from "lucide-react";
import type { DoctlAccount } from "@mojito/shared";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useDoctlAccounts } from "@/hooks/useDoctlLogin";
import { usePeers } from "@/hooks/usePeers";
import { doctlError, doctlIdentity, doctlStateLabel } from "@/lib/doctlLogin";
import { cn } from "@/lib/utils";
import { DoctlLoginSheet } from "./DoctlLoginSheet";

/** Settings → DigitalOcean login: doctl's accounts on this machine and its peers, and new ones. */
export function DoctlLoginCard() {
  const peers = usePeers().data;
  const withPeers = (peers?.peers.length ?? 0) > 0;
  return (
    <Card>
      <CardHeader>
        <CardTitle>DigitalOcean login</CardTitle>
        <CardDescription>When doctl can no longer sign in to DigitalOcean, sign in again from here. Then tell the session that needed it to go on.</CardDescription>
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
  const list = useDoctlAccounts(host, online);
  const [open, setOpen] = useState<DoctlAccount | "new" | null>(null);

  let body: ReactNode;
  if (!online) body = <Note>Offline</Note>;
  else if (!list.data) body = <Note>{list.error ? doctlError(list.error, host) : "Loading…"}</Note>;
  else if (!list.data.available) body = <Note>{list.data.reason}</Note>;
  else {
    body = (
      <>
        {list.error && <Note>Could not refresh: {doctlError(list.error, host)}</Note>}
        <ul className="flex flex-col divide-y">
          {list.data.accounts.map((a) => (
            <li key={a.name} className="flex items-center gap-3 py-2">
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-sm font-medium">
                  {a.name}
                  {a.current && <span className="font-normal text-muted-foreground"> · used by default</span>}
                </span>
                <span className="text-xs break-words text-muted-foreground">
                  <span className={cn(a.state === "expired" && "text-warning")}>{doctlStateLabel(a)}</span>
                  {a.detail && `: ${a.detail}`}
                  {doctlIdentity(a) && ` · ${doctlIdentity(a)}`}
                </span>
              </span>
              <Button
                size="sm"
                variant={a.state === "expired" ? "default" : "outline"}
                aria-label={`Log in to ${a.name}${machine ? ` on ${machine}` : ""}`}
                onClick={() => setOpen(a)}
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
    <section aria-label={machine ? `DigitalOcean accounts on ${machine}` : "DigitalOcean accounts"} className="flex flex-col gap-1">
      {machine && <h3 className="text-xs font-medium text-muted-foreground">{machine}</h3>}
      {body}
      {online && list.data?.available && (
        <Button size="sm" variant="outline" className="mt-1 self-start" aria-label={machine ? `Add account on ${machine}` : undefined} onClick={() => setOpen("new")}>
          <Plus size={16} /> Add account
        </Button>
      )}
      {open && (
        <DoctlLoginSheet host={host} machine={machine} account={open === "new" ? null : open} listed={list.data?.available ? list.data.accounts : []} onClose={() => setOpen(null)} />
      )}
    </section>
  );
}

function Note({ children }: { children: ReactNode }) {
  return <p className="text-sm text-muted-foreground">{children}</p>;
}
