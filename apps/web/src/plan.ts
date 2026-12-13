// Plan a real night with your own crew, in character, start to finish.
//
//   crew (names, 2–6) → spark (vibe, Bengaluru area, veg) → three voiced plans → pass-the-phone
//   secret vote → converge (winner, Ledger fairness on a tie, or the provably fair Wheel) →
//   the locked plan, ready to paste into the group chat → plan the next night.
//
// Every step runs the REAL services in the tab: Crew/Identity, Orchestrator, Suggestion, Venue,
// Character, Memory. The crew, its Ledger and any night in progress are kept in this browser
// (see store.ts), so a reload never loses a vote and next week's tie remembers who gave way.
import { createSuggestion } from "@funtog/suggestion-engine";
import { createVenue, BENGALURU_AREAS } from "@funtog/venue-knowledge";
import { createCharacter } from "@funtog/character-engine";
import { createOrchestrator } from "@funtog/convergence-orchestrator";
import { createCrew } from "@funtog/crew-identity";
import type { PlanCandidate, PlanVoice, SessionState, OrchestratorService, CharacterService, MemoryService, LedgerSnapshot } from "@funtog/contracts";
import { mountMascot, setCharacter, setMood, type MascotMood } from "./mascot";
import { say, phrasebookVoiceModel, PERSONA_KEYS, SHORT_NAME, BEAT_MOOD, type PersonaKey, type Lines } from "./voice";
import {
  safeStorage, loadRoster, saveRoster, checkCrew, mergeMembers, durableMemory, LocalSessionStore,
  randomId, LIMITS, type Roster, type KV,
} from "./store";

if (typeof globalThis.structuredClone !== "function") {
  globalThis.structuredClone = (<T,>(x: T): T => JSON.parse(JSON.stringify(x))) as typeof structuredClone;
}

/* ------------------------------------------------------------------ wiring */

const kv: KV = safeStorage((() => { try { return window.localStorage; } catch { return null; } })());
const sessions = new LocalSessionStore(kv);
let memory: MemoryService;
let character: CharacterService;
let orchestrator: OrchestratorService;
let crew: ReturnType<typeof createCrew>;

let roster: Roster | null = null;
let persona: PersonaKey = (() => {
  const p = kv.getItem("funtog.persona") as PersonaKey | null;
  return p && PERSONA_KEYS.includes(p) ? p : "troublemaker";
})();
let sessionId: string | null = null;
let screen: () => void | Promise<void> = () => {};   // re-run on persona change
let busy = false;
let bootSecret = "";

const $app = document.getElementById("app") as HTMLElement;
const $say = document.getElementById("say") as HTMLElement;
const $personas = document.getElementById("personas") as HTMLElement;
const reduceMotion = (): boolean => !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

function lines(): Lines { return say(persona); }
function speak(text: string, mood: MascotMood): void { $say.textContent = text; setMood(mood); }

/* ------------------------------------------------------------------ tiny DOM helpers (no innerHTML for user text) */

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> & { cls?: string } = {}, ...kids: (Node | string | null | undefined | false)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  const { cls, role, ...rest } = props as { cls?: string; role?: string } & Record<string, unknown>;
  if (cls) e.className = cls;
  if (role) e.setAttribute("role", role);
  Object.assign(e, rest);
  for (const k of kids) if (k !== null && k !== undefined && k !== false) e.append(k);
  return e;
}
function panel(...kids: (Node | string | null | undefined | false)[]): void {
  $app.replaceChildren(el("div", { cls: "panel" }, ...kids));
  $app.querySelector<HTMLElement>("h2")?.focus?.();
}
function button(label: string, kind: "cta" | "ghost" | "link", onClick: () => unknown | Promise<unknown>, testid?: string): HTMLButtonElement {
  const b = el("button", { type: "button", cls: kind, textContent: label });
  if (testid) b.dataset.testid = testid;
  b.addEventListener("click", () => { void guarded(b, onClick); });
  return b;
}
/** One action at a time: double taps and taps during an await are ignored, errors are shown in character. */
async function guarded(b: HTMLButtonElement | null, fn: () => unknown | Promise<unknown>): Promise<void> {
  if (busy) return;
  busy = true;
  document.querySelectorAll<HTMLButtonElement>("main button").forEach((x) => { x.dataset.wasDisabled = String(x.disabled); x.disabled = true; });
  try { await fn(); }
  catch (err) {
    console.error(err);
    speak("Oops, I tripped over something. Try that again?", "thinking");
  } finally {
    busy = false;
    document.querySelectorAll<HTMLButtonElement>("main button").forEach((x) => {
      if (x.dataset.wasDisabled !== undefined) { x.disabled = x.dataset.wasDisabled === "true"; delete x.dataset.wasDisabled; }
    });
    void b;
  }
}
const initial = (name: string): string => (Array.from(name.trim())[0] ?? "?").toUpperCase();
function memberChip(name: string, cls = ""): HTMLElement {
  return el("span", { cls: "member " + cls }, el("span", { cls: "av", textContent: initial(name) }), name);
}

