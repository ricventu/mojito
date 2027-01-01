import { createBrowserRouter, Navigate } from "react-router";
import { AppShell } from "@/components/AppShell";
import { RouteError } from "@/components/RouteError";
import { Workspace } from "@/components/workspace/Workspace";
import { chunkLoaded, sessionStore } from "@/lib/chunkReload";

export const router = createBrowserRouter([
  {
    // Pathless: one error boundary for every page, the lazy terminal's failed import included.
    errorElement: <RouteError />,
    // Pathless too: the frame every page sits in (the rail, the sheets, the keyboard).
    children: [
      {
        element: <AppShell />,
        children: [
          // The list of work stays mounted from Home to a terminal to a ticket: only what is beside it changes.
          {
            element: <Workspace />,
            children: [
              { path: "/", element: null },
              // Lazy: xterm is most of the bundle, and the list never needs it.
              {
                path: "/session/:id",
                lazy: () =>
                  import("@/components/terminal/TerminalPage").then((m) => {
                    chunkLoaded(sessionStore());
                    return { Component: m.TerminalPage };
                  }),
              },
              // Lazy: the description needs the markdown parser.
              {
                path: "/ticket/:id",
                lazy: () =>
                  import("@/components/workspace/TicketPage").then((m) => {
                    chunkLoaded(sessionStore());
                    return { Component: m.TicketPage };
                  }),
              },
            ],
          },
          // Lazy too: Settings is the only page that validates with zod (the shared request schemas).
          {
            path: "/settings",
            lazy: () =>
              import("@/components/settings/SettingsPage").then((m) => {
                chunkLoaded(sessionStore());
                return { Component: m.SettingsPage };
              }),
          },
          // Lazy: only the git page needs the graph layout and its rows.
          {
            path: "/git/:project",
            lazy: () =>
              import("@/components/git/GitGraphPage").then((m) => {
                chunkLoaded(sessionStore());
                return { Component: m.GitGraphPage };
              }),
          },
          // Lazy: only the docs page needs the markdown parser.
          {
            path: "/docs/:project",
            lazy: () =>
              import("@/components/docs/DocsPage").then((m) => {
                chunkLoaded(sessionStore());
                return { Component: m.DocsPage };
              }),
          },
          // Lazy: only the Docker page needs its rows and the delete dialog.
          {
            path: "/docker",
            lazy: () =>
              import("@/components/docker/DockerPage").then((m) => {
                chunkLoaded(sessionStore());
                return { Component: m.DockerPage };
              }),
          },
          // Lazy: only the Schedules page needs its rows and sheets.
          {
            path: "/schedules",
            lazy: () =>
              import("@/components/schedules/SchedulesPage").then((m) => {
                chunkLoaded(sessionStore());
                return { Component: m.SchedulesPage };
              }),
          },
          { path: "*", element: <Navigate to="/" replace /> },
        ],
      },
    ],
  },
]);
