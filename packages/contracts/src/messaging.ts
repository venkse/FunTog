// Messaging — the group chat surface (contracts 0.4.0).
//
// A crew talks here between nights: group threads, rich content, receipts. The shape below is the
// frozen boundary; the subsystem's sacred decision is that a group's history is ONE per-group
// append-only sequence and every derived client state (order, unread, ticks) is a function of the
// monotonic `seq` — never of wall-clock time and never of per-device state.
import type { PlanCandidate } from "./plans";

/** Content bytes never travel in a message. They are stored once, content-addressed, and referenced. */
export interface BlobRef {
  blobId: string;
  mime: string;
  bytes: number;              // size on the wire
  sha256: string;             // content address — identical uploads dedupe to one blob
  fileName?: string;
  width?: number;             // images/video
  height?: number;
  durationMs?: number;        // video/voice
  waveform?: number[];        // voice notes: 0..1 amplitude buckets for the bubble
  thumbnailBlobId?: string;   // cheap preview for image/video
}

export type AttachmentKind = "image" | "video" | "audio" | "file" | "link" | "location" | "poll" | "plan";

/** Rich content a member can share into a group. Discriminated by `kind` so renderers stay total. */
export type Attachment =
  | { kind: "image" | "video" | "audio" | "file"; blob: BlobRef; caption?: string }
  | { kind: "link"; url: string; title?: string; description?: string; imageUrl?: string; siteName?: string }
  | { kind: "location"; lat: number; lon: number; label?: string }
  | { kind: "poll"; question: string; options: PollOption[]; multi?: boolean; votes?: Record<string, string[]> }
  | { kind: "plan"; plan: PlanCandidate; sessionId?: string };  // the FunTog tie-in: share the night into the chat

export interface PollOption { optionId: string; text: string }

export type GroupRole = "owner" | "admin" | "member";

export interface GroupMember {
  memberId: string;
  displayName: string;
  role: GroupRole;
  joinedAt: string;
  avatarEmoji?: string;
}

export interface Group {
  groupId: string;
  name: string;
  createdBy: string;
  createdAt: string;
  members: GroupMember[];
  avatarEmoji?: string;
  topic?: string;
  crewId?: string;            // a group may be the chat surface of a FunTog crew
}

export interface Message {
  messageId: string;
  groupId: string;
  senderId: string;
  seq: number;                // per-group monotonic; ordering AND the read-cursor unit
  sentAt: string;             // ISO — display only, never ordering
  text?: string;
  attachments: Attachment[];
  replyToId?: string;
  editedAt?: string;
  deletedAt?: string;         // tombstone: body cleared, position in the sequence kept
  reactions: Record<string, string[]>;   // emoji → memberIds
  clientMsgId?: string;       // sender-supplied idempotency key (retries never duplicate)
  system?: boolean;           // "Ana added Bo", "group renamed" — rendered as a centred notice
}

/** What the sender's ticks show. Derived from other members' read cursors, not stored per message. */
export type DeliveryState = "sent" | "delivered" | "read";

export interface ReadCursor { groupId: string; memberId: string; lastReadSeq: number; at: string }

export interface GroupSummary {
  group: Group;
  lastMessage?: Message;
  unread: number;
  /** For messages I sent: the weakest state across the other members — the WhatsApp tick rule. */
  myLastMessageState?: DeliveryState;
}

/** Live tail of everything one member can see, across all their groups. */
export type ChatEvent =
  | { type: "message"; message: Message }
  | { type: "message_updated"; message: Message }        // edit, delete, reaction, poll vote
  | { type: "receipt"; cursor: ReadCursor }
  | { type: "typing"; groupId: string; memberId: string; until: number }
  | { type: "group_updated"; group: Group };

export interface CreateGroupInput {
  name: string;
  createdBy: GroupMember | { memberId: string; displayName: string };
  members?: { memberId: string; displayName: string; avatarEmoji?: string }[];
  avatarEmoji?: string;
  topic?: string;
  crewId?: string;
}

export interface SendMessageInput {
  groupId: string;
  senderId: string;
  text?: string;
  attachments?: Attachment[];
  replyToId?: string;
  clientMsgId?: string;
}

export interface HistoryQuery {
  beforeSeq?: number;         // page backwards from here (exclusive) — infinite scrollback
  afterSeq?: number;          // catch-up after a reconnect
  limit?: number;             // server caps it
}

export interface PutBlobInput { mime: string; data: Uint8Array; fileName?: string; width?: number; height?: number; durationMs?: number; waveform?: number[] }

/**
 * The messaging contract. Groups, an append-only message log per group, rich content by reference,
 * receipts, and a live tail. Everything partitions by `groupId`; `subscribe` is the only push edge.
 */
export interface MessagingService {
  createGroup(input: CreateGroupInput): Promise<Group>;
  getGroup(groupId: string): Promise<Group | null>;
  listGroups(memberId: string): Promise<GroupSummary[]>;
  addMembers(groupId: string, actorId: string, members: { memberId: string; displayName: string; avatarEmoji?: string }[]): Promise<Group>;
  removeMember(groupId: string, actorId: string, memberId: string): Promise<Group>;
  updateGroup(groupId: string, actorId: string, patch: { name?: string; topic?: string; avatarEmoji?: string }): Promise<Group>;

  /** Invite link — the join-by-link principle, same as crews: no install, no account to talk. */
  createInvite(groupId: string, actorId: string): Promise<{ token: string; expiresAt: string }>;
  joinByInvite(token: string, member: { memberId: string; displayName: string; avatarEmoji?: string }): Promise<Group>;

  send(input: SendMessageInput): Promise<Message>;
  history(groupId: string, query?: HistoryQuery): Promise<Message[]>;
  editMessage(messageId: string, actorId: string, text: string): Promise<Message>;
  deleteMessage(messageId: string, actorId: string): Promise<Message>;
  react(messageId: string, memberId: string, emoji: string): Promise<Message>;
  votePoll(messageId: string, memberId: string, optionIds: string[]): Promise<Message>;

  markRead(groupId: string, memberId: string, lastReadSeq: number): Promise<ReadCursor>;
  getCursors(groupId: string): Promise<ReadCursor[]>;
  setTyping(groupId: string, memberId: string, ttlMs?: number): Promise<void>;

  putBlob(input: PutBlobInput): Promise<BlobRef>;
  getBlob(blobId: string): Promise<{ ref: BlobRef; data: Uint8Array } | null>;

  /** Live tail for one member. Returns an unsubscribe. Delivery is best-effort; history is truth. */
  subscribe(memberId: string, handler: (e: ChatEvent) => void): () => void;
}
