/** Opens the rest of a capped group, under its own rows. */
export function ShowMore({ count, what, onClick }: { count: number; /** Its group, named where nothing else does. */ what?: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="self-start rounded-sm py-0.5 text-xs font-medium text-muted-foreground underline-offset-2 outline-none hover:text-foreground hover:underline focus-visible:ring-[3px] focus-visible:ring-focus pointer-coarse:min-h-10"
    >
      Show {count} more{what ? ` ${what}` : ""}
    </button>
  );
}
