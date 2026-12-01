import { isLive, type DockerContainer } from "@mojito/shared";
import { containerActions, portLabel, shortName } from "@/lib/docker";
import { cn } from "@/lib/utils";
import { DockerActions } from "./DockerActions";

interface Props {
  host: string | null;
  container: DockerContainer;
  all: DockerContainer[];
}

/** One container: its name (without its stack), image, Docker's status, published ports, actions. */
export function ContainerRow({ host, container: c, all }: Props) {
  const live = isLive(c.state);
  return (
    <li className="flex items-center gap-2 py-2 pr-1 pl-3">
      <span
        aria-hidden
        className={cn("size-2 shrink-0 rounded-full", live ? "bg-emerald-500" : "bg-muted-foreground/40")}
      />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-sm font-medium" title={c.name}>
          {shortName(c.name, c.stack)}
        </span>
        <span className="truncate text-xs text-muted-foreground" title={c.image}>
          {c.status}
          <span className="max-sm:hidden"> · {c.image}</span>
        </span>
        {c.ports.length > 0 && (
          <span className="flex flex-wrap gap-1">
            {c.ports.map((p) => (
              <span key={`${p.public}/${p.private}/${p.type}`} className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] tabular-nums">
                {portLabel(p)}
              </span>
            ))}
          </span>
        )}
      </div>
      <DockerActions
        host={host}
        target={{ kind: "container", id: c.id }}
        label={c.name}
        actions={containerActions(c)}
        targets={[c]}
        all={all}
        detail={c.image}
      />
    </li>
  );
}
