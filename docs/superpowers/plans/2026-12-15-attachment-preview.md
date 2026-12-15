# Attachment Preview Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Attaching an image to a session shows its thumbnail, so the human sees it is the right one.

**Architecture:** Web only. `attachFiles` reports its progress; `TerminalPage` turns that into one
sonner custom toast holding `AttachmentPreview`, drawn from the browser's `File`s. `ImageViewer`
learns to show a `File` as well as a server path.

**Tech Stack:** React 19, sonner 2.0.8, Radix sheet, vitest (node, no jsdom).

**Spec:** `docs/superpowers/specs/2026-12-15-attachment-preview-design.md`

## Global Constraints

- Copy, exact: "Uploading…", "Attached", "Tap to enlarge" (only when there is an image). Error texts
  unchanged.
- Stays until the upload ends, then 6000 ms. Position `top-center`.
- Files refused by `validateAttachments` never show a preview.
- No server change, no new dependency. Tailwind utilities, shadcn components, lucide icons with `size`.
- sonner traps, read in its source: re-using the id of a **dismissed** toast raises a new one;
  `toast.error` with a live custom toast's id keeps its `jsx`. So a closed preview is never shown
  again, and an error is a toast of its own after the preview is dismissed.

## Review Focus

- Preview closed (✕, or a tap to enlarge) while uploading: it does not come back as "Attached"; an error is still shown. (Task 1 test)
- A file too large or of a wrong type: the error alone, no flash of a preview. (Task 1 test)
- A PDF whose `type` is empty, or an image the browser cannot draw: icon and name, never a broken image. (Task 1 test; Task 2 browser check)
- Two pastes in a row: two previews, each with its own state. (Task 2 browser check)
- After enlarging and closing, typing still reaches claude on a desktop. (Task 2 browser check)

---

### Task 1: Progress and preview logic

**Files:**
- Modify: `apps/web/src/lib/terminal/attachments.ts`
- Test: `apps/web/test/lib/terminal/attachments.test.ts`

**Interfaces (produces):**
- `type AttachStatus = "uploading" | "attached"`
- `attachFiles(files, io: { upload; paste; onStatus?(status: AttachStatus): void })`, result unchanged.
- `isPreviewable(file: { type: string }): boolean`: true for `IMAGE_TYPES` only.
- `previewHandle(toast: { show(status: AttachStatus): void; dismiss(): void }): { status(s: AttachStatus): void; close(): void; closed(): void }`.
  `status` shows unless already closed; `close` dismisses once and marks closed; `closed` only marks it
  (sonner says the toast went away by itself).

- [ ] **Step 1: Write the failing tests**

