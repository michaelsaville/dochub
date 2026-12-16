import "server-only"

// Secret detection + handle redaction, shared by the Pile Agent and the
// Note → DocHub BFF. A known secret value is never handed to a model or
// written into free-text asset notes: it becomes an opaque handle ⟦secret:N⟧
// (Pile Agent) or is refused outright (BFF, 422).

export type SecretMap = Record<string, string> // handle -> plaintext

export const HANDLE_RE = /⟦secret:(\d+)⟧/g

// "pw: hunter22", "password = x", "pin 4411", "passcode: …" — the value after a
// secret-ish label. Conservative: 4–64 non-space chars.
export const LABELLED = /\b(pass(?:word|wd|code|phrase)?|pwd|pw|pin|psk|wpa2?|wifi key|key|secret|sip ?pass(?:word)?)\b\s*[:=\-–]?\s*("?)([^\s"]{4,64})\2/gi

export function addSecret(map: SecretMap, value: string): string {
  const v = value.trim()
  for (const [h, s] of Object.entries(map)) if (s === v) return h
  const h = `⟦secret:${Object.keys(map).length + 1}⟧`
  map[h] = v
  return h
}

/** Replace every known secret (and labelled-looking secrets) in text with handles. */
export function redactText(text: string, map: SecretMap): string {
  if (!text) return text
  // labelled values first, so they get registered as secrets
  text = text.replace(LABELLED, (m, label, q, val) => {
    if (/^⟦secret:/.test(val)) return m
    const h = addSecret(map, val)
    return m.replace(val, h)
  })
  const known = Object.entries(map).sort((a, b) => b[1].length - a[1].length)
  for (const [h, v] of known) if (v.length >= 4 && text.includes(v)) text = text.split(v).join(h)
  return text
}

const URL_CREDS = /\b[a-z][a-z0-9+.-]*:\/\/[^\s/:@]+:[^\s/@]{3,}@/i
const PRIVATE_KEY = /-----BEGIN [A-Z ]*PRIVATE KEY-----/
const API_KEYISH = /\b(sk-[A-Za-z0-9_-]{16,}|AKIA[0-9A-Z]{16}|gh[pousr]_[A-Za-z0-9]{20,}|xox[abpr]-[A-Za-z0-9-]{10,})\b/

/**
 * True when free text appears to carry a plaintext secret (labelled password /
 * PIN / PSK, credentials in a URL, a private key, a well-known API key shape).
 * Used as the last line of defence before text lands in Asset.notes.
 * Values already replaced by handles (⟦secret:N⟧) or masks (••••) don't count.
 */
const LOGIN_PAIR = /\b(admin|administrator|root|ubnt|cisco|support|manager|guest|user|pi)\s*[/|\\]\s*(\S{3,64})/gi

export function findPlaintextSecrets(text: string | null | undefined): string[] {
  if (!text) return []
  const hits: string[] = []
  for (const m of text.matchAll(LABELLED)) {
    const val = m[3]
    if (/^⟦secret:/.test(val) || /^[•*·]+$/.test(val)) continue
    hits.push(m[1].toLowerCase())
  }
  // "admin / P@ssw0rd" — a common login name, a slash, then the secret (no label). The value
  // must look like a password (a digit or symbol), so "Admin / Office" is not flagged.
  for (const m of text.matchAll(LOGIN_PAIR)) {
    const val = m[2]
    if (/^⟦secret:/.test(val) || /^[•*·]+$/.test(val)) continue
    if (/[0-9!@#$%^&*()_+=\[\]{};:'",.<>?\\|`~-]/.test(val)) hits.push("login-pair")
  }
  if (URL_CREDS.test(text)) hits.push("url-credentials")
  if (PRIVATE_KEY.test(text)) hits.push("private-key")
  if (API_KEYISH.test(text)) hits.push("api-key")
  return hits
}