/* ------------------------------------------------------------------ persona picker */

function drawPersonas(): void {
  $personas.replaceChildren(...PERSONA_KEYS.map((id) => {
    const b = el("button", { type: "button", cls: "persona" + (id === persona ? " on" : ""), textContent: SHORT_NAME[id] });
    b.dataset.id = id;
    b.setAttribute("aria-pressed", String(id === persona));
    b.addEventListener("click", () => { void choosePersona(id); });
    return b;
  }));
}
async function choosePersona(id: PersonaKey): Promise<void> {
  if (id === persona || busy) return;
  await guarded(null, () => switchPersona(id));
}
async function switchPersona(id: PersonaKey): Promise<void> {
  persona = id;
  kv.setItem("funtog.persona", id);
  setCharacter(id);
  drawPersonas();
  if (roster) await character.setPersona(roster.crewId, id);  // Memory override = the service-side truth
  await screen();                                              // re-voice whatever is on screen
}

/* ------------------------------------------------------------------ voice for the current plans */

async function voiceFor(plans: PlanCandidate[]): Promise<Map<string, PlanVoice>> {
  try {
    const vp = await character.render(roster!.crewId, plans);
    return new Map((vp.plans ?? []).map((v) => [v.planId, v]));
  } catch { return new Map(); }       // voice is enrichment: neutral plans still ship
}
const planName = (p: PlanCandidate, voice: Map<string, PlanVoice>): string => voice.get(p.id)?.name ?? p.arc;

function stopRow(stop: PlanCandidate["stops"][number], area: string): HTMLElement {
  const venue = stop.venue?.name as string | undefined;
  const what = venue || stop.slot?.venueType || "somewhere good";
  const tags = [venue ? area : "", ...(stop.satisfiedConstraints ?? [])].filter(Boolean).join(" · ");
  return el("div", { cls: "stop" }, el("time", { textContent: stop.time }),
    el("span", {}, el("span", { textContent: what }), tags ? el("span", { cls: "tags", textContent: " " + tags }) : null));
}
function planBody(p: PlanCandidate, v: PlanVoice | undefined, area: string): Node[] {
  return [
    el("h3", { textContent: v?.name ?? p.arc }),
    v ? el("p", { cls: "tagline", textContent: v.tagline }) : null,
    v ? el("p", { cls: "pitch", textContent: "“" + v.pitch + "”" }) : null,
    ...p.stops.map((s) => stopRow(s, area)),
  ].filter(Boolean) as Node[];
}
const sparkOf = (s: SessionState): { vibe: string; area: string; veg: boolean } => {
  const sp = (sessions.current()?.sparkInput ?? {}) as { vibe?: string; area?: string; crewConstraints?: { veg?: boolean } };
  void s;
  return { vibe: sp.vibe ?? "", area: sp.area ?? "", veg: !!sp.crewConstraints?.veg };
};

/* ------------------------------------------------------------------ screen: crew */

