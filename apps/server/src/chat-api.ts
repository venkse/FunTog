// The chat surface over HTTP: REST for everything durable, one SSE stream for the live tail.
// Deliberately thin — every rule (authorization, validation, ordering) lives in the messaging
// service, so this file only translates between HTTP and the contract.
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Attachment, ChatEvent } from "@funtog/contracts";
import { createMessaging, seedDemoChat, type Messaging } from "@funtog/messaging";

const MAX_JSON_BYTES = 1 * 1024 * 1024;
const MAX_UPLOAD_BYTES = 16 * 1024 * 1024;
const HEARTBEAT_MS = 25_000;

export interface ChatApiOptions { messaging?: Messaging; seedDemo?: boolean }

export interface ChatApi {
  /** @returns true when the request was a chat route and has been answered. */
  handle(req: IncomingMessage, res: ServerResponse, url: URL): Promise<boolean>;
  messaging: Messaging;
  closeStreams(): void;
}

export function createChatApi(opts: ChatApiOptions = {}): ChatApi {
  const messaging = opts.messaging ?? createMessaging({ secret: process.env.FUNTOG_SECRET ?? "funtog-dev-secret" });
  const openStreams = new Set<() => void>();
  if (opts.seedDemo !== false) void seedDemoChat(messaging);

  async function handle(req: IncomingMessage, res: ServerResponse, url: URL): Promise<boolean> {
    const path = url.pathname;
    if (!path.startsWith("/api/chat")) return false;

    const method = req.method ?? "GET";
    const rest = path.slice("/api/chat".length).replace(/\/$/, "");   // "", "/groups", "/groups/g_1/messages"
    const parts = rest.split("/").filter(Boolean);
    const q = url.searchParams;

    try {
      // ---- liveness ----
      if (parts[0] === "health") return send(res, 200, { ok: true, ...messaging.stats() });

      // ---- live tail (SSE) ----
      if (parts[0] === "stream" && method === "GET") {
        const memberId = q.get("memberId");
        if (!memberId) return send(res, 400, { error: "memberId is required" });
        return stream(req, res, memberId);
      }

      // ---- blobs: rich content in and out ----
      if (parts[0] === "blobs") {
        if (method === "POST" && parts.length === 1) {
          const data = await readBytes(req, MAX_UPLOAD_BYTES);
          const ref = await messaging.putBlob({
            mime: req.headers["content-type"] ?? "application/octet-stream",
            data,
            fileName: header(req, "x-file-name"),
            width: num(header(req, "x-width")),
            height: num(header(req, "x-height")),
            durationMs: num(header(req, "x-duration-ms")),
          });
          return send(res, 201, ref);
        }
        if (method === "GET" && parts.length === 2) {
          const blob = await messaging.getBlob(parts[1]);
          if (!blob) return send(res, 404, { error: "blob not found" });
          res.writeHead(200, {
            "content-type": blob.ref.mime,
            "content-length": String(blob.ref.bytes),
            // content-addressed ⇒ the bytes behind an id can never change
            "cache-control": "public, max-age=31536000, immutable",
            "content-disposition": blob.ref.fileName ? `inline; filename="${sanitize(blob.ref.fileName)}"` : "inline",
          });
          res.end(Buffer.from(blob.data));
          return true;
        }
      }

      // ---- join by link ----
      if (parts[0] === "join" && method === "POST") {
        const body = await readJson(req);
        const group = await messaging.joinByInvite(String(body.token ?? ""), member(body.member));
        return send(res, 200, group);
      }

      // ---- messages addressed directly (edit / delete / react / vote) ----
      if (parts[0] === "messages" && parts[1]) {
        const messageId = parts[1];
        if (method === "PATCH" && parts.length === 2) {
          const body = await readJson(req);
          return send(res, 200, await messaging.editMessage(messageId, String(body.actorId ?? ""), String(body.text ?? "")));
        }
        if (method === "DELETE" && parts.length === 2) {
          return send(res, 200, await messaging.deleteMessage(messageId, q.get("actorId") ?? ""));
        }
        if (method === "POST" && parts[2] === "reactions") {
          const body = await readJson(req);
          return send(res, 200, await messaging.react(messageId, String(body.memberId ?? ""), String(body.emoji ?? "")));
        }
        if (method === "POST" && parts[2] === "votes") {
          const body = await readJson(req);
          return send(res, 200, await messaging.votePoll(messageId, String(body.memberId ?? ""), asStringArray(body.optionIds)));
        }
      }

      // ---- groups ----
      if (parts[0] === "groups") {
        if (method === "GET" && parts.length === 1) {
          const memberId = q.get("memberId");
          if (!memberId) return send(res, 400, { error: "memberId is required" });
          return send(res, 200, { groups: await messaging.listGroups(memberId) });
        }
        if (method === "POST" && parts.length === 1) {
          const body = await readJson(req);
          const group = await messaging.createGroup({
            name: String(body.name ?? ""),
            createdBy: member(body.createdBy),
            members: asMembers(body.members),
            avatarEmoji: str(body.avatarEmoji),
            topic: str(body.topic),
            crewId: str(body.crewId),
          });
          return send(res, 201, group);
        }

        const groupId = parts[1];
        if (groupId && parts.length === 2) {
          if (method === "GET") {
            const group = await messaging.getGroup(groupId);
            return group ? send(res, 200, group) : send(res, 404, { error: "group not found" });
          }
          if (method === "PATCH") {
            const body = await readJson(req);
            return send(res, 200, await messaging.updateGroup(groupId, String(body.actorId ?? ""), {
              name: str(body.name), topic: str(body.topic), avatarEmoji: str(body.avatarEmoji),
            }));
          }
        }

        if (groupId && parts[2] === "messages") {
          if (method === "GET") {
            const messages = await messaging.history(groupId, {
              beforeSeq: num(q.get("beforeSeq")), afterSeq: num(q.get("afterSeq")), limit: num(q.get("limit")),
            });
            return send(res, 200, { messages, typing: messaging.typingIn(groupId) });
          }
          if (method === "POST") {
            const body = await readJson(req);
            const message = await messaging.send({
              groupId,
              senderId: String(body.senderId ?? ""),
              text: str(body.text),
              attachments: body.attachments as Attachment[] | undefined,
              replyToId: str(body.replyToId),
              clientMsgId: str(body.clientMsgId),
            });
            return send(res, 201, message);
          }
        }

        if (groupId && parts[2] === "members") {
          if (method === "POST" && parts.length === 3) {
            const body = await readJson(req);
            return send(res, 200, await messaging.addMembers(groupId, String(body.actorId ?? ""), asMembers(body.members)));
          }
          if (method === "DELETE" && parts[3]) {
            return send(res, 200, await messaging.removeMember(groupId, q.get("actorId") ?? "", parts[3]));
          }
        }

        if (groupId && parts[2] === "invite" && method === "POST") {
          const body = await readJson(req);
          return send(res, 200, await messaging.createInvite(groupId, String(body.actorId ?? "")));
        }
        if (groupId && parts[2] === "read" && method === "POST") {
          const body = await readJson(req);
          return send(res, 200, await messaging.markRead(groupId, String(body.memberId ?? ""), Number(body.lastReadSeq ?? 0)));
        }
        if (groupId && parts[2] === "cursors" && method === "GET") {
          // read + delivered highwater marks: everything a client needs to draw ticks itself
          return send(res, 200, { cursors: await messaging.getCursors(groupId), delivered: messaging.deliveryCursors(groupId) });
        }
        if (groupId && parts[2] === "typing" && method === "POST") {
          const body = await readJson(req);
          await messaging.setTyping(groupId, String(body.memberId ?? ""));
          return send(res, 202, { ok: true });
        }
      }

      return send(res, 404, { error: "no such chat route" });
    } catch (err) {
      return send(res, statusFor(err), { error: (err as Error).message });
    }
  }

  /** One SSE connection per member = their live tail across every group they are in. */
  function stream(req: IncomingMessage, res: ServerResponse, memberId: string): boolean {
    res.writeHead(200, {
      "content-type": "text/event-stream",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
      "x-accel-buffering": "no",
    });
    res.write(`retry: 2000\n\n`);
    res.write(`event: ready\ndata: ${JSON.stringify({ memberId })}\n\n`);

    const unsubscribe = messaging.subscribe(memberId, (e: ChatEvent) => {
      res.write(`event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`);
    });
    // Keep proxies from reaping an idle stream. Unref'd so it never holds the process open.
    const beat = setInterval(() => res.write(": beat\n\n"), HEARTBEAT_MS);
    beat.unref?.();

    const close = () => {
      clearInterval(beat);
      unsubscribe();
      openStreams.delete(close);
      res.end();
    };
    openStreams.add(close);
    req.on("close", close);
    return true;
  }

  return {
    handle,
    messaging,
    closeStreams() { for (const close of [...openStreams]) close(); },
  };
}

