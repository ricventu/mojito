import { Plus, SquareTerminal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { publishFoot } from "@/lib/publishHeight";

/** Home's two actions along a phone's bottom edge, where a thumb reaches them, paying the home indicator's inset. */
export function PhoneActions({ onNewTicket, onNewSession }: { onNewTicket: () => void; onNewSession: () => void }) {
  return (
    <div
      ref={publishFoot}
      className="fixed inset-x-0 bottom-0 z-10 border-t bg-background pr-[max(1rem,var(--sar))] pb-[max(0.5rem,var(--sab))] pl-[max(1rem,var(--sal))] sm:hidden"
    >
      <div className="flex items-center gap-2 pt-2">
        <Button size="sm" onClick={onNewTicket} className="flex-1">
          <Plus size={14} /> New ticket
        </Button>
        <Button variant="outline" size="sm" onClick={onNewSession} className="flex-1">
          <SquareTerminal size={14} /> New session
        </Button>
      </div>
    </div>
  );
}

/** What Home leaves free at its foot on a phone, under `PhoneActions`: its 40px buttons, its padding, the inset. */
export const PHONE_ACTIONS_SPACE = "max-sm:pb-[calc(3.5rem+max(0.5rem,var(--sab)))]";
