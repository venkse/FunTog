// Browser entry: the REAL pipeline, client-side — and in character.
// Suggestion emits neutral plans; the Character Engine gives them a voice
// (names, taglines, pitches, moods); Memory persists the crew's persona choice.
import { createSuggestion } from "@funtog/suggestion-engine";
import { createVenue } from "@funtog/venue-knowledge";
import { createCharacter, REGISTRY } from "@funtog/character-engine";
import { createMemory } from "@funtog/memory-ledger";
import type { PlanCandidate, PlanStop, VoicePacket, PlanVoice } from "@funtog/contracts";
import { SHORT_NAME } from "./voice";
import { mountMascot, setCharacter, setMood, PERSONA_IDS, type PersonaId } from "./mascot";

// suggestion-engine clones plans with structuredClone (missing on pre-2022 browsers);
// its plan objects are plain JSON data, so this fallback is lossless
if (typeof globalThis.structuredClone !== "function") {
  globalThis.structuredClone = (<T,>(x: T): T => JSON.parse(JSON.stringify(x))) as typeof structuredClone;
}

// ---- the real services, wired the way the architecture draws them ----
const memory = createMemory();
const suggestion = createSuggestion({ venue: createVenue() });
const character = createCharacter({ memory });

// a stable crew per browser: persona choices and (later) fairness accrue to it
const crewId = localStorage.getItem("funtog.crewId") ??
  (() => { const id = "crew_web_" + Math.random().toString(36).slice(2, 9);
           localStorage.setItem("funtog.crewId", id); return id; })();

const form = document.getElementById("form") as HTMLFormElement;
const vibeEl = document.getElementById("vibe") as HTMLInputElement;
const areaEl = document.getElementById("area") as HTMLInputElement;
const modeEl = document.getElementById("mode") as HTMLSelectElement;
const plansEl = document.getElementById("plans") as HTMLElement;
const emptyEl = document.getElementById("empty") as HTMLElement;
const mascotEl = document.getElementById("mascot") as HTMLElement;
const personasEl = document.getElementById("personas") as HTMLElement;
const personaTone = document.getElementById("persona-tone") as HTMLElement;
const introEl = document.getElementById("intro") as HTMLElement;

const firstName = (id: PersonaId): string => SHORT_NAME[id];

// ---- persona picker: choice persists in Memory (override) AND localStorage ----
let persona: PersonaId =
  (localStorage.getItem("funtog.persona") as PersonaId) ?? "troublemaker";
if (!PERSONA_IDS.includes(persona)) persona = "troublemaker";

async function choosePersona(id: PersonaId, greet: boolean): Promise<void> {
  persona = id;
  localStorage.setItem("funtog.persona", id);
  await character.setPersona(crewId, id);          // Memory override — the service-side truth
  setCharacter(id);
  personaTone.textContent = REGISTRY[id].tone;
  personasEl.querySelectorAll("button").forEach((b) =>
    b.classList.toggle("on", b.dataset.id === id));
  if (greet) { setMood("wink"); setTimeout(() => setMood("idle"), 1400); }
}

mountMascot(mascotEl);
for (const id of PERSONA_IDS) {
  const b = document.createElement("button");
  b.type = "button"; b.className = "persona"; b.dataset.id = id;
  b.textContent = firstName(id);
  b.onclick = () => { void choosePersona(id, true); };
  personasEl.appendChild(b);
}
void choosePersona(persona, false);

// ---- rendering: voiced cards, with the neutral card as the degradation path ----
function stopRow(stop: PlanStop): HTMLElement {
  const row = document.createElement("div");
  row.className = "stop";
  const time = document.createElement("time");
  time.textContent = stop.time;
  const what = document.createElement("span");
  what.className = "what";
  what.textContent = stop.venue?.name ?? stop.slot?.venueType ?? "somewhere fun";
  row.append(time, what);
  const tags = [
    stop.venue ? "" : stop.slot?.priceBand ?? "",
    ...(stop.satisfiedConstraints ?? []),
  ].filter(Boolean);
  if (tags.length) {
    const t = document.createElement("span");
    t.className = "tags";
    t.textContent = tags.join(" · ");
    row.append(t);
  }
  return row;
}

function planCard(plan: PlanCandidate, voice?: PlanVoice): HTMLElement {
  const card = document.createElement("article");
  card.className = "plan";
  const title = document.createElement("h3");
  title.textContent = voice?.name ?? plan.arc;
  card.append(title);
  if (voice) {
    const tag = document.createElement("p");
    tag.className = "tagline";
    tag.textContent = voice.tagline;
    const pitch = document.createElement("p");
    pitch.className = "pitch";
    pitch.textContent = "\u201C" + voice.pitch + "\u201D";
    const arc = document.createElement("p");
    arc.className = "arc";
    arc.textContent = plan.arc;
    card.append(tag, pitch, arc);
  }
  card.append(...plan.stops.map(stopRow));
  return card;
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  setMood("plotting");
  introEl.textContent = "";
  emptyEl.textContent = firstName(persona) + " is plotting\u2026";
  const plans = await suggestion.generatePlans({
    crewId,
    vibe: vibeEl.value.trim() || "chill birthday dinner",
    area: areaEl.value.trim() || "Indiranagar",
    crewConstraints: {},
    groundingMode: modeEl.value === "shapes" ? "shapes" : "grounded",
  });

  // The character speaks for the plans; if the voice layer ever fails,
  // the neutral plans still ship (same stance as the engine's own fallbacks).
  let voice: VoicePacket | null = null;
  try { voice = await character.render(crewId, plans); } catch { voice = null; }
  const byPlan = new Map((voice?.plans ?? []).map((v) => [v.planId, v]));

  plansEl.replaceChildren(...plans.map((p) => planCard(p, byPlan.get(p.id))));
  introEl.textContent = voice?.intro ?? "";
  emptyEl.textContent = "";
  setMood(voice?.mood ?? "tada");
});