// ---- helpers ----

function send(res: ServerResponse, status: number, body: unknown): boolean {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
  return true;
}

function statusFor(err: unknown): number {
  switch ((err as Error).name) {
    case "ValidationError": case "MimeNotAllowedError": case "BlobTooLargeError": return 400;
    case "ForbiddenError": return 403;
    case "NotFoundError": return 404;
    default: return (err as Error).message === "payload too large" ? 413 : 500;
  }
}

async function readBytes(req: IncomingMessage, max: number): Promise<Uint8Array> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    total += (chunk as Buffer).byteLength;
    if (total > max) throw new Error("payload too large");   // never buffer an unbounded upload
    chunks.push(chunk as Buffer);
  }
  return new Uint8Array(Buffer.concat(chunks));
}

async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  const raw = Buffer.from(await readBytes(req, MAX_JSON_BYTES)).toString("utf8");
  if (!raw) return {};
  try { return JSON.parse(raw) as Record<string, unknown>; }
  catch { throw Object.assign(new Error("invalid JSON body"), { name: "ValidationError" }); }
}

const header = (req: IncomingMessage, name: string): string | undefined => {
  const v = req.headers[name];
  return Array.isArray(v) ? v[0] : v;
};
const str = (v: unknown): string | undefined => (typeof v === "string" && v.length ? v : undefined);
const num = (v: unknown): number | undefined => {
  const n = Number(v);
  return v === null || v === undefined || v === "" || Number.isNaN(n) ? undefined : n;
};
const sanitize = (name: string): string => name.replace(/[^\w.\- ]+/g, "_").slice(0, 100);
const asStringArray = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

function member(v: unknown): { memberId: string; displayName: string; avatarEmoji?: string } {
  const m = (v ?? {}) as Record<string, unknown>;
  if (!m.memberId || !m.displayName) throw Object.assign(new Error("member needs memberId and displayName"), { name: "ValidationError" });
  return { memberId: String(m.memberId), displayName: String(m.displayName), avatarEmoji: str(m.avatarEmoji) };
}
const asMembers = (v: unknown): { memberId: string; displayName: string; avatarEmoji?: string }[] =>
  (Array.isArray(v) ? v : []).map(member);

