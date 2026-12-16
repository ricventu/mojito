import { CalendarClock, House, Server, Settings } from "lucide-react";

/** The pages, each with its icon, in the order the top bar, its menu and the palette list them. */
export const PAGES = [
  { id: "home", label: "Home", href: "/", Icon: House },
  { id: "services", label: "Services", href: "/docker", Icon: Server },
  { id: "schedules", label: "Schedules", href: "/schedules", Icon: CalendarClock },
  { id: "settings", label: "Settings", href: "/settings", Icon: Settings },
] as const;

export type PageId = (typeof PAGES)[number]["id"];
