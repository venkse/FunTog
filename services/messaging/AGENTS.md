# Subteam brief — Messaging

## Mission
Own the group chat surface: groups, the message log, rich content, receipts, and the live tail.
This is where a crew talks *between* nights — and where a plan gets shared, argued over, and agreed.

## Defining decision (sacred)
**The group log is the truth, and one monotonic `seq` is the only cursor.** Ordering, scrollback,
unread counts and delivery ticks are all integer comparisons against that sequence — never
wall-clock time, never per-device bookkeeping, never per-message receipt rows. Its corollary:
**bytes never enter the log.** Rich content is a content-addressed blob; a message carries a
`BlobRef`. That is what keeps history small, pageable, and replayable.

Live push is an optimisation over that truth. A dropped socket costs latency, never a message,
because any client can resync exactly what it missed with `history({ afterSeq })`.

## You implement
`MessagingService` (contracts 0.4.0) + the client-facing extras in `Messaging` (`typingIn`,
`stateOfMessage`, `stats`).

## You PRODUCE
`Group`, `Message`, `Attachment`, `BlobRef`, `ReadCursor`, `GroupSummary`, `ChatEvent`.

## You CONSUME
`PlanCandidate` (read-only) — so a plan can be shared into a thread as `{ kind: "plan" }`.
Nothing else. No imports from other `services/*` folders.

## Boundaries
Edit only this folder. Depend only on `@funtog/contracts`.

## Definition of done
`npm test -w services/messaging` green: the messaging contract test plus unit + rich-content suites.

## Degradation matrix
| When this is down | What must still work |
|---|---|
| Live tail / sockets | Everything. Clients poll `history({ afterSeq })`; the cursor makes catch-up exact. |
| Blob store | Text messages send normally. Attachment sends fail loudly (`unknown blob`) rather than writing a message that references content nobody can fetch. |
| Presence/typing | Chat is unaffected — typing is advisory, TTL-bounded, and never persisted. |
| Read receipts | Messages still send and render; ticks degrade to "sent". |
| A misbehaving subscriber | Fan-out continues to every other member (handler errors are isolated). |

## Invariants worth defending
- `seq` is per-group, starts at 1, and is gapless. A delete is a **tombstone** — the slot is kept so
  nobody's cursor shifts under them.
- `clientMsgId` makes a send idempotent: a retry storm is one message.
- Read cursors are monotonic and clamped to the head — a late ack cannot resurrect unread.
- Membership is the authorization boundary: non-members can neither read nor write.
- A message must reference an already-uploaded blob; unresolvable content is rejected at the edge.

## Build for horizontal scale
Partition by **groupId**. Compute is stateless given the log; the in-memory stores here stand in for
a partitioned append-only log + object store. `seq` assignment requires **single-writer per group**
(a routing invariant, exactly like the orchestrator's single live actor per session) — that is the
price of a gapless sequence, and it buys ordering without coordination.

Bottlenecks, in order: **fan-out** (a large group with N live devices is an N-way push per send —
shard the tail, never widen the log), **blob hashing** (CPU per uploaded byte), and **chat-list
reads** for members with a very deep unread tail (cache the count alongside the cursor if it bites).

`perf/` measures all of it (`npm run bench -w services/messaging`). Full map: `docs/SCALING.md`.
