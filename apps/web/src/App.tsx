import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "react-router";
import { TokenGate } from "@/components/TokenGate";
import { Toaster } from "@/components/ui/sonner";
import { useEvents } from "@/hooks/useEvents";
import { ApiError } from "@/lib/api";
import { router } from "@/routes";

/**
 * Where a toast at the top starts (the attachment preview): under the top bar, where there is one,
 * and the terminal's header, inside the band the iOS keyboard leaves visible (`--band-top`, TerminalPage). The others stay at the bottom.
 */
const TOAST_OFFSET = { top: "calc(var(--band-top, 0px) + var(--top-bar, var(--sat)) + 4rem)" };

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // A 4xx will not heal by asking again (and a 401 has already sent the gate back).
      retry: (count, error) => !(error instanceof ApiError) && count < 2,
    },
  },
});

function Live() {
  useEvents();
  return <RouterProvider router={router} />;
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TokenGate>
        <Live />
      </TokenGate>
      {/* The status bar's own colour. An installed iOS app draws under the status bar and blurs
          what is there, unless a fixed opaque box spans the top: WebKit then paints the bar in that
          box's colour (ios-pwa-top-blur). Every page, the token gate too; 0 tall without an inset.
          Under the modal overlays (z-50), which dim it with the page. */}
      <div aria-hidden className="pointer-events-none fixed inset-x-0 top-0 z-40 h-[var(--sat)] bg-background" />
      <Toaster offset={TOAST_OFFSET} mobileOffset={TOAST_OFFSET} />
    </QueryClientProvider>
  );
}
