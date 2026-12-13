// Demo Night: the whole MVP loop, live in the browser, on the REAL services.
// crew joins (signed tokens) → spark → grounded voiced plans → votes → tie →
// verifiable wheel → fairness ledger. Nothing here is mocked; node:crypto is
// replaced by a hash-identical shim (see tests/crypto-parity.test.ts).
import { createSuggestion } from "@funtog/suggestion-engine";
import { createVenue } from "@funtog/venue-knowledge";
import { createCharacter, REGISTRY } from "@funtog/character-engine";
import { createMemory } from "@funtog/memory-ledger";
import { createOrchestrator } from "@funtog/convergence-orchestrator";
import { createCrew } from "@funtog/crew-identity";
import type { PlanCandidate, SessionState, Vote } from "@funtog/contracts";
import { SHORT_NAME } from "./voice";
import { mountMascot, setCharacter, setMood, PERSONA_IDS, type PersonaId, type MascotMood } from "./mascot";

if (typeof globalThis.structuredClone !== "function") {
  globalThis.structuredClone = (<T,>(x: T): T => JSON.parse(JSON.stringify(x))) as typeof structuredClone;
}

/* ---------------- real system, wired like production ---------------- */
const memory = createMemory();
const suggestion = createSuggestion({ venue: createVenue() });
const character = createCharacter({ memory });
const crew = createCrew({ secret: "demo-night-secret" });
const orchestrator = createOrchestrator({
  suggestion, character, memory,
  mintJoinToken: (sid, cid) => crew.issueJoinToken(sid, cid),
});

const MEMBERS = [
  { id: "m_1", name: "Aarav" }, { id: "m_2", name: "Bhavna" },
  { id: "m_3", name: "Chirag" }, { id: "m_4", name: "Divya" },
];
const WHEEL_COLORS = ["#FF6F61", "#FFC24B", "#B98BE8", "#6BD68A"];

const $ = (id: string): HTMLElement => document.getElementById(id)!;
const panel = $("panel"), say = $("say"), stepper = $("stepper");
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

let persona: PersonaId = (localStorage.getItem("funtog.persona") as PersonaId) ?? "troublemaker";
if (!PERSONA_IDS.includes(persona)) persona = "troublemaker";
const first = (): string => SHORT_NAME[persona];

let crewId = "";
let sessionId = "";
let candidates: PlanCandidate[] = [];
let voiceByPlan = new Map<string, { name: string; tagline: string; pitch: string }>();
let votes = new Map<string, string>(); // memberId -> planId
let step = 0;
const STEPS = 7;

function speak(line: string, mood?: MascotMood): void {
  say.textContent = line;
  if (mood) setMood(mood);
}
function drawStepper(): void {
  stepper.replaceChildren(...Array.from({ length: STEPS }, (_, i) => {
    const d = document.createElement("i");
    d.className = "dot" + (i < step ? " done" : i === step ? " on" : "");
    return d;
  }));
}
function actions(...btns: [string, () => void, boolean?][]): HTMLElement {
  const row = document.createElement("div");
  row.className = "actions";
  for (const [label, fn, ghost] of btns) {
    const b = document.createElement("button");
    b.className = ghost ? "ghost" : "cta";
    b.textContent = label;
    b.onclick = fn;
    row.appendChild(b);
  }
  return row;
}
function real(text: string): HTMLElement {
  const p = document.createElement("p");
  p.className = "note";
  p.innerHTML = `<span class="real">REAL ✓</span> ${text}`;
  return p;
}

/* ---------------- step 0: meet the character ---------------- */
function step0(): void {
  step = 0; drawStepper();
  panel.replaceChildren();
  const t = document.createElement("p"); t.className = "ptitle";
  t.textContent = "This is not a mockup.";
  const body = document.createElement("p");
  body.innerHTML = "Everything you're about to click runs the actual FunTog services, bundled into this page: " +
    "<b>Crew/Identity · Orchestrator · Suggestion · Venue · Character · Memory</b>. Pick your character, then start the night.";
  panel.append(t, body, actions(["Assemble the crew", () => void step1()]));
  speak(`${first()} here. Four friends, zero decisions. Watch this.`, "idle");
}

