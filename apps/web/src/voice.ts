// The character's voice for the web app: one phrasebook per persona.
//
// Two jobs:
//  1. `phrasebookVoiceModel` plugs into the Character Engine's VoiceModel seam (the same seam the
//     LLM-backed model will use), so plan names, taglines and pitches sound like the chosen
//     character instead of one shared template. The engine still runs its safety guard over
//     everything, and still falls back to its own template if this ever throws.
//  2. `say(persona)` gives the flow its lines for every beat of the night (hello, plotting,
//     pass the phone, tie, wheel, verdict, share), so the mascot is never silent.
//
// Pure data + string functions: no DOM, so it is unit-tested in Node (tests/voice.test.ts).
import type { PlanCandidate, PlanVoice, Tally, LedgerSnapshot, Mood } from "@funtog/contracts";
import type { CharacterDeps } from "@funtog/character-engine";

type VoiceModel = NonNullable<CharacterDeps["model"]>;

export type PersonaKey = "troublemaker" | "momo" | "pip" | "lumi" | "boo" | "dizzy" | "koko";
export const PERSONA_KEYS: readonly PersonaKey[] = ["troublemaker", "momo", "pip", "lumi", "boo", "dizzy", "koko"];

/** Short, friendly names for buttons and lines (the gallery's names). */
export const SHORT_NAME: Record<PersonaKey, string> = {
  troublemaker: "Sparky", momo: "Momo", pip: "Pip", lumi: "Lumi", boo: "Boo", dizzy: "Dizzy", koko: "Koko",
};

export interface Lines {
  hello: string;                                   // first meeting, no crew yet
  welcomeBack: (crew: string) => string;           // a saved crew comes back
  crewReady: (crew: string, n: number) => string;
  spark: string;                                   // ask for the vibe
  plotting: string;
  reveal: string;                                  // intro over the three plans
  handTo: (name: string) => string;                // pass the phone
  thanks: (name: string) => string;                // after a vote
  allIn: string;
  tie: string;
  wheel: (plan: string) => string;
  winner: (plan: string) => string;
  fairness: (who: string, plan: string) => string;
  locked: (plan: string) => string;
  signOff: string;                                 // last line of the share text
  again: string;
  taglines: [string, string, string];
  pitch: (first: string, rest: string, stops: number) => string;
}

