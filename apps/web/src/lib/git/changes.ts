import type { CommitFile } from "@mojito/shared";

/** A file whose diff is longer than this (added + removed) starts closed. */
export const COLLAPSE_LINES = 400;

/** A file's status letter, spelled out, in its colour token. */
export const STATUS: Record<string, { label: string; className: string }> = {
  A: { label: "Added", className: "text-success" },
  D: { label: "Deleted", className: "text-danger" },
  M: { label: "Modified", className: "text-warning" },
  R: { label: "Renamed", className: "text-info" },
  C: { label: "Copied", className: "text-info" },
  T: { label: "Type changed", className: "text-muted-foreground" },
};

export function statusOf(file: CommitFile): { label: string; className: string } {
  return STATUS[file.status] ?? { label: file.status, className: "text-muted-foreground" };
}

/**
 * Why a file's section starts closed, or null for open. `countsKnown`: some file in the list has
 * line counts — an older peer sends none, and then a file without them is not called binary.
 */
export function initialCollapse(file: CommitFile, countsKnown: boolean): string | null {
  if (file.status === "D") return "Deleted";
  const counted = file.added !== undefined && file.removed !== undefined;
  if (!counted) return countsKnown ? "Binary" : null;
  const lines = file.added! + file.removed!;
  return lines > COLLAPSE_LINES ? `Large diff · ${lines} lines` : null;
}

/** Whether any file of the list carries line counts (`initialCollapse`'s `countsKnown`). */
export function hasCounts(files: CommitFile[]): boolean {
  return files.some((f) => f.added !== undefined && f.removed !== undefined);
}

/** A file's identity in a list: a rename and a plain file of the same path are two. */
export function fileId(file: CommitFile): string {
  return `${file.from ?? ""}\0${file.path}`;
}

export interface CurrentStore {
  get: () => string | null;
  set: (id: string | null) => void;
  subscribe: (listener: () => void) => () => void;
}

/**
 * The scroll-spy's current file, outside React state: only what shows it (the index, the menu)
 * subscribes, so a file crossing the top never re-renders the diffs.
 */
export function createCurrentStore(): CurrentStore {
  let value: string | null = null;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set: (id) => {
      if (id === value) return;
      value = id;
      for (const l of [...listeners]) l();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

/** `fileId` as a DOM id (the scroll target): base64url of its UTF-8, behind a letter. */
export function fileDomId(file: CommitFile): string {
  let binary = "";
  for (const byte of new TextEncoder().encode(fileId(file))) binary += String.fromCharCode(byte);
  return `f-${btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")}`;
}
