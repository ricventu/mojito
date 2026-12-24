import { Fragment, useRef, useState } from "react";
import { Plus, Settings2, Zap } from "lucide-react";
import { Link } from "react-router";
import { quickPromptsFor } from "@mojito/shared";
import { SHEET_CONTENT_CLASS } from "@/components/sheets/styles";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useQuickPrompts } from "@/hooks/useQuickPrompts";
import { cn } from "@/lib/utils";

interface Props {
  /** In the header, a dropdown; in the touch bar, a sheet a thumb can hit. */
  place: "header" | "bar";
  disabled: boolean;
  /** The session's project, whose prompts come first; null for General. */
  project: string | null;
  /** Insert this text; the menu never sends it. */
  onPick(text: string): void;
  /** Open the form for a new one. */
  onAdd(): void;
  /** Once it has closed, but for `onAdd`: where the focus goes is the page's to say, never back to the button. */
  onClosed(): void;
}

const MANAGE = "/settings#quick-prompts";

/**
 * The lightning button and its list (RIC-660, RIC-671): the prompts of the session's project, then the
 * general ones, then Add and Manage. It opens on a tap, not on touch-down as Radix's trigger does: the
 * touch bar is swiped, and a swipe that starts here must scroll it.
 */
export function QuickPromptsMenu({ place, disabled, project, onPick, onAdd, onClosed }: Props) {
  const [open, setOpen] = useState(false);
  const { items, error } = useQuickPrompts();
  const { own, general } = quickPromptsFor(items ?? [], project);
  const groups = [
    { name: project ?? "", prompts: own },
    { name: "All projects", prompts: general },
  ].filter((g) => g.prompts.length > 0);
  const titled = groups.length > 1;
  const none = items ? "No quick prompts yet" : (error?.message ?? "Loading…");

  // Add opens the form, which takes the focus itself.
  const adding = useRef(false);
  const add = () => {
    adding.current = true;
    onAdd();
  };
  const closed = (e: Event) => {
    e.preventDefault();
    if (!adding.current) onClosed();
    adding.current = false;
  };

  const button = (
    <Button
      type="button"
      variant={place === "bar" ? "outline" : "ghost"}
      size={place === "bar" ? "icon" : "icon-sm"}
      // One or the other: the bar shows on a coarse pointer only.
      className={cn("shrink-0", place === "header" && "pointer-coarse:hidden")}
      disabled={disabled}
      aria-label="Quick prompts"
      aria-haspopup={place === "bar" ? "dialog" : undefined}
      onPointerDown={(e) => e.preventDefault()}
      onClick={() => setOpen(true)}
    >
      <Zap size={16} aria-hidden="true" />
    </Button>
  );

  if (place === "bar") {
    const pick = (act: () => void) => () => {
      setOpen(false);
      act();
    };
    return (
      <>
        {button}
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetContent
            side="bottom"
            className={cn(SHEET_CONTENT_CLASS, "max-h-[85dvh] gap-0 overflow-hidden pb-0 outline-none")}
            tabIndex={-1}
            onOpenAutoFocus={(e) => {
              e.preventDefault();
              (e.currentTarget as HTMLElement).focus();
            }}
            onCloseAutoFocus={closed}
          >
            <SheetHeader className="shrink-0 border-b pr-12">
              <SheetTitle>Quick prompts</SheetTitle>
              <SheetDescription className="sr-only">Tap one to insert it. Nothing is sent.</SheetDescription>
            </SheetHeader>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
              {groups.length === 0 && <p className="px-4 py-6 text-sm text-muted-foreground">{none}</p>}
              {groups.map((g) => (
                <section key={g.name}>
                  {titled && <h3 className="px-4 pt-4 pb-1 text-xs font-medium text-muted-foreground">{g.name}</h3>}
                  <ul className="divide-y">
                    {g.prompts.map(({ id, text }) => (
                      <li key={id}>
                        <button
                          type="button"
                          onClick={pick(() => onPick(text))}
                          className="flex min-h-14 w-full items-center px-4 py-3 text-left text-base outline-none focus-visible:ring-[3px] focus-visible:ring-focus focus-visible:ring-inset active:bg-accent"
                        >
                          <span className="line-clamp-3 min-w-0 break-words whitespace-pre-wrap">{text}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
            <div className="flex shrink-0 gap-2 border-t px-4 pt-3 pb-[max(0.75rem,var(--sab))]">
              <Button type="button" className="h-11 flex-1 pointer-coarse:h-11" onClick={pick(add)}>
                <Plus size={16} /> Add
              </Button>
              <Button asChild variant="outline" className="h-11 flex-1 pointer-coarse:h-11">
                <Link to={MANAGE}>
                  <Settings2 size={16} /> Manage
                </Link>
              </Button>
            </div>
          </SheetContent>
        </Sheet>
      </>
    );
  }

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>{button}</DropdownMenuTrigger>
      <DropdownMenuContent align="end" collisionPadding={8} className="w-max max-w-[min(26rem,calc(100vw-1rem))]" onCloseAutoFocus={closed}>
        {groups.length === 0 && <p className="px-2 py-1.5 text-sm text-muted-foreground">{none}</p>}
        {groups.map((g) => (
          <Fragment key={g.name}>
            {titled && <DropdownMenuLabel className="text-xs text-muted-foreground">{g.name}</DropdownMenuLabel>}
            {g.prompts.map(({ id, text }) => (
              <DropdownMenuItem key={id} onSelect={() => onPick(text)}>
                <span className="line-clamp-2 min-w-0 break-words whitespace-pre-wrap">{text}</span>
              </DropdownMenuItem>
            ))}
          </Fragment>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={add}>
          <Plus size={16} /> Add a quick prompt
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link to={MANAGE}>
            <Settings2 size={16} /> Manage quick prompts
          </Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
