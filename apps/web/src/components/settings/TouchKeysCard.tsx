import { useEffect, useState } from "react";
import { Copy, Paperclip, RotateCcw, SquarePen, Zap } from "lucide-react";
import { sameOrder, TOUCH_KEY_IDS, type TouchKeyId } from "@mojito/shared";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useSettings } from "@/hooks/useSettings";
import { useTouchKeys } from "@/hooks/useTouchKeys";
import { confirmTap } from "@/lib/confirmTap";
import { moveKey, slotName, slotsInOrder, type AccessorySlot } from "@/lib/terminal/accessoryKeys";

/** How long Reset waits for its second tap. */
const CONFIRM_MS = 3000;

/** A slot as the bar draws it: the icon for the four that have one, else the key's name. */
function SlotFace({ slot }: { slot: AccessorySlot }) {
  switch (slot.kind) {
    case "compose":
      return <SquarePen size={16} aria-hidden="true" />;
    case "prompts":
      return <Zap size={16} aria-hidden="true" />;
    case "copy":
      return <Copy size={16} aria-hidden="true" />;
    case "attach":
      return <Paperclip size={16} aria-hidden="true" />;
    case "key":
      return <span className="font-mono font-semibold">{slot.label}</span>;
  }
}

/**
 * The touch key row's order (RIC-659), shared with the other machines: tap a key, then tap where it
 * goes. Two taps for any move, no drag; each move is saved at once. Reset takes two taps too, since
 * it changes the row on every machine.
 */
export function TouchKeysCard() {
  const settings = useSettings();
  const touchKeys = useTouchKeys();
  const { ready, save } = touchKeys;
  const order = touchKeys.order ?? TOUCH_KEY_IDS;
  const [picked, setPicked] = useState<TouchKeyId | null>(null);
  const [armedAt, setArmedAt] = useState<number | null>(null);

  useEffect(() => {
    if (armedAt === null) return;
    const timer = setTimeout(() => setArmedAt(null), CONFIRM_MS);
    return () => clearTimeout(timer);
  }, [armedAt]);

  const slots = slotsInOrder(order);
  const pickedSlot = slots.find((s) => s.id === picked);

  function tapKey(id: TouchKeyId) {
    if (picked === null) return setPicked(id);
    setPicked(null);
    if (picked !== id) save(moveKey(order, order.indexOf(picked), order.indexOf(id)));
  }

  function reset() {
    const now = Date.now();
    const what = confirmTap(armedAt, now);
    if (what === "arm") return setArmedAt(now);
    if (what === "ignore") return;
    setArmedAt(null);
    setPicked(null);
    save([...TOUCH_KEY_IDS]);
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Touch keys</CardTitle>
        <CardDescription>
          The keys under the terminal on a touch screen, in the order you put them. Shared with your other machines.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {settings.isError ? (
          <p className="text-sm text-destructive">{settings.error.message}</p>
        ) : !ready ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : (
          <div className="flex flex-col gap-3">
            <div
              role="group"
              aria-label="Touch keys, in order"
              className="flex flex-wrap gap-1.5"
              onKeyDown={(e) => {
                if (e.key === "Escape" && picked !== null) {
                  e.stopPropagation();
                  setPicked(null);
                }
              }}
            >
              {slots.map((slot) => (
                <Button
                  key={slot.id}
                  type="button"
                  variant={slot.id === picked ? "default" : "outline"}
                  size={slot.kind === "key" ? "default" : "icon"}
                  aria-label={slotName(slot)}
                  aria-pressed={slot.id === picked}
                  onClick={() => tapKey(slot.id)}
                >
                  <SlotFace slot={slot} />
                </Button>
              ))}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-muted-foreground" aria-live="polite">
                {pickedSlot ? `Now tap where ${slotName(pickedSlot)} goes.` : "Tap a key, then tap where it goes."}
              </p>
              <Button type="button" variant="outline" size="sm" disabled={sameOrder(order, TOUCH_KEY_IDS)} onClick={reset}>
                <RotateCcw size={14} aria-hidden="true" />
                {armedAt !== null ? "Tap again to reset" : "Reset"}
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
