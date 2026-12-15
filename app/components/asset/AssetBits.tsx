"use client"

import Link from "next/link"
import { useEffect, useRef, useState } from "react"
import SecretCopy from "@/components/client/SecretCopy"

/* ── Small shared pieces for the asset detail page ───────────────────────── */

/** Plain-value copy button (IP, MAC, serial…). Same look as SecretCopy. */
export function CopyValue({ value, label = "Copy", what }: { value: string; label?: string; what?: string }) {
  const [ok, setOk] = useState(false)
  return (
    <button
      type="button"
      className={`dh-copy-btn compact${ok ? " ok" : ""}`}
      title={`Copy ${what ?? value}`}
      aria-label={`Copy ${what ?? "value"} ${value}`}
      onClick={async (e) => {
        e.stopPropagation()
        try { await navigator.clipboard.writeText(value); setOk(true); setTimeout(() => setOk(false), 1300) } catch {}
      }}
    >{ok ? "Copied ✓" : label}</button>
  )
}

/** One cell of the quick-facts strip under the asset header. */
export function Fact({ label, value, mono, copy, href, warn }: {
  label: string; value: string | null | undefined; mono?: boolean; copy?: boolean; href?: string; warn?: boolean
}) {
  if (!value) return null
  return (
    <div className="dh-fact">
      <div className="dh-fact-label">{label}</div>
      <div className="dh-fact-value-row">
        {href ? (
          <a href={href} className={`dh-fact-value${mono ? " mono" : ""}`}>{value}</a>
        ) : (
          <span className={`dh-fact-value${mono ? " mono" : ""}${warn ? " warn" : ""}`}>{value}</span>
        )}
        {copy && <CopyValue value={value} what={label} />}
      </div>
    </div>
  )
}

/** "https://192.168.1.10:8443/foo" → "192.168.1.10:8443" — labels URL buttons by host, like ITFlow. */
export function hostLabel(url: string): string {
  try { return new URL(url).host || url } catch { return url.replace(/^[a-z]+:\/\//i, "").split("/")[0] || url }
}

/** Notes with URLs turned into links; everything else stays plain text (no HTML injection). */
export function LinkifiedText({ text }: { text: string }) {
  const parts = text.split(/(https?:\/\/[^\s<>"')\]]+)/g)
  return (
    <div className="dh-asset-notes">
      {parts.map((p, i) =>
        /^https?:\/\//.test(p)
          ? <a key={i} href={p} target="_blank" rel="noopener noreferrer">{p}</a>
          : <span key={i}>{p}</span>,
      )}
    </div>
  )
}

export type AssetCred = { id: string; label: string; username: string | null; url: string | null; hasPassword: boolean; hasTotp?: boolean }

/**
 * Credential row usable right on the asset: username copy, password copy +
 * temporary reveal, 2FA copy, open URL. Copy/reveal go through the normal
 * reveal endpoint (TECH restrictions + audit log still apply).
 */
export function CredentialRow({ cred, clientId }: { cred: AssetCred; clientId: string }) {
  const [shown, setShown] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState("")
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => () => { if (hideTimer.current) clearTimeout(hideTimer.current) }, [])

  async function toggleReveal() {
    if (shown !== null) { setShown(null); return }
    setBusy(true); setErr("")
    try {
      const res = await fetch(`/api/credentials/${cred.id}/reveal`)
      if (res.status === 403) throw new Error("Admin only — ask an admin to enable tech reveal")
      if (!res.ok) throw new Error("Reveal failed")
      const d = await res.json()
      setShown(d.password ?? "")
      if (hideTimer.current) clearTimeout(hideTimer.current)
      hideTimer.current = setTimeout(() => setShown(null), 20000) // auto-hide after 20 s
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Reveal failed")
    } finally { setBusy(false) }
  }

  return (
    <div className="dh-acred">
      <div className="dh-acred-top">
        <div className="dh-acred-label">{cred.label}</div>
        <Link href={`/clients/${clientId}?tab=Credentials&cred=${cred.id}`} className="dh-acred-more" title="Open in the client's Credentials list (history, notes, rotation)">Details</Link>
      </div>
      <div className="dh-acred-grid">
        <span className="dh-acred-k">User</span>
        <span className="dh-acred-v mono">{cred.username || <em className="dh-muted">none</em>}</span>
        <span className="dh-acred-act">{cred.username && <SecretCopy credId={cred.id} field="username" plainValue={cred.username} compact />}</span>

        {cred.hasPassword && <>
          <span className="dh-acred-k">Password</span>
          <span className="dh-acred-v mono" aria-live="polite">{shown !== null ? shown : "••••••••••"}</span>
          <span className="dh-acred-act">
            <button type="button" className="dh-copy-btn compact" onClick={toggleReveal} disabled={busy} aria-pressed={shown !== null}>
              {busy ? "…" : shown !== null ? "Hide" : "Show"}
            </button>
            <SecretCopy credId={cred.id} field="password" compact />
          </span>
        </>}

        {cred.hasTotp && <>
          <span className="dh-acred-k">2FA</span>
          <span className="dh-acred-v dh-muted">6-digit code</span>
          <span className="dh-acred-act"><SecretCopy credId={cred.id} field="totp" label="Copy code" compact /></span>
        </>}

        {cred.url && <>
          <span className="dh-acred-k">URL</span>
          <span className="dh-acred-v mono dh-ellipsis" title={cred.url}>{hostLabel(cred.url)}</span>
          <span className="dh-acred-act">
            <a className="dh-copy-btn compact" href={cred.url} target="_blank" rel="noopener noreferrer">Open ↗</a>
          </span>
        </>}
      </div>
      {err && <div className="dh-acred-err" role="alert">{err}</div>}
    </div>
  )
}

/* ── Prev / next through the asset list the tech came from ──────────────── */

export const ASSET_NAV_KEY = (clientId: string) => `dochub:asset-nav:${clientId}`
export type AssetNavList = { ids: string[]; names: string[]; savedAt: number }

export function AssetPrevNext({ assetId, clientId }: { assetId: string; clientId: string }) {
  // Only rendered client-side (after the asset loads), so reading storage in the initializer is safe.
  const [nav] = useState<AssetNavList | null>(() => {
    try {
      const raw = sessionStorage.getItem(ASSET_NAV_KEY(clientId))
      return raw ? (JSON.parse(raw) as AssetNavList) : null
    } catch { return null }
  })
  if (!nav) return null
  const i = nav.ids.indexOf(assetId)
  if (i < 0) return null
  const prev = i > 0 ? { id: nav.ids[i - 1], name: nav.names[i - 1] } : null
  const next = i < nav.ids.length - 1 ? { id: nav.ids[i + 1], name: nav.names[i + 1] } : null
  return (
    <nav className="dh-prevnext" aria-label="Previous and next asset">
      {prev ? <Link href={`/assets/${prev.id}`} className="dh-prevnext-btn" title={prev.name}>‹ Prev</Link> : <span className="dh-prevnext-btn disabled">‹ Prev</span>}
      <span className="dh-prevnext-pos">{i + 1} of {nav.ids.length}</span>
      {next ? <Link href={`/assets/${next.id}`} className="dh-prevnext-btn" title={next.name}>Next ›</Link> : <span className="dh-prevnext-btn disabled">Next ›</span>}
    </nav>
  )
}
