import assert from "node:assert/strict";
import type { ChatEvent, MessagingService } from "@funtog/contracts";

/**
 * The messaging contract, as an executable test. It pins the invariants every implementation must
 * hold: per-group seq ordering, idempotent sends, rich content by reference, unread from the cursor,
 * and a live tail that carries what was sent.
 */
export async function runMessagingContract(impl: MessagingService): Promise<void> {
  const ana = { memberId: "ana", displayName: "Ana" };
  const bo = { memberId: "bo", displayName: "Bo" };

  const group = await impl.createGroup({ name: "Friday crew", createdBy: ana, members: [bo] });
  assert.ok(group.groupId, "group has an id");
  assert.equal(group.members.length, 2, "creator and invitees are members");
  assert.equal(group.members.find((m) => m.memberId === "ana")?.role, "owner", "creator owns the group");

  // --- the live tail sees what is sent ---
  const seen: ChatEvent[] = [];
  const stop = impl.subscribe(bo.memberId, (e) => seen.push(e));

  const first = await impl.send({ groupId: group.groupId, senderId: ana.memberId, text: "we still on for friday?" });
  assert.equal(first.groupId, group.groupId);
  assert.ok(first.seq >= 1, "messages carry a per-group sequence");
  assert.ok(seen.some((e) => e.type === "message" && e.message.messageId === first.messageId), "subscriber received the message");

  // --- sends are idempotent by clientMsgId: a retry is not a second message ---
  const once = await impl.send({ groupId: group.groupId, senderId: bo.memberId, text: "yes", clientMsgId: "retry-1" });
  const again = await impl.send({ groupId: group.groupId, senderId: bo.memberId, text: "yes", clientMsgId: "retry-1" });
  assert.equal(again.messageId, once.messageId, "the same clientMsgId returns the same message");

  // --- rich content travels by reference, never as bytes in the log ---
  const data = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]);
  const blob = await impl.putBlob({ mime: "image/png", data, fileName: "spot.png" });
  assert.ok(blob.blobId, "blob has an id");
  assert.equal(blob.bytes, data.byteLength, "blob records its size");
  const withImage = await impl.send({
    groupId: group.groupId, senderId: ana.memberId,
    text: "the place", attachments: [{ kind: "image", blob, caption: "the place" }],
  });
  assert.equal(withImage.attachments[0].kind, "image", "attachment kind survives");
  const fetched = await impl.getBlob(blob.blobId);
  assert.ok(fetched, "blob is retrievable by id");
  assert.deepEqual([...fetched.data], [...data], "blob bytes round-trip unchanged");

  // --- history is ascending by seq, and paging is a window on that sequence ---
  const history = await impl.history(group.groupId, { limit: 50 });
  const seqs = history.map((m) => m.seq);
  assert.deepEqual([...seqs].sort((a, b) => a - b), seqs, "history is ordered by seq");
  assert.ok(history.some((m) => m.messageId === withImage.messageId), "history contains what was sent");
  const page = await impl.history(group.groupId, { beforeSeq: withImage.seq, limit: 1 });
  assert.ok(page.every((m) => m.seq < withImage.seq), "beforeSeq pages strictly backwards");

  // --- unread is derived from one cursor ---
  const before = (await impl.listGroups(bo.memberId)).find((s) => s.group.groupId === group.groupId);
  assert.ok(before, "the group appears in the member's chat list");
  assert.ok(before.unread > 0, "unread counts messages past the cursor");
  const cursor = await impl.markRead(group.groupId, bo.memberId, withImage.seq);
  assert.equal(cursor.lastReadSeq, withImage.seq, "the cursor moves to the read seq");
  const after = (await impl.listGroups(bo.memberId)).find((s) => s.group.groupId === group.groupId);
  assert.equal(after?.unread, 0, "reading to the head clears unread");

  // --- reactions and tombstones keep the message in place ---
  const reacted = await impl.react(first.messageId, bo.memberId, "🔥");
  assert.deepEqual(reacted.reactions["🔥"], [bo.memberId], "a reaction records who reacted");
  const unreacted = await impl.react(first.messageId, bo.memberId, "🔥");
  assert.ok(!unreacted.reactions["🔥"], "reacting twice toggles it off");

  const edited = await impl.editMessage(once.messageId, bo.memberId, "yes! 8pm");
  assert.equal(edited.text, "yes! 8pm", "an edit replaces the text");
  assert.ok(edited.editedAt, "an edit is stamped");

  const deleted = await impl.deleteMessage(once.messageId, bo.memberId);
  assert.ok(deleted.deletedAt, "a delete is a tombstone");
  assert.equal(deleted.text, undefined, "a deleted message has no body");
  assert.equal(deleted.seq, once.seq, "the tombstone keeps its place in the sequence");

  // --- polls: shared rich content that the whole group mutates ---
  const poll = await impl.send({
    groupId: group.groupId, senderId: ana.memberId,
    attachments: [{ kind: "poll", question: "where?", options: [{ optionId: "o1", text: "tapas" }, { optionId: "o2", text: "ramen" }] }],
  });
  const voted = await impl.votePoll(poll.messageId, bo.memberId, ["o2"]);
  const votedPoll = voted.attachments.find((a) => a.kind === "poll");
  assert.ok(votedPoll?.kind === "poll" && votedPoll.votes?.o2?.includes(bo.memberId), "a vote is recorded on the option");

  // --- groups grow and shrink ---
  const grown = await impl.addMembers(group.groupId, ana.memberId, [{ memberId: "cy", displayName: "Cy" }]);
  assert.ok(grown.members.some((m) => m.memberId === "cy"), "members can be added");
  const idempotent = await impl.addMembers(group.groupId, ana.memberId, [{ memberId: "cy", displayName: "Cy" }]);
  assert.equal(idempotent.members.filter((m) => m.memberId === "cy").length, 1, "adding twice does not duplicate");
  const shrunk = await impl.removeMember(group.groupId, ana.memberId, "cy");
  assert.ok(!shrunk.members.some((m) => m.memberId === "cy"), "members can be removed");

  // --- join by link ---
  const invite = await impl.createInvite(group.groupId, ana.memberId);
  assert.ok(invite.token, "an invite link can be minted");
  const joined = await impl.joinByInvite(invite.token, { memberId: "dee", displayName: "Dee" });
  assert.ok(joined.members.some((m) => m.memberId === "dee"), "an invite link admits a new member");

  await impl.setTyping(group.groupId, ana.memberId);   // must not throw
  stop();
  const countAfterStop = seen.length;
  await impl.send({ groupId: group.groupId, senderId: ana.memberId, text: "…" });
  assert.equal(seen.length, countAfterStop, "unsubscribe stops delivery");
}
