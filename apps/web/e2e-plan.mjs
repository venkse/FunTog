// Real-browser glitch check for the crew planner (plan.html).
// Runs three full nights on a desktop and a phone viewport: crew → spark → voiced plans →
// pass-the-phone vote (with a changed vote and a reload mid-vote) → Wheel → Ledger → fairness.
// Fails on any page error, console error, horizontal overflow, or missing mascot/voice.
//
// Usage:  node apps/web/e2e-plan.mjs                      (serves apps/web/dist itself)
//         BASE_URL=https://venkse.github.io/FunTog node apps/web/e2e-plan.mjs   (live site)
import { chromium, devices } from "playwright";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const DIST = join(fileURLToPath(new URL(".", import.meta.url)), "dist");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".map": "application/json" };

let server;
let BASE = (process.env.BASE_URL ?? "").replace(/\/$/, "");
if (!BASE) {
  server = createServer(async (req, res) => {
    const path = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)).replace(/^(\.\.[/\\])+/, "");
    try {
      const body = await readFile(join(DIST, path.endsWith("/") ? path + "index.html" : path));
      res.writeHead(200, { "content-type": TYPES[extname(path)] ?? "application/octet-stream" }).end(body);
    } catch { res.writeHead(404).end("not found"); }
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  BASE = `http://127.0.0.1:${server.address().port}`;
}

const failures = [];
let checks = 0;

