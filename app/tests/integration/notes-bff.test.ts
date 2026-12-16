/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, beforeAll } from "vitest"
import { createHash } from "node:crypto"
import { prisma } from "@/lib/prisma"
import { encrypt } from "@/lib/crypto"
import { signNotes } from "@/lib/notes-bff/hmac"
import { noteMentionsForAsset } from "@/lib/notes-bff/ops"
import { POST } from "@/app/api/bff/notes/route"

const SECRET = "integration-secret"
const RUN = Date.now().toString(36)
const ADMIN = `bff-admin-${RUN}@example.invalid`
const TECH = `bff-tech-${RUN}@example.invalid`
const src = (n = "note-1") => ({ noteId: `${n}-${RUN}`, noteTitle: "Acme site visit", noteUrl: `https://notes.example.invalid/notes?n=${n}`, noteUpdatedAt: new Date().toISOString(), notebookName: "Acme" })
let key = 0
const op = () => `test-op-${RUN}-${++key}`

async function call(body: any, opts: { ts?: number; secret?: string } = {}) {
  const raw = JSON.stringify(body)
  const ts = opts.ts ?? Date.now()
  const res = await POST(new Request("http://x/api/bff/notes", {
    method: "POST", body: raw,
    headers: { "x-notes-timestamp": String(ts), "x-notes-signature": signNotes(opts.secret ?? SECRET, ts, raw) },
  }))
  return { status: res.status, json: (await res.json()) as any }
}

let clientA: string, clientB: string, locA: string, locB: string, assetB: string, techId: string

beforeAll(async () => {
  // ── refuse to run anywhere but the throwaway DB ──
  const [{ db }] = await prisma.$queryRaw<{ db: string }[]>`SELECT current_database() AS db`
  const sentinel = await prisma.appSetting.findUnique({ where: { key: "test:sentinel" } })
  if (db !== "dochub_test" || !sentinel) throw new Error(`REFUSING: not the sentinel test DB (db=${db})`)

  const a = await prisma.client.create({ data: { name: `ZZ BFF Test A ${RUN}` } })
  const b = await prisma.client.create({ data: { name: `ZZ BFF Test B ${RUN}` } })
  clientA = a.id; clientB = b.id
  locA = (await prisma.location.create({ data: { clientId: a.id, name: "Main" } })).id
  locB = (await prisma.location.create({ data: { clientId: b.id, name: "Main" } })).id
  assetB = (await prisma.asset.create({ data: { locationId: locB, name: "B-SWITCH", serial: "BSW-99887" } })).id
  await prisma.staffUser.create({ data: { email: ADMIN, role: "ADMIN" } })
  techId = (await prisma.staffUser.create({ data: { email: TECH, role: "TECH" } })).id
  await prisma.staffClientAssignment.create({ data: { staffUserId: techId, clientId: a.id } })
})

describe("guard rails", () => {
  it("runs on the sentinel DB", async () => {
    const s = await prisma.appSetting.findUnique({ where: { key: "test:sentinel" } })
    expect(s).toBeTruthy()
  })
  it("rejects a bad signature and a stale (replayed) timestamp", async () => {
    expect((await call({ op: "listClients", actorEmail: ADMIN }, { secret: "nope" })).status).toBe(401)
    expect((await call({ op: "listClients", actorEmail: ADMIN }, { ts: Date.now() - 120_000 })).status).toBe(401)
  })
  it("rejects an unknown actor and an unknown op", async () => {
    expect((await call({ op: "listClients", actorEmail: "nobody@example.invalid" })).status).toBe(403)
    expect((await call({ op: "dropTables", actorEmail: ADMIN })).json.code).toBe("unknown_op")
  })
})

