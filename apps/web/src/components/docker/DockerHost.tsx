import type { ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { useDevServers } from "@/hooks/useDevServers";
import { useDockerList } from "@/hooks/useDocker";
import { groupContainers, hostListView } from "@/lib/docker";
import { cn } from "@/lib/utils";
import { ContainerRow } from "./ContainerRow";
import { DevServers } from "./DevServers";
import { MachineLoad } from "./MachineLoad";
import { StackRow } from "./StackRow";

interface Props {
  /** A peer's name; null = this instance. */
  host: string | null;
  /** The band's name; none without peers (one host, no band). */
  band: string | null;
  /** The peer's url, for its dev servers' Open; null for this instance. */
  peerUrl: string | null;
  online: boolean;
}

/**
 * One instance's load, containers and dev servers under a band naming it, as the sidebar's hosts: sticky,
 * uppercase, an offline peer its band alone, dimmed, and never asked.
 */
export function DockerHost({ host, band, peerUrl, online }: Props) {
  const list = useDockerList(host, online);
  const servers = useDevServers(host, online);
  const containers = list.data?.available ? list.data.containers.length : null;
  const devServers = servers.data?.available ? servers.data.servers.length : null;
  const count = containers === null && devServers === null ? null : (containers ?? 0) + (devServers ?? 0);

  return (
    <section aria-label={band ? `Services on ${band}` : "Services"} className="pb-4">
      {band && (
        <h2
          className={cn(
            "sticky top-[var(--top-bar)] z-[5] flex h-9 items-center gap-2 border-y bg-muted px-4 text-xs font-semibold tracking-wide uppercase",
            !online && "text-muted-foreground",
          )}
        >
          <span className="min-w-0 truncate">{band}</span>
          {online ? (
            count !== null && (
              <span className="ml-auto font-normal text-muted-foreground tabular-nums">
                {count}
                <span className="sr-only"> containers and dev servers</span>
              </span>
            )
          ) : (
            <span className="shrink-0 font-normal tracking-normal normal-case">· offline</span>
          )}
        </h2>
      )}
      {online && (
        <>
          <MachineLoad host={host} />
          <Containers host={host} list={list} />
          <DevServers host={host} peerUrl={peerUrl} list={servers} />
        </>
      )}
    </section>
  );
}

function Containers({ host, list }: { host: string | null; list: ReturnType<typeof useDockerList> }) {
  const view = hostListView({ data: list.data, error: list.error }, host);
  let body: ReactNode;
  if (view.kind === "loading") {
    body = (
      <Note>
        <Loader2 size={16} className="animate-spin" aria-label="Loading" />
      </Note>
    );
  } else if (view.kind === "error") body = <Note>{view.message}</Note>;
  else if (view.kind === "off") body = <Note>{view.reason}</Note>;
  else if (view.kind === "empty") body = <Note>No containers</Note>;
  else {
    const all = view.containers;
    const { stacks, loose } = groupContainers(all);
    body = (
      <>
        {view.stale && <p className="px-2 pb-1 text-xs text-muted-foreground">{view.stale}</p>}
        <ul>
          {stacks.map((s) => (
            <StackRow key={s.name} host={host} stack={s} all={all} />
          ))}
        </ul>
        {loose.length > 0 && (
          <>
            <h4 className="px-2 pt-3 pb-1 text-xs text-muted-foreground">No stack</h4>
            <ul className="divide-y">
              {loose.map((c) => (
                <ContainerRow key={c.id} host={host} container={c} all={all} />
              ))}
            </ul>
          </>
        )}
      </>
    );
  }

  return (
    <div className="px-2">
      <h3 className="px-2 pt-3 pb-1 text-xs font-medium text-muted-foreground">Containers</h3>
      {body}
    </div>
  );
}

function Note({ children }: { children: ReactNode }) {
  return <p className="flex items-center gap-2 px-2 py-2 text-sm text-muted-foreground">{children}</p>;
}