function screenCrew(editing = false): void {
  screen = () => speak(editing ? lines().welcomeBack(roster!.crewName) : lines().hello, "wink");
  const prev = roster?.members.map((m) => m.name) ?? [];
  const names = prev.length ? [...prev] : ["", "", "", ""];
  speak(editing ? lines().welcomeBack(roster!.crewName) : lines().hello, editing ? "wink" : BEAT_MOOD.hello);

  const crewName = el("input", { type: "text", id: "crew-name", maxLength: LIMITS.crewMax, placeholder: "The Usual Suspects", value: roster?.crewName ?? "", autocomplete: "off" });
  const list = el("div", { id: "member-list" });
  const err = el("p", { cls: "error", role: "alert" } as Partial<HTMLParagraphElement>);
  const add = button("+ Add someone", "ghost", () => { drawRows(readRows().concat("")); focusLast(); }, "add-member");

  function readRows(): string[] { return Array.from(list.querySelectorAll<HTMLInputElement>("input")).map((i) => i.value); }
  function focusLast(): void { const all = list.querySelectorAll<HTMLInputElement>("input"); all[all.length - 1]?.focus(); }
  function drawRows(values: string[]): void {
    list.replaceChildren(...values.map((v, i) => {
      const input = el("input", { type: "text", value: v, maxLength: LIMITS.nameMax, autocomplete: "off",
        placeholder: i === 0 ? "You" : `Friend ${i + 1}` });
      input.setAttribute("aria-label", `Person ${i + 1}`);
      input.dataset.testid = "member-input";
      const x = el("button", { type: "button", cls: "x", textContent: "×", disabled: values.length <= LIMITS.minMembers });
      x.setAttribute("aria-label", `Remove person ${i + 1}`);
      x.addEventListener("click", () => { const r = readRows(); r.splice(i, 1); drawRows(r); });
      return el("div", { cls: "row" }, input, x);
    }));
    add.hidden = values.length >= LIMITS.maxMembers;
  }
  drawRows(names);

  const form = el("form", { noValidate: true },
    el("label", { htmlFor: "crew-name", textContent: "Crew name" }), crewName,
    el("label", { textContent: "Who's in?" }), list, add, err,
    el("div", { cls: "actions" },
      (() => { const b = el("button", { type: "submit", cls: "cta", textContent: "That's the crew" }); b.dataset.testid = "save-crew"; return b; })(),
      editing ? button("Cancel", "ghost", () => screenHome()) : null),
  );
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    void guarded(null, async () => {
      const res = checkCrew(crewName.value, readRows());
      if (!res.ok) { err.textContent = res.error; speak(res.error, "thinking"); return; }
      err.textContent = "";
      await saveCrew(res.crewName, res.names);
      screenSpark(true);
    });
  });
  panel(el("h2", { textContent: editing ? "Edit the crew" : "Who's in the crew?", tabIndex: -1 }),
    el("p", { cls: "lead", textContent: "Add everyone who's coming. Nobody needs an account: you'll pass this phone round to vote." }),
    form);
}

async function saveCrew(crewName: string, names: string[]): Promise<void> {
  const isNew = !roster;
  const crewId = roster?.crewId ?? (await crew.createCrew(crewName)).crewId;
  const members = mergeMembers(roster?.members ?? [], names, () => randomId("m_"));
  const changed = !roster || roster.members.map((m) => m.id).join() !== members.map((m) => m.id).join();
  roster = { v: 1, crewId, crewName, members, secret: roster?.secret ?? bootSecret };
  for (const m of members) await crew.claimIdentity(crewId, m.name, m.id);   // idempotent one-tap claims
  saveRoster(kv, roster);
  if (isNew) await character.setPersona(crewId, persona);
  if (changed) { sessions.clear(); sessionId = null; }   // a vote in flight belonged to the old line-up
}

/* ------------------------------------------------------------------ screen: home (crew is saved) */

async function screenHome(): Promise<void> {
  screen = screenHome;
  const r = roster!;
  speak(lines().welcomeBack(r.crewName), "wink");
  const ledger = await safeLedger();
  const owed = mostOwedName(ledger);
  let forgetArmed = false;
  const forget = button("Start a new crew", "link", () => {
    if (!forgetArmed) { forgetArmed = true; forget.textContent = `Tap again to forget ${r.crewName} on this phone`; return; }
    kv.removeItem("funtog.v1.roster"); sessions.clear(); roster = null; sessionId = null;
    bootSecret = randomId("k_") + randomId(""); crew = createCrew({ secret: bootSecret });
    screenCrew(false);
  }, "new-crew");
  panel(el("h2", { textContent: r.crewName, tabIndex: -1 }),
    el("div", { cls: "members" }, ...r.members.map((m) => memberChip(m.name))),
    owed ? el("p", { cls: "callout", textContent: `${owed} is owed one: next tie goes their way.` }) : null,
    el("div", { cls: "actions" }, button("Plan a night", "cta", () => screenSpark(false), "plan-night"),
      button("Edit the crew", "ghost", () => screenCrew(true), "edit-crew")),
    forget);
}

