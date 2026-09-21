# DocHub — Design Spec (DESIGN.md)

> Audit + codification of DocHub's **existing** design system, produced 2026-09-21 via the web-design skill.
> DocHub already ships a mature theme (`pcc-theme-reference.md`, `app/app/globals.css`); this file is the
> canonical, skill-consumable 9-section spec derived from that reality — not a redesign. Source of truth for
> tokens is **`app/app/globals.css` `:root`**; when this doc and globals.css disagree, globals.css wins.

DocHub is the shared visual language for all PCC (Precision Computers & Consulting) internal tools
(TicketHub, FleetHub, OpsHub, Portal, Scout, …). Any new PCC surface should match it exactly.

---

## 0. Product context (why this spec resists "flashy")

DocHub is a **dense, internal MSP documentation tool** — an IT-Glue-class app for techs: tables of assets,
credentials, network maps, runbooks. It is used all day, on desks and in closets on a phone. The design job is
**legibility, density, and speed**, not persuasion.

**The web-design skill's landing-page maximalism does not apply here.** No hero "卧槽" moments, no WebGL/aurora
backgrounds, no scroll-story pinning, no marquees, no custom cursor. Those belong on a marketing page; on a
data grid they cost frames and hurt scanning. This spec deliberately overrides those defaults and treats them
as **anti-patterns** for this product (see §8). Motion here is functional only (§7).

---

## 1. Visual Theme & Atmosphere

- **One line:** a calm, near-black "engineering console" — hairline-ruled, monospace-accented, information-dense but never noisy.
- **Atmosphere keywords:** utilitarian · precise · quiet · high-signal · desktop-first-terminal.
- **Philosophy:** borders (not shadows) do the separating; color is reserved for *meaning* (status, money, danger), never decoration; the mono typeface signals "data you can trust — IDs, IPs, timestamps."
- **Distinctive traits:** the **primary button is light** (`--text` on `--bg`, an inversion) so the loudest control on a dark page is a bright chip; **0.5px hairline borders** everywhere; an `PCC // APP NAME` mono wordmark identity.

---

## 2. Color Palette & Roles

All colors are CSS variables on `:root` (dark is the *only* theme — there is no light mode). Never hardcode hex.

```css
:root {
  /* Core surfaces (near-black navy, layered light→dark by elevation) */
  --bg:        #0a0c12;  /* rgb(10,12,18)   — page/window background */
  --surface:   #10141f;  /* rgb(16,20,31)   — toolbars, nav, panels above bg */
  --card:      #161b2a;  /* rgb(22,27,42)   — raised cards, table-row hover */
  --border:    #232840;  /* rgb(35,40,64)   — every hairline border/divider */

  /* Semantic accents */
  --accent:    #3d6fff;  /* rgb(61,111,255) — primary interactive: links, active tab, focus ring */
  --accent-hover:  #5580ff;
  --accent-subtle: rgba(61,111,255,0.12);
  --on-accent: #020408;  /* text on a filled --accent (≥4.5:1) */
  --accent2:   #00d4aa;  /* rgb(0,212,170)  — success / done / connected */
  --danger:    #ff4d6d;  /* rgb(255,77,109) — errors, destructive, overdue */
  --warn:      #ffb347;  /* rgb(255,179,71) — outstanding balances, attention */

  /* Text */
  --text:      #e2e8f0;  /* rgb(226,232,240) — primary */
  --muted:     #8b95a7;  /* rgb(139,149,167) — secondary/placeholder (WCAG AA on every surface) */

  /* Physical-layer port fills (opaque; also redefined in @media print) */
  --color-fill-inuse:#166534; --color-on-inuse:#bbf7d0;
  --color-fill-uplink:#374151;--color-on-uplink:#d1d5db;
  --color-fill-empty:#111827; --color-on-empty:#9ca3af;
  --color-fill-cabled:#1e3a5f;--color-on-cabled:#93c5fd;
  --color-chassis:#1a1a1a;
}
```

**Semantic roles**

| Token | Use for |
|---|---|
| `--accent` | buttons' active state, active tab indicator, links, checkboxes, focus rings, badges |
| `--accent2` | success toasts, "done" badges, connected/online status dots, ✓ actions |
| `--danger` | error toasts, destructive buttons, overdue/expired badges, delete/disconnect |
| `--warn` | outstanding balances, financial figures needing attention |
| `--muted` | placeholders, inactive nav, metadata, timestamps, secondary labels |
| `--border` | every border — `0.5px` hairline (`1px` for primary container edges) |
| `--card` | table-row hover, raised card surfaces |
| `--surface` | toolbars, nav bar, panels sitting above `--bg` |

Accessibility: `--muted` and `--color-text-muted` were deliberately lifted to ≥~5:1 for WCAG AA small text — **do not darken them back down.**

---

## 3. Typography Rules

Loaded via `next/font/google` in `app/app/layout.tsx` → `--font-sans` / `--font-mono` on `<body>` (verified loading correctly — DocHub does **not** have the silent-fallback bug some sister apps had).

