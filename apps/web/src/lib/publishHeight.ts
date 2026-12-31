/**
 * Keeps an element's height in a custom property of the root while it is mounted, for what is fixed
 * outside it: `--top-bar`, `--foot`. Hidden (0 tall), it publishes nothing, and the fallback stands.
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

/**
 * The ref of a page's bottom actions (Home's on a phone, the terminal's touch keys and composer): the
 * toasts start above them (App.tsx). One per page; its height includes the home indicator's inset.
 */
export const publishFoot = (el: HTMLElement | null) => (el ? publishHeight(el, "--foot") : undefined);
