import type { ChatEvent } from "@funtog/contracts";

type Handler = (e: ChatEvent) => void;

/**
 * Live tail. Push is an optimisation, never the truth: a handler that throws, a device that is
 * offline, a dropped socket — none of it can lose a message, because history + the seq cursor let a
 * client resync exactly what it missed. That is why fan-out here is allowed to be best-effort.
 */
export class EventBus {
  private readonly subs = new Map<string, Set<Handler>>();

  subscribe(memberId: string, handler: Handler): () => void {
    const set = this.subs.get(memberId) ?? new Set<Handler>();
    set.add(handler);
    this.subs.set(memberId, set);
    return () => {
      const live = this.subs.get(memberId);
      if (!live) return;
      live.delete(handler);
      if (live.size === 0) this.subs.delete(memberId);
    };
  }

  /** True when the member has at least one live connection — the basis of the delivered tick. */
  isLive(memberId: string): boolean { return (this.subs.get(memberId)?.size ?? 0) > 0; }

  emit(memberId: string, event: ChatEvent): boolean {
    const set = this.subs.get(memberId);
    if (!set || set.size === 0) return false;
    for (const handler of set) {
      try { handler(event); } catch { /* one bad subscriber must not stall the fan-out */ }
    }
    return true;
  }

  /** @returns the members that had a live connection and were handed the event. */
  emitMany(memberIds: string[], event: ChatEvent): string[] {
    const reached: string[] = [];
    for (const id of memberIds) if (this.emit(id, event)) reached.push(id);
    return reached;
  }

  get connections(): number {
    let n = 0;
    for (const set of this.subs.values()) n += set.size;
    return n;
  }
}
