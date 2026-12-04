import { useRef, useState } from "react";
import { BookmarkCheck, BookmarkPlus, Copy, ExternalLink, FileText, ImageIcon } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { PickedLink } from "@/lib/terminal/links";

const OPEN = {
  url: { label: "Open link", Icon: ExternalLink },
  doc: { label: "Open in Docs", Icon: FileText },
  image: { label: "View image", Icon: ImageIcon },
} as const;

interface Props {
  /** The link clicked or tapped in the terminal; null = closed. */
  link: PickedLink | null;
  /** Already among the session's notes: Keep reads "Kept", disabled. */
  kept: boolean;
  canOpen: boolean;
  onOpen(): void;
  onKeep(): void;
  /** Keep, then Open, in one pick: offered only when it can open and is not kept yet. */
  onKeepAndOpen(): void;
  onCopy(): void;
  /** The menu was dismissed or an item picked. */
  onClose(): void;
  /** Once it has closed, focus goes back to the terminal (on a fine pointer only), never to the invisible anchor. */
  onFocusTerminal(): void;
}

/**
 * Open / Keep and open / Keep / Copy on a terminal link, at the pointer: a controlled Radix menu whose trigger is a
 * fixed, empty anchor placed where the click or tap landed. Open comes first and takes the focus,
 * so Enter does what a click did before the menu. Each action runs in its item's select handler,
 * inside the user's gesture (a new tab, the clipboard).
 */
export function LinkMenu({ link, kept, canOpen, onOpen, onKeep, onKeepAndOpen, onCopy, onClose, onFocusTerminal }: Props) {
  // The last link shown, kept while the menu animates out (`link` is already null then).
  const [shown, setShown] = useState(link);
  if (link && link !== shown) setShown(link);
  const at = link ?? shown;
  const open = OPEN[at?.kind ?? "url"];
  const openItem = useRef<HTMLDivElement>(null);
  const entered = useRef(false);

  return (
    <DropdownMenu
      open={link !== null}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DropdownMenuTrigger asChild>
        <span aria-hidden className="pointer-events-none fixed size-0" style={{ left: at?.x ?? 0, top: at?.y ?? 0 }} />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        // Opened by a pointer, Radix focuses the menu itself, not its first item; the first time it
        // does, the focus moves on to Open. Only the first: the menu takes focus back whenever the
        // pointer leaves an item, and Open must not light up then.
        onFocus={(e) => {
          if (e.target !== e.currentTarget || entered.current) return;
          entered.current = true;
          if (canOpen) openItem.current?.focus();
        }}
        onCloseAutoFocus={(e) => {
          entered.current = false;
          e.preventDefault();
          // Unless the pick put focus somewhere (the image viewer took it): then it stays there.
          // Never on a touch screen: focusing the terminal raises the keyboard, and tapping a link
          // never did that before the menu.
          const active = document.activeElement;
          const free = !active || active === document.body;
          if (free && window.matchMedia("(pointer: fine)").matches) onFocusTerminal();
        }}
      >
        <DropdownMenuItem ref={openItem} disabled={!canOpen} onSelect={onOpen}>
          <open.Icon size={16} />
          {open.label}
        </DropdownMenuItem>
        {canOpen && !kept && (
          <DropdownMenuItem onSelect={onKeepAndOpen}>
            <BookmarkPlus size={16} />
            Keep and open
          </DropdownMenuItem>
        )}
        <DropdownMenuItem disabled={kept} onSelect={onKeep}>
          {kept ? <BookmarkCheck size={16} /> : <BookmarkPlus size={16} />}
          {kept ? "Kept" : "Keep"}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onCopy}>
          <Copy size={16} />
          Copy
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
