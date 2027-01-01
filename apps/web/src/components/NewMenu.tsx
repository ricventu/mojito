import { Plus, SquareTerminal, SquarePen } from "lucide-react";
import { useNewSession, useNewTicket } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

/** The two things one can start, behind one button: a phone's header, and the rail. */
export function NewMenu({ project, quiet, className }: { project?: string | null; quiet?: boolean; className?: string }) {
  const newTicket = useNewTicket();
  const newSession = useNewSession();
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        {quiet ? (
          <Button variant="ghost" size="icon-sm" aria-label="New" className={className}>
            <Plus />
          </Button>
        ) : (
          <Button size="sm" className={className}>
            <Plus /> New
          </Button>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-44">
        <DropdownMenuItem onSelect={() => newTicket(project)}>
          <SquarePen size={16} /> New ticket
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => newSession(project)}>
          <SquareTerminal size={16} /> New session
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
