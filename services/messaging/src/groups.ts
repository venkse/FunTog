import type { CreateGroupInput, Group, GroupMember, GroupRole } from "@funtog/contracts";

export class NotFoundError extends Error {
  constructor(what: string) { super(`${what} not found`); this.name = "NotFoundError"; }
}
export class ForbiddenError extends Error {
  constructor(msg: string) { super(msg); this.name = "ForbiddenError"; }
}

const RANK: Record<GroupRole, number> = { owner: 3, admin: 2, member: 1 };

/**
 * Groups and membership. Everything here partitions by groupId; the member→groups index is the only
 * cross-partition read, and it is the one a client needs to open the app (its chat list).
 */
export class GroupStore {
  private readonly groups = new Map<string, Group>();
  private readonly byMember = new Map<string, Set<string>>();

  constructor(private readonly now: () => number, private readonly newId: () => string) {}

  create(input: CreateGroupInput): Group {
    const at = new Date(this.now()).toISOString();
    const owner: GroupMember = {
      memberId: input.createdBy.memberId,
      displayName: input.createdBy.displayName,
      avatarEmoji: (input.createdBy as GroupMember).avatarEmoji,
      role: "owner",
      joinedAt: at,
    };
    const group: Group = {
      groupId: `g_${this.newId()}`,
      name: input.name.trim() || "New group",
      createdBy: owner.memberId,
      createdAt: at,
      members: [owner],
      avatarEmoji: input.avatarEmoji,
      topic: input.topic,
      crewId: input.crewId,
    };
    for (const m of input.members ?? []) {
      if (m.memberId === owner.memberId) continue;
      group.members.push({ ...m, role: "member", joinedAt: at });
    }
    this.groups.set(group.groupId, group);
    for (const m of group.members) this.index(m.memberId, group.groupId);
    return group;
  }

  get(groupId: string): Group | undefined { return this.groups.get(groupId); }

  require(groupId: string): Group {
    const g = this.groups.get(groupId);
    if (!g) throw new NotFoundError(`group ${groupId}`);
    return g;
  }

  groupsOf(memberId: string): Group[] {
    return [...(this.byMember.get(memberId) ?? [])]
      .map((id) => this.groups.get(id))
      .filter((g): g is Group => Boolean(g));
  }

  memberOf(group: Group, memberId: string): GroupMember | undefined {
    return group.members.find((m) => m.memberId === memberId);
  }

  /** Membership is the authorization boundary: non-members cannot read or write a group, full stop. */
  requireMember(groupId: string, memberId: string): { group: Group; member: GroupMember } {
    const group = this.require(groupId);
    const member = this.memberOf(group, memberId);
    if (!member) throw new ForbiddenError(`${memberId} is not a member of ${groupId}`);
    return { group, member };
  }

  requireRole(groupId: string, memberId: string, min: GroupRole): { group: Group; member: GroupMember } {
    const { group, member } = this.requireMember(groupId, memberId);
    if (RANK[member.role] < RANK[min]) throw new ForbiddenError(`${memberId} must be ${min} or above`);
    return { group, member };
  }

  addMembers(groupId: string, actorId: string, incoming: { memberId: string; displayName: string; avatarEmoji?: string }[]): { group: Group; added: GroupMember[] } {
    const { group } = this.requireRole(groupId, actorId, "admin");
    const at = new Date(this.now()).toISOString();
    const added: GroupMember[] = [];
    for (const m of incoming) {
      if (this.memberOf(group, m.memberId)) continue;             // idempotent: re-adding is a no-op
      const member: GroupMember = { ...m, role: "member", joinedAt: at };
      group.members.push(member);
      this.index(m.memberId, groupId);
      added.push(member);
    }
    return { group, added };
  }

  /** Admins remove others; anyone may remove themselves (leaving). The owner can never be removed. */
  removeMember(groupId: string, actorId: string, memberId: string): { group: Group; removed?: GroupMember } {
    const group = actorId === memberId
      ? this.requireMember(groupId, actorId).group
      : this.requireRole(groupId, actorId, "admin").group;
    const target = this.memberOf(group, memberId);
    if (!target) return { group };
    if (target.role === "owner") throw new ForbiddenError("the owner cannot be removed");
    group.members = group.members.filter((m) => m.memberId !== memberId);
    this.byMember.get(memberId)?.delete(groupId);
    return { group, removed: target };
  }

  update(groupId: string, actorId: string, patch: { name?: string; topic?: string; avatarEmoji?: string }): Group {
    const { group } = this.requireRole(groupId, actorId, "admin");
    if (patch.name !== undefined) group.name = patch.name.trim() || group.name;
    if (patch.topic !== undefined) group.topic = patch.topic;
    if (patch.avatarEmoji !== undefined) group.avatarEmoji = patch.avatarEmoji;
    return group;
  }

  join(groupId: string, member: { memberId: string; displayName: string; avatarEmoji?: string }): { group: Group; joined: boolean } {
    const group = this.require(groupId);
    if (this.memberOf(group, member.memberId)) return { group, joined: false };   // idempotent join
    group.members.push({ ...member, role: "member", joinedAt: new Date(this.now()).toISOString() });
    this.index(member.memberId, groupId);
    return { group, joined: true };
  }

  private index(memberId: string, groupId: string): void {
    const set = this.byMember.get(memberId) ?? new Set<string>();
    set.add(groupId);
    this.byMember.set(memberId, set);
  }
}
