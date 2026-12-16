import { useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, TriangleAlert } from "lucide-react";
import { useMachine } from "@/hooks/useMachine";
import { heldError, machineError, machineView, type Gauge, type MachineView } from "@/lib/machine";
import { cn } from "@/lib/utils";

const UNREAD: MachineView = { cpu: null, memory: null, disk: null, network: null };

/**
 * How loaded a host is, above what runs on it: four readings, in a row or two by two. Until the first
 * answer the same four stand empty, so the lists under them do not move. The bars are neutral: only
 * a memory or a disk nearly full takes the warning tone.
 */
export function MachineLoad({ host }: { host: string | null }) {
  const query = useMachine(host, true);
  const [held, setHeld] = useState<unknown>(null);
  const error = heldError(held, query);
  if (error !== held) setHeld(error);
  const { data } = query;
  if (!data && error) return <p className="px-4 pt-3 text-sm text-muted-foreground">{machineError(error, host)}</p>;
  const view = data ? machineView(data) : UNREAD;

  return (
    <div className="@container px-4 pt-3 pb-2">
      <dl className="grid grid-cols-2 gap-x-6 gap-y-4 @2xl:grid-cols-4" aria-busy={!data}>
        <GaugeReading label="CPU" gauge={view.cpu} read={!!data} detailTitle="Load average over 1, 5 and 15 minutes" />
        <GaugeReading label="Memory" gauge={view.memory} read={!!data} />
        <GaugeReading label="Disk" gauge={view.disk} read={!!data} />
        <Reading label="Network">
          {view.network ? (
            <>
              <Rate icon={<ArrowDown size={14} />} name="Received" value={view.network.received} />
              <Rate icon={<ArrowUp size={14} />} name="Sent" value={view.network.sent} />
            </>
          ) : (
            <Unread read={!!data} />
          )}
        </Reading>
      </dl>
      {data && error !== null && <p className="pt-2 text-xs text-muted-foreground">Could not refresh: {machineError(error, host)}</p>}
    </div>
  );
}

function Reading({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-h-[4.25rem] min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

interface GaugeProps {
  label: string;
  gauge: Gauge | null;
  read: boolean;
  /** The detail's tooltip, when it needs explaining. */
  detailTitle?: string;
}

function GaugeReading({ label, gauge, read, detailTitle }: GaugeProps) {
  return (
    <Reading label={label}>
      {gauge ? (
        <span className="flex items-center gap-1.5 font-semibold tabular-nums">
          {gauge.value}
          {gauge.beside && <span className="truncate text-xs font-normal text-muted-foreground">{gauge.beside}</span>}
          {gauge.tight && <TriangleAlert size={14} className="shrink-0 text-warning" role="img" aria-label="Nearly full" />}
        </span>
      ) : (
        <Unread read={read} />
      )}
      {/* The figures beside it say the same: the bar is for the eye alone. */}
      <span aria-hidden className="mt-1 mb-1.5 block h-1 overflow-hidden rounded-full bg-foreground/10">
        <span
          className={cn(
            "block h-full rounded-full transition-[width] duration-500 motion-reduce:transition-none",
            gauge?.tight ? "bg-warning" : "bg-foreground/60",
          )}
          style={{ width: `${gauge?.percent ?? 0}%` }}
        />
      </span>
      {gauge && (
        <span className="block truncate text-xs text-muted-foreground tabular-nums" title={detailTitle}>
          {gauge.detail}
        </span>
      )}
    </Reading>
  );
}

function Rate({ icon, name, value }: { icon: ReactNode; name: string; value: string }) {
  return (
    <span className="flex items-center gap-1.5 font-semibold tabular-nums">
      <span aria-hidden className="text-muted-foreground">
        {icon}
      </span>
      <span className="sr-only">{name}</span>
      {value}
    </span>
  );
}

/** No figure: not answered yet, or one this machine could not read. */
function Unread({ read }: { read: boolean }) {
  return <span className="block text-muted-foreground">{read ? "Not available" : <span className="sr-only">Loading</span>}&nbsp;</span>;
}
