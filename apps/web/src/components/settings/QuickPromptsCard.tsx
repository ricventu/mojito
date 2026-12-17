import { useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { QUICK_PROMPTS_MAX } from "@mojito/shared";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { useQuickPrompts, type QuickPrompts } from "@/hooks/useQuickPrompts";
import { useSettings } from "@/hooks/useSettings";
import { removeItem } from "@/lib/listEdit";
import { addQuickPrompt, editQuickPrompt, moveQuickPrompt, quickPromptRefusal, rowDraft, type FailedEdit } from "@/lib/quickPrompts";

interface RowProps {
  quickPrompts: string[];
  index: number;
  save: QuickPrompts["save"];
}

/**
 * One quick prompt, keyed by its position, edited as a favourite's name is: the draft commits on
 * blur (Enter is a new line here) or with the row's move, Escape drops it, and it follows the text
 * stored at this position. An edit whose save failed stays typed, to be committed again.
 */
function Row({ quickPrompts, index, save }: RowProps) {
  const text = quickPrompts[index];
  const [draft, setDraft] = useState(text);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [synced, setSynced] = useState(text);
  const [failed, setFailed] = useState<FailedEdit | null>(null);
  if (synced !== text) {
    setSynced(text);
    setDraft(rowDraft(text, failed));
    setRefusal(null);
  }

  function reset() {
    setFailed(null);
    setDraft(text);
    setRefusal(null);
  }

  function write(update: (current: string[]) => string[]) {
    const why = quickPromptRefusal(quickPrompts, draft, index);
    setRefusal(why);
    if (why !== null) return;
    const edit = draft.trim() === text ? null : { base: text, typed: draft };
    setFailed(null);
    // Set before the old text is back on screen: the rejected write is still the list shown then.
    void save(update).then((saved) => {
      if (!saved) setFailed(edit);
    });
  }

  function commit() {
    if (draft.trim() === text) return reset();
    write((current) => editQuickPrompt(current, index, draft));
  }

  const move = (delta: -1 | 1) => write((current) => moveQuickPrompt(current, index, delta, draft));

  const position = index + 1;
  return (
    <li className="flex items-start gap-2 py-2">
      <div className="min-w-0 flex-1">
        <Textarea
          value={draft}
          className="min-h-9 py-1.5"
          rows={1}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Escape") reset();
          }}
          aria-label={`Quick prompt ${position}`}
          aria-invalid={refusal ? true : undefined}
          autoCapitalize="off"
          spellCheck={false}
        />
        {refusal && <p className="mt-1 text-sm text-destructive">{refusal}</p>}
      </div>
      <Button
        variant="ghost"
        size="icon-sm"
        className="mt-0.5"
        aria-label={`Move quick prompt ${position} up`}
        disabled={index === 0}
        onClick={() => move(-1)}
      >
        <ArrowUp size={14} />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        className="mt-0.5"
        aria-label={`Move quick prompt ${position} down`}
        disabled={index === quickPrompts.length - 1}
        onClick={() => move(1)}
      >
        <ArrowDown size={14} />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        className="mt-0.5"
        aria-label={`Delete quick prompt ${position}`}
        onClick={() => void save((current) => removeItem(current, index))}
      >
        <Trash2 size={14} />
      </Button>
    </li>
  );
}

/** The field that adds one at the end. It empties only once the server has the list. */
function AddForm({ quickPrompts, save }: Omit<RowProps, "index">) {
  const [draft, setDraft] = useState("");
  const [refusal, setRefusal] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const why = quickPromptRefusal(quickPrompts, draft);
    setRefusal(why);
    if (why !== null) return;
    setSaving(true);
    const saved = await save((current) => addQuickPrompt(current, draft));
    setSaving(false);
    if (saved) setDraft("");
  }

  if (quickPrompts.length >= QUICK_PROMPTS_MAX) {
    return <p className="text-sm text-muted-foreground">{QUICK_PROMPTS_MAX} quick prompts at most. Delete one to add another.</p>;
  }
  return (
    <form onSubmit={(e) => void submit(e)} className="flex flex-col items-start gap-2">
      <Textarea
        value={draft}
        className="min-h-9 py-1.5"
        rows={1}
        disabled={saving}
        onChange={(e) => {
          setDraft(e.target.value);
          setRefusal(null);
        }}
        placeholder="A phrase, or a command such as /impeccable audit"
        aria-label="New quick prompt"
        aria-invalid={refusal ? true : undefined}
        autoCapitalize="off"
        spellCheck={false}
      />
      {refusal && <p className="text-sm text-destructive">{refusal}</p>}
      <Button type="submit" variant="outline" size="sm" disabled={saving || draft.trim() === ""}>
        <Plus size={14} /> Add
      </Button>
    </form>
  );
}

/** The quick prompts a session's lightning button lists (RIC-660): add, edit in place, reorder, delete. */
export function QuickPromptsCard() {
  const settings = useSettings();
  const { quickPrompts, ready, save } = useQuickPrompts();
  return (
    <Card>
      <CardHeader>
        <CardTitle>Quick prompts</CardTitle>
        <CardDescription>
          Phrases and slash commands to insert into an open session, from its lightning button. Nothing is sent until you
          press Enter there.
        </CardDescription>
      </CardHeader>
      {ready ? (
        <CardContent className="flex flex-col gap-3">
          {quickPrompts.length > 0 && (
            <ul className="flex flex-col divide-y">
              {quickPrompts.map((_, i) => (
                // By position: an edit must not remount the row under the tap that blurred it.
                <Row key={i} quickPrompts={quickPrompts} index={i} save={save} />
              ))}
            </ul>
          )}
          <AddForm quickPrompts={quickPrompts} save={save} />
        </CardContent>
      ) : settings.isError ? (
        <CardContent>
          <p className="text-sm text-destructive">{settings.error.message}</p>
        </CardContent>
      ) : null}
    </Card>
  );
}
