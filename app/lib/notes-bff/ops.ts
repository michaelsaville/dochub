/* eslint-disable @typescript-eslint/no-explicit-any */
import "server-only"
import { prisma } from "@/lib/prisma"
import { encrypt, decrypt } from "@/lib/crypto"
import { writeAudit } from "@/lib/audit-log"
import { writeActivity } from "@/lib/activity"
import { logReveal } from "@/lib/reveal-log"
import { isIpv4, ipInCidr } from "@/lib/cidr"
import { storeUploadedFile, isStoreError, UPLOAD_DIR } from "@/lib/files/store"
import { createHash } from "node:crypto"
import { readFile, unlink } from "node:fs/promises"
import path from "node:path"
import { normMac, normSerial } from "@/lib/asset-match/identifiers"
import { findAssetIdsByNormalised, matchIdentifiers, type Identifiers, type MatchableAsset } from "@/lib/asset-match/match"
import { compareOne, type CompareItem, type PlainCred } from "./credentials-compare"
import {
  ASSET_CATEGORIES, BffError, buildNoteLine, parseSource, requireIdempotencyKey, sameInstant, sanitizeAssetFields,
  type NoteSource,
} from "./fields"

// Note app → DocHub BFF operations (contract: Notes/VibeCodeing Projects/Note/
// DocHub Plugin/PLAN.md "BFF contract v1"). Every op runs as a real DocHub staff
// user (mapped from actorEmail) inside that user's client scope. Every write is
// audited with before/after + the source note, is idempotent per opId, and can
// be undone while the row is still as the write left it.

export type Actor = { id: string; email: string; role: "ADMIN" | "TECH" | "CLIENT"; label: string }
type Scope = { all: true } | { all: false; clientIds: string[] }

const VIA = "note"
const GONE_STATUSES = ["RETIRED", "DISPOSED"]
const PUBLIC_URL = () => (process.env.DOCHUB_PUBLIC_URL || process.env.NEXTAUTH_URL || "https://dochub.pcc2k.com").replace(/\/$/, "")

// ── actor + scope ───────────────────────────────────────────────────────────

export async function resolveActor(email: unknown): Promise<Actor> {
  if (typeof email !== "string" || !email.includes("@")) throw new BffError(400, "invalid", "actorEmail is required")
  const staff = await prisma.staffUser.findFirst({
    where: { email: { equals: email.trim(), mode: "insensitive" }, isActive: true },
    select: { id: true, email: true, role: true },
  })
  if (!staff || staff.role === "CLIENT") throw new BffError(403, "forbidden", "No active DocHub staff account for this email")
  return { id: staff.id, email: staff.email, role: staff.role as Actor["role"], label: `${staff.email} via Note` }
}

async function scopeFor(actor: Actor): Promise<Scope> {
  if (actor.role === "ADMIN") return { all: true }
  const a = await prisma.staffClientAssignment.findMany({ where: { staffUserId: actor.id }, select: { clientId: true } })
  return a.length ? { all: false, clientIds: a.map((x) => x.clientId) } : { all: true }
}
const allows = (s: Scope, clientId: string | null | undefined) => s.all || (!!clientId && s.clientIds.includes(clientId))

async function requireClient(actor: Actor, clientId: unknown) {
  if (typeof clientId !== "string" || !clientId) throw new BffError(400, "invalid", "clientId is required")
  const scope = await scopeFor(actor)
  if (!allows(scope, clientId)) throw new BffError(403, "forbidden", "Client is outside your access scope")
  const c = await prisma.client.findFirst({ where: { id: clientId, isActive: true }, select: { id: true, name: true } })
  if (!c) throw new BffError(404, "not_found", "Client not found")
  return c
}

/** Asset → Location → Client, checked against the actor's scope. */
async function requireAsset(actor: Actor, assetId: unknown) {
  if (typeof assetId !== "string" || !assetId) throw new BffError(400, "invalid", "assetId is required")
  const a = await prisma.asset.findUnique({ where: { id: assetId }, include: { location: { select: { id: true, name: true, clientId: true, client: { select: { name: true } } } } } })
  if (!a) throw new BffError(404, "not_found", "Asset not found")
  if (!allows(await scopeFor(actor), a.location.clientId)) throw new BffError(403, "forbidden", "Asset is outside your access scope")
  return a
}

async function requireCredential(actor: Actor, credentialId: unknown) {
  if (typeof credentialId !== "string" || !credentialId) throw new BffError(400, "invalid", "credentialId is required")
  const c = await prisma.credential.findUnique({ where: { id: credentialId } })
  if (!c) throw new BffError(404, "not_found", "Credential not found")
  if (!allows(await scopeFor(actor), c.clientId)) throw new BffError(403, "forbidden", "Credential is outside your access scope")
  return c
}

// ── DTOs ────────────────────────────────────────────────────────────────────

const ASSET_INCLUDE = { location: { select: { id: true, name: true, clientId: true, client: { select: { name: true } } } } } as const

