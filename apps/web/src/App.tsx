import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "react-router";
import { TokenGate } from "@/components/TokenGate";
import { Toaster } from "@/components/ui/sonner";
import { useEvents } from "@/hooks/useEvents";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { ApiError } from "@/lib/api";
import { router } from "@/routes";

/**
 * Where the toasts at the top start: under the page's header, or the status bar where there is none, and the
 * terminal's header, inside the band the iOS keyboard leaves visible (`--band-top`, TerminalPage).
 */
const TOAST_OFFSET = {
  top: "calc(var(--band-top, 0px) + var(--top-bar, var(--sat)) + var(--terminal-header, 0px) + 0.75rem)",
};
/** A phone, or any touch screen: its bottom edge is for the actions, the input and the keyboard. */
const TOASTS_AT_TOP = "(max-width: 639px), (pointer: coarse)";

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
  const toastsAtTop = useMediaQuery(TOASTS_AT_TOP);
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
      <Toaster
        position={toastsAtTop ? "top-center" : "bottom-right"}
        offset={TOAST_OFFSET}
        mobileOffset={TOAST_OFFSET}
      />
    </QueryClientProvider>
  );
}
