interface Props {
  project: string;
  /** The group's whole size: a capped group still says how many it holds. */
  count: number;
  as?: "h3" | "h4";
}

/**
 * A project's name over its group on the desk (status columns, Backlog, ended sessions): the
 * band in the `group` tint the width of the group, with its count, so where one group starts reads
 * at a glance. Never uppercase.
 */
export function ProjectGroupHeading({ project, count, as: Tag = "h3" }: Props) {
  return (
    <Tag className="flex items-center gap-2 rounded-md bg-group-fill/15 px-2 py-1 text-group dark:bg-group-fill/20">
      <span className="min-w-0 truncate text-sm font-semibold">{project}</span>
      <span className="text-xs tabular-nums">{count}</span>
    </Tag>
  );
}
