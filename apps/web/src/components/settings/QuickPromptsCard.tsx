import { useState } from "react";
import { ArrowDown, ArrowUp, Plus } from "lucide-react";
import type { QuickPrompt } from "@mojito/shared";
import { QuickPromptSheet } from "@/components/QuickPromptSheet";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { usePeers } from "@/hooks/usePeers";
import { useProjects } from "@/hooks/useProjects";
import { useQuickPrompts } from "@/hooks/useQuickPrompts";
import { excludedNote } from "@/lib/commandForm";
import { quickPromptGroups } from "@/lib/quickPrompts";

/**
 * The quick prompts a session's lightning button lists (RIC-660, RIC-671), grouped as the commands are.
 * A row opens the form, which also deletes; the order is this machine's own.
 */
export function QuickPromptsCard() {
  const { items, error, move } = useQuickPrompts();
  const projects = useProjects().data?.map((p) => p.name);
  const withPeers = (usePeers().data?.peers.length ?? 0) > 0;
  // `undefined` = closed, `null` = adding, a prompt = editing it.
  const [editing, setEditing] = useState<QuickPrompt | null | undefined>(undefined);
  // Until the projects are read none is said to be missing.
  const groups = quickPromptGroups(items ?? [], projects ?? (items ?? []).flatMap((i) => i.project ?? []));

  return (
    <Card>
      <CardHeader>
        <CardTitle>Quick prompts</CardTitle>
        <CardDescription>
          Phrases and slash commands to insert into an open session, from its lightning button. Nothing is sent until you
          press Enter there.{withPeers && " Shared with your other machines."}
        </CardDescription>
        {items && (
          <CardAction>
            <Button variant="outline" size="sm" onClick={() => setEditing(null)}>
              <Plus size={14} /> Add
            </Button>
          </CardAction>
        )}
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {!items ? (
          <p className={error ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>{error?.message ?? "Loading…"}</p>
        ) : items.length === 0 ? (
          <p className="text-sm text-muted-foreground">No quick prompts yet.</p>
        ) : (
          groups.map((group) => (
            <section key={group.project ?? ""} className="flex flex-col gap-1">
              <h3 className="text-xs font-medium text-muted-foreground">
                {group.project ?? "All projects"}
                {!group.here && <span className="font-normal"> · not on this machine</span>}
              </h3>
              <ul className="flex flex-col divide-y">
                {group.prompts.map((p, i) => {
                  const note = excludedNote(p);
                  return (
                    <li key={p.id} className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setEditing(p)}
                        className="flex min-w-0 flex-1 flex-col rounded-md py-2 text-left text-sm outline-none hover:bg-accent/50 focus-visible:ring-[3px] focus-visible:ring-focus"
                      >
                        <span className="line-clamp-2 break-words whitespace-pre-wrap">{p.text}</span>
                        {note && <span className="truncate text-xs text-muted-foreground">{note}</span>}
                      </button>
                      <Button variant="ghost" size="icon-sm" aria-label={`Move up: ${p.text.slice(0, 40)}`} disabled={i === 0} onClick={() => move(p.id, -1)}>
                        <ArrowUp size={14} />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Move down: ${p.text.slice(0, 40)}`}
                        disabled={i === group.prompts.length - 1}
                        onClick={() => move(p.id, 1)}
                      >
                        <ArrowDown size={14} />
                      </Button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))
        )}
      </CardContent>
      {editing !== undefined && <QuickPromptSheet prompt={editing} onClose={() => setEditing(undefined)} />}
    </Card>
  );
}