async function fieldChangedAt(entityType: "asset" | "credential", ids: string[]) {
  const out = new Map<string, Record<string, string>>()
  if (!ids.length) return out
  try {
    const rows = await prisma.fieldHistory.groupBy({
      by: ["entityId", "field"], where: { entityType, entityId: { in: ids } }, _max: { changedAt: true },
    })
    for (const r of rows) {
      if (r.field === "reveal" || !r._max.changedAt) continue
      const m = out.get(r.entityId) || {}
      m[r.field] = r._max.changedAt.toISOString()
      out.set(r.entityId, m)
    }
  } catch { /* best effort */ }
  return out
}

function assetDTO(a: any, changed: Record<string, string> = {}) {
  return {
    id: a.id, name: a.name, friendlyName: a.friendlyName ?? null, category: a.category, status: a.status,
    make: a.make ?? null, model: a.model ?? null, serial: a.serial ?? null, assetTag: a.assetTag ?? null,
    ipAddress: a.ipAddress ?? null, macAddress: a.macAddress ?? null, room: a.room ?? null,
    locationId: a.locationId, locationName: a.location?.name ?? null,
    clientId: a.location?.clientId ?? null, clientName: a.location?.client?.name ?? null,
    createdAt: a.createdAt.toISOString(), updatedAt: a.updatedAt.toISOString(),
    url: `${PUBLIC_URL()}/assets/${a.id}`,
    fieldChangedAt: changed,
  }
}

async function assetDTOs(rows: any[]) {
  const changed = await fieldChangedAt("asset", rows.map((r) => r.id))
  return rows.map((r) => assetDTO(r, changed.get(r.id)))
}

function credentialDTO(c: any, changed: Record<string, string> = {}) {
  return {
    id: c.id, label: c.label, username: c.username ?? null, url: c.url ?? null, assetId: c.assetId ?? null,
    createdAt: c.createdAt.toISOString(), updatedAt: c.updatedAt.toISOString(),
    passwordChangedAt: changed.password ?? (c.lastRotated ? c.lastRotated.toISOString() : c.createdAt.toISOString()),
    url_dochub: `${PUBLIC_URL()}/clients/${c.clientId}/credentials`,
  }
}

async function credentialDTOs(rows: any[]) {
  const changed = await fieldChangedAt("credential", rows.map((r) => r.id))
  return rows.map((r) => credentialDTO(r, changed.get(r.id)))
}

// ── idempotency + audit ─────────────────────────────────────────────────────

// Serialises concurrent calls carrying the same opId inside this process (the
// app runs as one container). The durable check is the AuditLog lookup.
const inflight = new Map<string, Promise<unknown>>()
async function once<T>(actor: Actor, opId: string, fn: () => Promise<T>, replay: (prior: any) => Promise<T>): Promise<T> {
  const key = `${actor.id}:${opId}`
  while (inflight.has(key)) { try { await inflight.get(key) } catch { /* the other call's error is its own */ } }
  const p = (async () => {
    const prior = await prisma.auditLog.findFirst({
      where: { actorId: actor.id, action: { startsWith: "note." }, metadata: { path: ["opId"], equals: opId } },
      orderBy: { seq: "desc" },
    })
    if (prior) return replay(prior)
    return fn()
  })()
  inflight.set(key, p)
  try { return await p } finally { inflight.delete(key) }
}

async function audit(actor: Actor, a: {
  action: string; entityType: string; entityId: string; clientId: string; summary: string
  source?: NoteSource | null; opId?: string; extra?: Record<string, unknown>
}) {
  await writeAudit({
    action: a.action, actorType: "STAFF", actorId: actor.id, actorLabel: actor.label,
    entityType: a.entityType, entityId: a.entityId, clientId: a.clientId, summary: a.summary,
    metadata: { via: VIA, ...(a.source ? { source: a.source } : {}), ...(a.opId ? { opId: a.opId } : {}), ...(a.extra || {}) },
  })
  // writeAudit swallows its own failures; read it back so the caller can return an auditId for Undo
  const row = await prisma.auditLog.findFirst({
    where: { actorId: actor.id, action: a.action, entityId: a.entityId, ...(a.opId ? { metadata: { path: ["opId"], equals: a.opId } } : {}) },
    orderBy: { seq: "desc" }, select: { id: true },
  })
  return row?.id ?? null
}

async function history(entityType: "asset" | "credential", entityId: string, actor: Actor, changes: Record<string, { old: string | null; new: string | null }>) {
  const data = Object.entries(changes).map(([field, v]) => ({
    entityType, entityId, field,
    oldValue: field === "password" ? null : v.old, newValue: field === "password" ? null : v.new,
    changedBy: actor.label,
  }))
  if (data.length) await prisma.fieldHistory.createMany({ data }).catch(() => {})
}

// ── "enter once" interface / IPAM enrichment (mirrors the asset routes) ─────

