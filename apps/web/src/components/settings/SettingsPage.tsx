import { useEffect, useRef } from "react";
import { ArrowLeft } from "lucide-react";
import { Link, useLocation } from "react-router";
import { NewActions } from "@/components/NewActions";
import { SidebarToggle } from "@/components/sidebar/SidebarToggle";
import { Button } from "@/components/ui/button";
import { useProjects } from "@/hooks/useProjects";
import { useSettings } from "@/hooks/useSettings";
import { boardHref } from "@/lib/boardReturn";
import { CommandsCard } from "./CommandsCard";
import { DefaultsCard } from "./DefaultsCard";
import { FavoritesCard } from "./FavoritesCard";
import { ProjectsCard } from "./ProjectsCard";
import { PromptsCard } from "./PromptsCard";
import { ThemeCard } from "./ThemeCard";

/** The cards in page order, for the index beside them. */
const SECTIONS = [
  { id: "projects", label: "Projects", card: <ProjectsCard /> },
  { id: "commands", label: "Commands", card: <CommandsCard /> },
  { id: "favourites", label: "Favourites", card: <FavoritesCard /> },
  { id: "defaults", label: "Defaults per status", card: <DefaultsCard /> },
  { id: "prompts", label: "Prompts", card: <PromptsCard /> },
  { id: "theme", label: "Theme", card: <ThemeCard /> },
] as const;

/**
 * `#commands` (the board's "Manage commands") scrolls to the Commands card once, after the cards
 * above it have loaded: scrolled earlier, the Projects list landing would push it down again.
 */
function useScrollToCommands() {
  const { hash } = useLocation();
  const projects = useProjects();
  const settings = useSettings();
  const loaded = projects.data !== undefined && settings.data !== undefined;
  const done = useRef(false);
  useEffect(() => {
    if (hash !== "#commands" || !loaded || done.current) return;
    done.current = true;
    document.getElementById("commands")?.scrollIntoView({ block: "start" });
  }, [hash, loaded]);
}

/** `/settings`: projects, commands, favourite filters, per-status launch defaults, prompts and theme. Full-bleed, so it pays the safe-area insets itself. */
export function SettingsPage() {
  useScrollToCommands();
  return (
    // It starts after a docked session sidebar (AppShell).
    <main className="ml-[var(--dock-width)] min-h-dvh pt-[var(--sat)] pr-[var(--sar)] pb-[var(--sab)] pl-[var(--sal)]">
      <div className="@container mx-auto flex max-w-5xl flex-col gap-4 px-4 py-3">
        <header className="flex items-center gap-2">
          <SidebarToggle />
          <Button asChild variant="ghost" size="sm" className="shrink-0">
            <Link to={boardHref()}>
              <ArrowLeft size={16} /> Board
            </Link>
          </Button>
          <h1 className="min-w-0 flex-1 truncate text-base font-semibold">Settings</h1>
          <NewActions />
        </header>
        {/* From `@4xl` an index of the cards sits beside them, sticky; a phone just scrolls. */}
        <div className="flex flex-col gap-4 @4xl:grid @4xl:grid-cols-[11rem_minmax(0,1fr)] @4xl:gap-8">
          <nav aria-label="Settings sections" className="hidden @4xl:block">
            <ul className="sticky top-[calc(var(--sat)+0.75rem)] flex flex-col">
              {SECTIONS.map((section) => (
                <li key={section.id}>
                  {/* A button, not a hash link: jumping around the page must not stack history entries. */}
                  <button
                    type="button"
                    className="w-full rounded-md px-2 py-1.5 text-left text-sm text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
                    onClick={() => document.getElementById(section.id)?.scrollIntoView({ block: "start" })}
                  >
                    {section.label}
                  </button>
                </li>
              ))}
            </ul>
          </nav>
          <div className="flex min-w-0 flex-col gap-4">
            {SECTIONS.map((section) => (
              <div key={section.id} id={section.id} className="scroll-mt-[calc(var(--sat)+0.75rem)]">
                {section.card}
              </div>
            ))}
          </div>
        </div>
      </div>
    </main>
  );
}
