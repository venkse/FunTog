import { test } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { createFuntogServer } from "../src/index";

// The demo seed is off here so each test reasons about exactly what it created.
async function withServer(fn: (base: string) => Promise<void>): Promise<void> {
  const server = createFuntogServer({ chat: { seedDemo: false } });
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const { port } = server.address() as AddressInfo;
  try { await fn(`http://127.0.0.1:${port}`); }
  finally { await new Promise((resolve) => server.close(resolve)); }
}

const ana = { memberId: "ana", displayName: "Ana" };
const bo = { memberId: "bo", displayName: "Bo" };

const post = (base: string, path: string, body: unknown) =>
  fetch(`${base}${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

async function newGroup(base: string) {
  const res = await post(base, "/api/chat/groups", { name: "Friday", createdBy: ana, members: [bo] });
  assert.equal(res.status, 201);
  return res.json();
}

test("a group can be created, listed, and read back", async () => {
  await withServer(async (base) => {
    const group = await newGroup(base);
    assert.ok(group.groupId);

    const list = await (await fetch(`${base}/api/chat/groups?memberId=bo`)).json();
    assert.equal(list.groups.length, 1);
    assert.equal(list.groups[0].group.name, "Friday");

    const fetched = await (await fetch(`${base}/api/chat/groups/${group.groupId}`)).json();
    assert.equal(fetched.groupId, group.groupId);

    assert.equal((await fetch(`${base}/api/chat/groups`)).status, 400, "listing needs a memberId");
    assert.equal((await fetch(`${base}/api/chat/groups/g_nope`)).status, 404);
  });
});

test("messages send, page, and carry receipts", async () => {
  await withServer(async (base) => {
    const group = await newGroup(base);
    const sent = await (await post(base, `/api/chat/groups/${group.groupId}/messages`, { senderId: "ana", text: "hi" })).json();
    assert.equal(sent.seq, 2, "the group-created notice is seq 1");

    const history = await (await fetch(`${base}/api/chat/groups/${group.groupId}/messages?limit=10`)).json();
    assert.equal(history.messages.at(-1).text, "hi");
    assert.deepEqual(history.typing, []);

    const cursor = await (await post(base, `/api/chat/groups/${group.groupId}/read`, { memberId: "bo", lastReadSeq: sent.seq })).json();
    assert.equal(cursor.lastReadSeq, sent.seq);
    const list = await (await fetch(`${base}/api/chat/groups?memberId=bo`)).json();
    assert.equal(list.groups[0].unread, 0, "reading clears the badge");
  });
});

test("errors map to honest status codes", async () => {
  await withServer(async (base) => {
    const group = await newGroup(base);
    assert.equal((await post(base, `/api/chat/groups/${group.groupId}/messages`, { senderId: "stranger", text: "hi" })).status, 403);
    assert.equal((await post(base, `/api/chat/groups/${group.groupId}/messages`, { senderId: "ana", text: "  " })).status, 400);
    assert.equal((await post(base, `/api/chat/groups/g_ghost/messages`, { senderId: "ana", text: "hi" })).status, 404);
    assert.equal((await post(base, "/api/chat/groups", { name: "x", createdBy: {} })).status, 400);
    assert.equal((await fetch(`${base}/api/chat/nope`)).status, 404);

    const bad = await fetch(`${base}/api/chat/groups`, { method: "POST", headers: { "content-type": "application/json" }, body: "{oops" });
    assert.equal(bad.status, 400, "a malformed body is a 400, not a 500");
  });
});

test("rich content: upload, reference, download", async () => {
  await withServer(async (base) => {
    const group = await newGroup(base);
    const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3]);

    const upload = await fetch(`${base}/api/chat/blobs`, {
      method: "POST",
      headers: { "content-type": "image/png", "x-file-name": "spot.png", "x-width": "800", "x-height": "600" },
      body: png,
    });
    assert.equal(upload.status, 201);
    const blob = await upload.json();
    assert.equal(blob.bytes, png.byteLength);
    assert.equal(blob.width, 800);

    const msg = await (await post(base, `/api/chat/groups/${group.groupId}/messages`, {
      senderId: "ana", text: "the place", attachments: [{ kind: "image", blob, caption: "the place" }],
    })).json();
    assert.equal(msg.attachments[0].kind, "image");

    const download = await fetch(`${base}/api/chat/blobs/${blob.blobId}`);
    assert.equal(download.headers.get("content-type"), "image/png");
    assert.match(download.headers.get("cache-control") ?? "", /immutable/);
    assert.deepEqual([...new Uint8Array(await download.arrayBuffer())], [...png]);

    assert.equal((await fetch(`${base}/api/chat/blobs/b_ghost`)).status, 404);
    const badMime = await fetch(`${base}/api/chat/blobs`, { method: "POST", headers: { "content-type": "application/x-msdownload" }, body: new Uint8Array([1]) });
    assert.equal(badMime.status, 400, "the mime allowlist is enforced at the edge");
  });
});

test("edit, delete, react and vote over HTTP", async () => {
  await withServer(async (base) => {
    const group = await newGroup(base);
    const msg = await (await post(base, `/api/chat/groups/${group.groupId}/messages`, { senderId: "ana", text: "typo" })).json();

    const edited = await (await fetch(`${base}/api/chat/messages/${msg.messageId}`, {
      method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ actorId: "ana", text: "fixed" }),
    })).json();
    assert.equal(edited.text, "fixed");

    const reacted = await (await post(base, `/api/chat/messages/${msg.messageId}/reactions`, { memberId: "bo", emoji: "😂" })).json();
    assert.deepEqual(reacted.reactions["😂"], ["bo"]);

    const poll = await (await post(base, `/api/chat/groups/${group.groupId}/messages`, {
      senderId: "ana",
      attachments: [{ kind: "poll", question: "where?", options: [{ optionId: "o1", text: "tapas" }, { optionId: "o2", text: "ramen" }] }],
    })).json();
    const voted = await (await post(base, `/api/chat/messages/${poll.messageId}/votes`, { memberId: "bo", optionIds: ["o2"] })).json();
    assert.deepEqual(voted.attachments[0].votes.o2, ["bo"]);

    const deleted = await (await fetch(`${base}/api/chat/messages/${msg.messageId}?actorId=ana`, { method: "DELETE" })).json();
    assert.ok(deleted.deletedAt);
    assert.equal(deleted.seq, msg.seq, "the tombstone keeps its slot");
  });
});

test("members, invites and the join-by-link flow", async () => {
  await withServer(async (base) => {
    const group = await newGroup(base);
    const invite = await (await post(base, `/api/chat/groups/${group.groupId}/invite`, { actorId: "ana" })).json();
    assert.ok(invite.token && invite.expiresAt);

    const joined = await (await post(base, "/api/chat/join", { token: invite.token, member: { memberId: "cy", displayName: "Cy" } })).json();
    assert.ok(joined.members.some((m: { memberId: string }) => m.memberId === "cy"));

    const removed = await (await fetch(`${base}/api/chat/groups/${group.groupId}/members/cy?actorId=ana`, { method: "DELETE" })).json();
    assert.ok(!removed.members.some((m: { memberId: string }) => m.memberId === "cy"));

    assert.equal((await post(base, "/api/chat/join", { token: "forged.token", member: { memberId: "x", displayName: "X" } })).status, 403);
  });
});

test("the SSE stream delivers a message to a live member", async () => {
  await withServer(async (base) => {
    const group = await newGroup(base);
    const controller = new AbortController();
    const res = await fetch(`${base}/api/chat/stream?memberId=bo`, { signal: controller.signal });
    assert.equal(res.headers.get("content-type"), "text/event-stream");

    const reader = res.body!.getReader();
    const decoder = new TextDecoder();
    const readUntil = async (marker: string): Promise<string> => {
      let buffer = "";
      while (!buffer.includes(marker)) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
      }
      return buffer;
    };

    await readUntil("event: ready");
    const sending = post(base, `/api/chat/groups/${group.groupId}/messages`, { senderId: "ana", text: "live!" });
    const frame = await readUntil("event: message");
    await sending;

    assert.match(frame, /event: message/);
    assert.match(frame, /"text":"live!"/);
    controller.abort();

    assert.equal((await fetch(`${base}/api/chat/stream`)).status, 400, "a stream needs a memberId");
  });
});

test("chat health reports live connections, and /chat serves the client", async () => {
  await withServer(async (base) => {
    const health = await (await fetch(`${base}/api/chat/health`)).json();
    assert.equal(health.ok, true);
    assert.equal(typeof health.connections, "number");

    const page = await fetch(`${base}/chat`);
    assert.equal(page.status, 200);
    assert.match(page.headers.get("content-type") ?? "", /text\/html/);
    assert.match(await page.text(), /FunTog/);
  });
});
