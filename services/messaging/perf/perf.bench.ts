import { section, latency, throughput } from "@funtog/perf";
import { createMessaging } from "../src/index";

// The hot paths are send + fan-out and the chat-list read. Both must stay flat as a group's history
// grows, because everything derived (order, unread, ticks) is an integer compare on `seq`.
async function main() {
  section("Messaging · PERFORMANCE (one append-only seq log per group; blobs referenced, never inlined)");

  const m = createMessaging({ secret: "bench" });
  const members = Array.from({ length: 50 }, (_, i) => ({ memberId: `m${i}`, displayName: `M${i}` }));
  const group = await m.createGroup({ name: "big crew", createdBy: members[0], members: members.slice(1) });
  const stops = members.slice(1, 26).map((x) => m.subscribe(x.memberId, () => {}));

  await latency("send (50-member group, 25 live devices)", 500, async () => {
    await m.send({ groupId: group.groupId, senderId: "m0", text: "hey" });
  });
  await throughput("sends/sec", 1000, async () => { await m.send({ groupId: group.groupId, senderId: "m0", text: "x" }); });

  // deep history: the cost of reading a chat list must not track the log length
  for (let i = 0; i < 20_000; i++) await m.send({ groupId: group.groupId, senderId: "m1", text: `m${i}` });
  await latency("history (last 50 of 20k)", 200, async () => { await m.history(group.groupId, { limit: 50 }); });
  await latency("history (scrollback page at seq 100)", 200, async () => { await m.history(group.groupId, { beforeSeq: 100, limit: 50 }); });
  await latency("listGroups (chat list)", 200, async () => { await m.listGroups("m1"); });
  await latency("markRead", 200, async () => { await m.markRead(group.groupId, "m2", 19_000); });

  const photo = await m.putBlob({ mime: "image/jpeg", data: new Uint8Array(512 * 1024).fill(3) });
  await latency("putBlob 512KiB (dedupes to the same content address)", 50, async () => {
    await m.putBlob({ mime: "image/jpeg", data: new Uint8Array(512 * 1024).fill(3) });
  });
  await latency("send with photo attached", 200, async () => {
    await m.send({ groupId: group.groupId, senderId: "m0", attachments: [{ kind: "image", blob: photo }] });
  });

  for (const stop of stops) stop();
  console.log(`  blobs stored: ${m.stats().blobs} (every 512KiB upload above was the same bytes ⇒ one blob)`);
  console.log("  NOTE: ticks are O(members) integer compares and unread is O(unread tail) — no per-message receipt rows.");
  console.log("  NOTE: putBlob is hash-bound (sha256 over the payload), the one CPU cost that scales with content size.");
  console.log("  NOTE: partition by groupId; single-writer per group keeps seq gapless. Fan-out is the scaling risk:");
  console.log("        a 50-member group with N live devices is an N-way push per send — shard the tail, don't widen the log.");
}
main();