async function spawnInterface(assetId: string, clientId: string, locationId: string, ip: string | null, mac: string | null, hostname: string) {
  if (ip || mac) {
    try { await prisma.assetInterface.create({ data: { assetId, name: "Primary", type: "ETHERNET", ipAddress: ip, macAddress: mac, isPrimary: true } }) } catch { /* non-fatal */ }
  }
  if (ip && isIpv4(ip)) {
    try {
      const subnets = await prisma.subnet.findMany({ where: { clientId } })
      const match = subnets.find((s) => s.locationId === locationId && ipInCidr(ip, s.cidr)) ?? subnets.find((s) => ipInCidr(ip, s.cidr))
      if (match) {
        const existing = await prisma.ipAssignment.findUnique({ where: { subnetId_ipAddress: { subnetId: match.id, ipAddress: ip } } })
        if (!existing) await prisma.ipAssignment.create({ data: { subnetId: match.id, ipAddress: ip, assetId, hostname } })
        else if (!existing.assetId) await prisma.ipAssignment.update({ where: { id: existing.id }, data: { assetId, hostname: existing.hostname ?? hostname } })
      }
    } catch { /* non-fatal */ }
  }
}

async function syncInterface(assetId: string, data: Record<string, string | null>) {
  const ipChanged = "ipAddress" in data, macChanged = "macAddress" in data
  if (!ipChanged && !macChanged) return
  try {
    const newIp = data.ipAddress ?? null, newMac = data.macAddress ?? null
    const primary = await prisma.assetInterface.findFirst({ where: { assetId, isPrimary: true } })
    if (primary) {
      await prisma.assetInterface.update({ where: { id: primary.id }, data: { ...(ipChanged && { ipAddress: newIp }), ...(macChanged && { macAddress: newMac }) } })
    } else if (newIp || newMac) {
      await prisma.assetInterface.create({ data: { assetId, name: "Primary", type: "ETHERNET", ipAddress: newIp, macAddress: newMac, isPrimary: true } })
    }
    if (ipChanged && newIp && isIpv4(newIp)) {
      const ex = await prisma.ipAssignment.findFirst({ where: { assetId }, include: { subnet: { select: { cidr: true } } } })
      if (ex && ex.ipAddress !== newIp && ipInCidr(newIp, ex.subnet.cidr)) {
        const clash = await prisma.ipAssignment.findUnique({ where: { subnetId_ipAddress: { subnetId: ex.subnetId, ipAddress: newIp } } })
        if (!clash) await prisma.ipAssignment.update({ where: { id: ex.id }, data: { ipAddress: newIp } })
      }
    }
  } catch (e) {
    console.error("[bff/notes] interface sync failed", assetId, String(e))
  }
}

// ── read ops ────────────────────────────────────────────────────────────────

export async function listClients(actor: Actor, args: any) {
  const scope = await scopeFor(actor)
  const q = typeof args.q === "string" ? args.q.trim().toLowerCase() : ""
  const clients = await prisma.client.findMany({
    where: { isActive: true, ...(scope.all ? {} : { id: { in: scope.clientIds } }) },
    select: { id: true, name: true }, orderBy: { name: "asc" },
  })
  const aliases = await prisma.clientAlias.findMany({ where: { clientId: { in: clients.map((c) => c.id) } }, select: { alias: true, clientId: true } })
  const byClient = new Map<string, string[]>()
  for (const a of aliases) byClient.set(a.clientId, [...(byClient.get(a.clientId) || []), a.alias])
  let out = clients.map((c) => ({ id: c.id, name: c.name, aliases: byClient.get(c.id) || [] }))
  if (q) out = out.filter((c) => c.name.toLowerCase().includes(q) || q.includes(c.name.toLowerCase()) || c.aliases.some((al) => al.includes(q) || q.includes(al)))
  return { clients: out }
}

export async function getClient(actor: Actor, args: any) {
  const c = await requireClient(actor, args.clientId)
  const locations = await prisma.location.findMany({ where: { clientId: c.id, isActive: true }, select: { id: true, name: true }, orderBy: { createdAt: "asc" } })
  return { client: c, locations, categories: [...ASSET_CATEGORIES] }
}

export async function matchAssets(actor: Actor, args: any) {
  const c = await requireClient(actor, args.clientId)
  const ids = (args.identifiers && typeof args.identifiers === "object" ? args.identifiers : {}) as Identifiers
  for (const k of Object.keys(ids) as (keyof Identifiers)[]) {
    if (!Array.isArray(ids[k])) throw new BffError(400, "invalid", `identifiers.${k} must be an array`)
  }
  const rows = await prisma.asset.findMany({
    where: { location: { clientId: c.id }, status: { notIn: GONE_STATUSES as any } },
    include: { ...ASSET_INCLUDE, interfaces: { select: { ipAddress: true, macAddress: true } } },
    take: 5000,
  })
  const matchable: MatchableAsset[] = rows.map((r: any) => ({
    id: r.id, name: r.name, friendlyName: r.friendlyName, model: r.model, serial: r.serial, assetTag: r.assetTag,
    ipAddress: r.ipAddress, macAddress: r.macAddress,
    ifaceIps: r.interfaces.map((i: any) => i.ipAddress).filter(Boolean), ifaceMacs: r.interfaces.map((i: any) => i.macAddress).filter(Boolean),
  }))
  const results = matchIdentifiers(matchable, ids)
  const used = new Set(results.flatMap((r) => r.candidates.map((x) => x.assetId)))
  const dtos = new Map((await assetDTOs(rows.filter((r) => used.has(r.id)))).map((d) => [d.id, d]))
  return {
    results: results.map((r) => ({
      type: r.type, value: r.value,
      candidates: r.candidates.map((x) => ({ asset: dtos.get(x.assetId)!, score: x.score, matchedOn: x.matchedOn })),
    })),
  }
}

