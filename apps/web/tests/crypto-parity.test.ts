import { createHash as nHash, createHmac as nHmac } from "node:crypto";
import { createHash as sHash, createHmac as sHmac, timingSafeEqual } from "../src/crypto-shim";
import { Buffer as ShimBuffer } from "../src/buffer-shim";

const samples = ["", "a", "hello wheel", "e2e-golden-seed|p1,p2,p3", "🔥 unicode ✨ ラーメン", "x".repeat(1000)];
let n = 0;
for (const s of samples) {
  const a = nHash("sha256").update(s).digest("hex");
  const b = sHash("sha256").update(s).digest("hex");
  if (a !== b) throw new Error(`sha256 mismatch for ${JSON.stringify(s.slice(0,20))}`);
  for (const key of ["k", "funtog-dev-secret", "🔑".repeat(30)]) {   // incl. >64-byte key path
    const ha = nHmac("sha256", key).update(s).digest("base64url");
    const hb = sHmac("sha256", key).update(s).digest("base64url");
    if (ha !== hb) throw new Error(`hmac mismatch key=${key.slice(0,8)}`);
    n++;
  }
  const ba = Buffer.from(s).toString("base64url");
  const bb = ShimBuffer.from(s).toString("base64url");
  if (ba !== bb) throw new Error("b64url encode mismatch");
  if (ShimBuffer.from(ba, "base64url").toString() !== s) throw new Error("b64url roundtrip mismatch");
  n += 2;
}
if (!timingSafeEqual(new Uint8Array([1,2]), new Uint8Array([1,2]))) throw new Error("tse");
if (timingSafeEqual(new Uint8Array([1,2]), new Uint8Array([1,3]))) throw new Error("tse2");
console.log(`PARITY PASS: ${n} comparisons identical to node:crypto/Buffer`);
