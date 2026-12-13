# FunTog — build status

_Phase 1 (parallel subsystem build) complete: all six subsystems implemented to green against the frozen contracts. Messaging (group chat) added since, as a seventh subsystem built to the same rules._

## Subsystems — all green

| Subsystem | Defining decision (the sacred call it was built around) | Tests |
|---|---|---|
| **Memory + Ledger** | Event store + rebuildable CQRS projections (replay rebuilds identical state) | contract + 4 |
| **Convergence Orchestrator** | Session state machine *is* the contract; deterministic core isolated from the generation tier via circuit breaker | contract + 10 |
| **Character Engine** | Persona precedence `override > learned > base`; hot render path decoupled from cold evolution | contract + 7 |
| **Suggestion Engine** | Never ask the model for facts — model emits typed slots; Venue binds; capped feasibility/repair; switchable grounding mode | contract + 8 |
| **Venue / Knowledge** | Contain the external-data swamp behind `resolveVenues`; cache hard; singleflight; fast-fail coverage gaps | contract + 7 |
| **Crew + Identity** | Join by link — no install, no account to vote; signed stateless tokens (O(1) verify); idempotent joins | contract + 8 |
| **Messaging** | The group log is the truth: one per-group monotonic `seq` drives order, unread and ticks; bytes never enter the log (content-addressed blobs) | contract + 25 |

`packages/test-harness` self-test (7 mocks satisfy 7 contracts) + the above = **51 passing, 0 failing** at the end of phase 1 (111 today, see below).

Run it: `npm test` (per subsystem: `npm test -w services/<name>`). Perf: `npm run bench -w services/<name>`.

## Playable crew planner (apps/web/plan.html)
The real orchestrator, character engine, memory/Ledger, crew identity, suggestion and venue services,
wired together in the browser: crew → spark → voiced plans → pass-the-phone vote → verdict
(clear winner / Ledger fairness / Wheel) → locked plan + share text. Seven personas, each with its own
lines (`apps/web/src/voice.ts`). Crew, Ledger and an in-progress vote persist in localStorage and survive
reloads; broken or blocked storage falls back to memory. Bengaluru is the launch market in the stub
venue provider. CI runs a three-night Playwright check on desktop and phone (`web e2e` job), and the
Pages deploy runs it again against the live site.

Not yet: real multi-device join (needs a hosted server; Pages is static), real venue data.

## Verified across a real edge
Suggestion's `grounded` mode was run against the **real** Venue (not the mock) and produced a fully
bound plan honoring crew constraints, degrading to shapes for uncovered areas with no invented venues.
This is the contracts-first bet paying off: two independently built services composed with zero glue.

## Phase 2 — integration (next)
Everything below is deliberately still behind a seam; the interfaces are ready for the swap:
- **Swap mocks for reals along every edge** (Orchestrator → Suggestion/Character/Memory; Suggestion → Venue; Orchestrator/Character → Crew tokens).
- **Inject real models**: the `StructureModel` (Suggestion) and `VoiceModel` (Character) are template stand-ins; plug in the LLM-backed implementations.
- **Real provider**: the Venue `PlacesProvider` stub → the real Places/Maps SDK (lives only in that one folder).
- **Real persistence**: Memory's in-memory event store → durable, crew-partitioned storage.
- **Frontend**: wire the mascot mood animations (`services/character-engine/assets/funtog-mascot.html`) into the React prototype; build the join-by-link flow.
- **Push to GitHub** and stand up CI on the real matrix.

## Hardening pass (post-Phase-1 revalidation)
Revalidated from clean install, then executed in order:
1. **Golden-night e2e** — all six REAL services through two full nights (tie→wheel, decisive→ledger+evolution).
   Caught a live seam bug on first run: the orchestrator's join token didn't round-trip through
   Crew/Identity. Token minting now belongs to Crew via `OrchestratorDeps.mintJoinToken`.
2. **Event schema versioning** (memory-ledger): every persisted event stamped `v:1`; readers tolerate
   legacy (no `v` ⇒ v1) and fail loudly on future versions.
3. **Key rotation** (crew-identity): `kid.payload.sig` tokens + keyring; rotate without killing live links.
4. **Bounded venue cache**: LRU (default 10k keys); stale-on-error degrade preserved.
5. **SessionStore port** (contracts 0.3.0): checkpoint-on-change + rehydrate-on-miss. Crash handoff
   proven by test (fresh process finishes a mid-vote night; LWW survives replay). Honest scope:
   durability + handoff, NOT concurrency control — single-writer stays a routing invariant.

Suite: 51 → 69 tests, all green.

## Messaging — the group chat (contracts 0.4.0)
A seventh subsystem, built to the same rules: `services/messaging/` implements `MessagingService`,
green against a contract test that pins the invariants (seq ordering, idempotent sends, rich content
by reference, unread from one cursor, a live tail that can be lost without losing a message).

What it does: groups with roles and join-by-link invites; an append-only message log per group;
rich content — photo, video, voice note, file, link, location, poll, and a **FunTog plan shared
straight into the thread**; replies, reactions, edits, tombstone deletes; typing indicators; read
cursors and WhatsApp-style delivery ticks (one tick sent, two delivered, blue read).

Surfaces:
- **API** — `/api/chat/*` on `apps/server`: REST for everything durable, one SSE stream per member
  for the live tail, blob upload/download for content (see README for the route list).
- **Client** — `/chat` (`apps/web/chat.html`): a WhatsApp-style two-pane client. On the static Pages
  build there is no server, so it bundles and runs the **real messaging service inside the tab**;
  switch identity to play the other side.

The contract change is recorded in `docs/contract-changes/0.4.0-messaging.md` (purely additive:
0.3.0 consumers are untouched). Perf: send p50 ~11 µs into a 50-member group with 25 live devices;
history and chat-list reads stay flat at 20k messages (`npm run bench -w services/messaging`).

Suite: 69 → **111 tests**, all green.

## Character exploration → integrated
Six alternative characters (Momo, Pip, Lumi, Boo, Dizzy, Koko) are now first-class
personas in the Character Engine registry — full 8-mood sprite maps, dials, and flair.
`setPersona(crewId, id)` chooses one and persists via Memory (override precedence).
Client side: `assets/funtog-characters.html` is the choosable gallery — 7 rigs × 8 moods
on a shared animation grammar; the caption displays the live persona→mood→sprite contract.
Exploration lineup preserved at `assets/character-exploration.html`.
