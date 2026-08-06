import { randomUUID } from "node:crypto";
import type {
  Attachment, ChatEvent, CreateGroupInput, Group, GroupSummary, HistoryQuery,
  Message, MessagingService, PutBlobInput, ReadCursor, SendMessageInput,
} from "@funtog/contracts";
import { BlobStore, type BlobStoreOptions } from "./blobs";
import { EventBus } from "./bus";
import { ForbiddenError, GroupStore, NotFoundError } from "./groups";
import { MessageLog } from "./log";
import { mintInvite, verifyInvite } from "./invites";

export class ValidationError extends Error {
  constructor(msg: string) { super(msg); this.name = "ValidationError"; }
}

export interface MessagingDeps extends BlobStoreOptions {
  now?: () => number;
  idgen?: () => string;
  /** HMAC secret for invite links. */
  secret?: string;
  inviteTtlMs?: number;
  typingTtlMs?: number;
  maxTextLength?: number;
  maxAttachments?: number;
  maxHistoryLimit?: number;
}

const SYSTEM = "system";

/**
 * Messaging. THE defining decision: **the group log is the truth, and one monotonic `seq` is the
 * only cursor.** Ordering, scrollback, unread counts and delivery ticks are all integer comparisons
 * against it — no clock, no per-device bookkeeping, no message-level receipt rows. Bytes stay out of
 * the log entirely: rich content is a content-addressed blob, referenced by id. Live push is an
 * optimisation over that truth, so losing the socket costs latency, never a message.
 *
 * Partition key: **groupId**. Compute here is stateless given the log; the in-memory stores are the
 * pilot's stand-in for a partitioned log + object store (see AGENTS.md degradation + scaling notes).
 */
