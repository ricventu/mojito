import { useRef } from "react";
import { flushSync } from "react-dom";
import { ArrowDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { looseKey, type BoardSession } from "@/lib/board";
import { answerOrder } from "@/lib/reply";

/**
 * A phone's way straight to what it is opened for: how many agents have stopped for an answer, the blocked ones
 * before those whose turn is over, and a tap goes to the next, round to the first. The rows never move to the top
 * themselves: one reordering as agents work would move under the thumb.
 */
export function AnswerNext({ live, onReveal }: { live: BoardSession[]; onReveal: (project: string | null) => void }) {
  const last = useRef<string | null>(null);
  const { blocked, order } = answerOrder(live);
  if (order.length === 0) return null;
  const next = () => {
    const at = order.findIndex((s) => looseKey(s) === last.current);
    const session = order[(at + 1) % order.length]!;
    last.current = looseKey(session);
    const row = () => document.querySelector(`[data-answer="${CSS.escape(looseKey(session))}"]`);
    // In a folded project it has no row yet.
    if (!row()) flushSync(() => onReveal(session.project));
    row()?.scrollIntoView({ block: "center", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };
  const label = blocked > 0 ? `${blocked} ${blocked === 1 ? "needs" : "need"} you` : `${order.length} to answer`;
  return (
    <Button variant="secondary" size="sm" className="shrink-0 lg:hidden" aria-label={`${label}, go to the next`} onClick={next}>
      {/* Amber is a blocked agent's alone. */}
      {blocked > 0 && <span aria-hidden className="size-2 rounded-full bg-attention" />}
      {label}
      <ArrowDown />
    </Button>
  );
}
