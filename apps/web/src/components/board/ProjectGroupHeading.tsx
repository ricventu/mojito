interface Props {
  project: string;
  /** The group's whole size: a capped group still says how many it holds. */
  count: number;
}

/** A project's name over its group of tickets, or of ended sessions. The space above it, not a band, marks where a group starts. */
export function ProjectGroupHeading({ project, count }: Props) {
  return (
    <h4 className="flex items-baseline gap-2">
      <span className="min-w-0 text-sm font-semibold wrap-break-word">{project}</span>
      <span className="text-xs text-muted-foreground tabular-nums">{count}</span>
    </h4>
  );
}