/* ------------------------------------------------------------------ screen: spark */

function screenSpark(fresh: boolean): void {
  const r = roster!;
  speak(fresh ? lines().crewReady(r.crewName, r.members.length) : lines().spark, fresh ? "cheer" : "thinking");
  const lastArea = kv.getItem("funtog.area");
  const vibe = el("input", { type: "text", id: "vibe", maxLength: 80, autocomplete: "off",
    placeholder: "e.g. chill birthday dinner", value: kv.getItem("funtog.vibe") ?? "" });
  const area = el("select", { id: "area" });
  for (const a of BENGALURU_AREAS) area.append(el("option", { value: a, textContent: a, selected: a === lastArea }));
  const veg = el("input", { type: "checkbox", id: "veg", checked: kv.getItem("funtog.veg") === "1" });
  const err = el("p", { cls: "error", role: "alert" } as Partial<HTMLParagraphElement>);
  const ideas = ["chill birthday dinner", "rooftop drinks then dancing", "cheap eats and karaoke", "cosy catch-up over coffee"];

  const go = el("button", { type: "submit", cls: "cta", textContent: `Cook it up, ${SHORT_NAME[persona]}` });
  go.dataset.testid = "cook";
  screen = () => { go.textContent = `Cook it up, ${SHORT_NAME[persona]}`; speak(lines().spark, "thinking"); };
  const form = el("form", { noValidate: true },
    el("label", { htmlFor: "vibe", textContent: "What's the vibe?" }), vibe,
    el("div", { cls: "chips" }, ...ideas.map((t) => {
      const c = el("button", { type: "button", cls: "chip", textContent: t });
      c.addEventListener("click", () => { vibe.value = t; vibe.focus(); });
      return c;
    })),
    el("label", { htmlFor: "area", textContent: "Where in Bengaluru?" }), area,
    el("label", { cls: "check" }, veg, "Someone's vegetarian: only veg-friendly spots"),
    err,
    el("div", { cls: "actions" }, go, button("The crew", "ghost", () => screenHome(), "to-home")));
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    void guarded(null, async () => {
      const v = vibe.value.replace(/\s+/g, " ").trim();
      if (!v) { err.textContent = "Give me a few words first, even \"food and fun\" works."; speak(lines().spark, "thinking"); vibe.focus(); return; }
      err.textContent = "";
      kv.setItem("funtog.vibe", v); kv.setItem("funtog.area", area.value); kv.setItem("funtog.veg", veg.checked ? "1" : "0");
      speak(lines().plotting, "plotting");
      const [opened] = await Promise.all([
        orchestrator.openSession(r.crewId, { vibe: v, area: area.value, groundingMode: "grounded", crewConstraints: veg.checked ? { veg: true } : {} }),
        sleep(reduceMotion() ? 0 : 700),     // let the mascot plot for a beat
      ]);
      sessionId = opened.sessionId;
      await screenPlans(true);
    });
  });
  panel(el("h2", { textContent: "Tonight's spark", tabIndex: -1 }),
    el("p", { cls: "lead", textContent: "Half a thought is enough. FunTog turns it into three plans with real stops." }), form);
}

/* ------------------------------------------------------------------ screen: plans */

async function screenPlans(fresh = false): Promise<void> {
  screen = () => screenPlans(false);
  const s = await orchestrator.getState(sessionId!);
  const voice = await voiceFor(s.candidates);
  const { area } = sparkOf(s);
  speak(lines().reveal, fresh ? BEAT_MOOD.reveal : "idle");
  const shapes = s.candidates.some((p) => p.stops.some((st) => !st.venue));
  panel(el("h2", { textContent: lines().reveal, tabIndex: -1 }),
    el("div", { cls: "plans", id: "plan-list" }, ...s.candidates.map((p) => {
      const card = el("article", { cls: "plan" }, ...planBody(p, voice.get(p.id), area));
      card.dataset.plan = p.id;
      return card;
    })),
    el("p", { cls: "note", textContent: shapes
      ? "Some stops are a kind of place rather than a named one: I couldn't find a match nearby that fits everyone."
      : "Venue names are placeholders until the live Bengaluru venue feed is plugged in." }),
    el("div", { cls: "actions" },
      button("Start the vote", "cta", () => { voter = null; handoff = true; return screenVote(); }, "start-vote"),
      button("Change the vibe", "ghost", () => { sessions.clear(); sessionId = null; screenSpark(false); }, "change-vibe")));
}

