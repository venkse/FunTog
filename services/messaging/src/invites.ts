import { createHmac, timingSafeEqual } from "node:crypto";

export interface InviteClaims { gid: string; exp: number }

const b64url = (b: Buffer): string => b.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64url = (s: string): Buffer => Buffer.from(s.replace(/-/g, "+").replace(/_/g, "/"), "base64");

/**
 * Invite links, same principle as crew join links: signed and stateless, so verifying one is O(1)
 * with no store round-trip and a link that goes viral can't hot-spot a partition.
 */
export function mintInvite(claims: InviteClaims, secret: string): string {
  const payload = b64url(Buffer.from(JSON.stringify(claims), "utf8"));
  return `${payload}.${sign(payload, secret)}`;
}

export function verifyInvite(token: string, secret: string, now: number): InviteClaims | null {
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const expected = sign(payload, secret);
  const a = Buffer.from(sig), b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const claims = JSON.parse(unb64url(payload).toString("utf8")) as InviteClaims;
    if (!claims.gid || typeof claims.exp !== "number" || claims.exp < now) return null;
    return claims;
  } catch { return null; }
}

function sign(payload: string, secret: string): string {
  return b64url(createHmac("sha256", secret).update(payload).digest());
}