async function run(label, contextOptions) {
  console.log(`\n== ${label}`);
  const browser = await chromium.launch();
  const context = await browser.newContext(contextOptions);
  await context.grantPermissions(["clipboard-read", "clipboard-write"]).catch(() => {});
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
  page.on("console", (m) => { if (m.type() === "error" && !/fonts\.(googleapis|gstatic)/.test(m.text())) errors.push("console: " + m.text()); });

  const h2 = () => page.locator("main h2").first().textContent({ timeout: 8000 });
  const say = () => page.locator("#say").textContent();
  const tid = (id) => page.locator(`[data-testid="${id}"]`);
  const ok = async (cond, what) => {
    checks++;
    if (!cond) throw new Error(`${what}\n    h2=${await h2().catch(() => "?")}\n    say=${await say().catch(() => "?")}`);
  };
  const waitH2 = (text) => page.locator("main h2", { hasText: text }).first().waitFor({ timeout: 10_000 });
  const noOverflow = async (where) => {
    const { sw, iw } = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
    await ok(sw <= iw + 1, `${where}: page scrolls sideways (${sw}px wide in a ${iw}px window)`);
  };
  const mascotSpeaks = async (where) => {
    await ok(await page.locator("#mascot .rig.show").count() === 1, `${where}: mascot not showing`);
    await ok(((await say()) ?? "").trim().length > 3, `${where}: mascot not speaking`);
  };
  async function vote(name, idx) {
    const im = tid("im-voter");
    await im.waitFor({ timeout: 10_000 });
    await ok((await im.textContent()) === `I'm ${name}`, `handoff should be to ${name}, got "${await im.textContent()}"`);
    await ok((await say()).includes(name), `mascot should call ${name}`);
    await im.click();
    await waitH2(`${name}, pick one`);
    await mascotSpeaks(`${name}'s pick`);
    await noOverflow(`${name}'s pick`);
    await page.locator("button.plan").nth(idx).click();
  }

  try {
    await page.goto(`${BASE}/plan.html`);
    await waitH2("Who's in the crew?");
    await mascotSpeaks("crew form");
    await ok((await page.locator("#personas .persona").first().textContent()) === "Sparky", "first persona should read Sparky");
    await tid("save-crew").click();
    await page.locator(".error", { hasText: "at least two" }).waitFor({ timeout: 5000 });
    const names = ["Priya", "Arjun", "Kavya", "<b>Rohan</b>"];
    const inputs = tid("member-input");
    for (let i = 0; i < names.length; i++) await inputs.nth(i).fill(names[i]);
    await page.fill("#crew-name", "Koramangala Crew");
    await noOverflow("crew form");
    await tid("save-crew").click();

    // night 1: changed vote + reload mid-vote → 2–2 → Wheel
    await waitH2("Tonight's spark");
    await page.fill("#vibe", "rooftop drinks then dancing");
    await page.selectOption("#area", "Koramangala");
    await page.check("#veg");
    await noOverflow("spark");
    await tid("cook").dblclick();                                   // a double tap must not break anything
    await page.locator("#plan-list .plan").nth(2).waitFor({ timeout: 10_000 });
    await ok(await page.locator("#plan-list .plan").count() === 3, "three plans");
    const stops = await page.locator("#plan-list .stop").allTextContents();
    await ok(stops.length >= 3 && stops.every((t) => t.includes("Koramangala")), "every stop should be a named Koramangala venue: " + stops.join(" | "));
    await noOverflow("plans");
    const before = await page.locator("#plan-list .pitch").first().textContent();
    await page.locator('#personas .persona[data-id="momo"]').click();
    await page.waitForFunction((b) => document.querySelector("#plan-list .pitch")?.textContent !== b, before, { timeout: 5000 });
    await ok(await page.locator("#mascot .rig.char-momo.show").count() === 1, "Momo should be showing");
    await tid("start-vote").click();
    await vote("Priya", 0);
    await vote("Arjun", 0);
    await page.reload();
    await tid("im-voter").waitFor({ timeout: 10_000 });
    await ok(await page.locator("#voters .member.done").count() === 2, "two votes should survive a reload");
    await vote("Kavya", 1);
    await vote("<b>Rohan</b>", 2);
    await waitH2("Everyone's in");
    await ok(await page.locator("#voters b").count() === 0, "a name must render as text, not markup");
    await page.locator("#voters .member").nth(3).click();             // Rohan changes his mind
    await vote("<b>Rohan</b>", 1);
    await waitH2("Everyone's in");
    await tid("reveal").click();
    await page.locator("#wheel").waitFor({ timeout: 10_000 });
    await page.waitForFunction(() => !document.querySelector('[data-testid="lock-in"]')?.disabled, null, { timeout: 10_000 });
    await ok((await page.locator("#tally .vn").allTextContents()).join() === "2 votes,2 votes,0 votes", "tally should be 2–2–0 after the changed vote");
    await noOverflow("verdict with wheel");
    await mascotSpeaks("verdict");
    await tid("lock-in").click();
    await waitH2("Locked in");
    const share = await page.inputValue("#share-text");
    await ok(share.includes("Koramangala Crew") && /\d\d:\d\d/.test(share), "share text should name the crew and times");
    await tid("copy").click();
    await noOverflow("locked in");

    // night 2: 3–1, Rohan gives way
    await tid("again").click();
    await waitH2("Tonight's spark");
    await ok((await page.inputValue("#vibe")) === "rooftop drinks then dancing", "spark should remember the vibe");
    await tid("cook").click();
    await tid("start-vote").click();
    await vote("Priya", 0); await vote("Arjun", 0); await vote("Kavya", 0); await vote("<b>Rohan</b>", 1);
    await tid("reveal").click();
    await tid("lock-in").waitFor({ timeout: 10_000 });
    await ok(await page.locator("#wheel").count() === 0, "no wheel on a clear winner");
    await tid("lock-in").click();
    await waitH2("Locked in");
    await ok((await page.locator("tr", { hasText: "Rohan" }).textContent()).includes("owed one"), "Rohan should be owed one");

    // night 3 after a reload: a 2–2 tie the Ledger settles for Rohan
    await page.reload();
    await page.locator('[data-testid="again"], [data-testid="lock-in"]').first().waitFor({ timeout: 10_000 });
    if (await tid("again").count() === 0) await tid("lock-in").click();   // resumed on the verdict
    await tid("again").click();
    await page.fill("#vibe", "cheap eats and karaoke");
    await tid("cook").click();
    await tid("start-vote").click();
    await vote("Priya", 0); await vote("Arjun", 0); await vote("Kavya", 1); await vote("<b>Rohan</b>", 1);
    await tid("reveal").click();
    await tid("lock-in").waitFor({ timeout: 10_000 });
    await ok(await page.locator("#wheel").count() === 0, "fairness, not the wheel, should settle night 3");
    await ok((await page.locator(".callout").textContent()).includes("Rohan"), "the Ledger callout should credit Rohan");

    // every persona shows and speaks
    for (const id of ["troublemaker", "momo", "pip", "lumi", "boo", "dizzy", "koko"]) {
      await page.locator(`#personas .persona[data-id="${id}"]`).click();
      await page.locator(`#mascot .rig.char-${id}.show`).waitFor({ timeout: 5000 });
      await mascotSpeaks(id);
    }
    await noOverflow("persona sweep");
    await ok(errors.length === 0, "page errors:\n      " + errors.join("\n      "));
    console.log(`  ok   ${label}`);
  } catch (e) {
    console.log(`  FAIL ${label}: ${e.message}`);
    if (errors.length) console.log("  page errors:\n    " + errors.join("\n    "));
    await page.screenshot({ path: `e2e-plan-failure-${label.replace(/\W+/g, "-")}.png`, fullPage: true }).catch(() => {});
    failures.push(label);
  } finally {
    await browser.close();
  }
}

await run("desktop", { viewport: { width: 1280, height: 800 } });
await run("phone", { ...devices["iPhone 13"], defaultBrowserType: undefined });
server?.close();
console.log(`\n${checks} checks, ${failures.length ? "FAILED: " + failures.join(", ") : "all passed"}`);
process.exit(failures.length ? 1 : 0);
