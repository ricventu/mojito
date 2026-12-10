interface Props {
  project: string;
  /** The group's whole size: a capped group still says how many it holds. */
  count: number;
  as?: "h3" | "h4";
}

/**
 * A project's name over its group on the desk (status columns, Backlog, ended sessions): the
 * foreground colour, its count, and a rule to the edge, so where one group starts reads at a glance.
 * Never uppercase.
 */
export function ProjectGroupHeading({ project, count, as: Tag = "h3" }: Props) {
  return (
    <Tag className="flex items-center gap-2 px-1">
      <span className="min-w-0 truncate text-sm font-semibold">{project}</span>
      <span className="text-xs text-muted-foreground tabular-nums">{count}</span>
      <span aria-hidden className="h-px flex-1 bg-border" />
    </Tag>
  );
}
