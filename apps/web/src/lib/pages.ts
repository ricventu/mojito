/** The pages one goes to by name, in the order the top bar, its menu and the palette list them. */
export const PAGES = [
  { id: "home", label: "Home", href: "/" },
  { id: "services", label: "Services", href: "/docker" },
  { id: "schedules", label: "Schedules", href: "/schedules" },
  { id: "settings", label: "Settings", href: "/settings" },
] as const;

export type PageId = (typeof PAGES)[number]["id"];
