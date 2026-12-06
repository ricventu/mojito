# Phone input row: images in the Composer, keys by use (RIC-644)

## Intent

On the phone the terminal's input is the accessory bar and the Composer. Two frictions:
a screenshot pasted in the Composer is lost (only the paperclip sends images), and the
keys are not in the order they are reached for.

## Goals

- Pasting an image (or PDF) in the Composer's field sends it to claude, as the paperclip does.
- The bar's keys follow the human's order of use.

Non-goals: learning the order from taps (keys must never move under the thumb); changes to the
desktop's terminal paste/drop, the server or the limits.

## Approaches

- **Fixed order, chosen by the human** — picked. Muscle memory holds; every device is the same.
- Order learned from taps per device — rejected: keys move over time, devices diverge.
- Image path inserted into the draft — rejected: the path would reach claude inside other text,
  where its turning into `[Image #N]` is unverified. Sent at once instead, like the paperclip.

## Design

**Order** (the human's): Compose · ⇧⏎ · ⏎ · Esc · ^C · ← · → · ↑ · ↓ · Copy, then Tab · ⇧Tab ·
Attach (not placed by the human; after Copy, past the swipe — my call). One fixed list in
`lib/terminal`, pinned by a unit test; `AccessoryBar` renders it.

**Composer paste**: a paste on its textarea whose clipboard has files and no text
(`pastedAttachments`) is prevented and handed to `TerminalPage`'s `attach` (upload, paths pasted
into claude, the "Uploading…" toast; a refusal is the error toast). A drop of files on the field
goes the same way. The Composer stays open and keeps its draft; Insert follows with the text.
A paste with text is untouched.