export async function getAssets(actor: Actor, args: any) {
  const ids = Array.isArray(args.assetIds) ? args.assetIds.filter((x: unknown) => typeof x === "string").slice(0, 200) : null
  if (!ids) throw new BffError(400, "invalid", "assetIds must be an array")
  const scope = await scopeFor(actor)
  const rows = await prisma.asset.findMany({ where: { id: { in: ids } }, include: ASSET_INCLUDE })
  const ok = rows.filter((r: any) => allows(scope, r.location.clientId) && !GONE_STATUSES.includes(r.status))
  const dtos = new Map((await assetDTOs(ok)).map((d) => [d.id, d]))
  return { assets: ids.map((id: string) => dtos.get(id) ?? null) }
}

// ── asset writes ────────────────────────────────────────────────────────────

async function assetResult(id: string, auditId: string | null) {
  const a = await prisma.asset.findUnique({ where: { id }, include: ASSET_INCLUDE })
  if (!a) throw new BffError(404, "not_found", "Asset not found")
  return { asset: (await assetDTOs([a]))[0], auditId }
}

export async function createAsset(actor: Actor, args: any) {
  const opId = requireIdempotencyKey(args.idempotencyKey)
  const source = parseSource(args.source)
  const c = await requireClient(actor, args.clientId)
  const fields = sanitizeAssetFields(args.fields, "create")
  return once(actor, opId, async () => {
    if (typeof args.locationId !== "string") throw new BffError(400, "invalid", "locationId is required")
    const loc = await prisma.location.findFirst({ where: { id: args.locationId, clientId: c.id, isActive: true }, select: { id: true } })
    if (!loc) throw new BffError(422, "wrong_client_location", "Location does not belong to this client")
    // never create a second record for a device DocHub already has
    const dupIds = await findAssetIdsByNormalised(normSerial(fields.serial), normMac(fields.macAddress), { clientId: c.id })
    if (dupIds.length) {
      const dups = await prisma.asset.findMany({ where: { id: { in: dupIds }, status: { notIn: GONE_STATUSES as any } }, include: ASSET_INCLUDE })
      if (dups.length) throw new BffError(409, "duplicate", "An asset with this serial or MAC already exists for this client", { current: (await assetDTOs(dups))[0] })
    }
    const a = await prisma.asset.create({
      data: {
        locationId: loc.id, name: fields.name!, category: (fields.category || "OTHER") as any,
        friendlyName: fields.friendlyName ?? null, make: fields.make ?? null, model: fields.model ?? null,
        serial: fields.serial ?? null, assetTag: fields.assetTag ?? null, ipAddress: fields.ipAddress ?? null,
        macAddress: fields.macAddress ?? null, room: fields.room ?? null,
        notes: args.appendNote ? buildNoteLine(args.appendNote, source, actor.email) : null,
        dataSource: "NOTE_APP",
      },
    })
    await spawnInterface(a.id, c.id, loc.id, a.ipAddress, a.macAddress, a.friendlyName || a.name)
    const auditId = await audit(actor, {
      action: "note.asset.create", entityType: "asset", entityId: a.id, clientId: c.id, source, opId,
      summary: `Created asset "${a.name}" from note "${source.noteTitle}"`,
      extra: { after: fields, afterUpdatedAt: a.updatedAt.toISOString() },
    })
    await writeActivity({ clientId: c.id, staffUserId: actor.id, eventType: "ASSET_ADDED", title: `Asset added: ${a.name}`, body: `From note "${source.noteTitle}"` }).catch(() => {})
    return assetResult(a.id, auditId)
  }, (prior) => assetResult(prior.entityId, prior.id))
}


/**
 * The note's client must own the asset. Required on asset writes: the actor's own client scope
 * is not enough (an admin may write every client, but a note filed under one client must never
 * change another client's device).
 */
async function requireAssetForClient(actor: Actor, assetId: unknown, clientId: unknown) {
  if (typeof clientId !== "string" || !clientId) throw new BffError(400, "invalid", "clientId is required")
  const c = await requireClient(actor, clientId)
  const a = await requireAsset(actor, assetId)
  if (a.location.clientId !== c.id) throw new BffError(422, "wrong_client_asset", "Asset does not belong to this client")
  return a
}

