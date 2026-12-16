/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server"
import { verifyNotesHmac } from "@/lib/notes-bff/hmac"
import { BffError } from "@/lib/notes-bff/fields"
import * as ops from "@/lib/notes-bff/ops"

/**
 * POST /api/bff/notes — Note app (notes.pcc2k.com) → DocHub.
 *
 * Server-to-server, HMAC-signed with NOTES_DOCHUB_BFF_SECRET (±60 s); proxy.ts
 * already exempts /api/bff/* from session auth, so the signature IS the gate.
 * Body: { op, actorEmail, ...args }. actorEmail must be an active DocHub staff
 * user; every op runs inside that user's client scope.
 * Contract: ~/Notes/VibeCodeing Projects/Note/DocHub Plugin/PLAN.md.
 */

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const OPS: Record<string, (actor: ops.Actor, args: any) => Promise<unknown>> = {
  listClients: ops.listClients,
  getClient: ops.getClient,
  matchAssets: ops.matchAssets,
  getAssets: ops.getAssets,
  createAsset: ops.createAsset,
  updateAsset: ops.updateAsset,
  linkAsset: ops.linkAsset,
  compareCredentials: ops.compareCredentials,
  revealCredential: ops.revealCredential,
  createCredential: ops.createCredential,
  updateCredential: ops.updateCredential,
  attachFile: ops.attachFile,
  undo: ops.undo,
}

const fail = (status: number, code: string, error: string, extra: Record<string, unknown> = {}) =>
  NextResponse.json({ ok: false, error, code, ...extra }, { status, headers: { "cache-control": "no-store" } })

export async function POST(req: Request) {
  const raw = await req.text()
  // attachFile carries up to 15 MB as base64 (~20 MB); everything else is small.
  // Nginx (dochub vhost, 30M) and next.config proxyClientMaxBodySize (30mb) allow this.
  if (raw.length > 22 * 1024 * 1024) return fail(413, "too_large", "Request too large")
  const v = verifyNotesHmac(raw, req.headers.get("x-notes-signature"), req.headers.get("x-notes-timestamp"), process.env.NOTES_DOCHUB_BFF_SECRET)
  if (!v.ok) return fail(v.status, v.status === 500 ? "not_configured" : "unauthorized", v.reason)

  let body: any
  try { body = JSON.parse(raw) } catch { return fail(400, "invalid", "Body must be JSON") }
  if (!body || typeof body !== "object" || Array.isArray(body)) return fail(400, "invalid", "Body must be an object")
  const fn = typeof body.op === "string" && Object.prototype.hasOwnProperty.call(OPS, body.op) ? OPS[body.op] : null
  if (!fn) return fail(400, "unknown_op", `Unknown op ${String(body.op)}`)
  if (body.op !== "attachFile" && raw.length > 256 * 1024) return fail(413, "too_large", "Request too large")

  try {
    const actor = await ops.resolveActor(body.actorEmail)
    const { op: _op, actorEmail: _a, ...args } = body
    void _op; void _a
    const out = await fn(actor, args)
    return NextResponse.json({ ok: true, ...(out as object) }, { headers: { "cache-control": "no-store" } })
  } catch (e) {
    if (e instanceof BffError) return fail(e.status, e.code, e.message, e.extra)
    // never echo internals (could include values); log the op only
    console.error(`[bff/notes] ${body.op} failed:`, e instanceof Error ? e.message : "unknown error")
    return fail(500, "error", "DocHub couldn't complete that request")
  }
}
