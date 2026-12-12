import { useState } from "react";
import { ChevronRight, Plus, SquareTerminal } from "lucide-react";
import { effectiveCommands, type Command, type SessionMeta, type TicketSummary } from "@mojito/shared";
import { RunCommandSheet } from "@/components/sheets/RunCommandSheet";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { useSettings } from "@/hooks/useSettings";
import { capActive, looseKey, splitLoose, TODO_CAP, type BoardSection } from "@/lib/board";
import { boardClean, menuCommands } from "@/lib/commands";
import { BoardTicketCard } from "./BoardTicketCard";
import { CommandButton } from "./CommandButton";
import { EndedSessions } from "./EndedSessions";
import { LooseSessionRow } from "./LooseSessionRow";
import { ProjectMenu } from "./ProjectMenu";

interface Props {
  section: BoardSection;
  sessions: SessionMeta[];
  /** Whether Todo is capped (`capsTodo`): never while a filter is looking for a match. */
  capTodo: boolean;
  selectedTicket?: string;
  onOpenTicket: (ticket: TicketSummary) => void;
  onDoneTicket: (ticket: TicketSummary) => void;
  onNewTicket: (project?: string) => void;
  onNewSession: (project?: string) => void;
}

/**
 * One project on the list board (a phone, and any board column narrower than the desk): its
 * header with the project's actions, its live loose sessions, its active tickets (Todo capped),
 * a closed Backlog group, then its ended sessions. From `@5xl` the desk (`Desk`) shows the board instead.
 */
export function ProjectSection({ section, sessions, capTodo, selectedTicket, onOpenTicket, onDoneTicket, onNewTicket, onNewSession }: Props) {
  const { project } = section;
  const { loose } = section;
  const name = project ?? "General";
  const settings = useSettings().data;
  const commands = project !== null && settings ? effectiveCommands(settings.commands) : [];
  const clean = project !== null ? boardClean(commands, project) : undefined;
  // The command whose run sheet is open (RIC-622).
  const [running, setRunning] = useState<Command | null>(null);
  const { live, ended } = splitLoose(loose);
  // Todo past `TODO_CAP` waits behind "Show N more", on a plain board only (`capsTodo`).
  const [uncapped, setUncapped] = useState(false);
  const { shown, more } = capTodo && !uncapped ? capActive(section.active, TODO_CAP) : { shown: section.active, more: 0 };
  const card =(ticket: TicketSummary) => (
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

      {/* Live sessions first: an agent at work (or waiting) must not sit under a project's Todo pile. */}
      {live.length > 0 && (
        <ul aria-label={`Sessions in ${name}`} className="flex flex-col gap-2">
          {live.map((s) => (
            // In General, a session of a project not mapped here (a peer's) names its project.
            <LooseSessionRow key={looseKey(s)} session={s} showProject={project === null && s.project !== null} />
          ))}
        </ul>
      )}

      {shown.length > 0 && <ul className="flex flex-col gap-2">{shown.map(card)}</ul>}
      {more > 0 && (
        <button
          type="button"
          onClick={() => setUncapped(true)}
          className="self-start rounded-sm px-1 text-xs font-medium text-muted-foreground underline-offset-2 outline-none hover:text-foreground hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          Show {more} more to do
        </button>
      )}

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

      <EndedSessions ended={ended} label={`Ended sessions in ${name}`} />

      {/* Outside the commands menu: a sheet inside its content would close with it. */}
      {project !== null && running && <RunCommandSheet project={project} command={running} onClose={() => setRunning(null)} />}

      {/* Only a project can be empty (General is dropped then), and only with no filter narrowing the board. */}
      {section.active.length + section.backlog.length + loose.length === 0 && (
        <p className="text-xs text-muted-foreground">No open tickets.</p>
      )}
    </section>
  );
}
