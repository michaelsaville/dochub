import { describe, it, expect } from "vitest"
import { signNotes, verifyNotesHmac } from "@/lib/notes-bff/hmac"
import { sanitizeAssetFields, buildNoteLine, parseSource, sameInstant, requireIdempotencyKey, BffError } from "@/lib/notes-bff/fields"
import { compareOne, type PlainCred } from "@/lib/notes-bff/credentials-compare"
import { matchIdentifiers, type MatchableAsset } from "@/lib/asset-match/match"
import { findPlaintextSecrets, redactText } from "@/lib/asset-match/secrets"

const SECRET = "test-secret-123"
const body = JSON.stringify({ op: "listClients", actorEmail: "a@b.c" })

function code(fn: () => unknown): string | null {
  try { fn(); return null } catch (e) { return e instanceof BffError ? `${e.status}:${e.code}` : "other" }
}

describe("HMAC", () => {
  const now = 1_760_000_000_000
  it("accepts a fresh, correct signature", () => {
    expect(verifyNotesHmac(body, signNotes(SECRET, now, body), String(now), SECRET, { now })).toEqual({ ok: true })
  })
  it("rejects a replay outside ±60 s", () => {
    const ts = now - 61_000
    expect(verifyNotesHmac(body, signNotes(SECRET, ts, body), String(ts), SECRET, { now }).ok).toBe(false)
  })
  it("accepts inside the window (replays there are neutralised by idempotency keys)", () => {
    const ts = now - 59_000
    expect(verifyNotesHmac(body, signNotes(SECRET, ts, body), String(ts), SECRET, { now }).ok).toBe(true)
  })
  it("rejects a tampered body, wrong secret, missing headers, bad format, no secret", () => {
    const sig = signNotes(SECRET, now, body)
    expect(verifyNotesHmac(body + " ", sig, String(now), SECRET, { now }).ok).toBe(false)
    expect(verifyNotesHmac(body, signNotes("other", now, body), String(now), SECRET, { now }).ok).toBe(false)
    expect(verifyNotesHmac(body, null, String(now), SECRET, { now }).ok).toBe(false)
    expect(verifyNotesHmac(body, sig.replace("sha256=", "md5="), String(now), SECRET, { now }).ok).toBe(false)
    expect(verifyNotesHmac(body, sig, "12abc", SECRET, { now }).ok).toBe(false)
    const r = verifyNotesHmac(body, sig, String(now), undefined, { now })
    expect(r.ok === false && r.status).toBe(500)
  })
})

describe("field allowlist", () => {
  it("refuses model-injected status / locationId / dataSource / notes by name", () => {
    expect(code(() => sanitizeAssetFields({ status: "RETIRED" }, "update"))).toBe("422:field_not_allowed")
    expect(code(() => sanitizeAssetFields({ ipAddress: "10.0.0.5", locationId: "x" }, "update"))).toBe("422:field_not_allowed")
    expect(code(() => sanitizeAssetFields({ dataSource: "MANUAL" }, "update"))).toBe("422:field_not_allowed")
    expect(code(() => sanitizeAssetFields({ notes: "free text" }, "update"))).toBe("422:field_not_allowed")
  })
  it("keeps allowed fields, normalises MACs, clears with empty on update", () => {
    expect(sanitizeAssetFields({ macAddress: "aa-bb-cc-dd-ee-ff", room: "", serial: " CN8B1 " }, "update"))
      .toEqual({ macAddress: "AA:BB:CC:DD:EE:FF", room: null, serial: "CN8B1" })
  })
  it("validates category and requires a name on create", () => {
    expect(code(() => sanitizeAssetFields({ name: "x", category: "TOASTER" }, "create"))).toBe("422:invalid_category")
    expect(code(() => sanitizeAssetFields({ serial: "123456" }, "create"))).toBe("400:invalid")
    expect(sanitizeAssetFields({ name: "Front PC", category: "COMPUTER", room: "" }, "create")).toEqual({ name: "Front PC", category: "COMPUTER" })
  })
  it("refuses a plaintext secret hidden in a field", () => {
    expect(code(() => sanitizeAssetFields({ name: "Router pw: hunter22x" }, "update"))).toBe("422:plaintext_secret")
  })
})