```
IBM Plex Sans  (300,400,500,600)  → --sans : var(--font-sans, 'IBM Plex Sans', system-ui, sans-serif)
IBM Plex Mono  (400,600)          → --mono : var(--font-mono, 'IBM Plex Mono', 'Courier New', monospace)
```

**Scale (tokens):** `--text-xs 11 · --text-sm 12 · --text-base 14 · --text-lg 16 · --text-xl 18 · --text-2xl 22 · --text-3xl 28`.

**Rules**
- Body/UI text — IBM Plex **Sans**, 13–14px, weight 400.
- Headings/labels — IBM Plex Sans, weight 500–600.
- **Data — IBM Plex Mono**: IDs, IPs, MACs, serials, numbers, timestamps, badges, keyboard shortcuts.
- ALL-CAPS labels (table headers, section labels) — Mono, 10–11px, `letter-spacing: 0.08–0.1em`.
- Headings `h1/h2/h3` use `--sans` (no serif anywhere).
- App wordmark: `PCC` in `--accent`, ` // ` in `--muted`, app name in `--text`, all mono, 11px, tracked.

**Forbidden fonts:** Arial, Inter, Roboto, generic system-ui as a *primary* face. No serif, no display fonts.

---

## 4. Component Stylings

**Buttons** — a disciplined 6-variant system (contrast this with sister apps that sprawled to dozens; keep it 6).

```css
.btn { display:inline-flex; align-items:center; gap:6px; padding:6px 12px; font-size:12px;
       border:1px solid var(--border); border-radius:var(--radius-sm); cursor:pointer;
       transition:all .15s; white-space:nowrap; font-family:var(--sans); }
.btn:disabled { opacity:.38; cursor:not-allowed; }
.btn:focus-visible { outline:2px solid var(--accent); outline-offset:1px; }

.btn-primary   { background:var(--text); color:var(--bg); border-color:var(--text); }        /* light = loudest */
.btn-primary:hover:not(:disabled)   { opacity:.88; }
.btn-secondary { background:var(--card); color:var(--text); border-color:var(--border); }
.btn-secondary:hover:not(:disabled) { border-color:var(--accent); color:var(--accent); }
.btn-success   { background:rgba(0,212,170,.12); color:var(--accent2); border-color:rgba(0,212,170,.4); }
.btn-success:hover:not(:disabled)   { background:var(--accent2); color:#000; }
.btn-danger    { background:transparent; color:var(--danger); border-color:var(--danger); }
.btn-danger:hover:not(:disabled)    { background:var(--danger); color:#fff; }
.btn-ghost     { background:transparent; color:var(--muted); border-color:transparent; }
.btn-ghost:hover:not(:disabled)     { color:var(--text); border-color:var(--border); }
.btn-nuke      { background:linear-gradient(135deg,#3d6fff,#00d4aa); color:#fff; border:none; font-weight:600; } /* rare, deliberate destructive-with-flair */
.btn-sm        { padding:4px 10px; font-size:11px; }
/* mobile: .btn min-height 44px, .btn-sm 40px (touch targets) */
```

**Inputs** — `background:var(--surface|card)`, `1px solid var(--border)`, `border-radius:var(--radius-sm)`, focus → `border-color:var(--accent)` + the global `:focus-visible` ring. Placeholder in `--muted`.

**Cards** — `background:var(--card)`, `1px solid var(--border)`, `border-radius:var(--radius-lg 8px)`, shadows only when truly floating (§6).

**Data table** — header row = mono ALL-CAPS 10–11px `--muted`; `tbody tr` bottom `1px solid var(--border)`, `tr:hover background:var(--card)` (`transition:background .1s`). Numbers right-aligned, mono.

**Tabs / section rows** — text `--muted` → `--text` on hover, active gets an `--accent` underline/indicator; scroll containers hide their scrollbar; on mobile the ‹ › scroll buttons are hidden (swipe).

**Tags/pills** — `border-radius:var(--radius-lg→pill)`, semantic bg tints (`--color-background-success/danger/warning`) with matching text token.

**Toast** — `--card` bg, `--shadow-md`, `slideIn .2s`, min 240 / max 380px.

**States rule:** every interactive element must define **default / hover / active / focus-visible / disabled**. Focus is a global `2px solid var(--accent)` ring via `:focus-visible` (keyboard only).

---

## 5. Layout Principles

- **Page** sits on `--bg`; content panels on `--surface`; window chrome titlebar `#07090f` with a `1px --border` bottom edge.
- **Spacing scale (4px base):** `--space-1..12` = 4/8/12/16/20/24/32/48. Use tokens, not ad-hoc px.
- **Radius:** `--radius-xs 3 · sm 4 · md 6 · lg 8 · xl 12 · pill 999 · round 50%`. Buttons/inputs sm–md, cards lg, modals xl, badges lg–pill.
- **Density first:** tables and lists are the primary layout; prefer a tighter row and a mono column over airy cards. Whitespace is earned, not default.
- **Borders separate, not shadows** — 0.5px hairlines are the app-wide convention (1px for primary container edges); reserve shadow for floating surfaces only.
- **Containers:** full-width working areas (this is a tool, not a centered marketing column); constrain reading width only in prose (runbooks/docs).