/* ------------------------------------------------------------------ screen: pass-the-phone vote */

/** Latest vote per member from the durable vote log (so a reload keeps every vote). */
function currentVotes(): Map<string, { planId: string; seq: number }> {
  const p = sessions.current();
  const out = new Map<string, { planId: string; seq: number }>();
  if (!p || p.sessionId !== sessionId) return out;
  for (const v of p.votes) {
    const prev = out.get(v.memberId);
    if (!prev || v.clientSeq > prev.seq) out.set(v.memberId, { planId: v.planId, seq: v.clientSeq });
  }
  return out;
}

let voter: string | null = null;      // member whose turn it is (null = next without a vote)
let handoff = false;                  // showing "pass the phone to X"

async function screenVote(): Promise<void> {
  screen = screenVote;
  const r = roster!;
  const s = await orchestrator.getState(sessionId!);
  if (s.phase !== "gathering") { await screenVerdict(false); return; }
  const voice = await voiceFor(s.candidates);
  const { area } = sparkOf(s);
  const votes = currentVotes();
  const next = r.members.find((m) => !votes.has(m.id));
  const current = r.members.find((m) => m.id === voter) ?? next ?? null;

  const chips = el("div", { cls: "members", id: "voters" }, ...r.members.map((m) => {
    const b = el("button", { type: "button", cls: "member" + (votes.has(m.id) ? " done" : "") + (current?.id === m.id ? " now" : "") },
      el("span", { cls: "av", textContent: votes.has(m.id) ? "✓" : initial(m.name) }), m.name);
    b.dataset.member = m.id;
    b.setAttribute("aria-label", `${m.name}${votes.has(m.id) ? ", voted. Tap to change their vote" : ", hasn't voted"}`);
    b.addEventListener("click", () => { if (busy) return; voter = m.id; handoff = true; void screenVote(); });
    return b;
  }));

  if (!current) {   // everyone has voted
    speak(lines().allIn, BEAT_MOOD.allIn);
    panel(el("h2", { textContent: "Everyone's in", tabIndex: -1 }),
      el("p", { cls: "lead", textContent: "Votes stay secret until the reveal. Tap a name if someone wants to change theirs." }),
      chips,
      el("div", { cls: "actions" }, button("Reveal the result", "cta", () => screenVerdict(true), "reveal"),
        button("Back to the plans", "ghost", () => screenPlans(false))));
    return;
  }

  if (handoff) {   // pass-the-phone screen: nobody sees the options until they say who they are
    speak(lines().handTo(current.name), BEAT_MOOD.handTo);
    panel(el("h2", { textContent: "Pass the phone", tabIndex: -1 }), chips,
      el("div", { cls: "handoff" }, memberChip(current.name, "now"),
        el("p", { cls: "big", textContent: `${current.name}'s turn` }),
        button(`I'm ${current.name}`, "cta", () => { handoff = false; voter = current.id; return screenVote(); }, "im-voter")));
    return;
  }

  speak(lines().handTo(current.name), BEAT_MOOD.handTo);
  const mine = votes.get(current.id);
  panel(el("h2", { textContent: `${current.name}, pick one`, tabIndex: -1 }),
    el("p", { cls: "lead", textContent: mine ? "You've voted already. Pick again to change it." : "Your vote is secret until everyone's in." }),
    el("div", { cls: "plans" }, ...s.candidates.map((p) => {
      const b = el("button", { type: "button", cls: "plan" + (mine?.planId === p.id ? " win" : "") },
        ...planBody(p, voice.get(p.id), area), el("span", { cls: "pick", textContent: mine?.planId === p.id ? "Your pick" : "Pick this" }));
      b.dataset.plan = p.id;
      b.addEventListener("click", () => {
        void guarded(b, async () => {
          const seq = (currentVotes().get(current.id)?.seq ?? 0) + 1;     // a changed mind must win (last write by clientSeq)
          await orchestrator.castVote({ sessionId: sessionId!, memberId: current.id, planId: p.id, clientSeq: seq });
          speak(lines().thanks(current.name), BEAT_MOOD.thanks);
          voter = null;
          handoff = true;
          await sleep(reduceMotion() ? 0 : 450);
          await screenVote();
        });
      });
      return b;
    })),
    chips);
}

