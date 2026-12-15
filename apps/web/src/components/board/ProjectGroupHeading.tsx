import type { ReactNode } from "react";

interface Props {
  project: string;
  /** The group's whole size: a capped group still says how many it holds. */
  count: number;
  /** What can be done to the project, at the heading's right edge (`HeadingActions`). */
  actions?: ReactNode;
}

/** A project's name over its group of tickets, or of ended sessions. The space above it, not a band, marks where a group starts. */
export function ProjectGroupHeading({ project, count, actions }: Props) {
  const name = (
    <h4 className="flex min-w-0 items-baseline gap-2">
      <span className="min-w-0 text-sm font-semibold wrap-break-word">{project}</span>
      <span className="text-xs text-muted-foreground tabular-nums">{count}</span>
    </h4>
  );
  if (!actions) return name;
  return (
    <div className="@container/heading">
      {/* The buttons reach into the space around the name: the heading stays as close to its cards as a plain one. */}
      <div className="-my-1 flex items-center justify-between gap-2">
        {name}
        <div className="-mr-2 flex shrink-0">{actions}</div>
      </div>
    </div>
  );
}