/* ---------------- step 1: crew joins by signed link ---------------- */
async function step1(): Promise<void> {
  step = 1; drawStepper();
  const profile = await crew.createCrew("The Usual Suspects");
  crewId = profile.crewId;
  await character.setPersona(crewId, persona);
  panel.replaceChildren();
  const t = document.createElement("p"); t.className = "ptitle"; t.textContent = "The crew assembles";
  const row = document.createElement("div"); row.className = "members";
  panel.append(t, row);
  speak("No app. No accounts. One tap each.", "wink");
  for (const m of MEMBERS) {
    await sleep(420);
    await crew.claimIdentity(crewId, m.name, m.id);
    const chip = document.createElement("span"); chip.className = "member joined";
    chip.innerHTML = `<span class="av">${m.name[0]}</span>${m.name}`;
    row.appendChild(chip);
  }
  panel.append(
    real("identities claimed through <code>crew-identity</code> — idempotent one-tap claims, partitioned by crew"),
    actions(["Drop the spark", () => void step2()]),
  );
  speak("Crew's in. Now — what's the vibe?", "idle");
}

/* ---------------- step 2: spark → session opens (signed link shown) ---------------- */
async function step2(): Promise<void> {
  step = 2; drawStepper();
  panel.replaceChildren();
  const t = document.createElement("p"); t.className = "ptitle"; t.textContent = "The spark";
  const f = document.createElement("div"); f.className = "field";
  const vibe = document.createElement("input");
  vibe.id = "vibe"; vibe.value = "lively, natural wine, then something silly";
  const area = document.createElement("select");
  for (const a of ["Indiranagar", "Koramangala", "HSR Layout", "Church Street"]) {
    const o = document.createElement("option"); o.textContent = a; area.appendChild(o);
  }
  f.append(vibe, area);
  panel.append(t, f, actions(["Send it to " + first(), async () => {
    speak(`${first()} is plotting…`, "plotting");
    const opened = await orchestrator.openSession(crewId, {
      vibe: vibe.value, area: area.value, groundingMode: "grounded", crewConstraints: {},
    });
    sessionId = opened.sessionId;
    const link = document.createElement("div"); link.className = "linkbox";
    link.textContent = "join token (signed, stateless): " + opened.joinToken.slice(0, 42) + "…";
    panel.append(link, real("token minted by <code>crew-identity</code> (HMAC, kid-rotatable), session opened by the <code>orchestrator</code>"));
    await sleep(900);
    await step3();
  }]));
  speak("Type anything. Half a thought is enough.", "thinking");
}

/* ---------------- step 3: voiced grounded plans ---------------- */
async function step3(): Promise<void> {
  step = 3; drawStepper();
  const s: SessionState = await orchestrator.getState(sessionId);
  candidates = s.candidates;
  voiceByPlan = new Map((s.voice?.plans ?? []).map((v) => [v.planId, v]));
  panel.replaceChildren();
  const t = document.createElement("p"); t.className = "ptitle";
  t.textContent = s.voice?.intro ?? "Three plans:";
  panel.append(t, plansGrid(false),
    real("neutral plans from <code>suggestion-engine</code>, venues bound by <code>venue-knowledge</code> (no invented places), voiced by the <code>character-engine</code>"),
    actions(["Let the crew vote", () => void step4()]));
  speak("Three flavours of night. The crew decides — not the loudest voice.", s.voice?.mood ?? "tada");
}

function plansGrid(withVotes: boolean): HTMLElement {
  const grid = document.createElement("div"); grid.className = "plans";
  for (const p of candidates) {
    const v = voiceByPlan.get(p.id);
    const card = document.createElement("article"); card.className = "plan"; card.dataset.plan = p.id;
    const h = document.createElement("h3"); h.textContent = v?.name ?? p.arc;
    card.appendChild(h);
    if (v) {
      const tg = document.createElement("p"); tg.className = "tagline"; tg.textContent = v.tagline;
      const pi = document.createElement("p"); pi.className = "pitch"; pi.textContent = "\u201C" + v.pitch + "\u201D";
      card.append(tg, pi);
    }
    for (const st of p.stops) {
      const row = document.createElement("div"); row.className = "stop";
      row.innerHTML = `<time>${st.time}</time><span>${st.venue?.name ?? st.slot?.venueType ?? ""}</span>`;
      card.appendChild(row);
    }
    if (withVotes) {
      const bar = document.createElement("div"); bar.className = "votes"; bar.innerHTML = "<i></i>";
      const vn = document.createElement("div"); vn.className = "vn"; vn.textContent = "0 votes";
      card.append(bar, vn);
    }
    grid.appendChild(card);
  }
  return grid;
}