/* ------------------------------------------------------------------ screen: verdict */

async function screenVerdict(animate: boolean): Promise<void> {
  screen = () => screenVerdict(false);
  const r = roster!;
  let s = await orchestrator.getState(sessionId!);
  if (s.phase === "gathering") {
    const votes = currentVotes();
    if (r.members.some((m) => !votes.has(m.id))) { await screenVote(); return; }   // never converge on an empty or partial vote
    await orchestrator.converge(sessionId!);
    s = await orchestrator.getState(sessionId!);
  }
  const voice = await voiceFor(s.candidates);
  const nameOf = (pid: string): string => { const p = s.candidates.find((c) => c.id === pid); return p ? planName(p, voice) : "that one"; };
  const memberName = (id: string): string => r.members.find((m) => m.id === id)?.name ?? "someone";
  const total = Object.values(s.tally).reduce((a, b) => a + b, 0) || 1;
  const verdict = s.verdict as { type: string; planId?: string; fairnessFor?: string; contenders?: string[] } | undefined;
  const winnerId = s.wheelResult?.planId ?? verdict?.planId ?? "";

  const tally = el("div", { cls: "plans", id: "tally" }, ...s.candidates.map((p) => {
    const n = s.tally[p.id] ?? 0;
    const bar = el("div", { cls: "bar" }, el("i"));
    const card = el("article", { cls: "plan" }, el("h3", { textContent: planName(p, voice) }), bar,
      el("span", { cls: "vn", textContent: `${n} vote${n === 1 ? "" : "s"}` }));
    card.dataset.plan = p.id;
    requestAnimationFrame(() => { (bar.firstChild as HTMLElement).style.width = (n / total) * 100 + "%"; });
    return card;
  }));
  const lockIn = winnerId
    ? button("Lock it in", "cta", () => screenLocked(), "lock-in")
    : button("Plan another night", "cta", () => { sessions.clear(); sessionId = null; screenSpark(false); }, "again");
  const result = el("div", { id: "result" });
  panel(el("h2", { textContent: "The verdict", tabIndex: -1 }), tally, result, el("div", { cls: "actions" }, lockIn));

  const markWinner = (): void => {
    tally.querySelectorAll<HTMLElement>(".plan").forEach((c) => c.classList.toggle("win", c.dataset.plan === winnerId));
  };

  if (verdict?.type === "wheel" && s.wheelResult) {
    const contenders = verdict.contenders ?? [];
    speak(lines().tie, BEAT_MOOD.tie);
    const wrap = el("div", { id: "wheelwrap" }, el("div", { cls: "pointer" }), wheelSVG(contenders, nameOf));
    result.append(el("p", { cls: "callout", textContent: "A tie, and nobody's owed one yet. The Wheel decides, and nobody can rig it." }), wrap,
      el("p", { cls: "seed", textContent: "seed " + s.wheelResult.seed + " · anyone can recompute this spin" }));
    const idx = Math.max(0, contenders.indexOf(s.wheelResult.planId));
    const slice = 360 / Math.max(1, contenders.length);
    const finalDeg = (animate ? 5 * 360 : 0) + (360 - (idx * slice + slice / 2));
    const wheel = wrap.querySelector("svg") as SVGElement;
    if (animate && !reduceMotion()) {
      lockIn.disabled = true;
      await sleep(60);
      wheel.style.transform = `rotate(${finalDeg}deg)`;
      await sleep(3500);
      lockIn.disabled = false;
    } else {
      wheel.style.transition = "none";
      wheel.style.transform = `rotate(${finalDeg}deg)`;
    }
    markWinner();
    speak(lines().wheel(nameOf(winnerId)), BEAT_MOOD.wheel);
  } else if (verdict?.fairnessFor) {
    const who = memberName(verdict.fairnessFor);
    markWinner();
    result.append(el("p", { cls: "callout", textContent: `⚖️ It's a tie, but ${who} gave way last time, so it goes ${who}'s way.` }));
    speak(lines().fairness(who, nameOf(winnerId)), BEAT_MOOD.fairness);
  } else if (winnerId) {
    markWinner();
    speak(lines().winner(nameOf(winnerId)), BEAT_MOOD.winner);
  } else {
    speak("Hmm, nobody voted. Let's try that again.", "thinking");
  }
}

