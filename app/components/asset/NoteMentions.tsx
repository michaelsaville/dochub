"use client"

import { useEffect, useState } from "react"

type Mention = { noteId: string; title: string; url: string | null; notebook: string | null; lastAt: string; who: string; actions: string[] }

const ACTION_LABEL: Record<string, string> = { create: "created", update: "updated", link: "linked", attach: "attached a file" }

/**
 * "Mentioned in notes" — read-only list of Note-app notes that linked to or
 * wrote this asset (from the audit log). Renders nothing when there are none.
 */
export default function NoteMentions({ assetId, cardStyle, titleStyle }: { assetId: string; cardStyle: React.CSSProperties; titleStyle: React.CSSProperties }) {
  const [mentions, setMentions] = useState<Mention[] | null>(null)
  useEffect(() => {
    let live = true
    fetch(`/api/assets/${assetId}/note-mentions`).then((r) => (r.ok ? r.json() : { mentions: [] })).then((d) => { if (live) setMentions(d.mentions || []) }).catch(() => { if (live) setMentions([]) })
    return () => { live = false }
  }, [assetId])
  if (!mentions || mentions.length === 0) return null
  return (
    <section style={{ ...cardStyle, marginBottom: 0 }} aria-labelledby="asset-notementions-h">
      <h2 id="asset-notementions-h" style={titleStyle}>Mentioned in notes</h2>
      <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: "8px" }}>
        {mentions.map((m) => (
          <li key={m.noteId} style={{ fontSize: "13px", lineHeight: 1.4 }}>
            {m.url ? (
              <a href={m.url} target="_blank" rel="noopener noreferrer" style={{ color: "var(--color-text-primary)", fontWeight: 500 }}>{m.title}</a>
            ) : (
              <span style={{ fontWeight: 500 }}>{m.title}</span>
            )}
            <div style={{ fontSize: "11px", color: "var(--color-text-muted)" }}>
              {m.notebook ? `${m.notebook} · ` : ""}
              {m.actions.map((a) => ACTION_LABEL[a] || a).join(", ")} by {m.who} · {new Date(m.lastAt).toLocaleDateString()}
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}
