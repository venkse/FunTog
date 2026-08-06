import type { ChatEvent, Group, Message, MessagingService, ReadCursor } from "@funtog/contracts";

/**
 * Contract-faithful fake of Messaging: one in-memory group log, no auth, no validation. Enough for
 * a dependent team to build against a real shape (seq ordering, unread, live tail) before the real
 * service lands.
 */
export function makeMockMessaging(): MessagingService {
  const groups = new Map<string, Group>();
  const logs = new Map<string, Message[]>();
  const read = new Map<string, number>();                       // `${groupId}:${memberId}`
  const blobs = new Map<string, { ref: import("@funtog/contracts").BlobRef; data: Uint8Array }>();
  const subs = new Map<string, ((e: ChatEvent) => void)[]>();
  let n = 0;
  const id = (p: string) => `${p}${++n}`;
  const at = () => new Date().toISOString();
  const log = (gid: string) => logs.get(gid) ?? (logs.set(gid, []), logs.get(gid)!);
  const fanout = (g: Group, e: ChatEvent) => {
    for (const m of g.members) for (const h of subs.get(m.memberId) ?? []) h(e);
  };
  const find = (mid: string) => [...logs.values()].flat().find((m) => m.messageId === mid);

  return {
    async createGroup(input) {
      const group: Group = {
        groupId: id("g"), name: input.name, createdBy: input.createdBy.memberId, createdAt: at(),
        avatarEmoji: input.avatarEmoji, topic: input.topic, crewId: input.crewId,
        members: [
          { ...input.createdBy, role: "owner", joinedAt: at() },
          ...(input.members ?? []).map((m) => ({ ...m, role: "member" as const, joinedAt: at() })),
        ],
      };
      groups.set(group.groupId, group);
      return group;
    },
    async getGroup(groupId) { return groups.get(groupId) ?? null; },
    async listGroups(memberId) {
      return [...groups.values()]
        .filter((g) => g.members.some((m) => m.memberId === memberId))
        .map((group) => {
          const messages = log(group.groupId);
          const cursor = read.get(`${group.groupId}:${memberId}`) ?? 0;
          return {
            group,
            lastMessage: messages[messages.length - 1],
            unread: messages.filter((m) => m.seq > cursor && m.senderId !== memberId).length,
          };
        });
    },
    async addMembers(groupId, _actorId, members) {
      const g = groups.get(groupId)!;
      for (const m of members) if (!g.members.some((x) => x.memberId === m.memberId)) g.members.push({ ...m, role: "member", joinedAt: at() });
      return g;
    },
    async removeMember(groupId, _actorId, memberId) {
      const g = groups.get(groupId)!;
      g.members = g.members.filter((m) => m.memberId !== memberId || m.role === "owner");
      return g;
    },
    async updateGroup(groupId, _actorId, patch) {
      const g = groups.get(groupId)!;
      Object.assign(g, patch);
      return g;
    },
    async createInvite(groupId) { return { token: `invite.${groupId}`, expiresAt: at() }; },
    async joinByInvite(token, member) {
      const g = groups.get(token.replace(/^invite\./, ""))!;
      if (!g.members.some((m) => m.memberId === member.memberId)) g.members.push({ ...member, role: "member", joinedAt: at() });
      return g;
    },
    async send(input) {
      const g = groups.get(input.groupId)!;
      const messages = log(input.groupId);
      const dupe = input.clientMsgId && messages.find((m) => m.clientMsgId === input.clientMsgId);
      if (dupe) return dupe;
      const message: Message = {
        messageId: id("m"), groupId: input.groupId, senderId: input.senderId, seq: messages.length + 1,
        sentAt: at(), text: input.text, attachments: input.attachments ?? [],
        replyToId: input.replyToId, clientMsgId: input.clientMsgId, reactions: {},
      };
      messages.push(message);
      fanout(g, { type: "message", message });
      return message;
    },
    async history(groupId, query = {}) {
      const messages = log(groupId);
      const limit = query.limit ?? 50;
      if (query.afterSeq !== undefined) return messages.slice(query.afterSeq, query.afterSeq + limit);
      const end = query.beforeSeq !== undefined ? query.beforeSeq - 1 : messages.length;
      return messages.slice(Math.max(0, end - limit), end);
    },
    async editMessage(messageId, _actorId, text) {
      const m = find(messageId)!;
      m.text = text; m.editedAt = at();
      return m;
    },
    async deleteMessage(messageId) {
      const m = find(messageId)!;
      m.text = undefined; m.attachments = []; m.deletedAt = at();
      return m;
    },
    async react(messageId, memberId, emoji) {
      const m = find(messageId)!;
      const who = m.reactions[emoji] ?? [];
      m.reactions[emoji] = who.includes(memberId) ? who.filter((x) => x !== memberId) : [...who, memberId];
      if (m.reactions[emoji].length === 0) delete m.reactions[emoji];
      return m;
    },
    async votePoll(messageId, memberId, optionIds) {
      const m = find(messageId)!;
      m.attachments = m.attachments.map((a) => a.kind === "poll"
        ? { ...a, votes: Object.fromEntries(a.options.map((o) => [
            o.optionId,
            optionIds.includes(o.optionId)
              ? [...(a.votes?.[o.optionId] ?? []).filter((x) => x !== memberId), memberId]
              : (a.votes?.[o.optionId] ?? []).filter((x) => x !== memberId),
          ])) }
        : a);
      return m;
    },
    async markRead(groupId, memberId, lastReadSeq): Promise<ReadCursor> {
      const key = `${groupId}:${memberId}`;
      const next = Math.max(read.get(key) ?? 0, lastReadSeq);
      read.set(key, next);
      return { groupId, memberId, lastReadSeq: next, at: at() };
    },
    async getCursors(groupId) {
      return [...read.entries()]
        .filter(([k]) => k.startsWith(`${groupId}:`))
        .map(([k, lastReadSeq]) => ({ groupId, memberId: k.split(":")[1], lastReadSeq, at: at() }));
    },
    async setTyping() { /* no-op in the fake */ },
    async putBlob(input) {
      const ref = {
        blobId: id("b"), mime: input.mime, bytes: input.data.byteLength,
        sha256: `fake-${input.data.byteLength}`, fileName: input.fileName,
        width: input.width, height: input.height, durationMs: input.durationMs, waveform: input.waveform,
      };
      blobs.set(ref.blobId, { ref, data: input.data });
      return ref;
    },
    async getBlob(blobId) { return blobs.get(blobId) ?? null; },
    subscribe(memberId, handler) {
      const list = subs.get(memberId) ?? [];
      list.push(handler);
      subs.set(memberId, list);
      return () => subs.set(memberId, (subs.get(memberId) ?? []).filter((h) => h !== handler));
    },
  };
}

export const mockMessaging: MessagingService = makeMockMessaging();
