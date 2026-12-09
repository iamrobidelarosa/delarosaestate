# Dela Rosa Household Command Center — v2.0 UI/UX & Design Token Blueprint

**Author:** Iris (`@ui-designer`)  
**Coordinator:** Mooji (Chief of Staff)  
**Implementation Lead:** Turing (`@code-expert`)  
**Target Directory:** `00-Butler-Dashboard/`  
**Design Language:** Cryo-Luxe / Obsidian Glass Telemetry

---

## 1. UX Audit & De-Cramping Diagnosis

### Why v1 Felt Cramped
Inspection of `00-Butler-Dashboard/index.html` and `00-Butler-Dashboard/style.css` reveals five structural bottlenecks:
1. **Overloaded Sticky Header (`#header-bar`):** Brand crest, 3 status counters, digital clock, 4 specialist room links (`sterling.html`, `lyra.html`, `comic-creator.html`, `knowledge-team.html`), and `#btn-manual-sync` all compete on a single horizontal strip.
2. **Endless Vertical Wall on `index.html`:** Stacking Mooji's deck + 3 full-height `#daily-notifications` prose cards + `#inbox-panel` + `#estate-3d-wrapper` (`460px` tall) + `#workers-grid` (all 19 cards) creates excessive scroll depth and visual fatigue.
3. **3D HUD Button Overflow:** `#estate-3d-wrapper` renders 21 inline `[data-focus-worker]` buttons horizontally inside the canvas header bar, creating horizontal scroll clutter and wrapping noise.
4. **Monochrome Dark-Slate Compression:** Heavy use of `Inter` at tight padding (`1.1rem`–`1.25rem`) with low-contrast `rgba(17, 24, 39, 0.72)` surfaces flattens hierarchy between primary telemetry and secondary metadata.
5. **Disconnected Specialist Rooms:** `sterling.html`, `lyra.html`, `comic-creator.html`, and `knowledge-team.html` use separate `.sterling-topbar` / `.agent-room-topbar` headers with only a back link (`← Estate dashboard`).

### v2 Resolution Principles
- **Progressive Disclosure via Multi-Page Architecture:** Keep `index.html` as a high-signal executive hub; move long-form reading (`briefing.html`) and full 19-agent management (`roster.html`) to dedicated, airy workspaces.
- **Persistent Spatial 3D Widget:** Lift `#estate-3d-wrapper` out of the document flow into a **floating, collapsible, and expandable spatial viewport** (`#estate-3d-floating`) so the 3D Living Estate is always one click away without consuming `460px` of static vertical real estate.
- **Typographic Air & Luminous Contrast:** Upgrade font stack to `Space Grotesk` + `Plus Jakarta Sans` + `JetBrains Mono` with calibrated starlight-white and cyan/gold/emerald accents.

---

## 2. Information Architecture & Multi-Page Strategy

### Shared Navigation Shell (`#command-topbar`)
All pages (`index.html`, `briefing.html`, `roster.html`, `sterling.html`, `lyra.html`, `comic-creator.html`, `knowledge-team.html`) share one unified glass navigation shell:

- **Dimensions:** `position: sticky; top: 0; z-index: 50; height: 68px;` (`backdrop-filter: blur(20px)`), inner container `max-width: 1440px; padding-inline: clamp(1rem, 2.5vw, 2rem);`.
- **Zone 1 — Left (Brand & Live Heartbeat):**
  - Estate Crest SVG (`36px × 36px` rounded-xl cryo-glass badge with emerald live dot) + `Dela Rosa` wordmark + subtle `ESTATE OS v2` mono tag.
- **Zone 2 — Center (Primary Page Switcher + Rooms Menu):**
  - Pill navigation track (`background: rgba(255,255,255,0.03); border: 1px solid var(--border-glass); border-radius: 9999px; padding: 4px;`):
    1. `Command Hub` -> `index.html`
    2. `Daily & Mail` -> `briefing.html` (with optional unread mail / briefing dot indicator)
    3. `Operations (19)` -> `roster.html`
    4. `Rooms ▾` -> Clean glass popover dropdown linking to:
       - `📈 Sterling — Finance Room` (`sterling.html`)
       - `🎵 Lyra & Vega — Music & Video Studio` (`lyra.html`)
       - `📚 Panel — Comic Studio` (`comic-creator.html`)
       - `✍️ Knowledge Team — Author/Review/Publish` (`knowledge-team.html`)
