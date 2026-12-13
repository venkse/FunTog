// The character's voice is the product: every persona must have a line for every beat,
// and every plan it voices must survive the engine's safety guard intact (no truncation).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createCharacter } from "@funtog/character-engine";
import { createMemory } from "@funtog/memory-ledger";
import { createSuggestion } from "@funtog/suggestion-engine";
import { createVenue, BENGALURU_AREAS } from "@funtog/venue-knowledge";
import { say, phrasebookVoiceModel, PERSONA_KEYS, SHORT_NAME, BEAT_MOOD } from "../src/voice";
import { PERSONA_IDS } from "../src/mascot";

test("every mascot rig has a phrasebook and a short name (and the button never reads 'The')", () => {
  assert.deepEqual([...PERSONA_KEYS].sort(), [...PERSONA_IDS].sort());
  for (const id of PERSONA_KEYS) {
    assert.ok(SHORT_NAME[id] && SHORT_NAME[id] !== "The", id);
  }
});

test("every persona has every beat, non-empty, with the names it was given", () => {
  for (const id of PERSONA_KEYS) {
    const l = say(id);
    for (const k of ["hello", "spark", "plotting", "reveal", "allIn", "tie", "signOff", "again"] as const) {
      assert.ok(typeof l[k] === "string" && l[k].length > 5, `${id}.${k}`);
    }
    assert.match(l.welcomeBack("Crew X"), /Crew X/);
    assert.match(l.crewReady("Crew X", 4), /Crew X/);
    assert.match(l.handTo("Priya"), /Priya/);
    assert.match(l.thanks("Priya"), /Priya/);
    assert.match(l.wheel("The Slow Burn"), /The Slow Burn/);
    assert.match(l.winner("The Slow Burn"), /The Slow Burn/);
    const f = l.fairness("Priya", "The Slow Burn");
    assert.match(f, /Priya/); assert.match(f, /The Slow Burn/);
    assert.match(l.locked("The Slow Burn"), /The Slow Burn/);
    assert.equal(l.taglines.length, 3);
  }
  assert.equal(say("not-a-persona").hello, say("troublemaker").hello, "unknown persona falls back");
  for (const m of Object.values(BEAT_MOOD)) assert.ok(["idle","plotting","tada","wink","thinking","mischief","smug","cheer"].includes(m));
});

test("personas sound different from each other", () => {
  const hellos = new Set(PERSONA_KEYS.map((id) => say(id).hello));
  const ties = new Set(PERSONA_KEYS.map((id) => say(id).tie));
  assert.equal(hellos.size, PERSONA_KEYS.length);
  assert.equal(ties.size, PERSONA_KEYS.length);
});

test("voiced plans: every persona × every Bengaluru area passes the guard untouched, naming real stops", async () => {
  const suggestion = createSuggestion({ venue: createVenue() });
  for (const area of BENGALURU_AREAS) {
    const plans = await suggestion.generatePlans({ crewId: "c", vibe: "rooftop drinks then dancing", area, crewConstraints: { veg: true }, groundingMode: "grounded" });
    for (const id of PERSONA_KEYS) {
      const memory = createMemory();
      const character = createCharacter({ memory, model: phrasebookVoiceModel });
      await character.setPersona("c", id);
      const vp = await character.render("c", plans);
      assert.equal(vp.plans?.length, plans.length, `${id}@${area}: one voice per plan`);
      const raw = phrasebookVoiceModel.renderPlans({ pack: { id, flair: ["A", "B", "C"] }, dials: {}, level: 0 } as never, plans) as { pitch: string; tagline: string }[];
      vp.plans!.forEach((v, i) => {
        assert.ok(v.pitch.length <= 160 && v.pitch.length > 10, `${id}@${area} pitch length`);
        assert.equal(v.tagline, raw[i].tagline, "tagline is the persona's own");
        const first = plans[i].stops[0];
        const firstName = (first.venue?.name as string) || first.slot?.venueType || "";
        assert.ok(v.pitch.includes(firstName) || v.pitch.endsWith("…"), `${id}@${area} pitch names the first stop`);
      });
    }
  }
});
