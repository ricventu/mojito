import type { ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { useDevServers } from "@/hooks/useDevServers";
import { devServersView } from "@/lib/devServers";
import { DevServerRow } from "./DevServerRow";
import { GroupHeading } from "./GroupHeading";

interface Props {
  host: string | null;
  /** The peer's url (its Open links use its hostname); null for this instance. */
  peerUrl: string | null;
  list: ReturnType<typeof useDevServers>;
}

/** A host's listening php/node processes, under the containers. */
export function DevServers({ host, peerUrl, list }: Props) {
  const view = devServersView({ data: list.data, error: list.error }, host);
  const open = { peerUrl, browserHost: window.location.hostname };

  let body: ReactNode;
  if (view.kind === "loading") body = <Note><Loader2 size={16} className="animate-spin" aria-label="Loading" /></Note>;
  else if (view.kind === "error") body = <Note>{view.message}</Note>;
  else if (view.kind === "off") body = <Note>{view.reason}</Note>;
  else if (view.kind === "empty") body = <Note>No php or node server listening</Note>;
  else {
    body = (
      <>
        {view.stale && <p className="px-2 pb-1 text-xs text-muted-foreground">{view.stale}</p>}
        <ul className="divide-y">
          {view.servers.map((s) => (
            <DevServerRow key={s.pid} host={host} server={s} open={open} />
          ))}
        </ul>
      </>
    );
  }

  return (
    <div className="px-2">
      <GroupHeading name="Dev servers" count={list.data?.available ? list.data.servers.length : null} />
      {body}
    </div>
  );
}

function Note({ children }: { children: ReactNode }) {
  return <p className="flex items-center gap-2 px-2 py-2 text-sm text-muted-foreground">{children}</p>;
}