export async function updateAsset(actor: Actor, args: any) {
  const opId = requireIdempotencyKey(args.idempotencyKey)
  const source = parseSource(args.source)
  const patch = sanitizeAssetFields(args.patch ?? {}, "update")
  return once(actor, opId, async () => {
    const a = await requireAssetForClient(actor, args.assetId, args.clientId)
    if (!sameInstant(args.baseUpdatedAt, a.updatedAt)) {
      throw new BffError(409, "conflict", "The asset changed in DocHub since you reviewed it", { current: (await assetDTOs([a]))[0] })
    }
    const data: Record<string, any> = {}
    const changes: Record<string, { old: string | null; new: string | null }> = {}
    for (const [k, v] of Object.entries(patch)) {
      const old = (a as any)[k] ?? null
      if ((old ?? null) === (v ?? null)) continue
      data[k] = v; changes[k] = { old, new: v }
    }
    if (args.appendNote) {
      const line = buildNoteLine(args.appendNote, source, actor.email)
      data.notes = (a.notes ? a.notes + "\n" : "") + line
      changes.notes = { old: a.notes ?? null, new: data.notes }
    }
    if (!Object.keys(data).length) throw new BffError(422, "no_change", "Nothing to change — DocHub already holds these values")
    // compare-and-set on updatedAt so a write that raced in between still 409s
    const res = await prisma.asset.updateMany({ where: { id: a.id, updatedAt: a.updatedAt }, data })
    if (res.count !== 1) {
      const cur = await prisma.asset.findUnique({ where: { id: a.id }, include: ASSET_INCLUDE })
      throw new BffError(409, "conflict", "The asset changed in DocHub since you reviewed it", { current: cur ? (await assetDTOs([cur]))[0] : null })
    }
    const after = await prisma.asset.findUnique({ where: { id: a.id }, select: { updatedAt: true } })
    await history("asset", a.id, actor, Object.fromEntries(Object.entries(changes).filter(([k]) => k !== "notes")))
    await syncInterface(a.id, data)
    const before = Object.fromEntries(Object.entries(changes).map(([k, v]) => [k, v.old]))
    const afterVals = Object.fromEntries(Object.entries(changes).map(([k, v]) => [k, v.new]))
    const auditId = await audit(actor, {
      action: "note.asset.update", entityType: "asset", entityId: a.id, clientId: a.location.clientId, source, opId,
      summary: `Updated ${Object.keys(changes).join(", ")} on "${a.name}" from note "${source.noteTitle}"`,
      extra: { before, after: afterVals, afterUpdatedAt: after!.updatedAt.toISOString() },
    })
    await writeActivity({ clientId: a.location.clientId, staffUserId: actor.id, eventType: "TECH_NOTE", title: `Asset updated from note: ${a.name}`, body: Object.keys(changes).join(", ") }).catch(() => {})
    return assetResult(a.id, auditId)
  }, (prior) => assetResult(prior.entityId, prior.id))
}

export async function linkAsset(actor: Actor, args: any) {
  const source = parseSource(args.source)
  const a = await requireAssetForClient(actor, args.assetId, args.clientId)
  const existing = await prisma.auditLog.findFirst({
    where: { action: "note.asset.link", entityId: a.id, metadata: { path: ["source", "noteId"], equals: source.noteId } },
    select: { id: true },
  })
  if (!existing) {
    await audit(actor, {
      action: "note.asset.link", entityType: "asset", entityId: a.id, clientId: a.location.clientId, source,
      summary: `Linked asset "${a.name}" to note "${source.noteTitle}"`,
    })
  }
  return { ok: true }
}

// ── credentials ─────────────────────────────────────────────────────────────

function plain(c: any): PlainCred {
  let password: string | null = null
  try { password = c.encryptedPassword ? decrypt(c.encryptedPassword) : null } catch { password = null }
  return { id: c.id, label: c.label, username: c.username, url: c.url, assetId: c.assetId, password }
}

export async function compareCredentials(actor: Actor, args: any) {
  const c = await requireClient(actor, args.clientId)
  const assetId = typeof args.assetId === "string" && args.assetId ? args.assetId : null
  if (assetId) {
    const a = await requireAsset(actor, assetId)
    if (a.location.clientId !== c.id) throw new BffError(422, "wrong_client_asset", "Asset does not belong to this client")
  }
  if (!Array.isArray(args.items) || args.items.length > 50) throw new BffError(400, "invalid", "items must be an array (max 50)")
  const items: CompareItem[] = args.items.map((i: any, n: number) => ({
    ref: typeof i?.ref === "string" ? i.ref.slice(0, 100) : String(n),
    label: typeof i?.label === "string" ? i.label : null, username: typeof i?.username === "string" ? i.username : null,
    password: typeof i?.password === "string" && i.password ? i.password : null, url: typeof i?.url === "string" ? i.url : null,
  }))
  const rows = await prisma.credential.findMany({ where: { clientId: c.id, isRetired: false }, take: 1000 })
  const creds = rows.map(plain)
  const byId = new Map(rows.map((r) => [r.id, r]))
  const results = []
  for (const it of items) {
    const r = compareOne(it, creds, assetId)
    const ids = [...new Set([r.matchId, ...r.candidateIds].filter(Boolean) as string[])]
    const dtos = new Map((await credentialDTOs(ids.map((id) => byId.get(id)))).map((d) => [d.id, d]))
    results.push({ ref: it.ref, state: r.state, match: r.matchId ? dtos.get(r.matchId) ?? null : null, candidates: r.candidateIds.map((id) => dtos.get(id)!).filter(Boolean) })
  }
  await audit(actor, {
    action: "note.credential.compare", entityType: "client", entityId: c.id, clientId: c.id,
    summary: `Compared ${items.length} credential(s) from Note`,
    extra: { states: results.map((r) => r.state) },
  })
  return { results }
}