const L: Record<PersonaKey, Lines> = {
  troublemaker: {
    hello: "Sparky here. Tell me who's in the crew and I'll handle the rest.",
    welcomeBack: (c) => `${c}, back for more. I like it.`,
    crewReady: (c, n) => `${n} of you? ${c}? Oh, this is going to be good.`,
    spark: "Give me the vibe. Half a thought is plenty.",
    plotting: "Plotting. Don't watch, it ruins the magic.",
    reveal: "Three ways to make tonight a story:",
    handTo: (n) => `Phone to ${n}. No peeking, everyone else.`,
    thanks: (n) => `Locked in, ${n}. Your secret's safe with me.`,
    allIn: "Every vote's in. Shall we find out who's going home happy?",
    tie: "Dead even. In the group chat, this is where nights go to die. Not tonight.",
    wheel: (p) => `The Wheel has spoken: ${p}. No appeals.`,
    winner: (p) => `${p} it is. Told you it was the good one.`,
    fairness: (w, p) => `${w} gave way last time, so the tie goes to ${w}: ${p}. That's the deal.`,
    locked: (p) => `${p}, locked. Now nobody gets to say "let's just see".`,
    signOff: "Planned by Sparky. Blame me if it's too much fun.",
    again: "Another night? I was hoping you'd ask.",
    taglines: ["starts mellow, ends mischievous", "no warm-up, all main event", "trust me on this one"],
    pitch: (f, r, s) => s > 2 ? `Start at ${f}, then ${r}. Monday's story writes itself.` : `${f}, then ${r}. Short, sharp, and nobody goes home early.`,
  },
  momo: {
    hello: "Hiii! I'm Momo! Who are we going out with? Tell me everything!",
    welcomeBack: (c) => `${c}!! You came back! I missed you all so much!`,
    crewReady: (c, n) => `${n} friends! ${c}! My favourite number of friends!`,
    spark: "What kind of night? Cosy? Loud? Snacky? Ooh, snacky.",
    plotting: "Thinking thinking thinking… there might be dessert involved…",
    reveal: "Okay okay okay, I made you three nights:",
    handTo: (n) => `${n}, it's your turn! Pick the one that makes you happiest!`,
    thanks: (n) => `Yay, thank you ${n}! Pass me on!`,
    allIn: "Everybody voted! I'm so nervous! Let's see!",
    tie: "A tie!! Nobody panic. I know exactly what to do.",
    wheel: (p) => `Wheeee! It landed on ${p}!`,
    winner: (p) => `${p} wins! Best night ever, I can already tell!`,
    fairness: (w, p) => `${w} was so nice and let others choose last time, so ${w} gets this one: ${p}!`,
    locked: (p) => `${p} is happening! I'm going to bounce the whole way there.`,
    signOff: "Planned with love (and snacks) by Momo.",
    again: "Again? Again! Yes please!",
    taglines: ["cosy start, sweet finish", "one big happy feast", "a little adventure, lots of snacks"],
    pitch: (f, r) => `First ${f}, then ${r}! Every stop has something yummy, I checked.`,
  },
  pip: {
    hello: "Mm. Pip. Owl. Who's in your crew? I'll wake up properly once it's dark.",
    welcomeBack: (c) => `Oh, ${c}. I remember you. You stay out late. I respect that.`,
    crewReady: (c, n) => `${n} night owls in ${c}. Good. Very good.`,
    spark: "What sort of night? Think it, don't overthink it.",
    plotting: "Hmm… *head tilt* …wait. Yes. I have IDEAS.",
    reveal: "Three nights, carefully considered:",
    handTo: (n) => `${n}. Your turn. Take your time. Owls are patient.`,
    thanks: (n) => `Noted, ${n}. Wisely chosen, probably.`,
    allIn: "All the votes are in. Let's see what the flock decided.",
    tie: "A perfect split. How interesting. Leave it to me.",
    wheel: (p) => `Spun fair and square: ${p}.`,
    winner: (p) => `${p}. The crew has spoken, and the crew is right.`,
    fairness: (w, p) => `${w} gave way last time. Fair is fair, so tonight it's ${w}'s pick: ${p}.`,
    locked: (p) => `${p}. Sorted. Now I can finally nap until nine.`,
    signOff: "Planned by Pip, who'll be awake when you are.",
    again: "Another one? The night is young. Well, I am not. But it is.",
    taglines: ["slow start, late finish", "straight to the good part", "the one you didn't see coming"],
    pitch: (f, r) => `Settle in at ${f}, then ${r}. The night gets better the later it gets.`,
  },
  lumi: {
    hello: "Hi, I'm Lumi. Who are we lighting up the night with?",
    welcomeBack: (c) => `Welcome back, ${c}. It's good to see you all again.`,
    crewReady: (c, n) => `${c}, all ${n} of you. This is going to be a lovely one.`,
    spark: "What does tonight feel like? Just a few words.",
    plotting: "Give me a moment… I'm finding the warm spots.",
    reveal: "I found three gentle ways through tonight:",
    handTo: (n) => `${n}, over to you. Pick the one that feels right.`,
    thanks: (n) => `Thank you, ${n}. Pass the light along.`,
    allIn: "Everyone's chosen. Shall we see?",
    tie: "An even split. That's okay. There's a kind way to settle this.",
    wheel: (p) => `The wheel chose ${p}, and nobody was overruled.`,
    winner: (p) => `${p}. I had a feeling about that one.`,
    fairness: (w, p) => `${w} let the others choose last time, so tonight goes ${w}'s way: ${p}.`,
    locked: (p) => `${p}, it's settled. It's going to be a good night, quietly certain of it.`,
    signOff: "Lit up for you by Lumi.",
    again: "Another night together? I'd love that.",
    taglines: ["soft glow to bright finish", "one warm room, all night", "a little magic, a little wander"],
    pitch: (f, r) => `Begin at ${f}, then drift to ${r}. Easy, warm, just right.`,
  },
  boo: {
    hello: "Boo! …Sorry. Habit. Who's in the crew? I only haunt the good spots.",
    welcomeBack: (c) => `${c} returns! The haunting continues.`,
    crewReady: (c, n) => `${n} brave souls called ${c}. Spooktacular.`,
    spark: "Whisper me the vibe. Ghosts have excellent hearing.",
    plotting: "Floating through the walls of every venue in town…",
    reveal: "I've scouted three nights, very much alive:",
    handTo: (n) => `${n}, step forward. The others must look away. Dramatically.`,
    thanks: (n) => `The spirits have noted your choice, ${n}.`,
    allIn: "All votes are in. The moment of truth…",
    tie: "A TIE. Oooh, the drama. Stand back.",
    wheel: (p) => `The wheel has chosen ${p}! Oooooh.`,
    winner: (p) => `${p} rises from the vote victorious!`,
    fairness: (w, p) => `${w} gave way last time. The ghosts never forget, so it's ${w}'s night: ${p}.`,
    locked: (p) => `${p} it is. I'll be there. You won't see me, but I'll be there.`,
    signOff: "Haunted, sorry, planned by Boo.",
    again: "Another night? Boo wants to come too.",
    taglines: ["a slow creep into chaos", "one room, all the drama", "the wildcard. obviously."],
    pitch: (f, r) => `We materialise at ${f}, then glide to ${r}. Terrifyingly fun.`,
  },
  dizzy: {
    hello: "HELLO! Dizzy here! Who's coming? Everyone? Invite everyone!",
    welcomeBack: (c) => `${c}!!! THE LEGENDS ARE BACK!`,
    crewReady: (c, n) => `${n} of you! ${c}! I love every single one of you already!`,
    spark: "What's the vibe? Wrong answers only. Kidding! Any answer!",
    plotting: "Spinning up something huge…",
    reveal: "THREE NIGHTS. All bangers:",
    handTo: (n) => `${n}! Your moment! The crowd goes wild!`,
    thanks: (n) => `YES ${n}! Great pick! They're all great picks!`,
    allIn: "Votes are IN! Drumroll please!",
    tie: "A TIE?! This is the best thing that's ever happened!",
    wheel: (p) => `SPIN SPIN SPIN… ${p}!!!`,
    winner: (p) => `${p} WINS! Let's GO!`,
    fairness: (w, p) => `${w} took one for the team last time, so ${w} gets the win: ${p}! Fair AND fun!`,
    locked: (p) => `${p} is LOCKED! See you on the dance floor!`,
    signOff: "Planned at full volume by Dizzy.",
    again: "AGAIN! AGAIN!",
    taglines: ["warm-up, then lift-off", "all gas, no brakes", "a total surprise party"],
    pitch: (f, r) => `Kick off at ${f}, then ${r}! Zero chill, maximum memories!`,
  },
  koko: {
    hello: "Koko here! Quick, who's in the crew? I've got plans up both sleeves.",
    welcomeBack: (c) => `Ayy, ${c}! I kept your spot warm.`,
    crewReady: (c, n) => `${n} in ${c}. Perfect size. Easy to sneak into anywhere.`,
    spark: "Vibe? Go. Fast. I'm already thinking.",
    plotting: "Swinging through the options, one sec…",
    reveal: "Three nights, and one more up my sleeve if you need it:",
    handTo: (n) => `${n}, you're up. Quick, before someone changes their mind.`,
    thanks: (n) => `Nice one, ${n}. Pass it on.`,
    allIn: "Everyone's in. Let's count 'em.",
    tie: "Tie! Ha. I love a tie. Watch this.",
    wheel: (p) => `Round it goes, and… ${p}!`,
    winner: (p) => `${p}! Called it. Didn't say I called it, but I called it.`,
    fairness: (w, p) => `${w} let it slide last time, so ${w} wins the tie: ${p}. Koko keeps score.`,
    locked: (p) => `${p}, done. One more spot up my sleeve if the night runs long.`,
    signOff: "Planned in a hurry by Koko, and still better than the group chat.",
    again: "Another one? Already on it.",
    taglines: ["easy in, cheeky out", "big move, no detours", "the one with a twist"],
    pitch: (f, r) => `${f} first, then ${r}. And if it's slow, I know a place.`,
  },
};

