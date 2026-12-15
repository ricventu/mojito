# Preview of an attached image

Date: 2026-12-15. Size: a small change, web app only.

## Why

Pasting an image into a session gives no sign of *which* image went in: the "Uploading file…"
toast goes away and claude shows `[Image #1]`. The human wants to know, at the moment of pasting,
that it is the image they had in mind.

## What

The upload toast becomes the preview.

```
┌──────────────────────────────┐
│ ┌────────┐                   │
│ │ image  │  Attached       ✕ │
│ │        │  Tap to enlarge   │
│ └────────┘                   │
└──────────────────────────────┘
```

- It appears at once, drawn from the browser's own copy of the file, reading "Uploading…". It reads
  "Attached" once the paths are pasted into claude, and goes away 6 s later, or with ✕.
- A tap on a thumbnail opens the existing `ImageViewer` on that image, also from the browser's copy,
  so it works during the upload and for a peer's session.
  The preview closes as the viewer opens: toasts are drawn above everything and would cover it.
- Several images are a row of thumbnails that wraps, at most 10 (`MAX_IMAGES`). A PDF shows its icon
  and name, and does not open.
- The same for every way in: paste, drop, the accessory bar's Attach, the composer's field. All four
  already go through `attach` in `TerminalPage`.
- A refused or failed upload is today's error toast, in the preview's place. Files refused before
  the upload (type, size, count) never show a preview.
- It sits at the top centre, under the header and the safe area, so it never covers claude's prompt.

A wrong image is deleted from claude's prompt by hand, before sending: Mojito pastes no Enter.

## Not included

- Making `[Image #1]` itself tappable: claude assigns the number and Mojito never learns its file.
- A removal button in the preview: Mojito cannot edit claude's input line reliably.
- A list of a session's past attachments, or any server change.

## Approaches

- **A. Paste at once, preview in the toast. Picked by the human.** No extra step; a wrong image is
  cheap to delete before sending.
- **B. Confirm before attaching** (Attach / Cancel on a large image). A wrong image never reaches
  claude, but every paste costs a tap.
- **C. A strip of thumbnails above the prompt.** Takes rows from the terminal and resizes the pty, for
  a check that lasts a moment.

## How

- `lib/terminal/attachments.ts`: the decision of what the preview shows for a list of files (image or
  document, name) is a pure function, unit-tested in node like the rest of `src/lib`.
- `components/terminal/AttachmentPreview.tsx` (new): the toast's content. It makes its object URLs on
  mount and revokes them on unmount.
- `TerminalPage`'s `attach`: validates first, then shows the preview with `toast.custom`, updated under
  one id for attached and error. Leaving that terminal dismisses the preview; an upload error is
  still reported.
- `ImageViewer`: takes either a path (as now) or a `File`, for which it makes and revokes its own
  object URL, so the toast going away never blanks an open viewer.
- `App.tsx`'s `Toaster`: a top offset that pays `--sat` and the terminal's header. No other toast is at
  the top.

## Checks

- Unit tests for the pure part; `pnpm test`, `pnpm typecheck`.
- In the browser: paste, drop and Attach; one image, several, a PDF, a file too large; tap to enlarge
  during the upload and after; no object URL left behind.
- On the iPhone with the keyboard up: the preview is inside the visible band, and tapping it does not
  leave the terminal stuck without its keyboard.
- `CLAUDE.md`'s "Files for a session" and Terminal notes get a line on the preview.
