import { CalendarClock, House, Server, Settings } from "lucide-react";

/** The pages, each with its icon, in the order the rail, a phone's menu and the palette list them. */
export const PAGES = [
  { id: "home", label: "Home", href: "/", Icon: House },
  { id: "services", label: "Services", href: "/docker", Icon: Server },
  { id: "schedules", label: "Schedules", href: "/schedules", Icon: CalendarClock },
  { id: "settings", label: "Settings", href: "/settings", Icon: Settings },
] as const;

export type PageId = (typeof PAGES)[number]["id"];

/** The page a path is on, as the rail has it: a terminal and a ticket are Home's. Null for a project's Git graph and Docs. */
export function pageOf(path: string): PageId | null {
  if (/^\/(session|ticket)\//.test(path)) return "home";
  return PAGES.find((p) => p.href === path)?.id ?? null;
}
