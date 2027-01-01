import { useEffect, useRef } from "react";
import { useLocation } from "react-router";
import { PageHeader } from "@/components/PageHeader";
import { useBackOr } from "@/hooks/useGitGraph";
import { boardHref } from "@/lib/boardReturn";
import { useProjects } from "@/hooks/useProjects";
import { useSettings } from "@/hooks/useSettings";
import { AwsLoginCard } from "./AwsLoginCard";
import { CommandsCard } from "./CommandsCard";
import { DefaultsCard } from "./DefaultsCard";
import { DoctlLoginCard } from "./DoctlLoginCard";
import { FavoritesCard } from "./FavoritesCard";
import { ProjectsCard } from "./ProjectsCard";
import { PromptsCard } from "./PromptsCard";
import { QuickPromptsCard } from "./QuickPromptsCard";
import { SessionsCard } from "./SessionsCard";
import { ThemeCard } from "./ThemeCard";
import { TouchKeysCard } from "./TouchKeysCard";

/** The cards in page order, for the index beside them. */
const SECTIONS = [
  { id: "projects", label: "Projects", card: <ProjectsCard /> },
  // Above Commands, which grows again once the peers' commands arrive: its hash would land too high.
  { id: "quick-prompts", label: "Quick prompts", card: <QuickPromptsCard /> },
  { id: "touch-keys", label: "Touch keys", card: <TouchKeysCard /> },
  { id: "commands", label: "Commands", card: <CommandsCard /> },
  { id: "aws-login", label: "AWS login", card: <AwsLoginCard /> },
  { id: "doctl-login", label: "DigitalOcean login", card: <DoctlLoginCard /> },
  { id: "favourites", label: "Favourites", card: <FavoritesCard /> },
  { id: "defaults", label: "Defaults per status", card: <DefaultsCard /> },
  { id: "prompts", label: "Prompts", card: <PromptsCard /> },
  { id: "sessions", label: "Sessions", card: <SessionsCard /> },
  { id: "theme", label: "Theme", card: <ThemeCard /> },
] as const;

/**
 * A section's hash (`#commands`, from "Manage commands"; `#quick-prompts`, from a session's menu)
 * scrolls to its card once, after the cards above it have loaded: scrolled earlier, the Projects list
 * landing would push it down again.
 */
function useScrollToSection() {
  const { hash } = useLocation();
  const projects = useProjects();
  const settings = useSettings();
  const loaded = projects.data !== undefined && settings.data !== undefined;
  const done = useRef(false);
  useEffect(() => {
    const section = SECTIONS.find((s) => `#${s.id}` === hash);
    if (!section || !loaded || done.current) return;
    done.current = true;
    document.getElementById(section.id)?.scrollIntoView({ block: "start" });
  }, [hash, loaded]);
}

/** `/settings`: projects, quick prompts, touch keys, commands, the AWS and DigitalOcean logins, favourite filters, per-status launch defaults, prompts, sessions and theme. Full-bleed, so it pays the safe-area insets below the bar itself. */
export function SettingsPage() {
  useScrollToSection();
  const back = useBackOr();
  return (
    <div className="min-h-dvh">
      <PageHeader current="settings" title="Settings" onBack={() => back(boardHref())} />
      <main className="pr-[var(--sar)] pb-[var(--sab)] pl-[var(--sal)]">
        <div className="@container mx-auto flex max-w-5xl flex-col gap-4 px-4 py-4">
          {/* From `@4xl` an index of the cards sits beside them, sticky; a phone just scrolls. */}
          <div className="flex flex-col gap-4 @4xl:grid @4xl:grid-cols-[11rem_minmax(0,1fr)] @4xl:gap-8">
            <nav aria-label="Settings sections" className="hidden @4xl:block">
              <ul className="sticky top-[calc(var(--top-bar,0px)+1rem)] flex flex-col">
                {SECTIONS.map((section) => (
                  <li key={section.id}>
                    {/* A button, not a hash link: jumping around the page must not stack history entries. */}
                    <button
                      type="button"
                      className="w-full rounded-md px-2 py-1.5 text-left text-sm text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-focus"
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
                <div key={section.id} id={section.id} className="scroll-mt-[calc(var(--top-bar,0px)+1rem)]">
                  {section.card}
                </div>
              ))}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
