import { useEffect, useRef, useState } from "react";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { quickPromptRefusal, type QuickPrompt, type QuickPromptDraft } from "@mojito/shared";
import { ProjectScopeFields } from "@/components/ProjectScopeFields";
import { SHEET_CONTENT_CLASS } from "@/components/sheets/styles";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { usePeers } from "@/hooks/usePeers";
import { useProjects } from "@/hooks/useProjects";
import { useQuickPrompts } from "@/hooks/useQuickPrompts";
import { confirmTap } from "@/lib/confirmTap";
import { rebaseDraft, type Prefill } from "@/lib/quickPrompts";

/** How long Delete waits for its second tap. */
const CONFIRM_MS = 3000;

const MISSING: Record<NonNullable<Prefill["missing"]>, string> = {
  paste: "Claude hides a long paste or an image: put that part here yourself.",
  cut: "Claude shows only part of a long prompt: this is what was on screen.",
};

interface Props {
  /** The prompt being edited; null adds one. */
  prompt: QuickPrompt | null;
  /** A new one's text, from the terminal. */
  prefill?: Prefill;
  /** The session's project, offered even when this node does not map it (a peer's). */
  project?: string | null;
  onClose(): void;
  /** Once it has closed: where the focus goes. */
  onClosed?(): void;
}

function Form({ prompt, prefill, project, onClose }: Omit<Props, "onClosed">) {
  const { items = [], add, edit, remove } = useQuickPrompts();
  const mapped = (useProjects().data ?? []).map((p) => p.name);
  const [draft, setDraft] = useState<QuickPromptDraft>(() => prompt ?? { text: prefill?.text ?? "", project: null, excluded: [] });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [armedAt, setArmedAt] = useState<number | null>(null);

  // A write can land after its form was closed: closing then would close the next one, with its text.
  const open = useRef(false);
  useEffect(() => {
    open.current = true;
    return () => void (open.current = false);
  }, []);

  useEffect(() => {
    if (armedAt === null) return;
    const timer = setTimeout(() => setArmedAt(null), CONFIRM_MS);
    return () => clearTimeout(timer);
  }, [armedAt]);

  const change = (patch: (d: QuickPromptDraft) => Partial<QuickPromptDraft>) => {
    setDraft((d) => ({ ...d, ...patch(d) }));
    setError(null);
  };

  /** The form stays open with its text on a refusal. */
  async function run(write: () => Promise<void>, done: string) {
    setError(null);
    setBusy(true);
    try {
      await write();
      toast.success(done);
      if (open.current) onClose();
    } catch (e) {
      const message = e instanceof Error ? e.message : "Saving the quick prompt failed";
      if (open.current) setError(message);
      else toast.error(message);
    } finally {
      setBusy(false);
    }
  }

  function save(e: React.FormEvent) {
    e.preventDefault();
    const latest = prompt ? rebaseDraft(draft, prompt, items.find((i) => i.id === prompt.id)) : draft;
    const refusal = quickPromptRefusal(items, latest, prompt?.id);
    if (refusal) return setError(refusal);
    const { text, project: scope, excluded } = latest;
    const body = { text, project: scope, excluded };
    void run(() => (prompt ? edit(prompt.id, body) : add(body)), "Quick prompt saved");
  }

  function tapDelete(id: string) {
    const now = Date.now();
    const what = confirmTap(armedAt, now);
    if (what === "arm") return setArmedAt(now);
    if (what === "ignore") return;
    setArmedAt(null);
    void run(() => remove(id), "Quick prompt deleted");
  }

  return (
    <form onSubmit={save} noValidate className="flex flex-col gap-4 px-4">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="quick-prompt-text">Text</Label>
        <Textarea
          id="quick-prompt-text"
          value={draft.text}
          onChange={(e) => change(() => ({ text: e.target.value }))}
          placeholder="A phrase, or a command such as /impeccable audit"
          aria-invalid={error ? true : undefined}
          aria-describedby={prefill?.missing ? "quick-prompt-missing" : undefined}
          autoCapitalize="off"
          spellCheck={false}
          className="max-h-[40dvh] min-h-24"
        />
        {prefill?.missing && (
          <p id="quick-prompt-missing" className="text-sm text-warning">
            {MISSING[prefill.missing]}
          </p>
        )}
      </div>
      <ProjectScopeFields
        idPrefix="quick-prompt"
        project={draft.project}
        excluded={draft.excluded}
        choices={project ? [...mapped, project] : mapped}
        mapped={mapped}
        onProject={(next) => change(() => ({ project: next }))}
        onExcluded={(update) => change((d) => ({ excluded: update(d.excluded) }))}
      />
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <SheetFooter className="flex-row flex-wrap justify-end gap-2 p-0">
        {prompt && (
          <Button type="button" variant="ghost" className="mr-auto text-destructive" disabled={busy} onClick={() => tapDelete(prompt.id)}>
            <Trash2 size={16} /> {armedAt === null ? "Delete" : "Tap again to delete"}
          </Button>
        )}
        <Button type="submit" disabled={busy}>
          {busy ? "Saving…" : "Save"}
        </Button>
      </SheetFooter>
    </form>
  );
}

/** Add or edit one quick prompt, from Settings or over a terminal; mounted per opening. */
export function QuickPromptSheet({ onClosed, ...form }: Props) {
  const shared = (usePeers().data?.peers.length ?? 0) > 0;
  const filled = (form.prompt?.text ?? form.prefill?.text ?? "") !== "";
  return (
    <Sheet open onOpenChange={(open) => !open && form.onClose()}>
      <SheetContent
        side="bottom"
        className={`${SHEET_CONTENT_CLASS} outline-none`}
        tabIndex={-1}
        // A text already there is to be read first: on a touch screen its field would raise the keyboard over the form.
        onOpenAutoFocus={(e) => {
          if (!filled || window.matchMedia("(pointer: fine)").matches) return;
          e.preventDefault();
          (e.currentTarget as HTMLElement).focus();
        }}
        onCloseAutoFocus={() => onClosed?.()}
      >
        <SheetHeader className="pr-12">
          <SheetTitle>{form.prompt ? "Edit quick prompt" : "New quick prompt"}</SheetTitle>
          <SheetDescription>
            Inserted into an open session, never sent.{shared && " Shared with your other machines."}
          </SheetDescription>
        </SheetHeader>
        <Form {...form} />
      </SheetContent>
    </Sheet>
  );
}