- **Zone 3 — Right (Compact Telemetry & Sync):**
  - Compact LED status pill (`#count-active`, `#count-waiting`, `#count-idle` with clean dot + tabular number).
  - Live Clock (`#live-clock`) + Date (`#live-date`, `hidden xl:block`).
  - Manual Sync button (`#btn-manual-sync` with `#sync-seconds`).
- **Mobile (`< 768px`):** Primary 3-tab nav moves to a clean sub-row or fixed bottom glass tab bar (`height: 60px`) so the top bar never wraps awkwardly.

### Page Specifications

#### Page 1: `index.html` — Command Hub (Executive Overview)
*Density target: Fits comfortably within ~1.5 desktop viewports without feeling crowded.*
1. **Mooji Directive Hero (`#mooji-deck`):**
   - Full-width airy hero card (`padding: 2rem`, `border-radius: 1.5rem`, `1px` animated cyan-to-violet top border beam).
   - Left: Mooji crest/avatar (`64px`), `Mooji` display heading, `ACTIVE` luminous pill, `Main Butler & Chief of Staff`.
   - Right: Current Directive & System Focus glass panel (`#mooji-task`, `#mooji-updated-time`) + two quick CTA links: `View Daily Dispatch →` (`briefing.html`) and `Manage All 19 →` (`roster.html`).
2. **Estate Telemetry Strip (4-Column KPI Row):**
   - Grid: `grid-template-columns: repeat(4, minmax(0, 1fr))` (`2-col` tablet, `1-col` mobile), `gap: 1.25rem`.
   - Cards:
     1. **Active Specialists** (`#kpi-active`, emerald accent) — links to `roster.html?status=active`.
     2. **Waiting / Attention** (`#kpi-waiting`, amber accent) — links to `roster.html?status=waiting`.
     3. **Unread Mail** (`#kpi-unread-mail`, cyan accent) — populated from `/api/inbox`, links to `briefing.html#inbox-panel`.
     4. **Today's Dispatch** (`#kpi-dispatch-status`, violet accent) — e.g. `3 / 3 Ready` from `daily-notifications.json`, links to `briefing.html`.
3. **Executive Preview Split Row (2-Column: `1.15fr 0.85fr`, `gap: 1.5rem`):**
   - **Left — Today's Dispatch Highlights (`#home-dispatch-preview`):**
     - Compact interactive tab pills (`Bodhi · Bread` | `Sage · Fuel` | `Atlas · Training`) showing one focused highlight at a time (verse reference + 2-line preview, or meal headline, or workout focus + duration), keeping vertical height compact (`~260px`) with `"Open Full Dispatch →"` button to `briefing.html`.
   - **Right — Hermes Inbox Snapshot (`#home-inbox-preview`):**
     - Renders at most **4** latest emails (unread prioritized visually with glowing cyan/emerald dot), clean single-line sender + subject + relative timestamp, and `"Open Full Inbox →"` button to `briefing.html#inbox-panel`.
4. **Active & Waiting Spotlight (`#spotlight-grid`):**
   - Shows **only** workers whose status is `active` or `waiting` (capped at 6 cards on home, sorted `active` first, then `waiting`), using `grid-template-columns: repeat(auto-fill, minmax(320px, 1fr))` with `1.25rem` gap.
   - If 0 workers are active/waiting, shows a calm `"All 19 specialists are currently standing by"` glass banner with 3 featured quick-room shortcuts + `"Browse Full Roster (19) →"` CTA.
   - Includes a clean footer action tile or header link: `View all 19 specialists in Operations Matrix →` (`roster.html`).

