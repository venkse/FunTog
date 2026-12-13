# FunTog

A character-driven group event planner. FunTog is the friend in your group who actually
plans things — and makes the planning itself fun.

This is a **modular monorepo**. Each subsystem lives in its own folder under `services/`,
owned by one (agentic) subteam, and built against shared contracts in `packages/contracts`.

## Try it: plan a night with your crew

**`apps/web/plan.html`** is the playable app (live at `https://venkse.github.io/FunTog/plan.html` once merged):
name your crew, pick your FunTog, give it a vibe and a Bengaluru area, and it cooks up three
voiced plans. Pass the phone round for a secret vote; a tie goes to whoever the Ledger says is owed,
or to the Wheel. Everything runs in the browser and is saved on that phone (crew, Ledger, a vote in
progress), so a reload never loses a night. Venue names come from the stub provider and are
placeholders until a real Places feed is plugged in.

Glitch check in a real browser (desktop + phone): `npm run build -w @funtog/web && node apps/web/e2e-plan.mjs`.

## Navigation
- `docs/architecture/` — the architecture source of truth (high-level view, sequence, contract
  matrix, and the four subsystem deep-dives). **Read `funtog-architecture.md` first.**
- `docs/BUILD-PLAN.md` — how the parallel build is sequenced.
- `AGENTS.md` — rules of engagement for every subteam. **Read before touching code.**
- `packages/contracts/` — the frozen contract surface every team codes against.
- `packages/mocks/` — contract-faithful fakes of every subsystem, so you can build in isolation.
- `services/<subsystem>/` — one subsystem per folder, each with its own `AGENTS.md` brief.
- `docs/contract-changes/` — the record of every change to the frozen contract surface.

## Quick start (per subteam)
1. Read `AGENTS.md` (root) and your `services/<you>/AGENTS.md`.
2. Implement your service's interface from `packages/contracts/src/services.ts`.
3. Develop and test against `packages/mocks` for your dependencies.
4. Done = your unit tests + the contract tests for what you produce are green.

## Run & deploy

`apps/server` is the deployable surface: a small HTTP server wiring the real
suggestion-engine + venue-knowledge + messaging services (stub venue provider) plus the character
demo pages and the group chat client. Like everything here it runs straight from TypeScript via
tsx — no build step.

```sh
npm install
npm test                                  # all workspaces
npm start --workspace @funtog/server      # http://localhost:3000
```

Endpoints: `/` (index), `/healthz`, `GET|POST /api/plans` (params/body: `vibe`, `area`,
`groundingMode`, `crewConstraints`), `/demo/<page>.html`, `/chat` (the chat client), and the
messaging API under `/api/chat/*`.

**Group chat.** `/chat` is a WhatsApp-style client for the crew: group threads, photos, video, voice
notes, files, links, locations, polls and the night's plan shared into the conversation, with
replies, reactions, edits/deletes, typing indicators, unread badges and delivery ticks. Open it in
two tabs (or on two devices) and switch identity to watch the ticks turn blue.

```
GET    /api/chat/health                      liveness: live connections, stored blobs
GET    /api/chat/groups?memberId=…           the chat list (last message + unread)
POST   /api/chat/groups                      create a group
GET    /api/chat/groups/:id/messages         history — beforeSeq (scrollback) / afterSeq (catch-up)
POST   /api/chat/groups/:id/messages         send (text and/or attachments; clientMsgId = idempotent)
POST   /api/chat/groups/:id/read             move the read cursor
POST   /api/chat/groups/:id/invite           mint a join-by-link invite
POST   /api/chat/blobs · GET /api/chat/blobs/:id    rich content in and out
GET    /api/chat/stream?memberId=…           the live tail (server-sent events)
```

**Container:** `docker build -t funtog . && docker run -p 3000:3000 funtog`

**Pipeline:** `.github/workflows/ci.yml` tests every push/PR; `.github/workflows/deploy.yml`
runs on pushes to `main` — tests, builds the image, pushes it to
`ghcr.io/venkse/funtog` (`latest` + short-SHA tags), and smoke-tests the pushed image
against `/healthz`. Pull a deployed build with `docker pull ghcr.io/venkse/funtog:latest`.

**Website:** https://venkse.github.io/FunTog/ — a static build of `apps/web`, deployed by
`.github/workflows/pages.yml` on every push to `main`. It bundles the real suggestion-engine
and venue-knowledge services with esbuild so plan generation runs entirely client-side, and
hosts the character demo pages under `/demo/`. `/chat.html` there runs the **real messaging service
inside the tab** (no server to talk to on Pages), so the group chat is fully playable — switch
identity to be the other side of the conversation. Build locally with
`npm run build --workspace @funtog/web` (output in `apps/web/dist`).
