import { Menu, Plus, SquareTerminal } from "lucide-react";
import { Link } from "react-router";
import { useNewSession, useNewTicket } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { PAGES, type PageId } from "@/lib/pages";
import { cn } from "@/lib/utils";

interface Props {
  current?: PageId;
  /** The page's project and host, preselected in both sheets. */
  project?: string | null;
  host?: string | null;
  /** New ticket and New session too, below `sm`: off where the page has them at its foot (Home). */
  actions: boolean;
  className?: string;
}

/** The top bar's pages where it has no room for their names. */
export function PagesMenu({ current, project = null, host = null, actions, className }: Props) {
  const newTicket = useNewTicket();
  const newSession = useNewSession();
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label="Menu" className={cn("shrink-0", className)}>
          <Menu size={18} />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-44">
        {actions && (
          <>
            <DropdownMenuItem className="sm:hidden" onSelect={() => newTicket(project)}>
              <Plus size={16} /> New ticket
            </DropdownMenuItem>
            <DropdownMenuItem className="sm:hidden" onSelect={() => newSession(project, host)}>
              <SquareTerminal size={16} /> New session
            </DropdownMenuItem>
            <DropdownMenuSeparator className="sm:hidden" />
          </>
        )}
        {PAGES.map((page) => (
          <DropdownMenuItem key={page.id} asChild>
            <Link to={page.href} aria-current={page.id === current ? "page" : undefined} className={cn(page.id === current && "bg-selection")}>
              <page.Icon size={16} /> {page.label}
            </Link>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