export async function revealCredential(actor: Actor, args: any) {
  const c = await requireCredential(actor, args.credentialId)
  if (actor.role !== "ADMIN" && !(actor.role === "TECH" && c.allowTechReveal)) {
    throw new BffError(403, "forbidden", "Your DocHub role can't reveal this credential")
  }
  let password: string
  try { password = decrypt(c.encryptedPassword) } catch { throw new BffError(500, "error", "Credential could not be decrypted") }
  await logReveal({ entityId: c.id, actor: actor.label, actorId: actor.id, clientId: c.clientId, source: "note-app" })
  return { password }
}

async function credResult(id: string, auditId: string | null) {
  const c = await prisma.credential.findUnique({ where: { id } })
  if (!c) throw new BffError(404, "not_found", "Credential not found")
  return { credential: (await credentialDTOs([c]))[0], auditId }
}

const credStr = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null)

export async function createCredential(actor: Actor, args: any) {
  const opId = requireIdempotencyKey(args.idempotencyKey)
  const source = parseSource(args.source)
  const c = await requireClient(actor, args.clientId)
  const password = typeof args.password === "string" ? args.password : ""
  if (!password) throw new BffError(400, "invalid", "password is required")
  const label = credStr(args.label, 200)
  if (!label) throw new BffError(400, "invalid", "label is required")
  return once(actor, opId, async () => {
    let assetId: string | null = null
    if (typeof args.assetId === "string" && args.assetId) {
      const a = await requireAsset(actor, args.assetId)
      if (a.location.clientId !== c.id) throw new BffError(422, "wrong_client_asset", "Asset does not belong to this client")
      assetId = a.id
    }
    const cred = await prisma.credential.create({
      data: { clientId: c.id, assetId, label, username: credStr(args.username, 200), url: credStr(args.url, 500), encryptedPassword: encrypt(password), dataSource: "NOTE_APP" },
    })
    const auditId = await audit(actor, {
      action: "note.credential.create", entityType: "credential", entityId: cred.id, clientId: c.id, source, opId,
      summary: `Created credential "${label}" from note "${source.noteTitle}"`,
      extra: { afterUpdatedAt: cred.updatedAt.toISOString() },
    })
    return credResult(cred.id, auditId)
  }, (prior) => credResult(prior.entityId, prior.id))
}

export async function updateCredential(actor: Actor, args: any) {
  const opId = requireIdempotencyKey(args.idempotencyKey)
  const source = parseSource(args.source)
  return once(actor, opId, async () => {
    const c = await requireCredential(actor, args.credentialId)
    if (!sameInstant(args.baseUpdatedAt, c.updatedAt)) {
      throw new BffError(409, "conflict", "The credential changed in DocHub since you reviewed it", { current: (await credentialDTOs([c]))[0] })
    }
    const data: Record<string, any> = {}
    const changes: Record<string, { old: string | null; new: string | null }> = {}
    if (typeof args.password === "string" && args.password) {
      let same = false
      try { same = decrypt(c.encryptedPassword) === args.password } catch { /* treat as different */ }
      if (!same) { data.encryptedPassword = encrypt(args.password); data.lastRotated = new Date(); changes.password = { old: null, new: null } }
    }
    const username = args.username === undefined ? undefined : credStr(args.username, 200)
    if (username !== undefined && username !== (c.username ?? null)) { data.username = username; changes.username = { old: c.username ?? null, new: username } }
    if (!Object.keys(data).length) throw new BffError(422, "no_change", "Nothing to change — DocHub already holds these values")
    const res = await prisma.credential.updateMany({ where: { id: c.id, updatedAt: c.updatedAt }, data })
    if (res.count !== 1) throw new BffError(409, "conflict", "The credential changed in DocHub since you reviewed it")
    const after = await prisma.credential.findUnique({ where: { id: c.id }, select: { updatedAt: true } })
    await history("credential", c.id, actor, changes)
    // before-image is sealed: the audit log must never hold a plaintext password
    const beforeSealed = encrypt(JSON.stringify({ encryptedPassword: c.encryptedPassword, lastRotated: c.lastRotated?.toISOString() ?? null, username: c.username ?? null, fields: Object.keys(changes) }))
    const auditId = await audit(actor, {
      action: "note.credential.update", entityType: "credential", entityId: c.id, clientId: c.clientId, source, opId,
      summary: `Updated ${Object.keys(changes).join(", ")} on credential "${c.label}" from note "${source.noteTitle}"`,
      extra: { fields: Object.keys(changes), beforeSealed, afterUpdatedAt: after!.updatedAt.toISOString() },
    })
    return credResult(c.id, auditId)
  }, (prior) => credResult(prior.entityId, prior.id))
}


// ── label photo → asset attachment ──────────────────────────────────────────

export const ATTACH_MAX_BYTES = 15 * 1024 * 1024
const ATTACH_MIMES = ["image/jpeg", "image/png", "image/webp", "image/gif", "application/pdf"]

