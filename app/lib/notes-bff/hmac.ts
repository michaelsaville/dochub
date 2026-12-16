import "server-only"
import { createHmac, timingSafeEqual } from "node:crypto"

/**
 * HMAC verification for the Note app → DocHub BFF (app/api/bff/notes).
 * Same signing scheme as lib/bff-hmac.ts (portal) and Note's TicketHub client:
 *   canonical = `${timestampMs}.${rawBody}`, HMAC-SHA256 hex,
 *   headers x-notes-timestamp: <unix-ms>, x-notes-signature: sha256=<hex>
 * but its own secret (NOTES_DOCHUB_BFF_SECRET) and a tighter ±60 s window,
 * because this route can write. Replays inside the window are made harmless by
 * the per-write idempotency key (see ops.ts).
 */

export const NOTES_REPLAY_WINDOW_MS = 60 * 1000
const PREFIX = "sha256="

export type HmacResult = { ok: true } | { ok: false; reason: string; status: number }

export function signNotes(secret: string, ts: string | number, rawBody: string): string {
  return PREFIX + createHmac("sha256", secret).update(`${ts}.${rawBody}`).digest("hex")
}

export function verifyNotesHmac(
  rawBody: string,
  signatureHeader: string | null,
  timestampHeader: string | null,
  secret: string | undefined,
  opts: { windowMs?: number; now?: number } = {},
): HmacResult {
  const windowMs = opts.windowMs ?? NOTES_REPLAY_WINDOW_MS
  const now = opts.now ?? Date.now()
  if (!secret) return { ok: false, reason: "BFF secret not configured on server", status: 500 }
  if (!signatureHeader || !timestampHeader) return { ok: false, reason: "missing signature or timestamp header", status: 401 }
  if (!signatureHeader.startsWith(PREFIX)) return { ok: false, reason: "unsupported signature format", status: 401 }
  if (!/^\d{10,16}$/.test(timestampHeader)) return { ok: false, reason: "invalid timestamp", status: 401 }
  const ts = Number(timestampHeader)
  if (Math.abs(now - ts) > windowMs) return { ok: false, reason: `timestamp outside ±${windowMs / 1000}s window`, status: 401 }
  const expected = Buffer.from(createHmac("sha256", secret).update(`${timestampHeader}.${rawBody}`).digest("hex"), "hex")
  const provided = Buffer.from(signatureHeader.slice(PREFIX.length), "hex")
  if (expected.length !== provided.length || !timingSafeEqual(expected, provided)) {
    return { ok: false, reason: "signature mismatch", status: 401 }
  }
  return { ok: true }
}
