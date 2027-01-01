import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import { useWaiting } from "@/hooks/useWaiting";
import { sessionHref } from "@/lib/host";
import { sessionName } from "@/lib/sidebar";
import { DETAIL_CLASS } from "./styles";
import { cn } from "@/lib/utils";

/** The keys that work on the list, for who has nothing open yet. */
const KEYS = [
  ["J", "K", "Move through the list"],
  ["Enter", null, "Open beside it"],
  ["R", null, "Reply to an agent"],
  ["⌘", "K", "Go to anything"],
] as const;

/** The desktop's empty half: the agent waiting longest, one press away, and the keys. */
export function NothingOpen() {
  const first = useWaiting()[0];
  const name = first && (first.session.ticket ?? sessionName(first.session));
  return (
    <main className={cn(DETAIL_CLASS, "flex flex-col items-center justify-center gap-6 p-8 text-sm")}>
      {first ? (
        <div className="flex max-w-sm flex-col items-center gap-3 text-center">
          <p className="text-pretty">
            {name} needs you{first.session.alert ? `: ${first.session.alert}` : "."}
          </p>
          <Button asChild>
            <Link to={sessionHref(first.host, first.session.id)}>Open {name}</Link>
          </Button>
        </div>
      ) : (
        <p className="text-muted-foreground">Pick a session or a ticket to open it here.</p>
      )}
      <dl className="grid grid-cols-[auto_auto] items-center gap-x-4 gap-y-2 text-muted-foreground">
        {KEYS.map(([a, b, label]) => (
          <div key={label} className="contents">
            <dt className="flex justify-end gap-1">
              {[a, b].map((k) => k && <kbd key={k} className="min-w-6 rounded border px-1.5 text-center text-xs leading-5">{k}</kbd>)}
            </dt>
            <dd>{label}</dd>
          </div>
        ))}
      </dl>
    </main>
  );
}