export function createMessaging(deps: MessagingDeps = {}): Messaging {
  const now = deps.now ?? Date.now;
  const newId = deps.idgen ?? (() => randomUUID().slice(0, 8));
  const secret = deps.secret ?? "funtog-dev-secret";
  const inviteTtlMs = deps.inviteTtlMs ?? 7 * 24 * 60 * 60 * 1000;
  const typingTtlMs = deps.typingTtlMs ?? 4000;
  const maxText = deps.maxTextLength ?? 4096;
  const maxAttachments = deps.maxAttachments ?? 10;
  const maxHistoryLimit = deps.maxHistoryLimit ?? 200;

  const groups = new GroupStore(now, newId);
  const log = new MessageLog();
  const blobs = new BlobStore(deps);
  const bus = new EventBus();

  const iso = (): string => new Date(now()).toISOString();

  function memberIds(group: Group): string[] { return group.members.map((m) => m.memberId); }

  /** Fan out to every member's live tail; whoever was reached now has the message on their device. */
  function publish(group: Group, event: ChatEvent): void {
    const reached = bus.emitMany(memberIds(group), event);
    if (event.type === "message") {
      for (const id of reached) if (id !== event.message.senderId) log.markDelivered(group.groupId, id, event.message.seq);
    }
  }

  function validateAttachments(input: Attachment[] | undefined): Attachment[] {
    const list = input ?? [];
    if (list.length > maxAttachments) throw new ValidationError(`at most ${maxAttachments} attachments per message`);
    return list.map((a) => {
      switch (a.kind) {
        case "image": case "video": case "audio": case "file": {
          if (!a.blob?.blobId) throw new ValidationError(`${a.kind} attachment needs a blob`);
          if (!blobs.get(a.blob.blobId)) throw new ValidationError(`unknown blob ${a.blob.blobId} — upload it first`);
          return a;
        }
        case "link": {
          if (!/^https?:\/\//i.test(a.url ?? "")) throw new ValidationError("link attachment needs an http(s) url");
          return a;
        }
        case "location": {
          if (!Number.isFinite(a.lat) || Math.abs(a.lat) > 90) throw new ValidationError("location lat out of range");
          if (!Number.isFinite(a.lon) || Math.abs(a.lon) > 180) throw new ValidationError("location lon out of range");
          return a;
        }
        case "poll": {
          const options = (a.options ?? []).filter((o) => o.text?.trim());
          if (options.length < 2) throw new ValidationError("a poll needs at least 2 options");
          if (options.length > 12) throw new ValidationError("a poll takes at most 12 options");
          if (!a.question?.trim()) throw new ValidationError("a poll needs a question");
          return {
            ...a,
            options: options.map((o, i) => ({ optionId: o.optionId || `o${i + 1}`, text: o.text.trim() })),
            votes: a.votes ?? {},
          };
        }
        case "plan": {
          if (!a.plan?.id) throw new ValidationError("plan attachment needs a plan");
          return a;
        }
        default: {
          throw new ValidationError(`unknown attachment kind: ${(a as { kind: string }).kind}`);
        }
      }
    });
  }

  function appendMessage(group: Group, fields: Omit<Message, "seq" | "messageId" | "sentAt" | "reactions" | "groupId"> & Partial<Pick<Message, "messageId">>): Message {
    const msg = log.append({
      messageId: fields.messageId ?? `m_${newId()}`,
      groupId: group.groupId,
      sentAt: iso(),
      reactions: {},
      ...fields,
    });
    publish(group, { type: "message", message: msg });
    return msg;
  }

  /** "Ana added Bo", "group renamed" — a real entry in the sequence, so history explains itself. */
  function systemNotice(group: Group, text: string): void {
    appendMessage(group, { senderId: SYSTEM, text, attachments: [], system: true });
  }

  function updated(group: Group, message: Message): Message {
    publish(group, { type: "message_updated", message });
    return message;
  }

  function requireMessage(messageId: string): { msg: Message; group: Group } {
    const msg = log.find(messageId);
    if (!msg) throw new NotFoundError(`message ${messageId}`);
    return { msg, group: groups.require(msg.groupId) };
  }

  const service: Messaging = {
    async createGroup(input: CreateGroupInput): Promise<Group> {
      if (!input.createdBy?.memberId) throw new ValidationError("createGroup needs a creator");
      const group = groups.create(input);
      systemNotice(group, `${group.members[0].displayName} created “${group.name}”`);
      publish(group, { type: "group_updated", group });
      return group;
    },

    async getGroup(groupId) { return groups.get(groupId) ?? null; },

    async listGroups(memberId): Promise<GroupSummary[]> {
      const summaries = groups.groupsOf(memberId).map((group) => {
        const lastMessage = log.last(group.groupId);
        const mine = log.lastFrom(group.groupId, memberId);
        return {
          group,
          lastMessage,
          unread: log.unread(group.groupId, memberId),
          myLastMessageState: mine ? log.stateOf(group.groupId, mine, memberIds(group)) : undefined,
        } satisfies GroupSummary;
      });
      // Most recent conversation first — the chat-list order everyone expects.
      return summaries.sort((a, b) => activityOf(b) - activityOf(a));
    },

    async addMembers(groupId, actorId, members) {
      const { group, added } = groups.addMembers(groupId, actorId, members);
      if (added.length) {
        const actor = groups.memberOf(group, actorId)?.displayName ?? "Someone";
        systemNotice(group, `${actor} added ${added.map((m) => m.displayName).join(", ")}`);
        publish(group, { type: "group_updated", group });
      }
      return group;
    },

    async removeMember(groupId, actorId, memberId) {
      const { group, removed } = groups.removeMember(groupId, actorId, memberId);
      if (removed) {
        systemNotice(group, actorId === memberId
          ? `${removed.displayName} left`
          : `${groups.memberOf(group, actorId)?.displayName ?? "Someone"} removed ${removed.displayName}`);
        publish(group, { type: "group_updated", group });
        bus.emit(memberId, { type: "group_updated", group });   // tell the leaver too
      }
      return group;
    },

    async updateGroup(groupId, actorId, patch) {
      const before = groups.require(groupId).name;
      const group = groups.update(groupId, actorId, patch);
      const actor = groups.memberOf(group, actorId)?.displayName ?? "Someone";
      if (patch.name && patch.name !== before) systemNotice(group, `${actor} renamed the group to “${group.name}”`);
      publish(group, { type: "group_updated", group });
      return group;
    },

    async createInvite(groupId, actorId) {
      groups.requireMember(groupId, actorId);
      const exp = now() + inviteTtlMs;
      return { token: mintInvite({ gid: groupId, exp }, secret), expiresAt: new Date(exp).toISOString() };
    },

    async joinByInvite(token, member) {
      const claims = verifyInvite(token, secret, now());
      if (!claims) throw new ForbiddenError("invalid or expired invite link");
      const { group, joined } = groups.join(claims.gid, member);
      if (joined) {
        systemNotice(group, `${member.displayName} joined via invite link`);
        publish(group, { type: "group_updated", group });
      }
      return group;
    },

    async send(input: SendMessageInput): Promise<Message> {
      const { group, member } = groups.requireMember(input.groupId, input.senderId);
      const replay = log.dedupe(input.groupId, input.clientMsgId);
      if (replay) return replay;                                     // idempotent retry

      const text = input.text?.trim();
      if (text && text.length > maxText) throw new ValidationError(`message too long (max ${maxText} characters)`);
      const attachments = validateAttachments(input.attachments);
      if (!text && attachments.length === 0) throw new ValidationError("a message needs text or an attachment");
      if (input.replyToId && !log.find(input.replyToId)) throw new NotFoundError(`message ${input.replyToId}`);

      log.setTyping(input.groupId, member.memberId, 0);              // sending ends typing
      const msg = appendMessage(group, {
        senderId: member.memberId, text, attachments,
        replyToId: input.replyToId, clientMsgId: input.clientMsgId,
      });
      log.markRead(group.groupId, member.memberId, msg.seq, msg.sentAt);   // sending means you've seen the thread
      return msg;
    },

    async history(groupId, query: HistoryQuery = {}) {
      groups.require(groupId);
      return log.history(groupId, query, maxHistoryLimit);
    },

    async editMessage(messageId, actorId, text) {
      const { msg, group } = requireMessage(messageId);
      if (msg.senderId !== actorId) throw new ForbiddenError("only the sender can edit a message");
      if (msg.deletedAt) throw new ValidationError("a deleted message cannot be edited");
      const trimmed = text.trim();
      if (!trimmed) throw new ValidationError("an edit needs text");
      if (trimmed.length > maxText) throw new ValidationError(`message too long (max ${maxText} characters)`);
      return updated(group, log.replace(messageId, (m) => ({ ...m, text: trimmed, editedAt: iso() }))!);
    },

    /** Delete for everyone: a tombstone. The seq is never reused, so nobody's cursor shifts. */
    async deleteMessage(messageId, actorId) {
      const { msg, group } = requireMessage(messageId);
      const actor = groups.memberOf(group, actorId);
      const privileged = actor?.role === "owner" || actor?.role === "admin";
      if (msg.senderId !== actorId && !privileged) throw new ForbiddenError("only the sender or an admin can delete a message");
      return updated(group, log.replace(messageId, (m) => ({
        ...m, text: undefined, attachments: [], reactions: {}, deletedAt: iso(),
      }))!);
    },

    async react(messageId, memberId, emoji) {
      const { group } = requireMessage(messageId);
      groups.requireMember(group.groupId, memberId);
      if (!emoji.trim()) throw new ValidationError("a reaction needs an emoji");
      return updated(group, log.replace(messageId, (m) => {
        const reactions: Record<string, string[]> = { ...m.reactions };
        const who = reactions[emoji] ?? [];
        reactions[emoji] = who.includes(memberId) ? who.filter((id) => id !== memberId) : [...who, memberId];
        if (reactions[emoji].length === 0) delete reactions[emoji];
        return { ...m, reactions };
      })!);
    },

    async votePoll(messageId, memberId, optionIds) {
      const { msg, group } = requireMessage(messageId);
      groups.requireMember(group.groupId, memberId);
      const poll = msg.attachments.find((a) => a.kind === "poll");
      if (!poll || poll.kind !== "poll") throw new ValidationError("that message has no poll");
      const valid = new Set(poll.options.map((o) => o.optionId));
      const chosen = [...new Set(optionIds)].filter((id) => valid.has(id));
      if (chosen.length === 0 && optionIds.length > 0) throw new ValidationError("unknown poll option");
      const picks = poll.multi ? chosen : chosen.slice(0, 1);

      return updated(group, log.replace(messageId, (m) => ({
        ...m,
        attachments: m.attachments.map((a) => {
          if (a.kind !== "poll") return a;
          const votes: Record<string, string[]> = {};
          for (const o of a.options) {
            const without = (a.votes?.[o.optionId] ?? []).filter((id) => id !== memberId);
            votes[o.optionId] = picks.includes(o.optionId) ? [...without, memberId] : without;
          }
          return { ...a, votes };
        }),
      }))!);
    },

    async markRead(groupId, memberId, lastReadSeq): Promise<ReadCursor> {
      const { group } = groups.requireMember(groupId, memberId);
      const cursor = log.markRead(groupId, memberId, lastReadSeq, iso());
      publish(group, { type: "receipt", cursor });
      return cursor;
    },

    async getCursors(groupId) { return log.cursors(groupId, iso()); },

    async setTyping(groupId, memberId, ttlMs) {
      const { group } = groups.requireMember(groupId, memberId);
      const until = now() + (ttlMs ?? typingTtlMs);
      log.setTyping(groupId, memberId, until);
      // everyone except the typist — you don't need to be told you're typing
      bus.emitMany(memberIds(group).filter((id) => id !== memberId), { type: "typing", groupId, memberId, until });
    },

    async putBlob(input: PutBlobInput) { return blobs.put(input); },
    async getBlob(blobId) { return blobs.get(blobId); },

    subscribe(memberId, handler) { return bus.subscribe(memberId, handler); },

    // ---- team-owned extras (outside the frozen contract, used by the server + UI) ----
    typingIn(groupId) { return log.typingNow(groupId, now()); },
    deliveryCursors(groupId) { return log.deliveredCursors(groupId); },
    stateOfMessage(messageId) {
      const msg = log.find(messageId);
      if (!msg) return null;
      const group = groups.get(msg.groupId);
      return group ? log.stateOf(msg.groupId, msg, memberIds(group)) : null;
    },
    stats() { return { blobs: blobs.size, connections: bus.connections }; },
  };

  function activityOf(s: GroupSummary): number {
    return s.lastMessage ? Date.parse(s.lastMessage.sentAt) : Date.parse(s.group.createdAt);
  }

  return service;
}

/** MessagingService + the extras the server and UI need (live typists, tick state, stats). */
export interface Messaging extends MessagingService {
  typingIn(groupId: string): string[];
  deliveryCursors(groupId: string): { memberId: string; deliveredSeq: number }[];
  stateOfMessage(messageId: string): "sent" | "delivered" | "read" | null;
  stats(): { blobs: number; connections: number };
}

export { seedDemoChat } from "./demo";
export { BlobStore, MimeNotAllowedError, BlobTooLargeError } from "./blobs";
export { ForbiddenError, NotFoundError } from "./groups";
export { mintInvite, verifyInvite } from "./invites";