function wheelSVG(contenders: string[], nameOf: (pid: string) => string): SVGElement {
  const NS = "http://www.w3.org/2000/svg";
  const colors = ["#FF6F61", "#FFC24B", "#B98BE8", "#6BD68A"];
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("id", "wheel"); svg.setAttribute("viewBox", "0 0 230 230"); svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", "The Wheel: " + contenders.map(nameOf).join(" or "));
  const n = Math.max(1, contenders.length), slice = 360 / n, r = 110, cx = 115, cy = 115;
  contenders.forEach((pid, i) => {
    const a0 = (i * slice - 90) * Math.PI / 180, a1 = ((i + 1) * slice - 90) * Math.PI / 180;
    const path = document.createElementNS(NS, "path");
    const large = slice > 180 ? 1 : 0;
    path.setAttribute("d", n === 1 ? `M${cx} ${cy - r} A${r} ${r} 0 1 1 ${cx - 0.01} ${cy - r} Z`
      : `M${cx} ${cy} L${(cx + r * Math.cos(a0)).toFixed(1)} ${(cy + r * Math.sin(a0)).toFixed(1)} A${r} ${r} 0 ${large} 1 ${(cx + r * Math.cos(a1)).toFixed(1)} ${(cy + r * Math.sin(a1)).toFixed(1)} Z`);
    path.setAttribute("fill", colors[i % colors.length]);
    svg.append(path);
    const mid = ((i + 0.5) * slice - 90) * Math.PI / 180;
    const t = document.createElementNS(NS, "text");
    t.setAttribute("x", (cx + r * 0.6 * Math.cos(mid)).toFixed(1)); t.setAttribute("y", (cy + r * 0.6 * Math.sin(mid)).toFixed(1));
    t.setAttribute("fill", "#23163B"); t.setAttribute("font-family", "Fredoka, sans-serif"); t.setAttribute("font-size", "11");
    t.setAttribute("font-weight", "600"); t.setAttribute("text-anchor", "middle");
    const label = nameOf(pid).replace(/^The /, "");
    t.textContent = label.length > 13 ? label.slice(0, 12) + "…" : label;
    svg.append(t);
  });
  const hub = document.createElementNS(NS, "circle");
  hub.setAttribute("cx", String(cx)); hub.setAttribute("cy", String(cy)); hub.setAttribute("r", "14"); hub.setAttribute("fill", "#23163B");
  svg.append(hub);
  return svg;
}

/* ------------------------------------------------------------------ screen: locked plan */

