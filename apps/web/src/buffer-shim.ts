// Minimal Buffer subset for the browser (esbuild `inject` target): exactly what
// crew-identity/tokens.ts uses — utf8 + base64url each way. Parity-tested vs node.
class BufferShim extends Uint8Array {
  static from(input: string | Uint8Array | ArrayBuffer, enc?: string): BufferShim {
    if (typeof input === "string") {
      if (enc === "base64url") {
        const b64 = input.replace(/-/g, "+").replace(/_/g, "/");
        const bin = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
        return new BufferShim(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
      }
      return new BufferShim(new TextEncoder().encode(input)); // utf8 default
    }
    return new BufferShim(input instanceof ArrayBuffer ? new Uint8Array(input) : input);
  }
  toString(enc?: string): string {
    if (enc === "base64url")
      return btoa(String.fromCharCode(...this)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
    return new TextDecoder().decode(this); // utf8 default
  }
}
export { BufferShim as Buffer };