describe("assets", () => {
  let created: any
  it("refuses a location from another client", async () => {
    const r = await call({ op: "createAsset", actorEmail: ADMIN, clientId: clientA, locationId: locB, fields: { name: "X" }, idempotencyKey: op(), source: src() })
    expect(r.status).toBe(422); expect(r.json.code).toBe("wrong_client_location")
  })
  it("creates once per idempotency key", async () => {
    const k = op()
    const body = { op: "createAsset", actorEmail: ADMIN, clientId: clientA, locationId: locA, fields: { name: "FRONT-PC1", category: "COMPUTER", serial: "CN-8B1K0Q", macAddress: "001a2b3c4d5e", ipAddress: "10.0.1.20" }, idempotencyKey: k, source: src() }
    const r1 = await call(body); const r2 = await call(body)
    expect(r1.status).toBe(200); expect(r2.status).toBe(200)
    expect(r2.json.asset.id).toBe(r1.json.asset.id)
    expect(r1.json.auditId).toBeTruthy()
    expect(r1.json.asset.macAddress).toBe("00:1A:2B:3C:4D:5E")
    expect(await prisma.asset.count({ where: { location: { clientId: clientA }, name: "FRONT-PC1" } })).toBe(1)
    created = r1.json.asset
  })
  it("refuses a duplicate serial (normalised)", async () => {
    const r = await call({ op: "createAsset", actorEmail: ADMIN, clientId: clientA, locationId: locA, fields: { name: "Other", serial: "cn8b1k0q" }, idempotencyKey: op(), source: src() })
    expect(r.status).toBe(409); expect(r.json.code).toBe("duplicate"); expect(r.json.current.id).toBe(created.id)
  })
  it("a MAC-only create is not a duplicate of a device without a serial", async () => {
    await prisma.asset.create({ data: { locationId: locA, name: "NO-SERIAL-PRINTER" } })
    const r = await call({ op: "createAsset", actorEmail: ADMIN, clientId: clientA, locationId: locA, fields: { name: "SW-1", macAddress: "74:AC:B9:12:3E:F0" }, idempotencyKey: op(), source: src() })
    expect(r.status).toBe(200)
    const again = await call({ op: "createAsset", actorEmail: ADMIN, clientId: clientA, locationId: locA, fields: { name: "SW-1b", macAddress: "74-ac-b9-12-3e-f0" }, idempotencyKey: op(), source: src() })
    expect(again.status).toBe(409); expect(again.json.current.id).toBe(r.json.asset.id)
  })
  it("matches by normalised serial and MAC", async () => {
    const r = await call({ op: "matchAssets", actorEmail: ADMIN, clientId: clientA, identifiers: { serials: ["cn 8b1k0q"], macs: ["00-1A-2B-3C-4D-5E"] } })
    expect(r.json.results[0].candidates[0].asset.id).toBe(created.id)
    expect(r.json.results[1].candidates[0].matchedOn).toContain("mac-exact")
  })
  it("refuses model-injected status / locationId", async () => {
    const r = await call({ op: "updateAsset", actorEmail: ADMIN, clientId: clientA, assetId: created.id, baseUpdatedAt: created.updatedAt, patch: { status: "RETIRED", locationId: locB }, idempotencyKey: op(), source: src() })
    expect(r.status).toBe(422); expect(r.json.code).toBe("field_not_allowed")
    expect((await prisma.asset.findUnique({ where: { id: created.id } }))!.status).toBe("ACTIVE")
  })
  it("refuses a plaintext secret in appendNote", async () => {
    const r = await call({ op: "updateAsset", actorEmail: ADMIN, clientId: clientA, assetId: created.id, baseUpdatedAt: created.updatedAt, patch: {}, appendNote: "admin password: Hunter22!", idempotencyKey: op(), source: src() })
    expect(r.status).toBe(422); expect(r.json.code).toBe("plaintext_secret")
  })
  it("409s on a stale baseUpdatedAt and returns current", async () => {
    const r = await call({ op: "updateAsset", actorEmail: ADMIN, clientId: clientA, assetId: created.id, baseUpdatedAt: "2020-01-01T00:00:00.000Z", patch: { room: "Closet" }, idempotencyKey: op(), source: src() })
    expect(r.status).toBe(409); expect(r.json.current.id).toBe(created.id)
  })
  it("updates, reports fieldChangedAt, then undo restores; second undo refused", async () => {
    const r = await call({ op: "updateAsset", actorEmail: ADMIN, clientId: clientA, assetId: created.id, baseUpdatedAt: created.updatedAt, patch: { ipAddress: "10.0.1.21", room: "Front" }, appendNote: "Replaced NIC", idempotencyKey: op(), source: src() })
    expect(r.status).toBe(200)
    expect(r.json.asset.ipAddress).toBe("10.0.1.21")
    expect(r.json.asset.fieldChangedAt.ipAddress).toBeTruthy()
    const u = await call({ op: "undo", actorEmail: ADMIN, auditId: r.json.auditId })
    expect(u.status).toBe(200)
    const a = await prisma.asset.findUnique({ where: { id: created.id } })
    expect(a!.ipAddress).toBe("10.0.1.20"); expect(a!.room).toBeNull(); expect(a!.notes).toBeNull()
    const u2 = await call({ op: "undo", actorEmail: ADMIN, auditId: r.json.auditId })
    expect(u2.status).toBe(409); expect(u2.json.code).toBe("already_undone")
  })
  it("refuses undo after a conflicting DocHub edit", async () => {
    const cur = await prisma.asset.findUnique({ where: { id: created.id } })
    const r = await call({ op: "updateAsset", actorEmail: ADMIN, clientId: clientA, assetId: created.id, baseUpdatedAt: cur!.updatedAt.toISOString(), patch: { room: "Lab" }, idempotencyKey: op(), source: src() })
    expect(r.status).toBe(200)
    await prisma.asset.update({ where: { id: created.id }, data: { model: "edited in DocHub" } })
    const u = await call({ op: "undo", actorEmail: ADMIN, auditId: r.json.auditId })
    expect(u.status).toBe(409); expect(u.json.code).toBe("conflict")
  })
  it("link is audit-only and shows under Mentioned in notes", async () => {
    const r = await call({ op: "linkAsset", actorEmail: ADMIN, clientId: clientA, assetId: created.id, source: src("note-2") })
    expect(r.status).toBe(200)
    const m = await noteMentionsForAsset(created.id)
    expect(m.map((x) => x.noteId)).toEqual(expect.arrayContaining([`note-1-${RUN}`, `note-2-${RUN}`]))
  })
})

