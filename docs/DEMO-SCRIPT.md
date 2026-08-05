# FunTog — the 90-second MVP demo

**Where:** `/night.html` (linked from the landing page as "▶ Demo Night").
**What it is:** the complete MVP loop — crew → spark → plans → vote → wheel → ledger —
running the six real services *in the browser* (node crypto swapped for a hash-identical
shim; see `apps/web/tests/crypto-parity.test.ts`).

The demo makes FunTog's three claims in order: it's a **character**, it **decides**, it's **fair**.

## Beat 0 — pick the character (5s)
Tap a persona chip. The mascot swaps and winks; plan names later will come from THIS
persona's flair. Say: *"FunTog isn't a search box — it's a friend. Pick which one."*

## Beat 1 — the crew (10s)
Click **Assemble the crew**. Four friends claim in one tap each — real `crew-identity`
calls, idempotent, no accounts. Say: *"Join by link. The invite loop is the product."*

## Beat 2 — the spark (10s)
Leave the prefill ("lively, natural wine, then something silly"), hit **Send**.
Point at the signed join link that appears: *"stateless HMAC token — verifying a viral
join storm never touches a database."*

## Beat 3 — three plans, in character (20s)
Cards arrive named by the persona ("The One More Spot"), with a pitch, and **real venues
on every stop**. Say: *"The model proposes shapes; live venue data binds them. FunTog
never invents a place."*

## Beat 4 — the vote (15s)
Click **Play the crew (ends 2–2)**. Tally bars fill live through the real orchestrator.
Say: *"This is where the group chat dies. Watch what happens instead."*

## Beat 5 — the Wheel (20s)
Click **Converge**. It's a tie → the wheel spins and lands on the *service's* winner;
the SHA-256 seed is printed under it. Say: *"Server-authoritative and verifiable —
nobody can rig it, and because it's chance, nobody was overruled. The Ledger stays even."*

## Beat 6 — the Ledger (15s)
Click **Fast-forward one week**. A second night runs for real: 3–1, Dev outvoted.
The Ledger table marks **Dev ← owed one**, and the character says so in its own voice.
Say: *"FunTog remembers who gave way. Watch what that means."*

## Beat 7 — the payoff (15s) · **the money moment**
Click **One more week: payback time**. A third night runs: another dead 2–2 tie…
but this time **no wheel spins**. The verdict engine consults the Ledger first —
Dev is owed — so the tie goes to Dev's pick, on screen with the ⚖️ line.
Say: *"Tie again — but the Ledger has something to say. Dev gave way last week, so
tonight the tie is Dev's. Fairness lives upstream of the wheel; the wheel is never
weighted. Quiet friends stop losing every night — **that's** why crews keep FunTog."*

## Close
*"Everything you just clicked is the production engine — six services, 76 tests,
the same code that will run server-side. We're raising to put it in every crew's pocket."*

## Tips
- Manual votes work too: tap A/B per friend. 3–1 shows the decisive path instead of the wheel.
- Persona choice persists (localStorage + Memory override) — start the demo as Koko for the cheekiest lines.
- Reset anytime with **Run it again**.
