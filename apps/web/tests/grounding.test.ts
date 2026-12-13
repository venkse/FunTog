import { test } from "node:test";
import assert from "node:assert/strict";
import { createSuggestion } from "@funtog/suggestion-engine";
import { createVenue, BENGALURU_AREAS } from "@funtog/venue-knowledge";

// Regression: with only 1–3 stub candidates per slot, a veg crew often got unnamed "shapes".
test("a veg crew gets named venues for every stop, in every Bengaluru area, for common vibes", async () => {
  const suggestion = createSuggestion({ venue: createVenue() });
  const vibes = ["rooftop drinks then dancing", "cheap eats and karaoke", "chill birthday dinner", "big loud comeback night"];
  for (const area of BENGALURU_AREAS) {
    for (const vibe of vibes) {
      const plans = await suggestion.generatePlans({ vibe, area, groundingMode: "grounded", crewConstraints: { veg: true } } as never);
      assert.equal(plans.length, 3, `${area} / ${vibe}`);
      for (const p of plans) {
        assert.ok(p.stops.length >= 2, `${area} / ${vibe}: plan ${p.id} has stops`);
        for (const s of p.stops) assert.ok(s.venue?.venueId && s.venue.name, `${area} / ${vibe}: every stop names a venue`);
      }
    }
  }
});