describe("note client must own the asset", () => {
  it("an ADMIN can't change client B's asset from a note filed under client A", async () => {
    const b = await prisma.asset.findUnique({ where: { id: assetB } })
    const u = await call({ op: "updateAsset", actorEmail: ADMIN, clientId: clientA, assetId: assetB, baseUpdatedAt: b!.updatedAt.toISOString(), patch: { room: "x" }, idempotencyKey: op(), source: src() })
    expect(u.status).toBe(422); expect(u.json.code).toBe("wrong_client_asset")
    const n = await call({ op: "updateAsset", actorEmail: ADMIN, assetId: assetB, baseUpdatedAt: b!.updatedAt.toISOString(), patch: { room: "x" }, idempotencyKey: op(), source: src() })
    expect(n.status).toBe(400)
    expect((await prisma.asset.findUnique({ where: { id: assetB } }))!.room).toBe(b!.room)
  })
})

describe("client scope (TECH assigned to A only)", () => {
  it("can't see or write client B's asset", async () => {
    const g = await call({ op: "getAssets", actorEmail: TECH, assetIds: [assetB] })
    expect(g.json.assets).toEqual([null])
    const b = await prisma.asset.findUnique({ where: { id: assetB } })
    const u = await call({ op: "updateAsset", actorEmail: TECH, clientId: clientB, assetId: assetB, baseUpdatedAt: b!.updatedAt.toISOString(), patch: { room: "x" }, idempotencyKey: op(), source: src() })
    expect(u.status).toBe(403)
    expect((await call({ op: "matchAssets", actorEmail: TECH, clientId: clientB, identifiers: {} })).status).toBe(403)
  })
})

