import { test } from "node:test";
import assert from "node:assert/strict";
import type { ChatEvent } from "@funtog/contracts";
import { createMessaging } from "../src/index";

const ana = { memberId: "ana", displayName: "Ana" };
const bo = { memberId: "bo", displayName: "Bo" };
const cy = { memberId: "cy", displayName: "Cy" };

function svc(overrides = {}) {
  let t = 1_700_000_000_000;
  let n = 0;
  return createMessaging({ secret: "s", now: () => (t += 1000), idgen: () => `${++n}`, ...overrides });
}

async function crew() {
  const m = svc();
  const group = await m.createGroup({ name: "Friday", createdBy: ana, members: [bo, cy] });
  return { m, group };
}

test("seq is per-group, gapless, and independent of other groups", async () => {
  const { m, group } = await crew();
  const other = await m.createGroup({ name: "Other", createdBy: ana });
  const a = await m.send({ groupId: group.groupId, senderId: "ana", text: "one" });
  const b = await m.send({ groupId: group.groupId, senderId: "bo", text: "two" });
  const c = await m.send({ groupId: other.groupId, senderId: "ana", text: "elsewhere" });

  assert.equal(b.seq, a.seq + 1, "a group's sequence has no gaps");
  assert.ok(c.seq < b.seq, "another group's sequence is its own");
  const history = await m.history(group.groupId, { limit: 100 });
  assert.deepEqual(history.map((x) => x.seq), history.map((_, i) => i + 1), "seq starts at 1 and is dense");
});

test("system notices are part of the sequence but never count as unread", async () => {
  const { m, group } = await crew();
  const history = await m.history(group.groupId);
  assert.equal(history[0].system, true, "group creation is recorded in the log");
  const summary = (await m.listGroups("bo")).find((s) => s.group.groupId === group.groupId);
  assert.equal(summary?.unread, 0, "a system notice does not show up as an unread message");
});

test("non-members cannot read or write a group", async () => {
  const { m, group } = await crew();
  await assert.rejects(() => m.send({ groupId: group.groupId, senderId: "stranger", text: "hi" }), /not a member/);
  await assert.rejects(() => m.markRead(group.groupId, "stranger", 1), /not a member/);
});

test("only admins can add, rename, or remove others; anyone can leave; the owner stays", async () => {
  const { m, group } = await crew();
  await assert.rejects(() => m.addMembers(group.groupId, "bo", [{ memberId: "dee", displayName: "Dee" }]), /must be admin/);
  await assert.rejects(() => m.updateGroup(group.groupId, "bo", { name: "hijacked" }), /must be admin/);
  await assert.rejects(() => m.removeMember(group.groupId, "bo", "cy"), /must be admin/);
  await assert.rejects(() => m.removeMember(group.groupId, "ana", "ana"), /owner cannot be removed/);

  const left = await m.removeMember(group.groupId, "cy", "cy");
  assert.ok(!left.members.some((x) => x.memberId === "cy"), "a member can leave on their own");
  assert.equal((await m.listGroups("cy")).length, 0, "a group you left is off your chat list");
});

test("ticks: sent → delivered when a device is live → read when the cursor passes", async () => {
  const { m, group } = await crew();
  const msg = await m.send({ groupId: group.groupId, senderId: "ana", text: "hey" });
  assert.equal(m.stateOfMessage(msg.messageId), "sent", "nobody live yet: one tick");

  const stopBo = m.subscribe("bo", () => {});
  const stopCy = m.subscribe("cy", () => {});
  const msg2 = await m.send({ groupId: group.groupId, senderId: "ana", text: "you there?" });
  assert.equal(m.stateOfMessage(msg2.messageId), "delivered", "every recipient's device has it: two ticks");

  await m.markRead(group.groupId, "bo", msg2.seq);
  assert.equal(m.stateOfMessage(msg2.messageId), "delivered", "one reader is not all readers");
  await m.markRead(group.groupId, "cy", msg2.seq);
  assert.equal(m.stateOfMessage(msg2.messageId), "read", "the weakest recipient decides the tick");

  stopBo(); stopCy();
});

test("read cursors are monotonic and clamp to the head", async () => {
  const { m, group } = await crew();
  await m.send({ groupId: group.groupId, senderId: "ana", text: "one" });
  const head = await m.send({ groupId: group.groupId, senderId: "ana", text: "two" });

  const far = await m.markRead(group.groupId, "bo", 9999);
  assert.equal(far.lastReadSeq, head.seq, "a cursor cannot run past the head");
  const back = await m.markRead(group.groupId, "bo", 1);
  assert.equal(back.lastReadSeq, head.seq, "a late ack cannot resurrect unread");
});

test("sending clears your own unread", async () => {
  const { m, group } = await crew();
  await m.send({ groupId: group.groupId, senderId: "ana", text: "one" });
  assert.ok((await m.listGroups("bo"))[0].unread > 0, "bo has something to read");
  await m.send({ groupId: group.groupId, senderId: "bo", text: "reply" });
  assert.equal((await m.listGroups("bo"))[0].unread, 0, "replying means you read the thread");
});

