import type { ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { useDockerList } from "@/hooks/useDocker";
import { groupContainers, hostListView } from "@/lib/docker";
import { cn } from "@/lib/utils";
import { ContainerRow } from "./ContainerRow";
import { StackRow } from "./StackRow";

interface Props {
  /** A peer's name; null = this instance. */
  host: string | null;
  /** The band's name; none without peers (one host, no band). */
  band: string | null;
  online: boolean;
}

/**
 * One instance's containers under a band naming it, as the sidebar's hosts: sticky, uppercase,
 * an offline peer its band alone, dimmed, and never asked.
 */
export function DockerHost({ host, band, online }: Props) {
  const list = useDockerList(host, online);
  const answer = list.data;
  const count = answer?.available ? answer.containers.length : null;

  return (
    <section aria-label={band ? `Docker on ${band}` : "Docker"} className="pb-4">
      {band && (
        <h2
          className={cn(
            "sticky top-[calc(var(--sat)+3.25rem)] z-[5] flex h-9 items-center gap-2 border-y bg-muted px-4 text-xs font-semibold tracking-wide uppercase",
            !online && "text-muted-foreground",
          )}
        >
          <span className="min-w-0 truncate">{band}</span>
          {online ? (
            count !== null && (
              <span className="ml-auto font-normal text-muted-foreground tabular-nums">
                {count}
                <span className="sr-only"> containers</span>
              </span>
            )
          ) : (
            <span className="shrink-0 font-normal tracking-normal normal-case">· offline</span>
          )}
        </h2>
      )}
      {online && <Body host={host} list={list} />}
    </section>
  );
}

function Body({ host, list }: { host: string | null; list: ReturnType<typeof useDockerList> }) {
  const view = hostListView({ data: list.data, error: list.error }, host);
  if (view.kind === "loading") {
    return (
      <Note>
        <Loader2 size={16} className="animate-spin" aria-label="Loading" />
      </Note>
    );
  }
  if (view.kind === "error") return <Note>{view.message}</Note>;
  if (view.kind === "off") return <Note>{view.reason}</Note>;
  if (view.kind === "empty") return <Note>No containers</Note>;

  const all = view.containers;
  const { stacks, loose } = groupContainers(all);
  return (
    <div className="px-2">
      {view.stale && <p className="px-2 pt-2 text-xs text-muted-foreground">{view.stale}</p>}
      <ul>
        {stacks.map((s) => (
          <StackRow key={s.name} host={host} stack={s} all={all} />
        ))}
      </ul>
      {loose.length > 0 && (
        <>
          <h3 className="px-2 pt-3 pb-1 text-xs font-medium text-muted-foreground">No stack</h3>
          <ul className="divide-y">
            {loose.map((c) => (
              <ContainerRow key={c.id} host={host} container={c} all={all} />
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function Note({ children }: { children: ReactNode }) {
  return <p className="flex items-center gap-2 px-4 py-3 text-sm text-muted-foreground">{children}</p>;
}
