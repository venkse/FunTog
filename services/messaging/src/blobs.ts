import { createHash } from "node:crypto";
import type { BlobRef, PutBlobInput } from "@funtog/contracts";

export interface BlobStoreOptions {
  /** Hard cap per upload. Rich content is a swamp; the cap is the fence. */
  maxBytes?: number;
  /** Mime allowlist, matched as prefixes ("image/" allows every image type). */
  allowMime?: string[];
}

const DEFAULT_ALLOW = [
  "image/", "video/", "audio/",
  "application/pdf", "application/zip", "application/json",
  "text/plain", "text/csv", "text/markdown",
  "application/vnd.openxmlformats-officedocument.", "application/msword", "application/vnd.ms-excel",
];

export class MimeNotAllowedError extends Error {
  constructor(mime: string) { super(`mime not allowed: ${mime}`); this.name = "MimeNotAllowedError"; }
}
export class BlobTooLargeError extends Error {
  constructor(bytes: number, max: number) { super(`blob too large: ${bytes} bytes (max ${max})`); this.name = "BlobTooLargeError"; }
}

/**
 * Content-addressed blob store. The blobId IS the content hash, so the same photo forwarded through
 * five groups is stored once and every reference to it is verifiable. Bytes never enter the message
 * log — messages carry a BlobRef, which keeps the log small, replayable, and cheap to page.
 */
export class BlobStore {
  private readonly blobs = new Map<string, { ref: BlobRef; data: Uint8Array }>();
  private readonly maxBytes: number;
  private readonly allow: string[];

  constructor(opts: BlobStoreOptions = {}) {
    this.maxBytes = opts.maxBytes ?? 16 * 1024 * 1024;   // 16 MiB, WhatsApp-ish
    this.allow = opts.allowMime ?? DEFAULT_ALLOW;
  }

  put(input: PutBlobInput): BlobRef {
    const mime = (input.mime || "application/octet-stream").toLowerCase().split(";")[0].trim();
    if (!this.allow.some((prefix) => mime.startsWith(prefix))) throw new MimeNotAllowedError(mime);
    if (input.data.byteLength > this.maxBytes) throw new BlobTooLargeError(input.data.byteLength, this.maxBytes);

    const sha256 = createHash("sha256").update(input.data).digest("hex");
    const blobId = `b_${sha256.slice(0, 32)}`;
    const existing = this.blobs.get(blobId);
    if (existing) return existing.ref;                    // dedupe: same bytes ⇒ same blob

    const ref: BlobRef = {
      blobId, mime, sha256,
      bytes: input.data.byteLength,
      fileName: input.fileName,
      width: input.width, height: input.height,
      durationMs: input.durationMs, waveform: input.waveform,
    };
    this.blobs.set(blobId, { ref, data: input.data });
    return ref;
  }

  get(blobId: string): { ref: BlobRef; data: Uint8Array } | null {
    return this.blobs.get(blobId) ?? null;
  }

  /** Integrity check — the content address must still describe the bytes. */
  verify(blobId: string): boolean {
    const hit = this.blobs.get(blobId);
    if (!hit) return false;
    return createHash("sha256").update(hit.data).digest("hex") === hit.ref.sha256;
  }

  get size(): number { return this.blobs.size; }
}
