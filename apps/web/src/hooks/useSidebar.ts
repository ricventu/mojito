import { useCallback, useState } from "react";
import { useMediaQuery } from "@/hooks/useMediaQuery";

/** localStorage key: "0" is hidden, anything else (absent too) shown. It once held the pin, and means the same. */
const SIDEBAR_KEY = "mojito-sidebar-pinned";

function readVisible(): boolean {
  try {
    return localStorage.getItem(SIDEBAR_KEY) !== "0";
  } catch {
    return true;
  }
}

export interface SidebarState {
  /** The human's choice on this device. */
  visible: boolean;
  /** Whether the window has room for it at all. */
  wide: boolean;
  show(): void;
  hide(): void;
}

/**
 * Whether the terminal's sidebar is shown. The choice is read in the state's initialiser, so the
 * first render is the final layout: the pty is not resized twice.
 */
export function useSidebar(): SidebarState {
  const wide = useMediaQuery("(min-width: 1024px)");
  const [visible, setVisible] = useState(readVisible);
  const set = useCallback((next: boolean) => {
    setVisible(next);
    try {
      localStorage.setItem(SIDEBAR_KEY, next ? "1" : "0");
    } catch {
      // Not remembered: it lasts until this page goes away.
    }
  }, []);
  return { visible, wide, show: () => set(true), hide: () => set(false) };
}
