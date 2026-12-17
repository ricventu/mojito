import { useState } from "react";
import { Settings2, Zap } from "lucide-react";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useQuickPrompts } from "@/hooks/useQuickPrompts";
import { useSettings } from "@/hooks/useSettings";
import { cn } from "@/lib/utils";

interface Props {
  /** In the header, or in the touch bar. */
  place: "header" | "bar";
  disabled: boolean;
  /** Insert this text; the menu never sends it. */
  onPick(text: string): void;
  /** Once it has closed: where the focus goes is the page's to say, never back to the button. */
  onClosed(): void;
}

/**
 * The lightning button and its list (RIC-660): the human's quick prompts in their order, two lines
 * each, then the way to edit them. It opens on a tap, not on touch-down as Radix's trigger does: the
 * touch bar is swiped, and a swipe that starts here must scroll it.
 */
export function QuickPromptsMenu({ place, disabled, onPick, onClosed }: Props) {
  const [open, setOpen] = useState(false);
  const { quickPrompts, ready } = useQuickPrompts();
  const settings = useSettings();
  const none = ready ? "No quick prompts yet" : settings.isError ? settings.error.message : "Loading…";
  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant={place === "bar" ? "outline" : "ghost"}
          size={place === "bar" ? "icon" : "icon-sm"}
          // One or the other: the bar shows on a coarse pointer only.
          className={cn("shrink-0", place === "header" && "pointer-coarse:hidden")}
          disabled={disabled}
          aria-label="Quick prompts"
          onPointerDown={(e) => e.preventDefault()}
          onClick={() => setOpen(true)}
        >
          <Zap size={16} aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align={place === "bar" ? "start" : "end"}
        collisionPadding={8}
        className="w-max max-w-[min(26rem,calc(100vw-1rem))]"
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          onClosed();
        }}
      >
        {quickPrompts.length === 0 && <p className="px-2 py-1.5 text-sm text-muted-foreground">{none}</p>}
        {quickPrompts.map((text) => (
          <DropdownMenuItem key={text} className="pointer-coarse:py-2.5" onSelect={() => onPick(text)}>
            <span className="line-clamp-2 min-w-0 break-words whitespace-pre-wrap">{text}</span>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild className="pointer-coarse:py-2.5">
          <Link to="/settings#quick-prompts">
            <Settings2 size={16} /> {ready && quickPrompts.length === 0 ? "Add a quick prompt" : "Manage quick prompts"}
          </Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
