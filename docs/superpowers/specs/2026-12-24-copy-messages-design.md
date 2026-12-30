# Copy claude's messages from a phone (RIC-670)

Date: 2026-12-24.

## Why

On a phone "Copy text" is unusable: the copy has extra line breaks, selecting is hard, long text does not scroll, and
the prompt and claude's scroll hint come along. What the human copies is **commands, or formatted text to paste
elsewhere**.

The panel (`CopyBuffer`) is a snapshot of the rows drawn on screen, in a box 42% of the screen tall. claude wraps its
own text, so a real line break can only be guessed (`seam`), and its full-screen view leaves no scrollback in the
browser: there is one screenful, prompt included, whatever the box does.

## Approaches

1. **A list of claude's messages, read from its conversation file** (picked by the human): the original Markdown,
   earlier messages too, a Copy per message and per code block. The most work, and the file's format is claude's own:
   when it cannot be read, Copy falls back to the screen.
2. Only the last reply, from the Stop hook: less work, but nothing earlier, and nothing before the turn ends.
3. A taller box without the prompt: still one screenful, guessed line breaks, no formatting.

## Goals

- A command is copied with one tap, exactly as claude wrote it.
- A message is copied with one tap and pastes with its formatting where the target takes it.
- Part of a message can be selected by long-press, in a view that scrolls.
- The same for a peer's session.

## Not goals