describe("appendNote", () => {
  const src = parseSource({ noteId: "n1", noteTitle: "Acme visit", noteUrl: "https://notes.pcc2k.com/notes?n=n1" })
  it("refuses plaintext secrets (→ 422)", () => {
    expect(code(() => buildNoteLine("router admin password: S3cretPass!", src, "m@x.com"))).toBe("422:plaintext_secret")
    expect(code(() => buildNoteLine("see https://admin:hunter2@10.0.0.1/", src, "m@x.com"))).toBe("422:plaintext_secret")
  })
  it("builds a dated, back-linked line", () => {
    const line = buildNoteLine("Replaced toner", src, "m@x.com", new Date("2026-12-16T12:00:00Z"))
    expect(line).toBe('[Note 2026-12-16 · m@x.com] Replaced toner (from "Acme visit" — https://notes.pcc2k.com/notes?n=n1)')
  })
  it("handles in text don't count as plaintext", () => {
    expect(findPlaintextSecrets("password: ⟦secret:1⟧")).toEqual([])
    expect(findPlaintextSecrets("pw: ••••••")).toEqual([])
    // an unlabelled login pair under a device row (seen in real notes)
    expect(findPlaintextSecrets("admin / Hunter2pass!")).toContain("login-pair")
    expect(findPlaintextSecrets("Admin / Office")).toEqual([])
  })
  it("source must carry a noteId and an https url", () => {
    expect(code(() => parseSource({}))).toBe("400:invalid")
    expect(code(() => parseSource({ noteId: "n", noteUrl: "javascript:alert(1)" }))).toBe("400:invalid")
  })
})

describe("optimistic concurrency + idempotency inputs", () => {
  const at = new Date("2026-12-16T10:00:00.123Z")
  it("baseUpdatedAt must match to the ms (else the op returns 409)", () => {
    expect(sameInstant("2026-12-16T10:00:00.123Z", at)).toBe(true)
    expect(sameInstant("2026-12-16T10:00:00.124Z", at)).toBe(false)
    expect(code(() => sameInstant(undefined, at))).toBe("400:invalid")
  })
  it("idempotencyKey is required", () => {
    expect(code(() => requireIdempotencyKey(undefined))).toBe("400:invalid")
    expect(requireIdempotencyKey("op_0123456789")).toBe("op_0123456789")
  })
})

describe("credential compare", () => {
  const creds: PlainCred[] = [
    { id: "c1", label: "Router admin", username: "admin", url: "https://192.168.1.1", assetId: "a1", password: "OldPass1" },
    { id: "c2", label: "Office Wi-Fi", username: null, url: null, assetId: null, password: "wifi-pass-9" },
  ]
  it("same: DocHub holds exactly this password", () => {
    expect(compareOne({ ref: "r", username: "admin", password: "OldPass1" }, creds)).toMatchObject({ state: "same", matchId: "c1" })
  })
  it("different: same login, different password (note may be newer OR older)", () => {
    expect(compareOne({ ref: "r", label: "router", username: "admin", password: "NewPass2" }, creds, "a1")).toMatchObject({ state: "different", matchId: "c1" })
  })
  it("missing: nothing looks like this login", () => {
    expect(compareOne({ ref: "r", label: "NAS", username: "nasadmin", password: "zzzz9999" }, creds)).toMatchObject({ state: "missing", matchId: null })
  })
  it("same password under a different username is not 'same'", () => {
    expect(compareOne({ ref: "r", username: "root", password: "OldPass1" }, creds).state).not.toBe("same")
  })
})

describe("asset matcher", () => {
  const assets: MatchableAsset[] = [
    { id: "a1", name: "FRONT-PC1", friendlyName: "Front desk", model: "OptiPlex 7090", serial: "CN-8B1K0Q", assetTag: "PC-5042", ipAddress: "10.0.1.20", macAddress: "00:1A:2B:3C:4D:5E" },
    { id: "a2", name: "HP M404", friendlyName: null, model: "LaserJet M404dn", serial: "VNB3K12345", assetTag: null, ipAddress: "10.0.1.50", macAddress: null, ifaceMacs: ["AA:BB:CC:00:11:22"] },
  ]
  it("normalised serial + MAC exact rank first, with corroboration", () => {
    const r = matchIdentifiers(assets, { serials: ["cn8b1k0q"], macs: ["001a2b3c4d5e"] })
    expect(r[0].candidates[0]).toMatchObject({ assetId: "a1", score: 1 })
    expect(r[0].candidates[0].matchedOn).toContain("serial-exact")
    expect(r[1].candidates[0].matchedOn).toContain("mac-exact")
  })
  it("interface MACs, IPs, asset tags and names match with lower scores", () => {
    const r = matchIdentifiers(assets, { macs: ["aa-bb-cc-00-11-22"], ips: ["10.0.1.50"], assetTags: ["pc 5042"], names: ["front desk"] })
    expect(r.map((x) => x.candidates[0]?.assetId)).toEqual(["a2", "a2", "a1", "a1"])
    expect(r[1].candidates[0].score).toBeLessThan(1)
  })
  it("no match → empty candidates", () => {
    expect(matchIdentifiers(assets, { serials: ["ZZZZZZZ"] })[0].candidates).toEqual([])
  })
})

describe("shared redaction still works for the Pile Agent", () => {
  it("labelled secrets become handles", () => {
    const map = {}
    expect(redactText("wifi pw: hunter22", map)).toBe("wifi pw: ⟦secret:1⟧")
  })
})