async function screenLocked(): Promise<void> {
  screen = screenLocked;
  const r = roster!;
  const s = await orchestrator.getState(sessionId!);
  if (s.phase !== "resolved") { await screenVote(); return; }
  const winnerId = s.wheelResult?.planId ?? (s.verdict as { planId?: string } | undefined)?.planId;
  const plan = s.candidates.find((p) => p.id === winnerId);
  if (!plan) { await screenVote(); return; }
  const voice = await voiceFor(s.candidates);
  const v = voice.get(plan.id);
  const { area, vibe } = sparkOf(s);
  const name = v?.name ?? plan.arc;
  speak(lines().locked(name), BEAT_MOOD.locked);

  const share = [
    `🔥 ${name}: ${r.crewName}'s night out`,
    vibe ? `Vibe: ${vibe} · ${area}` : area,
    "",
    ...plan.stops.map((st) => `${st.time}  ${(st.venue?.name as string | undefined) || st.slot?.venueType || "somewhere good"}`),
    "",
    lines().signOff,
    "(Venue names are placeholders for now.)",
  ].join("\n");
  const text = el("textarea", { id: "share-text", readOnly: true, value: share });
  text.setAttribute("aria-label", "Plan to paste into the group chat");
  const copied = el("p", { cls: "note", role: "status" } as Partial<HTMLParagraphElement>);
  const copy = button("Copy for the group chat", "cta", async () => {
    let ok = false;
    try { if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(share); ok = true; } } catch { ok = false; }
    if (!ok) { text.focus(); text.select(); try { ok = document.execCommand("copy"); } catch { ok = false; } }
    copied.textContent = ok ? "Copied. Paste it in the group chat." : "Select the text above and copy it.";
  }, "copy");

  const ledger = await safeLedger();
  const owed = mostOwedName(ledger);
  const rows = r.members.map((m) => {
    const l = ledger.members.find((x) => x.memberId === m.id);
    return el("tr", {}, el("td", {}, el("b", { textContent: m.name }), l && l.streak > 0 ? el("span", { cls: "owed", textContent: "  owed one" }) : null),
      el("td", { textContent: String(l?.got ?? 0) }), el("td", { textContent: String(l?.overruled ?? 0) }));
  });

  panel(el("h2", { textContent: "Locked in", tabIndex: -1 }),
    el("article", { cls: "plan win", id: "final-plan" }, ...planBody(plan, v, area)),
    el("label", { htmlFor: "share-text", textContent: "For the group chat" }), text,
    el("div", { cls: "actions" }, copy), copied,
    el("label", { textContent: "The fairness Ledger" }),
    el("table", {}, el("tr", {}, el("th", { textContent: "Friend" }), el("th", { textContent: "Got their pick" }), el("th", { textContent: "Gave way" })), ...rows),
    el("p", { cls: "note", textContent: owed ? `Next time it's a tie, ${owed} gets the call. A spin of the Wheel never counts against anyone.`
      : "Nobody's owed one yet. A spin of the Wheel never counts against anyone." }),
    el("div", { cls: "actions" },
      button("Plan another night", "cta", () => { sessions.clear(); sessionId = null; speak(lines().again, BEAT_MOOD.again); screenSpark(false); }, "again"),
      button("Edit the crew", "ghost", () => screenCrew(true))));
}

/* ------------------------------------------------------------------ ledger helpers */

async function safeLedger(): Promise<LedgerSnapshot> {
  try { return await memory.getLedgerSnapshot(roster!.crewId); }
  catch { return { crewId: roster!.crewId, members: [] }; }
}
function mostOwedName(l: LedgerSnapshot): string | null {
  const live = l.members.filter((m) => m.streak > 0 && roster!.members.some((r) => r.id === m.memberId));
  if (!live.length) return null;
  live.sort((a, b) => (b.streak - a.streak) || (b.overruled - a.overruled));
  return roster!.members.find((m) => m.id === live[0].memberId)?.name ?? null;
}

/* ------------------------------------------------------------------ boot */

async function boot(): Promise<void> {
  mountMascot(document.getElementById("mascot") as HTMLElement);
  setCharacter(persona);
  drawPersonas();

  roster = loadRoster(kv);
  memory = await durableMemory(kv);
  character = createCharacter({ memory, model: phrasebookVoiceModel });
  bootSecret = roster?.secret ?? randomId("k_") + randomId("");
  crew = createCrew({ secret: bootSecret });
  orchestrator = createOrchestrator({
    suggestion: createSuggestion({ venue: createVenue() }), character, memory,
    mintJoinToken: (sid, cid) => crew.issueJoinToken(sid, cid),
    store: sessions,
  });

  if (!roster) { sessions.clear(); screenCrew(false); return; }
  for (const m of roster.members) await crew.claimIdentity(roster.crewId, m.name, m.id);
  try {
    const ps = await memory.getPersonaState(roster.crewId);
    if ((ps.overrides as { persona?: string } | undefined)?.persona !== persona) await character.setPersona(roster.crewId, persona);
  } catch { /* persona read down → the picker still drives the mascot */ }

  // resume a night in progress (the orchestrator rehydrates it from the session store)
  const p = sessions.current();
  if (p && p.crewId === roster.crewId) {
    sessionId = p.sessionId;
    try {
      const s = await orchestrator.getState(p.sessionId);
      if (s.phase === "resolved") { await screenVerdict(false); return; }
      if (s.phase === "gathering") { voter = null; handoff = true; if (currentVotes().size) await screenVote(); else await screenPlans(false); return; }
    } catch { /* unreadable session → start clean */ }
  }
  sessions.clear(); sessionId = null;
  await screenHome();
}

boot().catch((err) => {
  console.error(err);
  speak("Something went wrong waking me up. A reload usually fixes it.", "thinking");
});