#### Page 2: `briefing.html` — Daily Dispatch & Mail Hub
*Purpose: Calm, spacious editorial reading room.*
1. **Page Intro Header:** Eyebrow `DAILY DISPATCH & COMMUNICATIONS`, Display H1 `Morning Briefing & Inbox`, Date + Refresh/Restore toolbar (`#btn-clear-notifications`, `#btn-restore-notifications`, `#btn-inbox-refresh`).
2. **Section 1 — Daily Dispatch (`#daily-notifications-grid`):**
   - 3-column desktop grid (`gap: 1.5rem`, `1-col` below `1024px`).
   - Generous internal padding (`1.75rem`), `line-height: 1.65`, clean verse callout (`Bodhi`), structured meal list (`Sage`), and exercise step breakdown + duration badge (`Atlas`).
   - Preserves `#daily-notifications-error`, `#daily-notifications-storage-warning`, `#daily-notifications-clear-status`, and `DISMISSED_NOTIFICATIONS_KEY` compatibility in `app.js`.
3. **Section 2 — Hermes Inbox Triage (`#inbox-panel`):**
   - Full read-only Gmail list (up to 20 messages) with filter pills (`All` | `Unread Only`), search-by-sender/subject quick filter, unread badge counter (`#inbox-count`), and generous row padding (`0.9rem 1.15rem`).

#### Page 3: `roster.html` — Specialist Operations Matrix
*Purpose: Uncluttered command matrix for all 19 specialists.*
1. **Category Filter Tabs (`[data-domain-filter]`):**
   - `All (19)`
   - `Home & Wellness` (`cook`, `nutritionist`, `gym-instructor`, `spiritual-advisor`, `travel-buddy`)
   - `Finance & Mail` (`financial-advisor`, `email-manager`)
   - `Engineering & Ops` (`code-expert`, `ui-designer`, `system-administrator`, `database-administrator`, `network-administrator`, `domino-administrator`)
   - `Creative Studio` (`composer`, `video-creator`, `comic-creator`)
   - `Knowledge Team` (`knowledge-article-author`, `knowledge-article-reviewer`, `knowledge-article-publisher`)
2. **Toolbar:** `#worker-search` (wide glass input with search SVG), `#worker-status-filter`, `#btn-reset-worker-filters`, and `#worker-results-summary`.
3. **Spacious Card Grid (`#workers-grid`):**
   - `grid-template-columns: repeat(auto-fill, minmax(310px, 1fr))`, `gap: 1.35rem`.
   - Supports URL query pre-filtering (e.g., `roster.html?status=active` from Command Hub KPIs).
   - Each card includes a `"Focus 3D"` trigger (`[data-focus-in-3d]`) that opens the floating 3D mansion (if collapsed) and pans directly to that specialist.

#### Pages 4–7: Specialist Rooms (`sterling.html`, `lyra.html`, `comic-creator.html`, `knowledge-team.html`)
- Replace `.sterling-topbar` and `.agent-room-topbar` with the shared `#command-topbar` shell (`Rooms ▾` highlights the active room).
- Keep all existing form IDs, chat log IDs, privacy notices, and local Copilot SDK wiring untouched.
- Inherit updated `:root` typography (`Space Grotesk`, `Plus Jakarta Sans`, `JetBrains Mono`) and glass tokens via `style.css`, `agent-room.css`, and `sterling.css`.

---

## 3. Futuristic Typography & Luminous Color Token System

### Google Fonts Import
Include in `<head>` of every HTML page:
```html
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700&family=Space+Grotesk:wght@500;600;700&display=swap" rel="stylesheet" />
```

