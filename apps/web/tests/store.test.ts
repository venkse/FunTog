// The static site's durability: the crew, its Ledger and a night in progress survive a reload.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createSuggestion } from "@funtog/suggestion-engine";
import { createVenue } from "@funtog/venue-knowledge";
import { createCharacter } from "@funtog/character-engine";
import { createOrchestrator } from "@funtog/convergence-orchestrator";
import {
  safeStorage, durableMemory, LocalSessionStore, checkCrew, mergeMembers, loadRoster, saveRoster, randomId, type KV,
} from "../src/store";

function fakeStorage(): KV & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => { data.set(k, v); }, removeItem: (k) => { data.delete(k); } };
}

async function system(kv: KV, seeds: string[] = []) {
  const memory = await durableMemory(kv);
  const character = createCharacter({ memory });
  const store = new LocalSessionStore(kv);
  let i = 0;
  const orchestrator = createOrchestrator({
    suggestion: createSuggestion({ venue: createVenue() }), character, memory, store,
    seedFn: () => seeds[i++] ?? "seed-" + i,
  });
  return { memory, orchestrator, store };
}

async function night(o: Awaited<ReturnType<typeof system>>["orchestrator"], crewId: string, votes: [string, number][]) {
  const { sessionId } = await o.openSession(crewId, { vibe: "big night", area: "Koramangala", groundingMode: "grounded", crewConstraints: {} });
  const s = await o.getState(sessionId);
  for (const [m, idx] of votes) await o.castVote({ sessionId, memberId: m, planId: s.candidates[idx].id, clientSeq: 1 });
  await o.converge(sessionId);
  return o.getState(sessionId);
}

test("the Ledger survives a reload: replay rebuilds identical fairness, and the owed friend wins the next tie", async () => {
  const kv = fakeStorage();
  const a = await system(kv);
  await night(a.orchestrator, "crew_1", [["ana", 0], ["bo", 0], ["chi", 0], ["dev", 1]]);   // dev gave way
  const before = await a.memory.getLedgerSnapshot("crew_1");

  const b = await system(kv);                                                          // "reload"
  assert.deepEqual(await b.memory.getLedgerSnapshot("crew_1"), before, "identical ledger after replay");
  const tie = await night(b.orchestrator, "crew_1", [["ana", 0], ["bo", 0], ["chi", 1], ["dev", 1]]);
  assert.equal((tie.verdict as { fairnessFor?: string }).fairnessFor, "dev", "the tie goes to the friend who gave way");
});

test("a night in the middle of the vote survives a reload, and a changed vote wins", async () => {
  const kv = fakeStorage();
  const a = await system(kv);
  const { sessionId } = await a.orchestrator.openSession("crew_2", { vibe: "chill", area: "Indiranagar", groundingMode: "grounded", crewConstraints: {} });
  const s = await a.orchestrator.getState(sessionId);
  await a.orchestrator.castVote({ sessionId, memberId: "ana", planId: s.candidates[0].id, clientSeq: 1 });
  await a.orchestrator.castVote({ sessionId, memberId: "ana", planId: s.candidates[1].id, clientSeq: 2 });   // changed her mind

  const b = await system(kv);                                    // reload: fresh orchestrator, same storage
  assert.equal(b.store.current()?.sessionId, sessionId);
  const back = await b.orchestrator.getState(sessionId);         // rehydrates from the session store
  assert.equal(back.phase, "gathering");
  assert.deepEqual(back.tally, { [s.candidates[1].id]: 1 }, "latest vote counts, earlier one doesn't");
  await b.orchestrator.castVote({ sessionId, memberId: "bo", planId: s.candidates[1].id, clientSeq: 1 });
  await b.orchestrator.converge(sessionId);
  assert.equal(((await b.orchestrator.getState(sessionId)).verdict as { planId?: string }).planId, s.candidates[1].id);
});

test("storage that throws (private mode, full quota) never breaks the app", async () => {
  const broken: KV = { getItem() { throw new Error("denied"); }, setItem() { throw new Error("quota"); }, removeItem() { throw new Error("denied"); } };
  const kv = safeStorage(broken);
  kv.setItem("x", "1");
  assert.equal(kv.getItem("x"), "1", "falls back to memory");
  const sys = await system(kv);
  const s = await night(sys.orchestrator, "crew_3", [["a", 0], ["b", 1]]);
  assert.equal(s.phase, "resolved");
  assert.equal(safeStorage(null).getItem("nope"), null);
});

test("corrupt storage is treated as empty, not as a crash", async () => {
  const kv = fakeStorage();
  kv.setItem("funtog.v1.memory", "{not json");
  kv.setItem("funtog.v1.roster", "[]");
  kv.setItem("funtog.v1.session", "null");
  const sys = await system(kv);
  assert.deepEqual((await sys.memory.getLedgerSnapshot("c")).members, []);
  assert.equal(loadRoster(kv), null);
  assert.equal(sys.store.current(), null);
});

test("crew form: names are cleaned and checked, and edits keep each person's history", () => {
  assert.deepEqual(checkCrew("  ", ["  Priya ", "", "Arjun"]), { ok: true, crewName: "The Usual Suspects", names: ["Priya", "Arjun"] });
  assert.equal(checkCrew("x", ["Solo"]).ok, false);
  assert.equal(checkCrew("x", ["Priya", "priya"]).ok, false, "duplicates, ignoring case");
  assert.equal(checkCrew("x", ["a", "b", "c", "d", "e", "f", "g"]).ok, false, "max 6");
  assert.equal(checkCrew("x", ["a".repeat(21), "b"]).ok, false, "name length");

  let n = 0;
  const prev = [{ id: "m_1", name: "Priya" }, { id: "m_2", name: "Arjun" }];
  const next = mergeMembers(prev, ["arjun", "Kavya"], () => "m_new" + ++n);
  assert.deepEqual(next, [{ id: "m_2", name: "arjun" }, { id: "m_new1", name: "Kavya" }]);

  const kv = fakeStorage();
  saveRoster(kv, { v: 1, crewId: "crew_x", crewName: "Gang", members: next, secret: "s" });
  assert.equal(loadRoster(kv)?.members.length, 2);
  assert.notEqual(randomId("m_"), randomId("m_"));
});
