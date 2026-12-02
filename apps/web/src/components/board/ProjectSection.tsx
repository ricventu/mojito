import { useState } from "react";
import { ChevronRight, FileText, GitGraph, Plus, SquareTerminal } from "lucide-react";
import { Link } from "react-router";
import { effectiveCommands, type Command, type SessionMeta, type TicketSummary } from "@mojito/shared";
import { RunCommandSheet } from "@/components/sheets/RunCommandSheet";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { useSettings } from "@/hooks/useSettings";
import type { BoardSection } from "@/lib/board";
import { boardClean, menuCommands } from "@/lib/commands";
import { docsHref } from "@/lib/docs/url";
import { gitHref } from "@/lib/git/url";
import { BoardTicketCard } from "./BoardTicketCard";
import { CommandButton } from "./CommandButton";
import { CommandsMenu } from "./CommandsMenu";
import { GitButtons } from "./GitButtons";
import { LooseSessions } from "./LooseSessions";

interface Props {
  section: BoardSection;
  sessions: SessionMeta[];
  selectedTicket?: string;
  onOpenTicket: (ticket: TicketSummary) => void;
  onDoneTicket: (ticket: TicketSummary) => void;
  onNewTicket: (project?: string) => void;
  onNewSession: (project?: string) => void;
}

/**
 * One project on the list board (a phone, and any board column narrower than the desk): its
 * header with the project's actions, its active tickets, a closed Backlog group, then its loose
 * sessions (a plain list). From `@5xl` the desk (`Desk`) shows the board instead.
 */
export function ProjectSection({ section, sessions, selectedTicket, onOpenTicket, onDoneTicket, onNewTicket, onNewSession }: Props) {
  const { project } = section;
  const name = project ?? "General";
  const settings = useSettings().data;
  const commands = project !== null && settings ? effectiveCommands(settings.commands) : [];
  const clean = project !== null ? boardClean(commands, project) : undefined;
  // The command whose run sheet is open (RIC-622).
  const [running, setRunning] = useState<Command | null>(null);
  const card = (ticket: TicketSummary) => (
    <BoardTicketCard
      key={ticket.identifier}
      ticket={ticket}
      sessions={sessions}
      selected={ticket.identifier === selectedTicket}
      onOpen={onOpenTicket}
      onDone={onDoneTicket}
    />
  );

  return (
    <section className="flex flex-col gap-2">
      {/* No gap on a phone: six 40px touch targets side by side still leave the name room at 375px. */}
      <header className="flex items-center sm:gap-2">
        <h2 className="min-w-0 flex-1 truncate text-sm font-semibold">{name}</h2>
        {project !== null && (
          <Button asChild variant="ghost" size="icon-sm" className="hidden sm:inline-flex">
            <Link to={gitHref(project)} aria-label={`Git graph of ${project}`} title="Git graph">
              <GitGraph size={16} />
            </Link>
          </Button>
        )}
        {project !== null && (
          <Button asChild variant="ghost" size="icon-sm" className="hidden sm:inline-flex">
            <Link to={docsHref(project)} aria-label={`Docs of ${project}`} title="Docs">
              <FileText size={16} />
            </Link>
          </Button>
        )}
        {project !== null && <GitButtons project={project} />}
        {project !== null && clean && <CommandButton project={project} command={clean} onRun={setRunning} />}
        {project !== null && <CommandsMenu project={project} commands={menuCommands(commands, project)} onRun={setRunning} />}
        {project !== null && (
          <Button variant="ghost" size="icon-sm" aria-label={`New ticket in ${name}`} onClick={() => onNewTicket(project)}>
            <Plus size={16} />
          </Button>
        )}
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`New session in ${name}`}
          onClick={() => onNewSession(project ?? undefined)}
        >
          <SquareTerminal size={16} />
        </Button>
      </header>

      {section.active.length > 0 && <ul className="flex flex-col gap-2">{section.active.map(card)}</ul>}

      {section.backlog.length > 0 && (
        <Collapsible key={String(section.backlogOpen)} defaultOpen={section.backlogOpen} className="group/backlog">
          <CollapsibleTrigger className="flex w-full items-center gap-1 py-1 text-xs font-medium text-muted-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
            <ChevronRight size={14} className="transition-transform group-data-[state=open]/backlog:rotate-90" />
            Backlog ({section.backlog.length})
          </CollapsibleTrigger>
          <CollapsibleContent>
            <ul className="flex flex-col gap-2 pt-1">{section.backlog.map(card)}</ul>
          </CollapsibleContent>
        </Collapsible>
      )}

      {section.loose.length > 0 && <LooseSessions project={name} loose={section.loose} />}

      {/* Outside the commands menu: a sheet inside its content would close with it. */}
      {project !== null && running && <RunCommandSheet project={project} command={running} onClose={() => setRunning(null)} />}

      {/* Only a project can be empty (General is dropped then), and only with no filter narrowing the board. */}
      {section.active.length + section.backlog.length + section.loose.length === 0 && (
        <p className="text-xs text-muted-foreground">No open tickets.</p>
      )}
    </section>
  );
}
