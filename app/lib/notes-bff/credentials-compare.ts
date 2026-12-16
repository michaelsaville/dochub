import "server-only"
import { timingSafeEqual, createHash } from "node:crypto"

// Pure credential reconciliation for the Note plugin. The comparison runs inside
// DocHub; the Note app only ever learns same / different / missing plus
// metadata — never DocHub's password (that needs revealCredential, audited).

export type CompareItem = { ref: string; label?: string | null; username?: string | null; password?: string | null; url?: string | null }
export type PlainCred = { id: string; label: string; username: string | null; url: string | null; assetId: string | null; password: string | null }
export type CompareState = "same" | "different" | "missing"

const lc = (s: string | null | undefined) => (s || "").trim().toLowerCase()
const host = (u: string | null | undefined) => {
  const s = lc(u)
  if (!s) return ""
  try { return new URL(/^[a-z]+:\/\//.test(s) ? s : `http://${s}`).hostname } catch { return s }
}
const tokens = (s: string) => new Set(lc(s).replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((t) => t.length > 1))

export function secretEquals(a: string, b: string): boolean {
  // hash first so lengths match and timing doesn't leak length
  const ha = createHash("sha256").update(a).digest(), hb = createHash("sha256").update(b).digest()
  return timingSafeEqual(ha, hb)
}

/** How strongly a DocHub credential looks like "the same login" as the note's item (0–1). */
export function identityScore(item: CompareItem, c: PlainCred, assetId?: string | null): number {
  let s = 0
  if (item.username && lc(item.username) === lc(c.username)) s += 0.5
  if (item.url && host(item.url) && host(item.url) === host(c.url)) s += 0.3
  if (item.label) {
    const a = tokens(item.label), b = tokens(c.label)
    let inter = 0; for (const t of a) if (b.has(t)) inter++
    if (a.size && b.size) s += 0.3 * (inter / Math.max(a.size, b.size))
  }
  if (assetId && c.assetId === assetId) s += 0.3
  return Math.min(1, Math.round(s * 100) / 100)
}

/**
 * same      — a DocHub credential for this client holds exactly this password
 *             (and, if the note gave a username, the same username)
 * different — a credential that looks like the same login exists, but its
 *             password differs (the note may be newer OR older — the human decides)
 * missing   — nothing in DocHub looks like this login
 */
export function compareOne(item: CompareItem, creds: PlainCred[], assetId?: string | null): { state: CompareState; matchId: string | null; candidateIds: string[] } {
  const ranked = creds
    .map((c) => ({ c, score: identityScore(item, c, assetId) }))
    .sort((a, b) => b.score - a.score)
  const candidates = ranked.filter((r) => r.score >= 0.3)
  const candidateIds = candidates.slice(0, 5).map((r) => r.c.id)
  if (item.password) {
    const pw = item.password
    const sameRow = ranked.find((r) => r.c.password != null && secretEquals(pw, r.c.password) &&
      (!item.username || !r.c.username || lc(item.username) === lc(r.c.username)))
    if (sameRow) return { state: "same", matchId: sameRow.c.id, candidateIds }
  } else if (candidates.length && candidates[0].score >= 0.5) {
    // nothing to compare a password with: an identity match is the best we can say
    return { state: "same", matchId: candidates[0].c.id, candidateIds }
  }
  if (candidates.length) return { state: "different", matchId: candidates[0].c.id, candidateIds }
  return { state: "missing", matchId: null, candidateIds: [] }
}