/* ---------------- step 4: the vote ---------------- */
const seqs = new Map<string, number>();
async function castVote(memberId: string, planId: string): Promise<void> {
  votes.set(memberId, planId);
  const seq = (seqs.get(memberId) ?? 0) + 1;            // a changed vote must win: bump the client sequence
  seqs.set(memberId, seq);
  const v: Vote = { sessionId, memberId, planId, clientSeq: seq };
  await orchestrator.castVote(v);
  const s = await orchestrator.getState(sessionId);
  for (const card of Array.from(panel.querySelectorAll<HTMLElement>(".plan"))) {
    const n = s.tally[card.dataset.plan!] ?? 0;
    (card.querySelector(".votes i") as HTMLElement).style.width = (n / MEMBERS.length) * 100 + "%";
    card.querySelector(".vn")!.textContent = `${n} vote${n === 1 ? "" : "s"}`;
  }
}

function step4(): void {
  step = 4; drawStepper(); votes.clear();
  panel.replaceChildren();
  const t = document.createElement("p"); t.className = "ptitle"; t.textContent = "The crew votes";
  panel.append(t, plansGrid(true));
  const voters = document.createElement("div"); voters.className = "voterow";
  const letters = candidates.map((c, i) => ["A", "B", "C"][i] ?? String(i + 1));
  for (const m of MEMBERS) {
    const wrap = document.createElement("div"); wrap.className = "voter";
    wrap.innerHTML = `<span class="who">${m.name}</span>`;
    candidates.forEach((c, i) => {
      const b = document.createElement("button"); b.textContent = letters[i];
      b.onclick = async () => {
        wrap.querySelectorAll("button").forEach((x) => x.classList.remove("cast"));
        b.classList.add("cast");
        await castVote(m.id, c.id);
        maybeArmConverge();
      };
      wrap.appendChild(b);
    });
    voters.appendChild(wrap);
  }
  const converge = document.createElement("button");
  converge.className = "cta"; converge.id = "converge"; converge.textContent = "Converge";
  converge.disabled = true;
  converge.onclick = () => void step5();
  panel.append(voters, actions(
    ["Play the crew (ends 2–2)", async () => {
      speak("Aarav and Bhavna want one thing. Chirag and Divya want another. Classic.", "thinking");
      const picks = [candidates[0], candidates[0], candidates[1], candidates[1]];
      for (let i = 0; i < MEMBERS.length; i++) {
        await sleep(650);
        const btns = voters.children[i].querySelectorAll("button");
        btns.forEach((x) => x.classList.remove("cast"));
        (btns[picks[i] === candidates[0] ? 0 : 1] as HTMLElement).classList.add("cast");
        await castVote(MEMBERS[i].id, picks[i].id);
      }
      maybeArmConverge();
      speak("Dead even. In the group chat, this is where the night dies.", "mischief");
    }, true],
  ));
  panel.querySelector(".actions")!.appendChild(converge);
  speak("Tap votes yourself — or let me play the crew.", "thinking");
  function maybeArmConverge(): void {
    (document.getElementById("converge") as HTMLButtonElement).disabled = votes.size < MEMBERS.length;
  }
}

/* ---------------- step 5: verdict — wheel or winner ---------------- */
async function step5(): Promise<void> {
  step = 5; drawStepper();
  await orchestrator.converge(sessionId);
  const s = await orchestrator.getState(sessionId);
  panel.replaceChildren();

  if (s.verdict?.type === "wheel" && s.wheelResult) {
    const t = document.createElement("p"); t.className = "ptitle";
    t.textContent = "It's a tie. The Wheel decides — and nobody can rig it.";
    const wrap = document.createElement("div"); wrap.id = "wheelwrap"; wrap.style.display = "flex";
    const contenders: string[] = (s.verdict as { contenders?: string[] }).contenders ?? [];
    wrap.innerHTML = `<div class="pointer"></div>` + wheelSVG(contenders);
    const seed = document.createElement("div"); seed.className = "seed";
    seed.textContent = "seed: " + s.wheelResult.seed + "  ·  anyone can recompute this spin";
    panel.append(t, wrap, seed);
    speak("Round and round…", "mischief");
    await sleep(80);
    const winIdx = contenders.indexOf(s.wheelResult.planId);
    const slice = 360 / contenders.length;
    const finalDeg = 5 * 360 + (360 - (winIdx * slice + slice / 2));
    (document.getElementById("wheel") as HTMLElement).style.transform = `rotate(${finalDeg}deg)`;
    await sleep(3600);
    const winner = voiceByPlan.get(s.wheelResult.planId);
    speak(`The Wheel has spoken: ${winner?.name ?? s.wheelResult.planId}!`, "tada");
    panel.append(
      real("server-authoritative spin from the <code>orchestrator</code> — SHA-256 over contenders + published seed; the losers were NOT overruled, so the Ledger stays even"),
      actions(["Fast-forward one week →", () => void step6()]),
    );
  } else {
    const v = s.verdict as { planId?: string; fairnessFor?: string };
    const winner = voiceByPlan.get(v?.planId ?? "");
    const t = document.createElement("p"); t.className = "ptitle";
    t.textContent = v?.fairnessFor
      ? `No spin needed — the Ledger says it's ${MEMBERS.find((m) => m.id === v.fairnessFor)?.name ?? "someone"}'s turn: ${winner?.name ?? "their pick"} wins.`
      : `Clear winner: ${winner?.name ?? "the crew's pick"}.`;
    panel.append(t,
      real("decisive verdict from the <code>orchestrator</code>; the outvoted friend just became <b>owed</b> in the Ledger"),
      actions(["Fast-forward one week →", () => void step6()]));
    speak("Decided. And I'm remembering who gave way tonight.", "smug");
  }
}

