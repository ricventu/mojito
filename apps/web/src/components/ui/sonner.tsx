import {
  CircleCheckIcon,
  InfoIcon,
  Loader2Icon,
  OctagonXIcon,
  TriangleAlertIcon,
} from "lucide-react"
import { useSyncExternalStore } from "react"
import { Toaster as Sonner, type ToasterProps } from "sonner"
import { DEFAULT_THEME, shownTheme, subscribeTheme } from "@/lib/theme"

const Toaster = ({ ...props }: ToasterProps) => {
  // The app's theme, not the system's: a light Mojito on a dark phone gets light toasts.
  const theme = useSyncExternalStore(subscribeTheme, shownTheme, () => DEFAULT_THEME)
  return (
    <Sonner
      theme={theme}
      // A modal sheet sets `pointer-events: none` on the body, and the toaster would inherit it:
      // a toast's Undo raised over the notes panel could not be tapped (Mojito's own addition).
      className="toaster group pointer-events-auto"
      icons={{
        success: <CircleCheckIcon className="size-4" />,
        info: <InfoIcon className="size-4" />,
        warning: <TriangleAlertIcon className="size-4" />,
        error: <OctagonXIcon className="size-4" />,
        loading: <Loader2Icon className="size-4 animate-spin" />,
      }}
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
          "--border-radius": "var(--radius)",
        } as React.CSSProperties
      }
      {...props}
    />
  )
}

export { Toaster }
