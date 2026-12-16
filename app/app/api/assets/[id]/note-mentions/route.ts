import { NextResponse, type NextRequest } from "next/server"
import { requireAuth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { getClientScope, scopeAllows } from "@/lib/client-scope"
import { noteMentionsForAsset } from "@/lib/notes-bff/ops"

/**
 * GET /api/assets/:id/note-mentions — notes (in the Note app) that linked to or
 * wrote this asset, from the audit log (via:"note"). Read-only.
 */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error } = await requireAuth()
  if (error) return error
  const { id } = await params
  const a = await prisma.asset.findUnique({ where: { id }, select: { location: { select: { clientId: true } } } })
  if (!a) return NextResponse.json({ error: "Not found" }, { status: 404 })
  if (!scopeAllows(await getClientScope(), a.location.clientId)) return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  return NextResponse.json({ mentions: await noteMentionsForAsset(id) })
}