function wheelSVG(contenders: string[]): string {
  const n = contenders.length, slice = 360 / n, r = 110, cx = 115, cy = 115;
  let paths = "";
  contenders.forEach((pid, i) => {
    const a0 = (i * slice - 90) * Math.PI / 180, a1 = ((i + 1) * slice - 90) * Math.PI / 180;
    const x0 = cx + r * Math.cos(a0), y0 = cy + r * Math.sin(a0);
    const x1 = cx + r * Math.cos(a1), y1 = cy + r * Math.sin(a1);
    paths += `<path d="M${cx} ${cy} L${x0.toFixed(1)} ${y0.toFixed(1)} A${r} ${r} 0 0 1 ${x1.toFixed(1)} ${y1.toFixed(1)} Z"
      fill="${WHEEL_COLORS[i % WHEEL_COLORS.length]}"/>`;
    const mid = ((i + 0.5) * slice - 90) * Math.PI / 180;
    const tx = cx + r * 0.62 * Math.cos(mid), ty = cy + r * 0.62 * Math.sin(mid);
    const label = (voiceByPlan.get(pid)?.name ?? pid).replace(/^The /, "").slice(0, 12);
    paths += `<text x="${tx.toFixed(1)}" y="${ty.toFixed(1)}" fill="#23163B" font-family="Fredoka"
      font-size="11" font-weight="600" text-anchor="middle">${label}</text>`;
  });
  return `<svg id="wheel" viewBox="0 0 230 230">${paths}<circle cx="${cx}" cy="${cy}" r="16" fill="#23163B"/></svg>`;
}

/* ---------------- step 6: the Ledger (a second, decisive night) ---------------- */
async function step6(): Promise<void> {
  step = 6; drawStepper();
  panel.replaceChildren();
  const t = document.createElement("p"); t.className = "ptitle";
  t.textContent = "One week later: a decisive night, and the Ledger remembers";
  panel.append(t);
  speak("Same crew, new night. This time it's 3 against 1…", "plotting");
  // run night 2 for real, quickly: 3–1 decisive, Divya outvoted
  const n2 = await orchestrator.openSession(crewId, {
    vibe: "cozy dinner then dessert", area: "Indiranagar", groundingMode: "grounded", crewConstraints: {},
  });
  const s2 = await orchestrator.getState(n2.sessionId);
  const [P, Q] = s2.candidates;
  for (const [m, plan] of [["m_1", P], ["m_2", P], ["m_3", P], ["m_4", Q]] as const) {
    await orchestrator.castVote({ sessionId: n2.sessionId, memberId: m, planId: plan.id, clientSeq: 1 });
  }
  await orchestrator.converge(n2.sessionId);
  const led = await memory.getLedgerSnapshot(crewId);
  const done2 = await orchestrator.getState(n2.sessionId);

  const table = document.createElement("table");
  table.innerHTML = "<tr><th>friend</th><th>got their pick</th><th>overruled</th><th>streak</th></tr>" +
    led.members.map((m) => {
      const name = MEMBERS.find((x) => x.id === m.memberId)?.name ?? m.memberId;
      const owed = m.overruled > 0;
      return `<tr><td><b>${name}</b>${owed ? ' <span class="owed">← owed one</span>' : ""}</td>` +
        `<td>${m.got}</td><td>${m.overruled}</td><td>${m.streak}</td></tr>`;
    }).join("");
  panel.append(table, real("event-sourced <code>memory-ledger</code> — every night is an event, the Ledger is a rebuildable projection"));

  try {
    // mediate treats tally keys as opaque — key by the VOICED names so the line
    // reads "The Snack Quest is out front", not "p1 is out front"
    const nameOf = new Map((s2.voice?.plans ?? []).map((v) => [v.planId, v.name]));
    const namedTally = Object.fromEntries(
      Object.entries(done2.tally).map(([pid, n]) => [nameOf.get(pid) ?? pid, n]));
    const med = await character.mediate(crewId, namedTally, led);
    await sleep(600);
    speak(med.read ?? "Noted. I keep score so nobody has to.", med.mood ?? "smug");
  } catch { speak("Divya gave way tonight. Next close call leans Divya's way. That's the deal.", "smug"); }

  panel.append(actions(["One more week: payback time →", () => void step7()]));
}