const sha256 = (b: Buffer) => createHash("sha256").update(b).digest("hex")

function attachmentDTO(a: any, deduped: boolean) {
  return { id: a.id, url: `${PUBLIC_URL()}/api/attachments/${a.id}`, deduped, filename: a.originalName, size: a.size }
}

/** An existing live attachment on this asset with the same bytes (only same-size files are read). */
async function findSameFile(assetId: string, size: number, hash: string) {
  const rows = await prisma.clientAttachment.findMany({
    where: { assetId, size, supersededById: null }, select: { id: true, storageName: true, originalName: true, size: true }, take: 50,
  })
  for (const r of rows) {
    try { if (sha256(await readFile(path.join(UPLOAD_DIR, path.basename(r.storageName)))) === hash) return r } catch { /* missing file */ }
  }
  return null
}

export async function attachFile(actor: Actor, args: any) {
  const opId = requireIdempotencyKey(args.idempotencyKey)
  const source = parseSource(args.source)
  const mime = typeof args.mimeType === "string" ? args.mimeType.toLowerCase().trim() : ""
  if (!ATTACH_MIMES.includes(mime)) throw new BffError(422, "unsupported_type", "Only JPEG, PNG, WebP, GIF or PDF can be attached")
  const filename = (typeof args.filename === "string" ? path.basename(args.filename) : "").replace(/[\u0000-\u001f]/g, "").slice(0, 200) || "label-photo"
  if (typeof args.contentBase64 !== "string" || !args.contentBase64) throw new BffError(400, "invalid", "contentBase64 is required")
  if (args.contentBase64.length > Math.ceil(ATTACH_MAX_BYTES / 3) * 4 + 4) throw new BffError(413, "too_large", "File is larger than 15 MB")
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(args.contentBase64)) throw new BffError(400, "invalid", "contentBase64 is not valid base64")
  const buf = Buffer.from(args.contentBase64, "base64")
  if (!buf.length) throw new BffError(400, "invalid", "File is empty")
  if (buf.length > ATTACH_MAX_BYTES) throw new BffError(413, "too_large", "File is larger than 15 MB")
  const hash = sha256(buf)
  if (typeof args.sha256 !== "string" || args.sha256.toLowerCase() !== hash) throw new BffError(400, "sha256_mismatch", "sha256 does not match the decoded bytes")

  return once(actor, opId, async () => {
    const a = await requireAssetForClient(actor, args.assetId, args.clientId)
    const clientId = a.location.clientId
    const existing = await findSameFile(a.id, buf.length, hash)
    if (existing) {
      // still record the link so "Mentioned in notes" shows it, but no new row
      await audit(actor, {
        action: "note.asset.attach", entityType: "asset", entityId: a.id, clientId, source, opId,
        summary: `Label photo from note "${source.noteTitle}" already on "${a.name}"`,
        extra: { attachmentId: existing.id, sha256: hash, filename, deduped: true },
      })
      return { attachment: attachmentDTO(existing, true) }
    }
    const stored = await storeUploadedFile(new File([new Uint8Array(buf)], filename, { type: mime }), {
      clientId, assetId: a.id, locationId: null,
    }, `From note "${source.noteTitle}"`.slice(0, 500))
    if (isStoreError(stored)) throw new BffError(stored.status, stored.status === 422 ? "rejected" : "invalid", stored.error)
    const att = stored.attachment
    // magic bytes must agree with the claimed type family (no "image/png" that is really HTML)
    const det = String(att.detectedMime || "")
    if (!ATTACH_MIMES.includes(det)) {
      await prisma.clientAttachment.delete({ where: { id: att.id } }).catch(() => {})
      await unlink(path.join(UPLOAD_DIR, path.basename(att.storageName))).catch(() => {})
      throw new BffError(422, "unsupported_type", "File content is not an image or PDF")
    }
    const auditId = await audit(actor, {
      action: "note.asset.attach", entityType: "asset", entityId: a.id, clientId, source, opId,
      summary: `Attached "${filename}" to "${a.name}" from note "${source.noteTitle}"`,
      extra: { attachmentId: att.id, sha256: hash, filename, deduped: false },
    })
    return { attachment: attachmentDTO(att, false), auditId }
  }, async (prior) => {
    const id = (prior.metadata as any)?.attachmentId
    const att = id ? await prisma.clientAttachment.findUnique({ where: { id } }) : null
    if (!att) throw new BffError(409, "conflict", "This attachment was removed after it was added")
    return { attachment: attachmentDTO(att, !!(prior.metadata as any)?.deduped), auditId: prior.id }
  })
}

async function undoAttach(actor: Actor, row: any) {
  const meta = (row.metadata || {}) as any
  if (meta.deduped) throw new BffError(409, "conflict", "Nothing to undo — the photo was already on the device")
  await requireAsset(actor, row.entityId)
  const att = meta.attachmentId ? await prisma.clientAttachment.findUnique({ where: { id: meta.attachmentId } }) : null
  if (!att || att.assetId !== row.entityId) throw new BffError(409, "conflict", "The attachment was already removed or moved")
  await prisma.clientAttachment.delete({ where: { id: att.id } })
  await unlink(path.join(UPLOAD_DIR, path.basename(att.storageName))).catch(() => {})
}

