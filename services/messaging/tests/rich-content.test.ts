import { test } from "node:test";
import assert from "node:assert/strict";
import type { PlanCandidate } from "@funtog/contracts";
import { createMessaging } from "../src/index";

const ana = { memberId: "ana", displayName: "Ana" };
const bo = { memberId: "bo", displayName: "Bo" };

async function crew(deps = {}) {
  const m = createMessaging({ secret: "s", ...deps });
  const group = await m.createGroup({ name: "Friday", createdBy: ana, members: [bo] });
  return { m, group };
}

const bytes = (n: number, fill = 7) => new Uint8Array(n).fill(fill);

test("identical bytes dedupe to one content-addressed blob", async () => {
  const { m } = await crew();
  const a = await m.putBlob({ mime: "image/png", data: bytes(64), fileName: "a.png" });
  const b = await m.putBlob({ mime: "image/png", data: bytes(64), fileName: "b.png" });
  assert.equal(a.blobId, b.blobId, "the same photo shared twice is stored once");
  assert.equal(a.sha256, b.sha256);
  assert.equal(m.stats().blobs, 1);

  const different = await m.putBlob({ mime: "image/png", data: bytes(64, 9) });
  assert.notEqual(different.blobId, a.blobId, "different bytes are a different blob");
});

test("blob bytes round-trip exactly, and the id is the content address", async () => {
  const { m } = await crew();
  const data = new Uint8Array([0, 255, 128, 7, 42]);
  const ref = await m.putBlob({ mime: "audio/ogg", data, durationMs: 3200, waveform: [0.1, 0.9, 0.4] });
  const got = await m.getBlob(ref.blobId);
  assert.deepEqual([...got!.data], [...data]);
  assert.equal(got!.ref.durationMs, 3200, "voice-note metadata survives");
  assert.deepEqual(got!.ref.waveform, [0.1, 0.9, 0.4]);
  assert.ok(ref.blobId.includes(ref.sha256.slice(0, 32)), "the id is derived from the content");
});

test("uploads are fenced by size and mime", async () => {
  const { m } = await crew({ maxBytes: 1024 });
  await assert.rejects(() => m.putBlob({ mime: "image/png", data: bytes(2048) }), /too large/);
  await assert.rejects(() => m.putBlob({ mime: "application/x-msdownload", data: bytes(16) }), /mime not allowed/);
  const ok = await m.putBlob({ mime: "image/png; charset=binary", data: bytes(16) });
  assert.equal(ok.mime, "image/png", "mime parameters are stripped");
});

test("a message cannot reference a blob that was never uploaded", async () => {
  const { m, group } = await crew();
  await assert.rejects(() => m.send({
    groupId: group.groupId, senderId: "ana",
    attachments: [{ kind: "image", blob: { blobId: "b_ghost", mime: "image/png", bytes: 1, sha256: "x" } }],
  }), /unknown blob/);
});

test("photo, video, voice note, file, link and location all travel as one message shape", async () => {
  const { m, group } = await crew();
  const photo = await m.putBlob({ mime: "image/jpeg", data: bytes(32), fileName: "roof.jpg", width: 1200, height: 800 });
  const clip = await m.putBlob({ mime: "video/mp4", data: bytes(48), durationMs: 8000 });
  const voice = await m.putBlob({ mime: "audio/ogg", data: bytes(24), durationMs: 2500, waveform: [0.2, 0.8] });
  const doc = await m.putBlob({ mime: "application/pdf", data: bytes(16), fileName: "menu.pdf" });

  const msg = await m.send({
    groupId: group.groupId, senderId: "ana", text: "everything about friday",
    attachments: [
      { kind: "image", blob: photo, caption: "the roof" },
      { kind: "video", blob: clip },
      { kind: "audio", blob: voice },
      { kind: "file", blob: doc },
      { kind: "link", url: "https://example.com/bar", title: "The Bar", siteName: "example.com" },
      { kind: "location", lat: 51.5246, lon: -0.0757, label: "Shoreditch" },
    ],
  });

  assert.deepEqual(msg.attachments.map((a) => a.kind), ["image", "video", "audio", "file", "link", "location"]);
  const image = msg.attachments[0];
  assert.ok(image.kind === "image" && image.blob.width === 1200, "image dimensions ride along for layout");
  assert.equal(JSON.stringify(msg).includes("data:"), false, "no bytes leak into the message log");
});

