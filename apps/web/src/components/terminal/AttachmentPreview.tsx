import { useEffect, useState } from "react";
import { FileText, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { isPreviewable, type AttachStatus } from "@/lib/terminal/attachments";

interface Props {
  files: File[];
  status: AttachStatus;
  /** A tapped thumbnail, for the image viewer. */
  onOpen(file: File): void;
  onClose(): void;
}

/**
 * What was just attached, as a toast's content: claude's `[Image #1]` never says which image it is.
 * Drawn from the browser's own files, so it is there before the upload ends and on a peer's session.
 */
export function AttachmentPreview({ files, status, onOpen, onClose }: Props) {
  return (
    <div
      // The terminal keeps the focus through a click here, and gets it back when the viewer closes.
      onMouseDown={(e) => e.preventDefault()}
      className="group/preview flex w-[var(--width)] max-w-full items-start gap-3 rounded-lg border bg-popover p-3 text-popover-foreground shadow-lg"
    >
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
        {files.map((file, i) => (
          <Attached key={i} file={file} onOpen={onOpen} />
        ))}
        <div className="text-sm">
          <p role="status" className="font-medium">
            {status === "uploading" ? "Uploading…" : "Attached"}
          </p>
          {/* Only with a thumbnail to tap: an image the browser cannot draw has none. */}
          <p className="hidden text-xs text-muted-foreground group-has-[[data-thumbnail]]/preview:block">Tap to enlarge</p>
        </div>
      </div>
      <Button variant="ghost" size="icon-sm" className="-mt-1 -mr-1 shrink-0" aria-label="Close" onClick={onClose}>
        <X size={16} />
      </Button>
    </div>
  );
}

/** One file: an image's thumbnail, a button; a PDF, or an image the browser cannot draw, its name. */
function Attached({ file, onOpen }: { file: File; onOpen(file: File): void }) {
  const [url, setUrl] = useState<string | null>(null);
  const [drawable, setDrawable] = useState(() => isPreviewable(file));

  useEffect(() => {
    if (!isPreviewable(file)) return;
    const made = URL.createObjectURL(file);
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [file]);

  if (!drawable) {
    return (
      <span className="flex min-w-0 items-center gap-1.5 text-sm" title={file.name}>
        <FileText size={16} className="shrink-0 text-muted-foreground" />
        <span className="truncate">{file.name}</span>
      </span>
    );
  }
  return (
    <button
      type="button"
      data-thumbnail
      aria-label={`Enlarge ${file.name}`}
      className="size-20 shrink-0 cursor-zoom-in overflow-hidden rounded-md border bg-muted"
      onClick={() => onOpen(file)}
    >
      {/* The press must land on the button: on anything else sonner starts a swipe. */}
      {url && (
        <img src={url} alt="" onError={() => setDrawable(false)} className="pointer-events-none size-full object-contain" />
      )}
    </button>
  );
}
