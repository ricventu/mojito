# Touch keys: your order, synced (RIC-659)

Approved 2026-12-17.

## Why

The touch key row under the terminal (`ACCESSORY_SLOTS`) is a fixed list, reordered four times in a week
(RIC-644, 2026-12-12 twice, RIC-660), each time a code change and a deploy on every node. The human wants to
arrange it from the phone and have the order follow them to every node.

## What it does

- **Settings → Touch keys**: the 14 keys drawn as the bar draws them, wrapped so all show. Tap a key (it lifts),
  then tap where it goes: any move is two taps, no drag. Saved at once. Reset restores the shipped order.
- **Order only**: no hiding, no new keys. One order for every project and device on a node.
- **Synced automatically between nodes**: the latest edit wins. A node that was offline catches up when its peer
  link opens. A reset is an edit, so it syncs too. A node never edited (no date) never overrides one that was.
- **Future keys**: a key a later version adds, missing from a stored order, appears at its default place; an
  unknown key (from a newer node) is ignored on read and kept nowhere. The human's order of the rest stays.
- An older node keeps its fixed order until it is updated.

## Non-goals

Hiding keys, custom keys (bytes), per-device or per-project orders, a manual sync step, the desktop header.

## Approaches

1. **Automatic, server to server, latest edit wins** (picked). Each node already holds a live link to its peers;
   pulling the newer order over it needs no browser and no new relay route. Loses the older of two edits made
   apart, which is cheap for a key order.
2. **Manual, like commands** (`commands/sync`): nothing overwritten unseen, but every change is an extra step,
   for a setting where a lost edit costs a few taps.
3. **Browser-only (localStorage)**: no sync at all, which is the ticket's point.

## How (calls left to the builder, as decided)

- Each slot gets a stable id (`compose`, `prompts`, `right`, `tab`, `esc`, `ctrl-c`, `shift-enter`,
  `enter`, `up`, `down`, `left`, `copy`, `shift-tab`, `attach`). The settings key `touchKeys` stores
  `{order: string[], editedAt: string} | null` (null: never edited, the shipped order). `editedAt` is stamped by
  the server on a PUT that changes the order, never trusted from a client.
- Read leniently (`readTouchKeys`): unknown or repeated ids dropped, missing ones inserted at their default place.
- Sync: `PeerLink` reads the peer's `/api/settings` on open and on the peer's `settings.updated`; when the peer's
  `touchKeys.editedAt` is strictly newer than this node's, this node stores it (with that date) and emits
  `settings.updated`. Equal or older does nothing, so two nodes never ping-pong. An older peer sends no
  `touchKeys`: nothing happens.
- Clock skew between nodes decides a near-simultaneous pair of edits; accepted.
