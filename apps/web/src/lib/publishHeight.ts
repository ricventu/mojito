/**
 * Keeps an element's height in a custom property of the root while it is mounted, for what is fixed
 * outside it: `--top-bar`, `--terminal-header`. Hidden (0 tall), it publishes nothing, and the fallback stands.
 */
export function publishHeight(el: HTMLElement, property: string): () => void {
  const root = document.documentElement;
  const publish = () => {
    if (el.offsetHeight > 0) root.style.setProperty(property, `${el.offsetHeight}px`);
    else root.style.removeProperty(property);
  };
  publish();
  const observer = new ResizeObserver(publish);
  observer.observe(el, { box: "border-box" });
  return () => {
    observer.disconnect();
    root.style.removeProperty(property);
  };
}

/** The ref of the terminal's header, which goes while the keyboard is up: the toasts start under it (App.tsx). */
export const publishTerminalHeader = (el: HTMLElement | null) => (el ? publishHeight(el, "--terminal-header") : undefined);
