// Durability for the static site, where there is no server: everything a crew builds up lives in
// this browser's storage, behind the same ports the real services use in production.
//
//  - Crew roster: who's in, plus the crew id the Ledger is keyed on.
//  - durableMemory(): wraps the REAL memory-ledger. Every write is appended to a small log in
//    storage, and on boot the log is replayed into a fresh event store. Memory is event-sourced,
//    so replay rebuilds the identical Ledger and persona state (that is its defining decision).
//  - LocalSessionStore: the orchestrator's SessionStore port (contracts 0.3.0). A night in the
//    middle of a vote survives a reload, because the orchestrator rehydrates on a cache miss.
//
// Storage can be missing or full (private mode, quota). Every access is guarded: the app keeps
// working in memory and simply forgets on reload, which is the same "availability first" stance
// the services take.
import { createMemory } from "@funtog/memory-ledger";
import type {
  MemoryService, NightRecord, PersonaDelta, SessionStore, PersistedSession,
} from "@funtog/contracts";

export interface KV { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void; }

/** Storage that never throws. Falls back to an in-memory map if the real one is unusable. */
export function safeStorage(real?: KV | null): KV {
  const mem = new Map<string, string>();
  let ok = !!real;
  if (real) {
    try { real.setItem("funtog.probe", "1"); real.removeItem("funtog.probe"); } catch { ok = false; }
  }
  return {
    getItem(k) { if (ok) { try { return real!.getItem(k); } catch { /* fall through */ } } return mem.get(k) ?? null; },
    setItem(k, v) { mem.set(k, v); if (ok) { try { real!.setItem(k, v); } catch { /* quota: keep in memory */ } } },
    removeItem(k) { mem.delete(k); if (ok) { try { real!.removeItem(k); } catch { /* ignore */ } } },
  };
}

function readJSON<T>(kv: KV, key: string): T | null {
  const raw = kv.getItem(key);
  if (!raw) return null;
  try { return JSON.parse(raw) as T; } catch { return null; }   // corrupt entry → treat as absent
}

/* ------------------------------------------------------------------ crew roster */

export interface Member { id: string; name: string }
export interface Roster { v: 1; crewId: string; crewName: string; members: Member[]; secret: string }

const ROSTER_KEY = "funtog.v1.roster";

export function loadRoster(kv: KV): Roster | null {
  const r = readJSON<Roster>(kv, ROSTER_KEY);
  if (!r || r.v !== 1 || typeof r.crewId !== "string" || !Array.isArray(r.members)) return null;
  const members = r.members.filter((m) => m && typeof m.id === "string" && typeof m.name === "string" && m.name.trim());
  if (members.length < 2) return null;
  return { ...r, members, crewName: String(r.crewName || "The Crew") };
}
export function saveRoster(kv: KV, r: Roster): void { kv.setItem(ROSTER_KEY, JSON.stringify(r)); }

export const LIMITS = { minMembers: 2, maxMembers: 6, nameMax: 20, crewMax: 30 } as const;

/** Validate the crew form. Returns cleaned names, or the problem in plain words. */
export function checkCrew(crewName: string, names: string[]): { ok: true; crewName: string; names: string[] } | { ok: false; error: string } {
  const cleaned = names.map((n) => n.replace(/\s+/g, " ").trim()).filter(Boolean);
  if (cleaned.length < LIMITS.minMembers) return { ok: false, error: "Add at least two people. A crew of one is just a nap." };
  if (cleaned.length > LIMITS.maxMembers) return { ok: false, error: `Up to ${LIMITS.maxMembers} people for now.` };
  if (cleaned.some((n) => n.length > LIMITS.nameMax)) return { ok: false, error: `Keep names under ${LIMITS.nameMax} letters.` };
  const seen = new Set<string>();
  for (const n of cleaned) {
    const k = n.toLowerCase();
    if (seen.has(k)) return { ok: false, error: `"${n}" is in there twice. Add an initial so I can tell them apart.` };
    seen.add(k);
  }
  const c = crewName.replace(/\s+/g, " ").trim().slice(0, LIMITS.crewMax) || "The Usual Suspects";
  return { ok: true, crewName: c, names: cleaned };
}