---

## 6. Depth & Elevation

```css
--shadow-sm: 0 1px 2px  rgba(0,0,0,.35);   /* subtle lift: hovered card */
--shadow-md: 0 4px 14px rgba(0,0,0,.45);   /* toasts, floating bars */
--shadow-lg: 0 8px 32px rgba(0,0,0,.6);    /* modals, popovers */
```
Elevation ladder: `--bg` → `--surface` → `--card` (color does most of the depth); add a shadow only when a surface actually floats above the page (toast, modal, dropdown). Never shadow a static card in a grid.

---

## 7. Animation & Interaction  — **Level L1 (functional only)**

DocHub is L1 by design: micro-transitions and feedback, nothing scroll-driven.

- Transitions: `.15s` on color/border/background for buttons, tabs, inputs; `.1s` on table-row hover.
- Only two keyframes exist and that's correct: `spin` (loading spinner) and `slideIn` (toast entry).
- Interaction feedback: hover state on every actionable element; `:focus-visible` ring for keyboard; optimistic UI + toast for async actions.
- **No** scroll reveal, parallax, pinning, marquee, magnetic buttons, or custom cursor.

**Gap to fix (audit):** globals.css has **no `prefers-reduced-motion` block** despite `spin`/`slideIn`. Add:
```css
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation-duration:.001ms !important; animation-iteration-count:1 !important;
                            transition-duration:.001ms !important; scroll-behavior:auto !important; }
}
```
(Keep the spinner's rotation exempt if you want a still "busy" indicator, or swap it for an opacity pulse.)

---

## 8. Do's and Don'ts

**Do**
1. Reference colors only through the CSS variables; dark is the only theme.
2. Use IBM Plex **Mono** for every ID/IP/MAC/serial/number/timestamp — it's how DocHub signals "real data."
3. Keep the button set to the 6 documented variants; add a semantic meaning, not a new color, when you need "another" button.
4. Let 0.5px `--border` hairlines do the separating; reach for shadow only when a surface floats.
5. Right-align and mono-set numeric table columns.
6. Give every interactive element all five states, incl. the `:focus-visible` accent ring.
7. Keep `--muted`/text-muted at their AA-tuned values.
8. Preserve density — a tighter table beats a roomier card grid in this product.

**Don't**
1. ❌ Add landing-page spectacle — WebGL, aurora/gradient hero backgrounds, scroll-story pins, marquees, custom cursor. Wrong product.
2. ❌ Introduce a light theme or hardcode hex values.
3. ❌ Use Arial/Inter/Roboto/system-ui as a primary font, or any serif/display face.
4. ❌ Spawn new one-off button/badge variants (the sister-app "64 button variants" failure mode).
5. ❌ Use color decoratively — every non-neutral color must carry status/money/danger meaning.
6. ❌ Replace hairline borders with heavy/drop-shadow separation between static rows/cards.
7. ❌ Animate on scroll or add motion without a `prefers-reduced-motion` path.
8. ❌ Center content into a narrow marketing column — this is a full-width working tool.

---

## 9. Responsive Behavior

- **Breakpoint:** a single mobile breakpoint (~`≤768px` window chrome / tab behavior); desktop-first.
- **Touch targets:** `.btn` min-height **44px**, `.btn-sm` **40px** on mobile (already in globals.css).
- **Tabs/section rows:** hide the ‹ › scroll buttons on mobile — thumbs swipe the row directly; scrollbars hidden but scroll retained.
- **Tables → cards:** on narrow widths, collapse wide data tables to stacked key/value rows rather than horizontal scroll where a table is a primary read; keep true grids (e.g. rack/port maps) horizontally scrollable.
- **No horizontal page overflow** at ≤600px; the mono data columns wrap or truncate with a title attr, never push the layout.
- **Print:** the physical-layer/port views redefine `--color-fill-*` under `@media print` because the port state *is* the deliverable — preserve that when touching those components.

---

### Audit summary (what "going over DocHub entirely" found)
- ✅ **Fonts load correctly** via `next/font` (no silent Courier-New fallback like TicketHub).
- ✅ **Contrast is AA-tuned** — muted tokens already lifted; `--on-accent` sized to ≥4.5:1.
- ✅ **Button system is disciplined** (6 variants), the opposite of the sister-app sprawl.
- ✅ **Restraint is correct** for a dense internal tool — motion is L1, borders carry separation.
- ⚠️ **Gap:** no `prefers-reduced-motion` handling (see §7) — the one concrete fix worth making.
- ℹ️ Tokens live in two places (`pcc-theme-reference.md` + `globals.css`); this DESIGN.md is now the third. Keep **globals.css authoritative** and treat the docs as generated from it.