```ts
describe("attachFiles' progress", () => {
  it("says uploading before the upload and attached after the paste", async () => {
    const log: string[] = [];
    await attachFiles([file("a.png", "image/png")], {
      upload: async () => (log.push("upload"), ["/s/a.png"]),
      paste: () => void log.push("paste"),
      onStatus: (s) => void log.push(s),
    });
    expect(log).toEqual(["uploading", "upload", "paste", "attached"]);
  });

  it("says nothing for a refused set, and never attached when the upload fails", async () => {
    const onStatus = vi.fn();
    const upload = vi.fn(async () => { throw new Error("no"); });
    await attachFiles([file("a.zip", "application/zip")], { upload, paste: vi.fn(), onStatus });
    expect(onStatus).not.toHaveBeenCalled();
    await attachFiles([file("a.png", "image/png")], { upload, paste: vi.fn(), onStatus });
    expect(onStatus.mock.calls).toEqual([["uploading"]]);
  });
});

describe("isPreviewable", () => {
  it("is the images a session takes, never a PDF, typed or not", () => {
    expect(isPreviewable(file("a.webp", "image/webp"))).toBe(true);
    expect(isPreviewable(file("a.pdf", "application/pdf"))).toBe(false);
    expect(isPreviewable(file("a.pdf", ""))).toBe(false);
  });
});

describe("previewHandle", () => {
  const setup = () => {
    const toast = { show: vi.fn(), dismiss: vi.fn() };
    return { toast, handle: previewHandle(toast) };
  };
  it("shows each status while open", () => {
    const { toast, handle } = setup();
    handle.status("uploading");
    handle.status("attached");
    expect(toast.show.mock.calls).toEqual([["uploading"], ["attached"]]);
  });
  it("never comes back once closed, by us or by the human", () => {
    for (const how of ["close", "closed"] as const) {
      const { toast, handle } = setup();
      handle.status("uploading");
      handle[how]();
      handle.status("attached");
      expect(toast.show).toHaveBeenCalledTimes(1);
    }
  });
  it("dismisses once, and not a toast already gone", () => {
    const a = setup();
    a.handle.close();
    a.handle.close();
    expect(a.toast.dismiss).toHaveBeenCalledTimes(1);
    const b = setup();
    b.handle.closed();
    b.handle.close();
    expect(b.toast.dismiss).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2:** `pnpm --filter @mojito/web exec vitest run test/lib/terminal/attachments.test.ts`. Expected: FAIL, `isPreviewable`/`previewHandle` not exported.
- [ ] **Step 3:** Implement the interfaces above. `close` marks closed **before** calling `dismiss`, since sonner answers a dismiss with `onDismiss` → `closed`.
- [ ] **Step 4:** Same command. Expected: PASS.
- [ ] **Step 5:** Commit `feat(web): attachFiles reports its progress`.

### Task 2: The preview, the viewer, the wiring

**Files:**
- Create: `apps/web/src/components/terminal/AttachmentPreview.tsx`
- Modify: `apps/web/src/components/terminal/ImageViewer.tsx`, `apps/web/src/components/terminal/TerminalPage.tsx` (`attach`, `imageState`, the `ImageViewer` element), `apps/web/src/App.tsx` (`Toaster`), `apps/web/test/safeArea.test.ts`, `CLAUDE.md`

**Interfaces:**
- Consumes: Task 1's `AttachStatus`, `onStatus`, `isPreviewable`, `previewHandle`.
- Produces: `AttachmentPreview({ files: File[]; status: AttachStatus; onOpen(file: File): void; onClose(): void })`; `ImageViewer`'s `path: string` becomes `source: string | File`.

- [ ] **Step 1:** In `safeArea.test.ts`'s "surfaces that touch an edge" table add `["src/App.tsx", "calc(var(--sat) + 4rem)"]`. Run `pnpm --filter @mojito/web exec vitest run test/safeArea.test.ts`. Expected: FAIL on that row.
- [ ] **Step 2:** `App.tsx`: give `Toaster` both `offset` and `mobileOffset` as `{ top: "calc(var(--sat) + 4rem)" }`. Only `top` is set, so the bottom toasts keep their place. Re-run. Expected: PASS.
- [ ] **Step 3:** `ImageViewer`: for a `File`, the name is `file.name` and the object URL comes from the file itself, made and revoked in the same effect as today, with no fetch. An `onError` on the `<img>` shows the existing error line with "Could not show the image".
- [ ] **Step 4:** `AttachmentPreview`: a `bg-popover text-popover-foreground border rounded-lg shadow-lg` card at most the toaster's width (`w-[var(--width)] max-w-full`); thumbnails (`size-20 object-contain` on `bg-muted`) in a wrapping row, then status text, "Tap to enlarge", and an ✕ `Button` (`aria-label="Close"`).
  - Object URLs are made in an effect on mount and revoked on unmount, so a status change never reloads them.
  - A file that is not `isPreviewable`, or whose `<img>` fires `onError`, is a `FileText` icon with its name, truncated, and no button.
  - Each thumbnail is a `<button aria-label={`Enlarge ${file.name}`}>` whose `<img>` is `pointer-events-none` (sonner starts a swipe unless the press lands on a `BUTTON`).
  - The card `preventDefault`s `mousedown`, so the terminal keeps the focus and Radix gives it back when the viewer closes.
  - The status text is `role="status"`.
- [ ] **Step 5:** `TerminalPage`:
  - `attach` makes one id and one `previewHandle` per call. `show` is `toast.custom(() => <AttachmentPreview … />, { id, position: "top-center", duration: status === "uploading" ? Infinity : 6000, onDismiss: handle.closed, onAutoClose: handle.closed })`; `dismiss` is `toast.dismiss(id)`.
  - `onOpen` closes the preview and opens the viewer on the file: sonner draws above every sheet, so left open it would cover the viewer.
  - On `{ ok: false }`: `handle.close()`, then `toast.error(r.error)` without the id.
  - Open handles are kept in a ref; an effect keyed on `scope` closes them all in its cleanup.
  - `imageState` becomes `{ scope: string; source: string | File }`; the viewer's `key` is the path, or the file's name.
- [ ] **Step 6:** `pnpm test && pnpm typecheck && pnpm build`. Expected: all pass.
- [ ] **Step 7:** Browser check with `pnpm dev` and a throwaway `mj-` shell session, never a live agent's. Paste, drop and picker; one image, three, a PDF, a text file renamed `.png`, a file over 10 MB; two pastes in a row; ✕ and enlarge during a throttled upload; after closing the viewer, typing reaches the terminal; widths 1280 and 375. Expected: as the spec says, no console error.
- [ ] **Step 8:** `CLAUDE.md`: in the Terminal notes' "Files (`lib/terminal/attachments.ts`)" passage, two sentences: the preview toast and the sonner traps from Global Constraints.
- [ ] **Step 9:** Commit `feat(web): a preview of the image attached to a session`.

Left to the human: the iPhone with the keyboard up (the preview sits inside the visible band; the keyboard still works after enlarging).
