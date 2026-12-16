import "server-only"
import { prisma } from "@/lib/prisma"
import { normMac, normSerial } from "./identifiers"

// Asset matching shared by the Pile Agent (find_asset) and the Note → DocHub
// BFF (matchAssets). Serials and MACs compare NORMALISED, so "AB-12 34" ==
// "AB1234" and colon/dash/bare MAC styles all meet.

/** Asset ids whose normalised serial or MAC equals the given values. Optional client scope. */
export async function findAssetIdsByNormalised(
  ns: string,
  nm: string,
  opts: { clientId?: string; limit?: number } = {},
): Promise<string[]> {
  const limit = opts.limit ?? 10
  // Only a usable value is compared: an empty serial must never "equal" every asset whose
  // serial is empty (a MAC-only lookup used to match any serial-less device).
  const useSerial = ns.length >= 5
  const useMac = nm.length === 12
  if (!useSerial && !useMac) return []
  const sv = useSerial ? ns : null
  const mv = useMac ? nm : null
  const rows = opts.clientId
    ? await prisma.$queryRaw<{ id: string }[]>`
        SELECT a.id FROM "Asset" a JOIN "Location" l ON l.id = a."locationId"
        WHERE l."clientId" = ${opts.clientId}
          AND ((${sv}::text IS NOT NULL AND regexp_replace(upper(coalesce(a.serial,'')), '[^A-Z0-9]', '', 'g') = ${sv}::text)
            OR (${mv}::text IS NOT NULL AND regexp_replace(upper(coalesce(a."macAddress",'')), '[^0-9A-F]', '', 'g') = ${mv}::text))
        LIMIT ${limit}`
    : await prisma.$queryRaw<{ id: string }[]>`
        SELECT a.id FROM "Asset" a
        WHERE (${sv}::text IS NOT NULL AND regexp_replace(upper(coalesce(a.serial,'')), '[^A-Z0-9]', '', 'g') = ${sv}::text)
           OR (${mv}::text IS NOT NULL AND regexp_replace(upper(coalesce(a."macAddress",'')), '[^0-9A-F]', '', 'g') = ${mv}::text)
        LIMIT ${limit}`
  return rows.map((r) => r.id)
}

// ── Pure in-memory matcher (unit-tested) ─────────────────────────────────────

export type MatchableAsset = {
  id: string
  name: string
  friendlyName: string | null
  model: string | null
  serial: string | null
  assetTag: string | null
  ipAddress: string | null
  macAddress: string | null
  /** extra IPs / MACs from AssetInterface rows */
  ifaceIps?: string[]
  ifaceMacs?: string[]
}

export type IdentifierType = "serial" | "mac" | "ip" | "name" | "model" | "assetTag"
export type Identifiers = Partial<{
  serials: string[]; macs: string[]; ips: string[]; names: string[]; models: string[]; assetTags: string[]
}>
export type Candidate = { assetId: string; score: number; matchedOn: string[] }
export type MatchResult = { type: IdentifierType; value: string; candidates: Candidate[] }

const norm = (s: string | null | undefined) => (s || "").trim().toLowerCase()
const normTag = (s: string | null | undefined) => (s || "").toUpperCase().replace(/[^A-Z0-9]/g, "")

function scoreOne(type: IdentifierType, value: string, a: MatchableAsset): { score: number; on: string } | null {
  switch (type) {
    case "serial": {
      const v = normSerial(value); const s = normSerial(a.serial)
      if (!v || !s) return null
      if (v === s) return { score: 1, on: "serial-exact" }
      if (v.length >= 5 && (s.includes(v) || v.includes(s)) && Math.min(v.length, s.length) >= 5) return { score: 0.6, on: "serial-partial" }
      return null
    }
    case "mac": {
      const v = normMac(value)
      if (v.length !== 12) return null
      if (normMac(a.macAddress) === v) return { score: 1, on: "mac-exact" }
      if ((a.ifaceMacs || []).some((m) => normMac(m) === v)) return { score: 0.95, on: "mac-exact-interface" }
      return null
    }
    case "ip": {
      const v = value.trim()
      if (!v) return null
      if ((a.ipAddress || "").trim() === v) return { score: 0.7, on: "ip-exact" }
      if ((a.ifaceIps || []).some((i) => (i || "").trim() === v)) return { score: 0.65, on: "ip-exact-interface" }
      return null
    }
    case "assetTag": {
      const v = normTag(value); const t = normTag(a.assetTag)
      if (v && t && v === t) return { score: 0.95, on: "asset-tag-exact" }
      return null
    }
    case "name": {
      const v = norm(value)
      if (v.length < 2) return null
      const names = [norm(a.name), norm(a.friendlyName)].filter(Boolean)
      if (names.includes(v)) return { score: 0.8, on: "name-exact" }
      if (v.length >= 3 && names.some((n) => n.includes(v) || (n.length >= 3 && v.includes(n)))) return { score: 0.5, on: "name-similar" }
      return null
    }
    case "model": {
      const v = norm(value); const m = norm(a.model)
      if (v.length < 3 || !m) return null
      if (m === v) return { score: 0.35, on: "model-exact" }
      if (m.includes(v) || v.includes(m)) return { score: 0.25, on: "model-similar" }
      return null
    }
  }
}

const KEYS: [keyof Identifiers, IdentifierType][] = [
  ["serials", "serial"], ["macs", "mac"], ["ips", "ip"], ["assetTags", "assetTag"], ["names", "name"], ["models", "model"],
]

/**
 * Rank candidate assets for each identifier. Exact serial/MAC beats everything;
 * a candidate also hit by another identifier in the same request gets a small
 * corroboration bonus (capped at 1). At most `perIdentifier` candidates each.
 */
export function matchIdentifiers(assets: MatchableAsset[], ids: Identifiers, perIdentifier = 5): MatchResult[] {
  const results: MatchResult[] = []
  const all: { type: IdentifierType; value: string }[] = []
  for (const [k, type] of KEYS) for (const raw of (ids[k] || []).slice(0, 50)) {
    const value = String(raw ?? "").trim()
    if (value) all.push({ type, value })
  }
  // hits per asset across all identifiers, for corroboration
  const hitsByAsset = new Map<string, Set<string>>()
  const perId = all.map(({ type, value }) => {
    const cands: Candidate[] = []
    for (const a of assets) {
      const r = scoreOne(type, value, a)
      if (!r) continue
      cands.push({ assetId: a.id, score: r.score, matchedOn: [r.on] })
      const set = hitsByAsset.get(a.id) || new Set<string>()
      set.add(`${type}:${value}`); hitsByAsset.set(a.id, set)
    }
    return { type, value, cands }
  })
  for (const { type, value, cands } of perId) {
    for (const c of cands) {
      const others = [...(hitsByAsset.get(c.assetId) || [])].filter((h) => h !== `${type}:${value}`)
      if (others.length) {
        c.score = Math.min(1, Math.round((c.score + 0.05 * others.length) * 100) / 100)
        c.matchedOn.push(...others.map((o) => `also:${o.split(":")[0]}`))
      }
    }
    cands.sort((x, y) => y.score - x.score)
    results.push({ type, value, candidates: cands.slice(0, perIdentifier) })
  }
  return results
}
