"use client"

import { useState } from "react"

/**
 * Minimal "create a credential for this client" form, used inline inside
 * pickers (e.g. the asset page's Link credential modal) so a tech never has
 * to leave the page. Calls onCreated with the new credential id.
 */
export default function NewCredentialForm({
  clientId, onCreated, onCancel,
}: {
  clientId: string
  onCreated: (id: string) => Promise<void> | void
  onCancel: () => void
}) {
  const [form, setForm] = useState({ label: "", username: "", password: "", url: "", notes: "" })
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const inp = { width: "100%", padding: "8px 12px", fontSize: 14, border: "0.5px solid var(--color-border-secondary)", borderRadius: 8, background: "var(--color-background-primary)", color: "var(--color-text-primary)", boxSizing: "border-box" as const }

  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (!form.label.trim() || !form.password.trim()) { setErr("Label and password are required"); return }
    setSaving(true); setErr(null)
    try {
      const res = await fetch(`/api/clients/${clientId}/credentials`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          label: form.label.trim(),
          username: form.username.trim() || null,
          password: form.password,
          url: form.url.trim() || null,
          notes: form.notes.trim() || null,
        }),
      })
      if (!res.ok) {
        const j = await res.json().catch(() => ({}))
        setErr(j.error || "Failed to create credential")
        return
      }
      const c = await res.json()
      await onCreated(c.id)
    } catch (e: any) {
      setErr(e?.message ?? "Failed to create credential")
    } finally { setSaving(false) }
  }

  return (
    <form onSubmit={save} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <input style={inp} autoFocus value={form.label} onChange={e => setForm(f => ({ ...f, label: e.target.value }))} placeholder="Label (e.g. Admin login)" />
      <input style={inp} value={form.username} onChange={e => setForm(f => ({ ...f, username: e.target.value }))} placeholder="Username (optional)" autoComplete="off" />
      <input style={inp} type="password" value={form.password} onChange={e => setForm(f => ({ ...f, password: e.target.value }))} placeholder="Password" autoComplete="new-password" />
      <input style={inp} value={form.url} onChange={e => setForm(f => ({ ...f, url: e.target.value }))} placeholder="URL (optional)" />
      <textarea style={{ ...inp, minHeight: 60, resize: "vertical" }} value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} placeholder="Notes (optional)" />
      {err && <span style={{ fontSize: 12, color: "#ef4444" }}>{err}</span>}
      <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 4 }}>
        <button type="button" onClick={onCancel} style={{ fontSize: 13, padding: "6px 12px", borderRadius: 6, border: "0.5px solid var(--color-border-secondary)", background: "transparent", color: "var(--color-text-secondary)", cursor: "pointer" }}>Back</button>
        <button type="submit" disabled={saving} style={{ fontSize: 13, padding: "6px 12px", borderRadius: 6, border: "none", background: "var(--color-accent)", color: "#fff", cursor: "pointer" }}>{saving ? "Saving…" : "Save & link"}</button>
      </div>
    </form>
  )
}