test("malformed rich content is rejected at the boundary", async () => {
  const { m, group } = await crew();
  const send = (attachments: Parameters<typeof m.send>[0]["attachments"]) =>
    m.send({ groupId: group.groupId, senderId: "ana", attachments });

  await assert.rejects(() => send([{ kind: "link", url: "javascript:alert(1)" }]), /http\(s\) url/);
  await assert.rejects(() => send([{ kind: "location", lat: 999, lon: 0 }]), /lat out of range/);
  await assert.rejects(() => send([{ kind: "poll", question: "where?", options: [{ optionId: "o1", text: "only one" }] }]), /at least 2 options/);
  await assert.rejects(() => send(Array.from({ length: 11 }, () => ({ kind: "location", lat: 0, lon: 0 } as const))), /at most 10 attachments/);
});

test("a poll is single-choice unless it says otherwise", async () => {
  const { m, group } = await crew();
  const options = [{ optionId: "o1", text: "tapas" }, { optionId: "o2", text: "ramen" }, { optionId: "o3", text: "pizza" }];
  const single = await m.send({ groupId: group.groupId, senderId: "ana", attachments: [{ kind: "poll", question: "where?", options }] });
  const multi = await m.send({ groupId: group.groupId, senderId: "ana", attachments: [{ kind: "poll", question: "when?", options, multi: true }] });

  await m.votePoll(single.messageId, "bo", ["o1"]);
  const moved = await m.votePoll(single.messageId, "bo", ["o2"]);
  const p1 = moved.attachments[0];
  assert.ok(p1.kind === "poll" && p1.votes!.o1.length === 0 && p1.votes!.o2.includes("bo"), "a single-choice vote moves");

  const both = await m.votePoll(multi.messageId, "bo", ["o1", "o3"]);
  const p2 = both.attachments[0];
  assert.ok(p2.kind === "poll" && p2.votes!.o1.includes("bo") && p2.votes!.o3.includes("bo"), "a multi poll keeps both");

  await assert.rejects(() => m.votePoll(single.messageId, "bo", ["nope"]), /unknown poll option/);
  await assert.rejects(() => m.votePoll(single.messageId, "stranger", ["o1"]), /not a member/);
});

test("a FunTog plan can be shared straight into the chat", async () => {
  const { m, group } = await crew();
  const plan: PlanCandidate = {
    id: "p_1", arc: "dinner then a rooftop",
    stops: [{ time: "19:30", venue: { venueId: "v1", name: "Tapas Bar", area: "shoreditch" } }],
  };

  const msg = await m.send({ groupId: group.groupId, senderId: "ana", text: "tonight?", attachments: [{ kind: "plan", plan, sessionId: "sess_1" }] });
  const shared = msg.attachments[0];
  assert.ok(shared.kind === "plan" && shared.plan.id === "p_1", "the plan arrives intact");
  assert.equal(shared.kind === "plan" ? shared.sessionId : undefined, "sess_1", "the session it came from rides along");

  const reply = await m.send({ groupId: group.groupId, senderId: "bo", text: "in", replyToId: msg.messageId });
  assert.equal(reply.replyToId, msg.messageId, "replies quote the shared plan");
  await assert.rejects(() => m.send({ groupId: group.groupId, senderId: "bo", text: "?", replyToId: "m_ghost" }), /not found/);
});

test("deleting a message drops its attachments from the log", async () => {
  const { m, group } = await crew();
  const photo = await m.putBlob({ mime: "image/png", data: bytes(32) });
  const msg = await m.send({ groupId: group.groupId, senderId: "ana", attachments: [{ kind: "image", blob: photo }] });
  const gone = await m.deleteMessage(msg.messageId, "ana");
  assert.deepEqual(gone.attachments, [], "the tombstone carries no content");
  assert.ok(await m.getBlob(photo.blobId), "the blob itself is content-addressed and may still be referenced elsewhere");
});