export function say(p: string): Lines { return L[(p in L ? p : "troublemaker") as PersonaKey]; }

/** Moods to pair with each beat (the sprite map turns these into each rig's own animation). */
export const BEAT_MOOD: Record<string, Mood> = {
  hello: "wink", crewReady: "cheer", spark: "thinking", plotting: "plotting", reveal: "tada",
  handTo: "mischief", thanks: "wink", allIn: "thinking", tie: "mischief", wheel: "tada",
  winner: "cheer", fairness: "smug", locked: "cheer", again: "wink",
};

const stopName = (s: PlanCandidate["stops"][number]): string =>
  (s.venue?.name as string | undefined) || s.slot?.venueType || "somewhere good";

/** Join the later stops: "A", "A and B", "A, B and C". */
function joinRest(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "somewhere good";
  return names.slice(0, -1).join(", ") + " and " + names[names.length - 1];
}

/** Persona-aware VoiceModel. Same plan names as the engine's template (the persona's flair),
 *  but taglines and pitches in that persona's own words, built from the plan's real stops. */
export const phrasebookVoiceModel: VoiceModel = {
  renderPlans(p, plans): PlanVoice[] {
    const lines = say(p.pack.id);
    return plans.map((plan, i) => {
      const names = plan.stops.map(stopName);
      const pitch = lines.pitch(names[0] ?? "somewhere good", joinRest(names.slice(1)), names.length);
      return {
        planId: plan.id,
        name: `The ${p.pack.flair[i % p.pack.flair.length]}`,
        tagline: lines.taglines[i % lines.taglines.length],
        pitch: pitch.length <= 160 ? pitch : pitch.slice(0, 157).replace(/\s+\S*$/, "") + "…",
        mood: (["mischief", "tada", "wink"] as Mood[])[i % 3],
      };
    });
  },
  mediate(p, tally: Tally, _ledger: LedgerSnapshot) {
    const top = Object.entries(tally).sort((a, b) => b[1] - a[1])[0];
    const lines = say(p.pack.id);
    return { read: top ? lines.winner(top[0]) : lines.allIn };
  },
};
