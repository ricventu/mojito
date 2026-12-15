import { useEffect, useRef, useState } from "react";
import { ExternalLink, Loader2, X } from "lucide-react";
import { CENTRED_ON_WIDE_CLASS } from "@/components/sheets/styles";
import { Button } from "@/components/ui/button";
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { apiBlob } from "@/lib/api";
import { hostApi } from "@/lib/host";
import { cn } from "@/lib/utils";

interface Props {
  /** The peer the session lives on; null is this instance. */
  host: string | null;
  sessionId: string;
  /**
   * A path as claude printed it, which the server reads from the session's directory, or a file this
   * browser is attaching, shown from its own bytes.
   */
  source: string | File;
  onClose(): void;
}

type Loaded = { url: string } | { error: string } | null;

/**
 * An image path tapped in the terminal, or a just attached image, over it rather than on a page of its own: the pty stays
 * attached and its size untouched. Full screen on a phone, a centred frame wider up. Fetched
 * with the token header and shown from an object URL, so the token never sits in a link. A tap
 * on the image flips between fitting the window and its actual size, scrolled.
 */
export function ImageViewer({ host, sessionId, source, onClose }: Props) {
  const [loaded, setLoaded] = useState<Loaded>(null);
  const [actualSize, setActualSize] = useState(false);
  const back = useRef<Element | null>(null);
  const path = typeof source === "string" ? source : source.name;
  const name = path.split("/").pop() ?? path;

  // The parent keys this component by its source, so one load per mount; the URL dies with it.
  useEffect(() => {
    let live = true;
    let url: string | null = null;
    if (typeof source !== "string") {
      const made = URL.createObjectURL(source);
      setLoaded({ url: made });
      return () => URL.revokeObjectURL(made);
    }
    apiBlob(hostApi(host, `/api/sessions/${encodeURIComponent(sessionId)}/image?path=${encodeURIComponent(source)}`)).then(
      (blob) => {
        if (!live) return;
        url = URL.createObjectURL(blob);
        setLoaded({ url });
      },
      (e: unknown) => live && setLoaded({ error: e instanceof Error ? e.message : "Could not load the image" }),
    );
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [host, sessionId, source]);

  const url = loaded && "url" in loaded ? loaded.url : null;

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        side="bottom"
        showCloseButton={false}
        // Focus goes back where it was, the terminal's own when it was typed in: a dialog with no
        // trigger would leave it nowhere, and the next keystroke lost. Never on a touch screen: iOS
        // would focus the terminal without its keyboard, and a tap there no longer raise it.
        onOpenAutoFocus={() => {
          back.current = document.activeElement;
        }}
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          if (back.current instanceof HTMLElement && window.matchMedia("(pointer: fine)").matches) back.current.focus();
        }}
        className={cn(
          "h-dvh gap-0 pt-[var(--sat)] pr-[var(--sar)] pb-[var(--sab)] pl-[var(--sal)]",
          CENTRED_ON_WIDE_CLASS,
          // A fixed frame wider up: a definite height is what lets "fit" scale the image to it.
          "sm:h-[90dvh] sm:max-w-6xl",
        )}
      >
        <div className="flex shrink-0 items-center gap-1 border-b py-2 pr-2 pl-4">
          <SheetTitle className="min-w-0 flex-1 truncate font-mono text-sm" title={path}>
            {name}
          </SheetTitle>
          <SheetDescription className="sr-only">{path}</SheetDescription>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Open in a new tab"
            title="Open in a new tab"
            disabled={!url}
            onClick={() => url && window.open(url, "_blank", "noopener,noreferrer")}
          >
            <ExternalLink size={16} />
          </Button>
          <SheetClose asChild>
            <Button variant="ghost" size="icon-sm" aria-label="Close">
              <X size={16} />
            </Button>
          </SheetClose>
        </div>
        {/* `m-auto` rather than centring the box: centred content that overflows cannot be scrolled to its start. */}
        <div className="flex min-h-0 flex-1 overflow-auto">
          {url ? (
            <img
              src={url}
              alt={name}
              onClick={() => setActualSize(!actualSize)}
              onError={() => setLoaded({ error: "Could not show the image" })}
              className={cn(
                "m-auto",
                actualSize
                  ? "max-w-none cursor-zoom-out"
                  : "max-h-full max-w-full cursor-zoom-in object-contain",
              )}
            />
          ) : loaded && "error" in loaded ? (
            <p className="m-auto px-4 py-8 text-sm wrap-anywhere text-muted-foreground">{loaded.error}</p>
          ) : (
            <Loader2 size={20} className="m-auto my-8 animate-spin text-muted-foreground" aria-label="Loading" />
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