### Type Scale & Rules
| Role | Font Family | Size / Weight | Tracking / Leading | Color Token |
| :--- | :--- | :--- | :--- | :--- |
| **Page / Hero Title (`h1`)** | `Space Grotesk` | `clamp(1.65rem, 2.8vw, 2.35rem)` / `700` | `-0.03em` / `1.15` | `var(--text-primary)` |
| **Section Heading (`h2`)** | `Space Grotesk` | `1.25rem`–`1.5rem` / `700` | `-0.02em` / `1.25` | `var(--text-primary)` |
| **Card Title (`h3`)** | `Space Grotesk` | `1.05rem` / `600` | `-0.01em` / `1.3` | `var(--text-primary)` |
| **Body / Task Copy** | `Plus Jakarta Sans` | `0.875rem`–`0.9375rem` / `400`–`500` | `0` / `1.6` | `var(--text-secondary)` |
| **Editorial Reading (`briefing.html`)** | `Plus Jakarta Sans` | `0.9375rem` / `400` | `0` / `1.68` | `var(--text-secondary)` |
| **Eyebrows / Telemetry / Badges** | `JetBrains Mono` | `0.6875rem`–`0.75rem` / `600` | `+0.08em` / `1.2` | `var(--accent-cyan)` / `var(--text-muted)` |
| **Clocks / KPI Numbers** | `JetBrains Mono` | `font-variant-numeric: tabular-nums` | `+0.04em` / `1.1` | `var(--text-primary)` |

### CSS Custom Properties (`00-Butler-Dashboard/style.css` `:root`)
```css
:root {
  /* Typography */
  --font-display: 'Space Grotesk', system-ui, sans-serif;
  --font-sans: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif;
  --font-mono: 'JetBrains Mono', ui-monospace, SFMono-Regular, monospace;

  /* Cryo-Obsidian Surfaces */
  --bg-void: #050810;
  --bg-elevated: #0A101D;
  --surface-glass: rgba(13, 20, 36, 0.68);
  --surface-glass-hover: rgba(20, 30, 52, 0.82);
  --surface-glass-strong: rgba(8, 13, 24, 0.88);
  --surface-subtle: rgba(255, 255, 255, 0.035);

  /* Luminous Hairline Borders */
  --border-glass: rgba(148, 163, 184, 0.14);
  --border-luminous: rgba(56, 189, 248, 0.38);
  --border-gold: rgba(245, 196, 81, 0.35);

  /* Luminous Text Hierarchy (WCAG AA+ on #050810) */
  --text-primary: #F0F6FC;
  --text-secondary: #B4C4D8;
  --text-muted: #7C8EA6;

  /* Semantic Futuristic Accents */
  --accent-cyan: #38BDF8;
  --accent-gold: #F5C451;
  --accent-emerald: #2EE59D;
  --accent-amber: #FFB020;
  --accent-violet: #A78BFA;
  --accent-rose: #FB7185;

  /* Spacing & Radii */
  --space-section: 2.25rem;
  --space-card: 1.5rem;
  --space-grid: 1.25rem;
  --radius-card: 1.25rem;
  --radius-control: 0.75rem;
  --ease-cryo: cubic-bezier(0.22, 1, 0.36, 1);

  /* Backwards-compatible aliases for sterling.css & agent-room.css */
  --bg-base: var(--bg-void);
  --bg-surface: var(--surface-glass);
  --bg-surface-elevated: var(--surface-glass-hover);
  --border-subtle: var(--border-glass);
  --border-hover: var(--border-luminous);
  --accent-indigo: var(--accent-cyan);
  --accent-purple: var(--accent-violet);
  --accent-slate: var(--text-muted);
}
```

### Tailwind Config Extension (Inline `<script>` on Pages Using Tailwind CDN)
```js
tailwind.config = {
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: {
        display: ['"Space Grotesk"', 'sans-serif'],
        sans: ['"Plus Jakarta Sans"', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'monospace'],
      }
    }
  }
};
```

---

## 4. Floating, Expandable & Collapsible 3D Living Estate Module (`#estate-3d-floating`)

Replaces the inline `#estate-3d-wrapper` block so the 3D Living Estate floats gracefully above the UI and can be collapsed to a dock pill, viewed as a floating spatial window, or expanded into Theater Mode.

### State Machine & Layout Geometry

