import { useCallback, useState } from "react";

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
  show(): void;
  hide(): void;
}

/**
 * Whether the work list is shown beside a terminal, on the desktop. The choice is read in the state's initialiser, so the
 * first render is the final layout: the pty is not resized twice.
 */
export function useSidebar(): SidebarState {
  const [visible, setVisible] = useState(readVisible);
  const set = useCallback((next: boolean) => {
    setVisible(next);
    try {
      localStorage.setItem(SIDEBAR_KEY, next ? "1" : "0");
    } catch {
      // Not remembered: it lasts until this page goes away.
    }
  }, []);
  return { visible, show: () => set(true), hide: () => set(false) };
}