/** Keep each person's member id when the crew is edited (their Ledger history stays theirs). */
export function mergeMembers(prev: Member[], names: string[], newId: () => string): Member[] {
  const byName = new Map(prev.map((m) => [m.name.toLowerCase(), m]));
  return names.map((name) => {
    const old = byName.get(name.toLowerCase());
    return old ? { id: old.id, name } : { id: newId(), name };
  });
}

/* ------------------------------------------------------------------ durable memory */

type Entry =
  | { k: "night"; r: NightRecord }
  | { k: "delta"; d: PersonaDelta }
  | { k: "override"; crewId: string; o: Record<string, unknown>; why?: string };

const MEM_KEY = "funtog.v1.memory";
const MAX_ENTRIES = 400;

/**
 * The real memory-ledger, made durable by an append-only log in storage. Reads go straight to the
 * real projections. Persona overrides are compacted (only the latest per crew is kept), because
 * the resolver only ever reads the newest one; night records are never dropped below the cap.
 */
export async function durableMemory(kv: KV): Promise<MemoryService> {
  const inner = createMemory();
  let log: Entry[] = readJSON<Entry[]>(kv, MEM_KEY) ?? [];
  if (!Array.isArray(log)) log = [];

  for (const e of log) {                      // replay → identical projections
    try {
      if (e.k === "night") await inner.appendNightRecord(e.r);
      else if (e.k === "delta") await inner.writePersonaDelta(e.d);
      else if (e.k === "override") await inner.declareOverride(e.crewId, e.o, e.why);
    } catch { /* a bad entry must not take the app down */ }
  }

  const persist = (): void => {
    if (log.length > MAX_ENTRIES) {
      const nights = log.filter((e) => e.k === "night").slice(-MAX_ENTRIES);
      const rest = log.filter((e) => e.k !== "night");
      log = [...rest, ...nights];
    }
    kv.setItem(MEM_KEY, JSON.stringify(log));
  };

  return {
    async appendNightRecord(r) { await inner.appendNightRecord(r); log.push({ k: "night", r }); persist(); },
    async writePersonaDelta(d) { await inner.writePersonaDelta(d); log.push({ k: "delta", d }); persist(); },
    async declareOverride(crewId, o, why) {
      await inner.declareOverride(crewId, o, why);
      log = log.filter((e) => !(e.k === "override" && e.crewId === crewId && sameKeys(e.o, o)));
      log.push({ k: "override", crewId, o, why });
      persist();
    },
    getLedgerSnapshot: (c) => inner.getLedgerSnapshot(c),
    getPersonaState: (c) => inner.getPersonaState(c),
    getCrewTimeline: (c) => inner.getCrewTimeline(c),
  };
}
const sameKeys = (a: Record<string, unknown>, b: Record<string, unknown>): boolean =>
  Object.keys(a).sort().join() === Object.keys(b).sort().join();

/* ------------------------------------------------------------------ session store */

const SESSION_KEY = "funtog.v1.session";

/** The orchestrator's durability port, backed by storage. Holds the one night in progress. */
export class LocalSessionStore implements SessionStore {
  constructor(private kv: KV) {}
  async save(s: PersistedSession): Promise<void> { this.kv.setItem(SESSION_KEY, JSON.stringify(s)); }
  async load(sessionId: string): Promise<PersistedSession | null> {
    const p = readJSON<PersistedSession>(this.kv, SESSION_KEY);
    return p && p.sessionId === sessionId ? p : null;
  }
  /** The night in progress (if any), for resuming after a reload. */
  current(): PersistedSession | null {
    const p = readJSON<PersistedSession>(this.kv, SESSION_KEY);
    return p && typeof p.sessionId === "string" && p.snapshot ? p : null;
  }
  clear(): void { this.kv.removeItem(SESSION_KEY); }
}

/* ------------------------------------------------------------------ misc */

export function randomId(prefix: string): string {
  const c = globalThis.crypto as Crypto | undefined;
  if (c && typeof c.getRandomValues === "function") {
    const bytes = c.getRandomValues(new Uint8Array(6));
    return prefix + Array.from(bytes, (b) => (b % 36).toString(36)).join("") + Date.now().toString(36).slice(-3);
  }
  return prefix + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-3);
}
