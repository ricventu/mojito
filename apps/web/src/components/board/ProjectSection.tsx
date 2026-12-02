import { useState } from "react";
import { ChevronRight, Plus, SquareTerminal } from "lucide-react";
import { effectiveCommands, type Command, type SessionMeta, type TicketSummary } from "@mojito/shared";
import { useAppSidebar } from "@/components/AppShell";
import { RunCommandSheet } from "@/components/sheets/RunCommandSheet";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { useSettings } from "@/hooks/useSettings";
import type { BoardSection } from "@/lib/board";
import { boardClean, menuCommands } from "@/lib/commands";
import { BoardTicketCard } from "./BoardTicketCard";
import { CommandButton } from "./CommandButton";
import { LooseSessions } from "./LooseSessions";
import { ProjectMenu } from "./ProjectMenu";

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
  // A docked sidebar is the list of live sessions: here only the ended ones, which it never shows.
  const docked = useAppSidebar().docked;
  const loose = docked ? section.loose.filter((s) => s.state === "ended") : section.loose;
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

  // General holds only loose sessions: with none left to show, it has nothing to say.
  if (project === null && section.active.length + section.backlog.length + loose.length === 0) return null;

  return (
    <section className="flex flex-col gap-2">
      {/*
        * Three actions at most: Clean (its badge counts what is left to clean), + New ticket, and the
        * project's menu for the rest (New session, Pull, Push, Git graph, Docs, the commands) —
        * the same menu as the desk's rail. General has only New session.
        */}
      <header className="flex items-center gap-1">
        <h2 className="min-w-0 flex-1 truncate text-sm font-semibold">{name}</h2>
        {project !== null ? (
          <>
            {clean && <CommandButton project={project} command={clean} onRun={setRunning} />}
            <Button variant="ghost" size="icon-sm" aria-label={`New ticket in ${name}`} title="New ticket" onClick={() => onNewTicket(project)}>
              <Plus size={16} />
            </Button>
            <ProjectMenu
              project={project}
              commands={menuCommands(commands, project)}
              onRun={setRunning}
              onNewSession={onNewSession}
              sync
            />
          </>
        ) : (
          <Button variant="ghost" size="icon-sm" aria-label={`New session in ${name}`} title="New session" onClick={() => onNewSession()}>
            <SquareTerminal size={16} />
          </Button>
        )}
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

      {loose.length > 0 && <LooseSessions project={name} loose={loose} />}

      {/* Outside the commands menu: a sheet inside its content would close with it. */}
      {project !== null && running && <RunCommandSheet project={project} command={running} onClose={() => setRunning(null)} />}

      {/* Only a project can be empty (General is dropped then), and only with no filter narrowing the board. */}
      {section.active.length + section.backlog.length + loose.length === 0 && (
        <p className="text-xs text-muted-foreground">No open tickets.</p>
      )}
    </section>
  );
}