describe("credentials", () => {
  let credId: string
  beforeAll(async () => {
    credId = (await prisma.credential.create({ data: { clientId: clientA, label: "Router admin", username: "admin", url: "https://10.0.1.1", encryptedPassword: encrypt("OldPass1") } })).id
  })
  it("compares same / different / missing without returning passwords", async () => {
    const r = await call({ op: "compareCredentials", actorEmail: ADMIN, clientId: clientA, items: [
      { ref: "s", label: "router", username: "admin", password: "OldPass1" },
      { ref: "d", label: "router admin", username: "admin", password: "NewPass2" },
      { ref: "m", label: "NAS", username: "nasadmin", password: "zzzz9999" },
    ] })
    expect(r.status).toBe(200)
    expect(r.json.results.map((x: any) => x.state)).toEqual(["same", "different", "missing"])
    expect(r.json.results[1].match.id).toBe(credId)
    expect(JSON.stringify(r.json)).not.toContain("OldPass1")
  })
  it("reveal: TECH without allowTechReveal is refused; ADMIN gets it and it's audited", async () => {
    expect((await call({ op: "revealCredential", actorEmail: TECH, credentialId: credId })).status).toBe(403)
    const r = await call({ op: "revealCredential", actorEmail: ADMIN, credentialId: credId })
    expect(r.json.password).toBe("OldPass1")
    expect(await prisma.auditLog.count({ where: { action: "credential.reveal", entityId: credId } })).toBeGreaterThan(0)
  })
  it("update with stale base 409s; update + undo restores the old password", async () => {
    expect((await call({ op: "updateCredential", actorEmail: ADMIN, credentialId: credId, baseUpdatedAt: "2020-01-01T00:00:00.000Z", password: "x", idempotencyKey: op(), source: src() })).status).toBe(409)
    const c = await prisma.credential.findUnique({ where: { id: credId } })
    const u = await call({ op: "updateCredential", actorEmail: ADMIN, credentialId: credId, baseUpdatedAt: c!.updatedAt.toISOString(), password: "NewPass2", idempotencyKey: op(), source: src() })
    expect(u.status).toBe(200)
    const row = await prisma.auditLog.findUnique({ where: { id: u.json.auditId } })
    expect(JSON.stringify(row!.metadata)).not.toContain("NewPass2")
    expect(JSON.stringify(row!.metadata)).not.toContain("OldPass1")
    expect((await call({ op: "undo", actorEmail: ADMIN, auditId: u.json.auditId })).status).toBe(200)
    expect((await call({ op: "revealCredential", actorEmail: ADMIN, credentialId: credId })).json.password).toBe("OldPass1")
  })
  it("creates a credential once per key", async () => {
    const k = op()
    const body = { op: "createCredential", actorEmail: ADMIN, clientId: clientA, label: "Wi-Fi", password: "wifi-pass-9", idempotencyKey: k, source: src() }
    const a = await call(body); const b = await call(body)
    expect(a.json.credential.id).toBe(b.json.credential.id)
    expect(await prisma.credential.count({ where: { clientId: clientA, label: "Wi-Fi" } })).toBe(1)
  })
})

describe("attachFile (label photo → asset)", () => {
  // 1×1 PNG
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64")
  const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex")
  let assetId: string
  beforeAll(async () => {
    assetId = (await prisma.asset.create({ data: { locationId: locA, name: "LABEL-TEST" } })).id
  })
  const body = (over: any = {}) => ({ op: "attachFile", actorEmail: ADMIN, clientId: clientA, assetId, filename: "label.png", mimeType: "image/png", contentBase64: png.toString("base64"), sha256: sha(png), idempotencyKey: op(), source: src("note-photo"), ...over })

  it("refuses an unsupported type (422) and a sha256 mismatch (400)", async () => {
    const r1 = await call(body({ mimeType: "text/html" }))
    expect(r1.status).toBe(422)
    const r2 = await call(body({ sha256: "0".repeat(64) }))
    expect(r2.status).toBe(400); expect(r2.json.code).toBe("sha256_mismatch")
  })
  it("refuses bytes that aren't really an image even when labelled image/png (422)", async () => {
    const html = Buffer.from("<html><script>alert(1)</script></html>")
    const r = await call(body({ contentBase64: html.toString("base64"), sha256: sha(html) }))
    expect(r.status).toBe(422)
    expect(await prisma.clientAttachment.count({ where: { assetId } })).toBe(0)
  })
  it("refuses another client's asset for a scoped TECH (403)", async () => {
    const r = await call(body({ actorEmail: TECH, assetId: assetB }))
    expect(r.status).toBe(403)
  })
  it("attaches, dedupes the same bytes, replays the same key, and undo removes it", async () => {
    const k = op()
    const r1 = await call(body({ idempotencyKey: k }))
    expect(r1.status).toBe(200); expect(r1.json.attachment.deduped).toBe(false)
    const again = await call(body({ idempotencyKey: k }))
    expect(again.json.attachment.id).toBe(r1.json.attachment.id)
    const r2 = await call(body())
    expect(r2.json.attachment).toMatchObject({ id: r1.json.attachment.id, deduped: true })
    expect(await prisma.clientAttachment.count({ where: { assetId } })).toBe(1)
    expect((await noteMentionsForAsset(assetId))[0].actions).toContain("attach")
    const u = await call({ op: "undo", actorEmail: ADMIN, auditId: r1.json.auditId })
    expect(u.status).toBe(200)
    expect(await prisma.clientAttachment.count({ where: { assetId } })).toBe(0)
  })
})
