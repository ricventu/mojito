import { useLayoutEffect, useRef, type ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { PagesMenu } from "@/components/PagesMenu";
import { Button } from "@/components/ui/button";
import { WaitingPill } from "@/components/WaitingPill";
import type { PageId } from "@/lib/pages";
import { publishHeight } from "@/lib/publishHeight";
import { cn } from "@/lib/utils";

interface Props {
  title: ReactNode;
  /** The page it is, when the rail has it: there Back says nothing the rail does not. */
  current?: PageId;
  onBack: () => void;
  /** The page's project and host, preselected by New ticket and New session. */
  project?: string | null;
  host?: string | null;
  /** The page's own buttons, at the row's end. */
  actions?: ReactNode;
  /** More rows of the same sticky block. */
  children?: ReactNode;
}

/**
 * The one row a page starts with: where one is, and what can be done there. On a phone it also holds what the
 * desktop's rail does, the waiting count and the pages. It publishes its height as `--top-bar`, where sticky
 * things and a phone's toasts start.
 */
export function PageHeader({ title, current, onBack, project = null, host = null, actions, children }: Props) {
  const bar = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (bar.current) return publishHeight(bar.current, "--top-bar");
  }, []);
  return (
    <header ref={bar} className="sticky top-0 z-10 border-b bg-background pt-[var(--sat)] pr-[var(--sar)] pl-[var(--sal)]">
      <div className="flex h-12 items-center gap-2 px-4 max-lg:h-14 max-lg:px-3">
        <Button variant="ghost" size="icon-sm" className={cn("-ml-1.5 shrink-0", current && "lg:hidden")} aria-label="Back" onClick={onBack}>
          <ArrowLeft />
        </Button>
        <h1 className="min-w-0 flex-1 truncate text-sm font-semibold max-lg:text-base">{title}</h1>
        {actions}
        <WaitingPill className="lg:hidden" />
        <PagesMenu current={current} project={project} host={host} actions className="lg:hidden" />
      </div>
      {children}
    </header>
  );
}
