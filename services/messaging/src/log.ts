import type { DeliveryState, Message, ReadCursor } from "@funtog/contracts";

interface GroupLog {
  messages: Message[];                       // append-only, index i ⇒ seq i+1
  byClientMsgId: Map<string, Message>;       // retry-safe send
  read: Map<string, number>;                 // memberId → lastReadSeq
  delivered: Map<string, number>;            // memberId → highest seq handed to a live subscriber
  typing: Map<string, number>;               // memberId → typing-until epoch ms
}

/**
 * THE sacred decision, in code: one per-group append-only sequence. `seq` is assigned here and
 * nowhere else, it starts at 1, and it never has holes — so ordering, paging, unread counts and
 * delivery ticks are all just integer comparisons against one cursor. Wall-clock time is display
 * only: clocks skew, sequences don't.
 */
export class MessageLog {
  private readonly logs = new Map<string, GroupLog>();
  private readonly byMessageId = new Map<string, { groupId: string; seq: number }>();

  private log(groupId: string): GroupLog {
    let l = this.logs.get(groupId);
    if (!l) {
      l = { messages: [], byClientMsgId: new Map(), read: new Map(), delivered: new Map(), typing: new Map() };
      this.logs.set(groupId, l);
    }
    return l;
  }

  /** Returns the existing message when clientMsgId was already used — a retry is never a duplicate. */
  dedupe(groupId: string, clientMsgId?: string): Message | undefined {
    return clientMsgId ? this.log(groupId).byClientMsgId.get(clientMsgId) : undefined;
  }

  append(msg: Omit<Message, "seq">): Message {
    const l = this.log(msg.groupId);
    const stored: Message = { ...msg, seq: l.messages.length + 1 };
    l.messages.push(stored);
    this.byMessageId.set(stored.messageId, { groupId: stored.groupId, seq: stored.seq });
    if (stored.clientMsgId) l.byClientMsgId.set(stored.clientMsgId, stored);
    return stored;
  }

  head(groupId: string): number { return this.log(groupId).messages.length; }

  find(messageId: string): Message | undefined {
    const at = this.byMessageId.get(messageId);
    if (!at) return undefined;
    return this.logs.get(at.groupId)?.messages[at.seq - 1];
  }

  /** In-place mutation of an existing entry (edit, delete, reaction, poll vote). Position is kept. */
  replace(messageId: string, mutate: (m: Message) => Message): Message | undefined {
    const at = this.byMessageId.get(messageId);
    if (!at) return undefined;
    const l = this.log(at.groupId);
    const next = mutate(l.messages[at.seq - 1]);
    l.messages[at.seq - 1] = next;
    if (next.clientMsgId) l.byClientMsgId.set(next.clientMsgId, next);
    return next;
  }

  /** Ascending by seq. `beforeSeq` pages backwards (scrollback); `afterSeq` catches up a reconnect. */
  history(groupId: string, query: { beforeSeq?: number; afterSeq?: number; limit?: number } = {}, maxLimit = 200): Message[] {
    const all = this.log(groupId).messages;
    const limit = Math.min(Math.max(1, query.limit ?? 50), maxLimit);
    if (query.afterSeq !== undefined) return all.slice(query.afterSeq).slice(0, limit);
    const end = query.beforeSeq !== undefined ? Math.max(0, query.beforeSeq - 1) : all.length;
    return all.slice(Math.max(0, end - limit), end);
  }

  last(groupId: string): Message | undefined {
    const all = this.log(groupId).messages;
    return all[all.length - 1];
  }

  /** Monotonic: a cursor never moves backwards, so an out-of-order ack can't resurrect unread. */
  markRead(groupId: string, memberId: string, lastReadSeq: number, at: string): ReadCursor {
    const l = this.log(groupId);
    const clamped = Math.min(Math.max(0, Math.floor(lastReadSeq)), l.messages.length);
    const next = Math.max(l.read.get(memberId) ?? 0, clamped);
    l.read.set(memberId, next);
    if ((l.delivered.get(memberId) ?? 0) < next) l.delivered.set(memberId, next);   // read implies delivered
    return { groupId, memberId, lastReadSeq: next, at };
  }

  readSeq(groupId: string, memberId: string): number { return this.log(groupId).read.get(memberId) ?? 0; }

  cursors(groupId: string, at: string): ReadCursor[] {
    return [...this.log(groupId).read.entries()].map(([memberId, lastReadSeq]) => ({ groupId, memberId, lastReadSeq, at }));
  }

  /** Per-member delivered highwater marks — what the sender's second tick is computed from. */
  deliveredCursors(groupId: string): { memberId: string; deliveredSeq: number }[] {
    return [...this.log(groupId).delivered.entries()].map(([memberId, deliveredSeq]) => ({ memberId, deliveredSeq }));
  }

  markDelivered(groupId: string, memberId: string, seq: number): void {
    const l = this.log(groupId);
    if ((l.delivered.get(memberId) ?? 0) < seq) l.delivered.set(memberId, seq);
  }

  unread(groupId: string, memberId: string): number {
    const l = this.log(groupId);
    const from = l.read.get(memberId) ?? 0;
    let n = 0;
    for (let i = from; i < l.messages.length; i++) {
      const m = l.messages[i];
      if (m.senderId !== memberId && !m.deletedAt && !m.system) n++;
    }
    return n;
  }

  /**
   * The WhatsApp tick rule: a message is only as delivered as its least-caught-up recipient.
   * One tick = in the log; two grey = every other member's device has it; two blue = all have read it.
   */
  stateOf(groupId: string, msg: Message, memberIds: string[]): DeliveryState {
    const others = memberIds.filter((id) => id !== msg.senderId);
    if (others.length === 0) return "sent";
    const l = this.log(groupId);
    if (others.every((id) => (l.read.get(id) ?? 0) >= msg.seq)) return "read";
    if (others.every((id) => (l.delivered.get(id) ?? 0) >= msg.seq)) return "delivered";
    return "sent";
  }

  lastFrom(groupId: string, memberId: string): Message | undefined {
    const all = this.log(groupId).messages;
    for (let i = all.length - 1; i >= 0; i--) if (all[i].senderId === memberId) return all[i];
    return undefined;
  }

  setTyping(groupId: string, memberId: string, until: number): void { this.log(groupId).typing.set(memberId, until); }

  typingNow(groupId: string, now: number): string[] {
    return [...this.log(groupId).typing.entries()].filter(([, until]) => until > now).map(([id]) => id);
  }
}