| State (`data-estate-state`) | Geometry & Positioning | Controls Visible | Behavior & Persistence |
| :--- | :--- | :--- | :--- |
| **`collapsed`** | `position: fixed; bottom: 1.5rem; right: 1.5rem; z-index: 60;` Width `auto`, height `52px`, `border-radius: 9999px`. | `.estate-pill-bar` visible; `.estate-window-shell` hidden. | Minimal footprint; clears 100% of page content. Saves `'collapsed'` to `localStorage['estate-3d-widget-state']`. |
| **`floating`** (default desktop `>= 1024px`) | `position: fixed; bottom: 1.5rem; right: 1.5rem; z-index: 60;` `width: min(460px, calc(100vw - 2rem)); height: 320px;`. | Compact HUD header with `<select id="estate-focus-select">`, Lighting toggle, Expand-to-Theater button, Collapse button. | Optional pointer drag on `#estate-drag-handle` (clamped within viewport `16px` margin). Double-click HUD header toggles `expanded`. |
| **`expanded`** (Theater Mode) | `position: fixed; inset: 1.25rem; z-index: 70;` (`inset: 0.5rem` on mobile), `border-radius: 1.5rem`, plus `#estate-3d-backdrop`. | Full HUD header + `.estate-theater-rail` quick chips + `Dock Floating` button + `Collapse` button. | `Escape` key returns to `'floating'`. Locks `document.body` scroll while in Theater mode. |

### `estate3d.js` Synchronization Contract
1. **Viewport Resize Sync:** Attach a `ResizeObserver` to `#estate-3d-container` that calls `onWindowResize()` inside `requestAnimationFrame` whenever the widget transitions between `collapsed`, `floating`, and `expanded`, or when the browser resizes.
2. **Pause Loop When Collapsed:** In `animate()`, if `#estate-3d-floating[data-estate-state="collapsed"]`, skip `renderer.render()` to save GPU/battery; immediately resume and call `onWindowResize()` on expand.
3. **Public API Extensions (`window.Estate3D`):**
   - Preserve existing: `init()`, `updateAgents(agents)`, `focusWorker(key)`, `setViewMode(mode)`.
   - Add: `setWidgetState(state)` (`'collapsed' | 'floating' | 'expanded'`), `resize()` (alias to `onWindowResize`), and hook `#estate-focus-select` `change` event directly to `focusWorker(select.value)`.
   - Keep `#hud-target-name` and `#estate-pill-target` synced whenever `updateHudTargetLabel(text)` runs.
4. **Cross-Card Focus Integration:** Clicking `[data-focus-in-3d]` on any worker card in `index.html` or `roster.html` calls `window.Estate3D.setWidgetState('floating')` (or keeps `'expanded'`) and `window.Estate3D.focusWorker(workerKey)`.

---

## 5. Card Anatomy, Spacing, SVG Icons & Micro-Interactions

### Card Anatomy (`.worker-card` v2)
- **Container:** `background: var(--surface-glass); backdrop-filter: blur(18px); border: 1px solid var(--border-glass); border-radius: var(--radius-card); padding: 1.5rem; gap: 1rem;`
- **Top Accent Beam:** `2px` subtle luminous gradient strip along the top edge tinted by status (`--accent-emerald` active, `--accent-amber` waiting, `transparent` idle).
- **Header Row:** Avatar tile (`44px × 44px`), Name (`Space Grotesk`, `1.05rem`), Role (`Plus Jakarta Sans`, `0.78rem`), Status Badge (`JetBrains Mono`).
- **Body Row:** `.task-box` (`Plus Jakarta Sans`, `0.875rem`, `line-height: 1.55`, `color: var(--text-secondary)`, 3-line clamp).
- **Footer Row:** Clean domain tag + relative timestamp + `Focus 3D` button + `Room →` link.

### Responsive Breakpoints
- **`>= 1280px` (Desktop Wide):** Full 4-col KPI strip, 2-col preview row, 3–4 col worker grid, floating 3D window `460px × 320px`.
- **`1024px – 1279px` (Laptop):** 4-col KPI strip, 2-col preview row, 3-col worker grid, floating 3D window `400px × 290px`.
- **`768px – 1023px` (Tablet):** 2×2 KPI strip, stacked 1-col preview row, 2-col worker grid, floating 3D widget defaults to `collapsed` pill.
- **`< 768px` (Mobile):** Single-column layout, compact bottom navigation bar for page switching, floating 3D widget defaults to `collapsed` pill (`bottom: 4.75rem`), Theater Mode uses `inset: 0.5rem`.
