import { toast } from "sonner";
import { browserClipboard, copyText } from "@/lib/terminal/copySelection";

/** Puts `text` on the clipboard (copySelection.ts), saying so in a short toast, or that it failed. */
export function copyWithToast(text: string): void {
  void copyText(text, browserClipboard()).then((ok) => {
    if (ok) toast("Copied", { duration: 1500 });
    else toast.error("Copy failed");
  });
}
