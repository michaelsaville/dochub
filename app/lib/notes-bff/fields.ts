import "server-only"
import { checkMac } from "@/lib/asset-match/identifiers"
import { findPlaintextSecrets } from "@/lib/asset-match/secrets"

// Pure validation for Note → DocHub writes. The Note app (and any model behind
// it) can only ever touch these asset fields; status, location moves, deletes,
// dataSource etc. are refused by name.

export const NOTE_ASSET_FIELDS = [
  "name", "friendlyName", "category", "make", "model", "serial", "assetTag", "ipAddress", "macAddress", "room",
] as const
export type NoteAssetField = (typeof NOTE_ASSET_FIELDS)[number]

export const ASSET_CATEGORIES = [
  "NETWORK_GEAR", "WIRELESS", "SERVER", "NAS", "COMPUTER", "LAPTOP", "TABLET", "PRINTER",
  "PHONE_SYSTEM", "PHONE_ENDPOINT", "WEBSITE", "VPN", "OTHER",
] as const

export class BffError extends Error {
  constructor(public status: number, public code: string, message: string, public extra: Record<string, unknown> = {}) {
    super(message)
  }
}

const MAX_LEN: Partial<Record<NoteAssetField, number>> = { name: 200, friendlyName: 200, room: 120 }

/**
 * Validate a field map from the Note app. Unknown keys → 422 field_not_allowed
 * (never silently written). Empty string → null (clears the field) on update;
 * on create, empty values are dropped. MACs that parse are normalised to
 * AA:BB:CC:DD:EE:FF; ones that don't are kept as typed (the human approved them).
 */
export function sanitizeAssetFields(input: unknown, mode: "create" | "update"): Record<string, string | null> {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new BffError(400, "invalid", "fields must be an object")
  const out: Record<string, string | null> = {}
  const rejected: string[] = []
  for (const [k, raw] of Object.entries(input as Record<string, unknown>)) {
    if (!(NOTE_ASSET_FIELDS as readonly string[]).includes(k)) { rejected.push(k); continue }
    if (raw !== null && typeof raw !== "string" && typeof raw !== "number") throw new BffError(400, "invalid", `${k} must be a string`)
    let v = raw === null ? "" : String(raw).trim()
    if (v.length > (MAX_LEN[k as NoteAssetField] ?? 100)) throw new BffError(422, "too_long", `${k} is too long`)
    if (k === "category" && v && !(ASSET_CATEGORIES as readonly string[]).includes(v)) throw new BffError(422, "invalid_category", `unknown category ${v}`)
    if (k === "macAddress" && v) { const c = checkMac(v); if (!c.warn) v = c.value }
    if (findPlaintextSecrets(v).length) throw new BffError(422, "plaintext_secret", `${k} looks like it contains a secret — store it as a credential`)
    if (!v) { if (mode === "update" && k !== "name") out[k] = null; continue }
    out[k] = v
  }
  if (rejected.length) throw new BffError(422, "field_not_allowed", `fields not allowed from Note: ${rejected.join(", ")}`, { fields: rejected })
  if (mode === "create" && !out.name) throw new BffError(400, "invalid", "name is required")
  return out
}

export type NoteSource = { noteId: string; noteTitle: string; noteUrl: string; noteUpdatedAt: string | null; notebookName: string | null }

export function parseSource(raw: unknown): NoteSource {
  const s = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>
  const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "")
  const noteId = str(s.noteId, 64)
  if (!noteId) throw new BffError(400, "invalid", "source.noteId is required")
  const noteUrl = str(s.noteUrl, 500)
  if (noteUrl && !/^https:\/\/[^\s]+$/i.test(noteUrl)) throw new BffError(400, "invalid", "source.noteUrl must be https")
  const upd = str(s.noteUpdatedAt, 40)
  return {
    noteId,
    noteTitle: str(s.noteTitle, 200) || "Untitled note",
    noteUrl,
    noteUpdatedAt: upd && !Number.isNaN(Date.parse(upd)) ? new Date(upd).toISOString() : null,
    notebookName: str(s.notebookName, 200) || null,
  }
}

/** The dated, back-linked line appended to Asset.notes. Refuses plaintext secrets. */
export function buildNoteLine(text: unknown, source: NoteSource, actorEmail: string, now = new Date()): string {
  const t = typeof text === "string" ? text.trim() : ""
  if (!t) throw new BffError(400, "invalid", "appendNote is empty")
  if (t.length > 4000) throw new BffError(422, "too_long", "appendNote is too long")
  const hits = findPlaintextSecrets(t)
  if (hits.length) throw new BffError(422, "plaintext_secret", `appendNote looks like it contains a secret (${hits.join(", ")}) — store it as a credential`)
  const link = source.noteUrl ? ` — ${source.noteUrl}` : ""
  return `[Note ${now.toISOString().slice(0, 10)} · ${actorEmail}] ${t} (from "${source.noteTitle}"${link})`
}

export function requireIdempotencyKey(v: unknown): string {
  if (typeof v !== "string" || !/^[A-Za-z0-9_.:-]{8,100}$/.test(v)) throw new BffError(400, "invalid", "idempotencyKey (8–100 chars) is required")
  return v
}

/** baseUpdatedAt must equal the row's updatedAt to the millisecond. */
export function sameInstant(base: unknown, actual: Date): boolean {
  if (typeof base !== "string" || Number.isNaN(Date.parse(base))) throw new BffError(400, "invalid", "baseUpdatedAt is required")
  return new Date(base).getTime() === actual.getTime()
}
