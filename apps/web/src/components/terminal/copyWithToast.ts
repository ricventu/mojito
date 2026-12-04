import { toast } from "sonner";
import { browserClipboard, copyText } from "@/lib/terminal/copySelection";

/**
 * Puts `text` on the clipboard (copySelection.ts), saying so in a short toast, or that it failed.
 * With `keep`, the toast offers Keep (a note) and stays 4 s, long enough to reach the button.
 */
export function copyWithToast(text: string, keep?: () => void): void {
  void copyText(text, browserClipboard()).then((ok) => {
    if (!ok) toast.error("Copy failed");
    else if (keep) toast("Copied", { duration: 4000, action: { label: "Keep", onClick: keep } });
    else toast("Copied", { duration: 1500 });
  });
}