/* ---------------- step 7: the payoff — the Ledger settles a tie ---------------- */
async function step7(): Promise<void> {
  step = 7; drawStepper();
  panel.replaceChildren();
  const t = document.createElement("p"); t.className = "ptitle";
  t.textContent = "Night three: it's a tie again — but this time the Ledger has something to say";
  panel.append(t);
  speak("Two on two. Last time this meant the Wheel. Not tonight…", "plotting");

  // night 3 for real: a 2–2 tie where the owed friend's pick is among the contenders
  const n3 = await orchestrator.openSession(crewId, {
    vibe: "big loud comeback night", area: "Indiranagar", groundingMode: "grounded", crewConstraints: {},
  });
  const s3 = await orchestrator.getState(n3.sessionId);
  const [A, B] = s3.candidates;
  const names3 = new Map((s3.voice?.plans ?? []).map((v) => [v.planId, v.name]));
  for (const [m, plan] of [["m_1", A], ["m_2", A], ["m_3", B], ["m_4", B]] as const) {
    await orchestrator.castVote({ sessionId: n3.sessionId, memberId: m, planId: plan.id, clientSeq: 1 });
  }
  await orchestrator.converge(n3.sessionId);
  const done3 = await orchestrator.getState(n3.sessionId);
  const v3 = done3.verdict as { type: string; planId?: string; fairnessFor?: string };

  await sleep(900);
  if (v3?.type === "winner" && v3.fairnessFor) {
    const who = MEMBERS.find((m) => m.id === v3.fairnessFor)?.name ?? v3.fairnessFor;
    const plan = names3.get(v3.planId ?? "") ?? "their pick";
    const big = document.createElement("p"); big.className = "ptitle fair";
    big.textContent = `⚖️ ${who} gave way last week — so tonight the tie goes to ${who}: ${plan} wins. No spin needed.`;
    panel.append(big,
      real("tie → the <code>verdict engine</code> consults the Ledger FIRST; the Wheel only spins when fairness has nothing to say. The Wheel itself is never weighted."));
    speak(`${who}, you're up. I keep score so nobody has to.`, "cheer");
  } else {
    panel.append(real("unexpected: fairness signal not present — the verdict fell back to " + (v3?.type ?? "?")));
  }

  const led = await memory.getLedgerSnapshot(crewId);
  const table = document.createElement("table");
  table.innerHTML = "<tr><th>friend</th><th>got their pick</th><th>overruled</th><th>streak</th></tr>" +
    led.members.map((m) => {
      const name = MEMBERS.find((x) => x.id === m.memberId)?.name ?? m.memberId;
      const owed = m.streak > 0;
      return `<tr><td><b>${name}</b>${owed ? ' <span class="owed">← owed one</span>' : ""}</td>` +
        `<td>${m.got}</td><td>${m.overruled}</td><td>${m.streak}</td></tr>`;
    }).join("");
  panel.append(table,
    real("and the Ledger keeps balancing: the friends who gave way tonight are owed next — forever, automatically"));

  panel.append(actions(
    ["Finish the demo 🎉", () => {
      speak("Six services. One character. Zero group-chat spirals. That's FunTog.", "cheer");
    }],
    ["Run it again", () => { location.reload(); }, true],
  ));
}

/* ---------------- boot ---------------- */
mountMascot($("mascot"));
for (const id of PERSONA_IDS) {
  const b = document.createElement("button");
  b.type = "button"; b.className = "persona"; b.dataset.id = id;
  b.textContent = SHORT_NAME[id];
  b.onclick = () => {
    persona = id;
    localStorage.setItem("funtog.persona", id);
    if (crewId) void character.setPersona(crewId, id);
    setCharacter(id);
    document.querySelectorAll(".persona").forEach((x) => x.classList.toggle("on", (x as HTMLElement).dataset.id === id));
    setMood("wink"); setTimeout(() => setMood("idle"), 1200);
  };
  $("personas").appendChild(b);
}
document.querySelector(`.persona[data-id="${persona}"]`)?.classList.add("on");
setCharacter(persona);
step0();