// ── undo ────────────────────────────────────────────────────────────────────

const UNDOABLE = ["note.asset.create", "note.asset.update", "note.asset.attach", "note.credential.create", "note.credential.update"]

export async function undo(actor: Actor, args: any) {
  if (typeof args.auditId !== "string" || !args.auditId) throw new BffError(400, "invalid", "auditId is required")
  const row = await prisma.auditLog.findUnique({ where: { id: args.auditId } })
  if (!row || !UNDOABLE.includes(row.action) || !row.entityId) throw new BffError(404, "not_found", "Nothing to undo for this id")
  if (row.actorId !== actor.id && actor.role !== "ADMIN") throw new BffError(403, "forbidden", "Only the person who made this change (or an admin) can undo it")
  const meta = (row.metadata || {}) as any
  const prior = await prisma.auditLog.findFirst({ where: { action: "note.undo", metadata: { path: ["undoOf"], equals: row.id } }, select: { id: true } })
  if (prior) throw new BffError(409, "already_undone", "This change was already undone")
  if (row.action === "note.asset.attach") {
    await undoAttach(actor, row)
    await audit(actor, { action: "note.undo", entityType: "asset", entityId: row.entityId, clientId: row.clientId || "", summary: "Removed label photo attached from Note", extra: { undoOf: row.id } })
    return { ok: true }
  }
  const afterAt = meta.afterUpdatedAt ? new Date(meta.afterUpdatedAt) : null
  if (!afterAt) throw new BffError(409, "conflict", "This change can't be undone (no after-stamp)")
  const changedSince = () => new BffError(409, "conflict", "The record changed in DocHub after this write — undo it by hand")

  if (row.action.startsWith("note.asset.")) {
    const a = await requireAsset(actor, row.entityId)
    let data: Record<string, any>
    if (row.action === "note.asset.create") data = { status: "RETIRED" } // archive, never delete
    else data = { ...(meta.before || {}) }
    const res = await prisma.asset.updateMany({ where: { id: a.id, updatedAt: afterAt }, data })
    if (res.count !== 1) throw changedSince()
    if (row.action === "note.asset.update") {
      const after = (meta.after || {}) as Record<string, string | null>
      await history("asset", a.id, actor, Object.fromEntries(Object.keys(data).filter((k) => k !== "notes").map((k) => [k, { old: after[k] ?? null, new: data[k] ?? null }])))
      await syncInterface(a.id, Object.fromEntries(Object.entries(data).filter(([k]) => k === "ipAddress" || k === "macAddress")))
    } else {
      await history("asset", a.id, actor, { status: { old: a.status, new: "RETIRED" } })
    }
  } else {
    const c = await requireCredential(actor, row.entityId)
    let data: Record<string, any>
    if (row.action === "note.credential.create") data = { isRetired: true }
    else {
      let b: any
      try { b = JSON.parse(decrypt(meta.beforeSealed)) } catch { throw new BffError(500, "error", "Before-image unreadable") }
      data = {}
      if ((b.fields || []).includes("password")) { data.encryptedPassword = b.encryptedPassword; data.lastRotated = b.lastRotated ? new Date(b.lastRotated) : null }
      if ((b.fields || []).includes("username")) data.username = b.username
    }
    const res = await prisma.credential.updateMany({ where: { id: c.id, updatedAt: afterAt }, data })
    if (res.count !== 1) throw changedSince()
  }
  await audit(actor, {
    action: "note.undo", entityType: row.entityType || "asset", entityId: row.entityId, clientId: row.clientId || "",
    summary: `Undid ${row.action.replace("note.", "")} from Note`, extra: { undoOf: row.id },
  })
  return { ok: true }
}

// ── "Mentioned in notes" (asset page) ───────────────────────────────────────

export async function noteMentionsForAsset(assetId: string) {
  const rows = await prisma.auditLog.findMany({
    where: { entityType: "asset", entityId: assetId, action: { startsWith: "note.asset." }, metadata: { path: ["via"], equals: VIA } },
    orderBy: { seq: "desc" }, take: 200,
    select: { id: true, at: true, action: true, actorLabel: true, metadata: true },
  })
  const byNote = new Map<string, { noteId: string; title: string; url: string | null; notebook: string | null; lastAt: string; who: string; actions: string[] }>()
  for (const r of rows) {
    const s = (r.metadata as any)?.source
    if (!s?.noteId) continue
    const kind = r.action.replace("note.asset.", "")
    const cur = byNote.get(s.noteId)
    if (cur) { if (!cur.actions.includes(kind)) cur.actions.push(kind); continue }
    byNote.set(s.noteId, {
      noteId: s.noteId, title: s.noteTitle || "Untitled note",
      url: typeof s.noteUrl === "string" && /^https:\/\//.test(s.noteUrl) ? s.noteUrl : null,
      notebook: s.notebookName ?? null, lastAt: r.at.toISOString(), who: r.actorLabel.replace(/ via Note$/, ""), actions: [kind],
    })
  }
  return [...byNote.values()]
}