test("history pages backwards and catches up after a reconnect", async () => {
  const { m, group } = await crew();
  for (let i = 0; i < 10; i++) await m.send({ groupId: group.groupId, senderId: "ana", text: `m${i}` });

  const tail = await m.history(group.groupId, { limit: 3 });
  assert.equal(tail.length, 3);
  assert.equal(tail[2].text, "m9", "the default window is the newest messages");

  const older = await m.history(group.groupId, { beforeSeq: tail[0].seq, limit: 3 });
  assert.ok(older.every((x) => x.seq < tail[0].seq), "scrollback is strictly older");

  const missed = await m.history(group.groupId, { afterSeq: 8, limit: 100 });
  assert.ok(missed.every((x) => x.seq > 8), "catch-up returns only what came after the cursor");
});

test("the chat list is ordered by most recent activity", async () => {
  const m = svc();
  const quiet = await m.createGroup({ name: "Quiet", createdBy: ana, members: [bo] });
  const loud = await m.createGroup({ name: "Loud", createdBy: ana, members: [bo] });
  await m.send({ groupId: quiet.groupId, senderId: "ana", text: "…" });
  await m.send({ groupId: loud.groupId, senderId: "ana", text: "!!" });

  const list = await m.listGroups("bo");
  assert.equal(list[0].group.name, "Loud", "the newest conversation floats to the top");
  assert.equal(list[0].lastMessage?.text, "!!", "the chat list carries the last message preview");
});

test("a retried send is idempotent even under concurrency", async () => {
  const { m, group } = await crew();
  const sends = await Promise.all(Array.from({ length: 5 }, () =>
    m.send({ groupId: group.groupId, senderId: "ana", text: "double-tap", clientMsgId: "same" })));
  const ids = new Set(sends.map((x) => x.messageId));
  assert.equal(ids.size, 1, "five retries are one message");
});

test("edits and deletes are authorised, and a delete keeps its slot", async () => {
  const { m, group } = await crew();
  const msg = await m.send({ groupId: group.groupId, senderId: "bo", text: "oops" });
  await assert.rejects(() => m.editMessage(msg.messageId, "cy", "not yours"), /only the sender/);
  await assert.rejects(() => m.deleteMessage(msg.messageId, "cy"), /only the sender or an admin/);

  const byAdmin = await m.deleteMessage(msg.messageId, "ana");
  assert.ok(byAdmin.deletedAt, "an admin can delete for everyone");
  assert.equal(byAdmin.seq, msg.seq, "the tombstone holds the sequence slot");
  await assert.rejects(() => m.editMessage(msg.messageId, "bo", "undo"), /deleted message cannot be edited/);
});

test("empty messages are refused, oversized text is refused", async () => {
  const { m, group } = await crew();
  await assert.rejects(() => m.send({ groupId: group.groupId, senderId: "ana", text: "   " }), /needs text or an attachment/);
  await assert.rejects(() => m.send({ groupId: group.groupId, senderId: "ana", text: "x".repeat(5000) }), /too long/);
});

test("the live tail reaches every member and stops on unsubscribe", async () => {
  const { m, group } = await crew();
  const boSaw: ChatEvent[] = [], cySaw: ChatEvent[] = [];
  const stopBo = m.subscribe("bo", (e) => boSaw.push(e));
  m.subscribe("cy", (e) => cySaw.push(e));

  await m.send({ groupId: group.groupId, senderId: "ana", text: "hi all" });
  assert.equal(boSaw.filter((e) => e.type === "message").length, 1);
  assert.equal(cySaw.filter((e) => e.type === "message").length, 1);

  stopBo();
  await m.send({ groupId: group.groupId, senderId: "ana", text: "still here?" });
  assert.equal(boSaw.filter((e) => e.type === "message").length, 1, "an unsubscribed device gets nothing");
  assert.equal(cySaw.filter((e) => e.type === "message").length, 2, "the others keep receiving");
});

test("a subscriber that throws cannot block the fan-out", async () => {
  const { m, group } = await crew();
  const good: ChatEvent[] = [];
  m.subscribe("bo", () => { throw new Error("bad client"); });
  m.subscribe("cy", (e) => good.push(e));
  await m.send({ groupId: group.groupId, senderId: "ana", text: "hi" });
  assert.equal(good.filter((e) => e.type === "message").length, 1, "the healthy subscriber still got it");
});

test("typing notifies everyone but the typist, and sending ends it", async () => {
  const { m, group } = await crew();
  const seen: ChatEvent[] = [];
  m.subscribe("ana", (e) => seen.push(e));
  m.subscribe("bo", (e) => seen.push(e));

  await m.setTyping(group.groupId, "ana");
  assert.equal(seen.filter((e) => e.type === "typing").length, 1, "only the other member is told");
  assert.deepEqual(m.typingIn(group.groupId), ["ana"]);

  await m.send({ groupId: group.groupId, senderId: "ana", text: "done" });
  assert.deepEqual(m.typingIn(group.groupId), [], "the message replaces the typing indicator");
});

test("invite links admit members once, and expire", async () => {
  let t = 1_700_000_000_000;
  const m = createMessaging({ secret: "s", now: () => t, inviteTtlMs: 60_000 });
  const group = await m.createGroup({ name: "Friday", createdBy: ana });
  const { token } = await m.createInvite(group.groupId, "ana");

  const joined = await m.joinByInvite(token, bo);
  assert.equal(joined.members.length, 2);
  const twice = await m.joinByInvite(token, bo);
  assert.equal(twice.members.length, 2, "joining twice is idempotent");

  await assert.rejects(() => m.joinByInvite(`${token}tampered`, cy), /invalid or expired/);
  t += 120_000;
  await assert.rejects(() => m.joinByInvite(token, cy), /invalid or expired/);
});