- Tool output, diffs, claude's thinking, subagents' messages: not in the list. What is on screen stays reachable in
  the Screen view. (The human's own prompts were left out too, until RIC-682: see its section below.)
- Desktop: the Copy key is on the touch key row only, as today; a mouse already copies from the terminal.
- Live updates: the list is read when it opens. Text moving under a selection cannot be copied.

## Server

`GET /api/sessions/:id/messages` → `{messages: SessionMessage[], more: boolean}`, `SessionMessage` = `{id, at, text}`
(the line's `uuid`, its `timestamp`, the Markdown), oldest first.

- **The file** is `<claude config>/projects/*/<claudeSessionId>.jsonl`, the config folder being `CLAUDE_CONFIG_DIR`
  or `~/.claude`. Found by name in every project folder, never by computing the folder's name: `EnterWorktree` moves
  it. With several, the newest. The id is already a plain one (`CLAUDE_SESSION_ID` in `hookMap.ts`).
- **A message** is a line of type `assistant`, not `isSidechain`, not `isApiErrorMessage`, with non-blank `text`
  blocks (joined by a blank line). Any line that does not parse or has another shape is skipped.
- **Read from the end**, in 1 MB chunks, until 50 messages, 64 MB read or the start of the file; `more` = it stopped
  before the start. Files reach 89 MB, but the last 50 messages took 13-73 ms on the four largest here (at most 47 MB
  read). A line may span chunks (the longest seen is 2.4 MB) and a chunk may cut a UTF-8 character: split on the
  newline byte, decode whole lines only. Async reads: the server also carries every terminal.
- 404 `unknown session: <id>` (worded as the notes' route) for no row; 404 `no conversation to read` for a shell, a
  row with no `claudeSessionId`, or no file. Read only; nothing is stored or logged.
- A message claude finished mid-turn is already in the file (verified on 2.1.358). After a `/clear` the id is the new
  conversation's, so the list starts over.
- On the peer relay's table: `GET sessions/:id/messages`.

## Web

The Copy key opens a sheet over the terminal, nearly full height (a bottom sheet, `BOTTOM_SHEET_CLASS`'s 92dvh), so
the pty is never resized: its open state is its own, no longer the composer's `panel`, so an open composer stays as it
is under it. `CopyBuffer`'s 42dvh box goes.

```
 Copy        [Messages | Screen]   ✕
 ───────────────────────────────────
 14:02                        [Copy]
 I rebased the branch onto main.
 Then run:
 ┌────────────────────────────────┐
 │ make deploy             [Copy] │
 └────────────────────────────────┘

 14:10                        [Copy]
 …
```

- **Messages** (the default): rendered Markdown, newest at the bottom, opened there. With `more`, the top says
  "Older messages are not shown". One scroll for the whole list; everything selectable. A code block scrolls sideways
  in its own box, its Copy outside the scrolling part.
- **Copy on a code block**: its text alone, without the fence and the last newline.
- **Copy on a message**: two flavours in one clipboard item, `text/html` (the rendered message, without Mojito's
  classes, styles and Copy buttons) and `text/plain` (the Markdown as claude wrote it). Without the async clipboard
  (plain http) the existing `copy`-event path sets both. The toast is `copyWithToast`'s "Copied" / "Copy failed".
- **A tap on inline code copies it**: claude often writes a command inside a sentence, and a short word is the hardest
  thing to select with a thumb. A tap that ends a selection does nothing.
- **Screen**: today's snapshot (`bufferText`, unchanged) as selectable text, for what is not a message: a tool's
  output, a diff, a dialog. The whole height, opened at the bottom, taken when the sheet opens.
- A **shell** has Screen alone, no switch, no request.
- **When the messages cannot be read** (404, an older peer's catch-all 404, offline, a network failure) or there are
  none yet, the sheet shows Screen with one line saying why ("No messages yet", also for the 404 `no conversation to read`; "<peer> runs an older Mojito", "Could
  not read the messages"), and the switch still lets one go back to retry. While loading, a spinner in Messages.
- Rendered as `MarkdownView` does (images their alt text, raw HTML never), through a variant of it: only http(s) links
  are links, in a new tab; a `mailto:` or a relative `.md` is plain text, since a General session has no project to
  open a document in.
- The query's key lives outside `qk` (as `noteKeys`), `gcTime: 0`, no refetch on focus or reconnect: each opening
  reads afresh. The host goes through `hostApi`.
- react-markdown is loaded only when the sheet opens, unless the terminal's chunk already carries it.
- The key keeps its id, place and icon in the row; its label stays "Copy text".

## Tests

- Server, on files in a temp folder: chunk edges (a line across chunks, a split UTF-8 character), the 50-message and
  64 MB stops and `more`, skipped lines (sidechain, thinking, tool use, API error, garbage), several text blocks, the
  file found in another project folder, the newest of two, each 404. The relay table.
- Web, in node: the reason shown for each failure, the code block's text, the two flavours handed to the clipboard and
  the fallback without it.
- In a browser at 375px: the sheet, both views, copy and paste of a message and a code block. On a real iPhone: the
  human's check, since long-press and paste cannot be tried from here.

## Left to the builder

File and component names, how the HTML flavour is cleaned, the spacing. `CLAUDE.md` gets a short entry for the
endpoint and the sheet, replacing what it says of the buffer copy.

## The human's prompts too (RIC-682)

The list read as half a conversation: claude's answers without the questions. It now carries the human's prompts in
their place, `SessionMessage.author` = `"human"` (`"claude"` for claude's; absent from an older peer, which sends
claude's only). They count against the 50.

- **A prompt** is a line of type `user`, not `isSidechain`, `isMeta` or `isCompactSummary`, with no `tool_result`
  block, its text blocks joined and trimmed (an image block is dropped, its `[Image #N]` stays in the text). claude
  writes much else as the human's, told apart on 2.1.358 by the line's marks: `origin.kind` is `human` for a prompt
  (`peer` a subagent's report, `task-notification` a background task's), and `promptSource` is `typed`,
  `suggestion_accepted` or `queued` (`system` for what the harness sends). `origin` decides when present, else
  `promptSource`; a line with neither, from another claude, counts unless it opens with a tag (`<bash-input>`,
  `<local-command-stdout>`, …) or is an interruption marker.
- **A slash command** sent to claude (`<command-message>…<command-name>/x</command-name><command-args>…`) comes back as
  typed, `/x args`. One claude code runs itself (`/clear`, `/model`, `/compact`) is recorded name first, never reaches
  claude, and is left out.
- `readMessages` reads prompts only when asked (`prompts: true`, the route): `LiveMessages` wants claude's last words
  for the session row.
- **Web**: a prompt is "You" beside its time, in a muted block, as typed — never Markdown, where a `*` or a `#` would
  be lost; its Copy hands over the text alone.
- A prompt retyped after a rewind is in the file twice (it is a tree, `parentUuid`), and so it is listed twice, as
  claude's answers on both branches already were. Following the chain from the last line would fix both; not done.
