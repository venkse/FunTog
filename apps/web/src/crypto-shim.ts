// Browser stand-in for the *tiny* slice of node:crypto the Convergence Orchestrator's
// wheel uses: createHash("sha256").update(s).digest().readUIntBE(0,6) and randomBytes(16).
// Verified byte-for-byte against node:crypto in the repo smoke tests. Wired via esbuild
// alias so the REAL orchestrator (state machine, vote log, verdict, wheel) runs client-side.

function sha256(msg: Uint8Array): Uint8Array {
  const K = new Uint32Array([
    0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
    0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
    0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
    0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
    0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
    0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
    0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
    0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2]);
  const H = new Uint32Array([0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19]);
  const len = msg.length, bitLen = len * 8;
  const padded = new Uint8Array(((len + 8) >> 6 << 6) + 64);
  padded.set(msg); padded[len] = 0x80;
  const dv = new DataView(padded.buffer);
  dv.setUint32(padded.length - 4, bitLen >>> 0);
  dv.setUint32(padded.length - 8, Math.floor(bitLen / 0x100000000));
  const w = new Uint32Array(64);
  const rotr = (x: number, n: number): number => (x >>> n) | (x << (32 - n));
  for (let i = 0; i < padded.length; i += 64) {
    for (let t = 0; t < 16; t++) w[t] = dv.getUint32(i + t * 4);
    for (let t = 16; t < 64; t++) {
      const s0 = rotr(w[t-15],7) ^ rotr(w[t-15],18) ^ (w[t-15] >>> 3);
      const s1 = rotr(w[t-2],17) ^ rotr(w[t-2],19) ^ (w[t-2] >>> 10);
      w[t] = (w[t-16] + s0 + w[t-7] + s1) >>> 0;
    }
    let [a,b,c,d,e,f,g,h] = H;
    for (let t = 0; t < 64; t++) {
      const S1 = rotr(e,6) ^ rotr(e,11) ^ rotr(e,25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + K[t] + w[t]) >>> 0;
      const S0 = rotr(a,2) ^ rotr(a,13) ^ rotr(a,22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      h=g; g=f; f=e; e=(d+t1)>>>0; d=c; c=b; b=a; a=(t1+t2)>>>0;
    }
    H[0]=(H[0]+a)>>>0; H[1]=(H[1]+b)>>>0; H[2]=(H[2]+c)>>>0; H[3]=(H[3]+d)>>>0;
    H[4]=(H[4]+e)>>>0; H[5]=(H[5]+f)>>>0; H[6]=(H[6]+g)>>>0; H[7]=(H[7]+h)>>>0;
  }
  const out = new Uint8Array(32);
  for (let i = 0; i < 8; i++) new DataView(out.buffer).setUint32(i * 4, H[i]);
  return out;
}

class Digest extends Uint8Array {
  readUIntBE(offset: number, byteLength: number): number {
    let v = 0;
    for (let i = 0; i < byteLength; i++) v = v * 256 + this[offset + i];
    return v;
  }
  toString(enc?: string): string {
    if (enc === "hex") return Array.from(this, (b) => b.toString(16).padStart(2, "0")).join("");
    return super.toString();
  }
}

function toDigest(bytes: Uint8Array): Digest { const d = new Digest(32); d.set(bytes); return d; }
function encodeOut(d: Digest, enc?: string): Digest | string {
  if (enc === "hex") return d.toString("hex");
  if (enc === "base64url")
    return btoa(String.fromCharCode(...d)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  return d;
}

export function createHash(algo: string): { update(s: string | Uint8Array): { digest(enc?: string): Digest | string } } {
  if (algo !== "sha256") throw new Error(`shim supports sha256 only, got ${algo}`);
  return {
    update(s: string | Uint8Array) {
      const bytes = typeof s === "string" ? new TextEncoder().encode(s) : s;
      return { digest: (enc?: string) => encodeOut(toDigest(sha256(bytes)), enc) };
    },
  };
}

/** HMAC-SHA256 per RFC 2104: keys >64 bytes are hashed, then padded to the 64-byte block. */
export function createHmac(algo: string, key: string | Uint8Array) {
  if (algo !== "sha256") throw new Error(`shim supports sha256 only, got ${algo}`);
  let k = typeof key === "string" ? new TextEncoder().encode(key) : key;
  if (k.length > 64) k = sha256(k);
  const ipad = new Uint8Array(64), opad = new Uint8Array(64);
  for (let i = 0; i < 64; i++) { ipad[i] = (k[i] ?? 0) ^ 0x36; opad[i] = (k[i] ?? 0) ^ 0x5c; }
  return {
    update(s: string | Uint8Array) {
      const msg = typeof s === "string" ? new TextEncoder().encode(s) : s;
      return {
        digest(enc?: string): Digest | string {
          const inner = new Uint8Array(64 + msg.length); inner.set(ipad); inner.set(msg, 64);
          const outer = new Uint8Array(64 + 32); outer.set(opad); outer.set(sha256(inner), 64);
          return encodeOut(toDigest(sha256(outer)), enc);
        },
      };
    },
  };
}

/** Node-faithful: throws on length mismatch; constant-time XOR compare otherwise. */
export function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) throw new Error("Input buffers must have the same byte length");
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

export function randomUUID(): string {
  return crypto.randomUUID();
}

export function randomBytes(n: number): Digest {
  const d = new Digest(n);
  crypto.getRandomValues(d);
  return d;
}
