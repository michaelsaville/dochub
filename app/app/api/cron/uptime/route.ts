import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { createAlarm } from "@/lib/alarms"
import { requireCronSecret } from "@/lib/cron-auth"

// Normalize a stored domain into a safe https URL for a HEAD check. Guards
// against values that aren't bare hostnames: an email address entered by
// mistake ("contactus@example.org" — fetch() rejects the userinfo as URL
// credentials and throws), or a value that already carries a scheme/path.
// Returns null when there's no usable host, so the caller skips instead of
// throwing. Fixed 2026-09-21 after a row held an email in the domain field.
function toCheckUrl(raw: string): string | null {
  let host = (raw || "").trim()
  host = host.replace(/^[a-z][a-z0-9+.-]*:\/\//i, "") // strip scheme
  host = host.replace(/^[^@/]*@/, "")                    // strip userinfo (email-style)
  host = host.split("/")[0].split("?")[0].trim()         // drop path/query
  if (!host || !host.includes(".") || /\s/.test(host)) return null
  return `https://${host}`
}

export async function GET(req: Request) {
  const denied = requireCronSecret(req)
  if (denied) return denied

  const websites = await prisma.website.findMany({
    where: { uptimeEnabled: true },
    include: { client: { select: { id: true, name: true } } },
  })

  const results: { domain: string; status: number | null; responseMs: number | null; up: boolean; error?: string }[] = []

  for (const site of websites) {
    const url = toCheckUrl(site.domain)
    const start = Date.now()
    let status: number | null = null
    let up = false
    let errorMsg: string | undefined

    // Unusable value (e.g. an email address or empty): record and skip, never throw.
    if (!url) {
      await prisma.website.update({
        where: { id: site.id },
        data: { httpStatus: null, responseTimeMs: null, isUp: false, uptimeCheckedAt: new Date() },
      })
      results.push({ domain: site.domain, status: null, responseMs: null, up: false, error: "Invalid domain value (not a hostname)" })
      continue
    }

    try {
      const controller = new AbortController()
      const timeout = setTimeout(() => controller.abort(), 10000)
      const res = await fetch(url, {
        method: "HEAD",
        redirect: "follow",
        signal: controller.signal,
        headers: { "User-Agent": "DocHub-Uptime/1.0" },
      })
      clearTimeout(timeout)
      status = res.status
      up = status >= 200 && status < 400
    } catch (e: any) {
      errorMsg = e.name === "AbortError" ? "Timeout (10s)" : e.message
      up = false
    }

    const responseTimeMs = Date.now() - start
    const wasUp = site.isUp

    await prisma.website.update({
      where: { id: site.id },
      data: {
        httpStatus: status,
        responseTimeMs,
        isUp: up,
        uptimeCheckedAt: new Date(),
        ...(up && !wasUp ? { lastUpAt: new Date() } : {}),
        ...(!up && wasUp ? { lastDownAt: new Date() } : {}),
      },
    })

    // Alert on status change
    if (!up && wasUp) {
      await createAlarm({
        clientId: site.client.id,
        severity: "CRITICAL",
        type: "Site Down",
        message: `${site.domain} is down${status ? ` (HTTP ${status})` : ""}: ${errorMsg || "unreachable"}`,
        // Dedup per-domain so a second site going down for the same client still
        // alarms — and so create-dedup lines up with the per-domain auto-resolve below (B29).
        dedupeKey: site.domain,
      })
    }
    if (up && !wasUp) {
      // Auto-resolve "Site Down" alarms for this domain
      const activeAlarms = await prisma.alarm.findMany({
        where: { clientId: site.client.id, type: "Site Down", status: "ACTIVE", message: { contains: site.domain } },
      })
      for (const alarm of activeAlarms) {
        await prisma.alarm.update({
          where: { id: alarm.id },
          data: { status: "RESOLVED", resolvedAt: new Date() },
        })
      }
    }

    results.push({ domain: site.domain, status, responseMs: responseTimeMs, up, error: errorMsg })
  }

  return NextResponse.json({ success: true, checked: results.length, results })
}
