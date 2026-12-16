/** A group's name on the Services page and how many it lists; no count while the list is not known. */
export function GroupHeading({ name, count }: { name: string; count: number | null }) {
  return (
    <h3 className="px-2 pt-3 pb-1 text-xs font-medium text-muted-foreground">
      {name}
      {count !== null && (
        <span className="font-normal tabular-nums">
          <span aria-hidden> ·</span> {count}
        </span>
      )}
    </h3>
  );
}
