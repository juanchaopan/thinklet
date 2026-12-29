# Design System: Thinklet 好奇星球 · 暖纸星穹 (Editorial Warm Atelier)

## 1. Visual Theme & Atmosphere
A high-fidelity, cinematic editorial atelier for children's interactive learning and family bookshelf management. Inspired by sunlit hardcover picture-book libraries and celestial study rooms: warm parchment paper canvas (#F6F3EC) kissed by subtle morning apricot warmth in the top-left and cool lunar mist in the top-right, elevating pure crisp cotton-white cards (#FFFFFF) with soft warm-tinted shadows. Calm, refined, and trustworthy for parents; full of wonder and narrative warmth for children — playful without ever feeling childish, candy-colored, or generic AI neon.

## 2. Color Palette & Roles
All foreground colors are calibrated to pass WCAG 2.1 AA (>= 4.5:1) against every light surface.
- **Warm Parchment Canvas** (`#F6F3EC`) — Primary page background with subtle fixed radial ambient light (soft apricot mist top-left, pale celestial silver-blue top-right).
- **Cotton Paper Surface** (`#FFFFFF`) — Elevated cards, sidebar, dialogs, floating sheets, menus, and filter pills.
- **Warm Apricot Tint** (`#F5ECE2`) — Active navigation items, selected list rows, active filter chips, default book cover backdrop, and callout banners.
- **Paper Hairline** (`#E7E0D4`) — Structural 1px borders and subtle dividers.
- **Pressed Linen Border** (`#D3C9B8`) — Input borders, secondary button borders, and dashed empty-slot rings.
- **Midnight Observatory Ink** (`#172136`) — Primary headings, body text, primary pill buttons, and 20px line icons. Never pure black `#000000`. Hover state: `#24324F`.
- **Slate Study Ink** (`#464E63`) — Secondary body text, descriptions, and navigation labels.
- **Distant Mountain Muted** (`#61687A`) — Metadata, timestamps, grade/subject captions, and footer text.
- **Terracotta Amber Accent** (`#A85216`) — Single curated brand accent (saturation < 80%) for focus rings, active selections, checkmarks, selected child pills, and editorial highlights. Strictly replaces neon purple/blue.
- **Forest Emerald** (`#E2F4EA` fill / `#136F46` ink) — Acquired badges, unlocked permanent status, approved tags, and unit progress fill bars.
- **Amber Sunbeam** (`#FBF1D9` fill / `#825200` ink) — Notices, admin badges, retired book alerts, pending status, and usage warnings.
- **Crimson Rose** (`#FCE7EA` fill / `#B81D3A` ink) — Error messages, destructive buttons, and rejected status.
- **Signal Badge** (`#C92A3E`) — Unread counts and attention dots with crisp white numerals.
- **Avatar 5-Color Set** — `#A85216`, `#2457A6`, `#136F46`, `#9E3B6B`, `#825200` (white single-character initials, >= 5.4:1 contrast).

## 3. Typography Rules
- **Font Stack (Zero External Fonts)**: Native CJK + Latin system stack only (`-apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei UI", "Microsoft YaHei", "Noto Sans CJK SC", "Source Han Sans SC", sans-serif`).
- **Display / Page Titles**: Extrabold/Bold, tight letter-spacing (`-0.025em`), calm editorial scale — Page title `30px`, Book detail title `36px` mobile / `48px` tablet+desktop, Card title `18-20px`, Book card title `16px`.
- **Body & Metadata**: Body `16px` relaxed leading (`1.65`), max `65ch` for long-form legal text; Small copy `14px`; Badges `12px` medium.
- **Monospace**: System monospace with generous tracking for 6-character family codes and 16-character unlock keys.

## 4. Component Stylings
- **Buttons**: Full-rounded pills (`9999px`), minimum `44px` tap target height. Primary uses `#172136` fill with white text and tactile `0.97` active press scale; secondary uses `#FFFFFF` with `#D3C9B8` hairline border; destructive uses `#B81D3A` text or fill. Zero neon outer glow.
- **Cards**: Generously rounded `20px` (`1.25rem`), `#FFFFFF` fill, `1px solid #E7E0D4`, diffused warm shadow (`0 2px 6px rgba(23,33,54,0.03), 0 10px 28px -6px rgba(92,70,42,0.07)`).
- **Dialogs & Floating Sheets**: `28px` (`1.75rem`) corners, deep refined elevation shadow. Touch (`pointer: coarse`) opens floating bottom sheets (`max-width: 560px`, 12-16px safe bottom margin); mouse (`pointer: fine`) opens centered dialogs and anchored dropdown menus.
- **Book Covers & Hero**: 3:4 hardcover ratio with realistic left-edge spine crease, subtle asymmetric corner radius (smaller at spine, larger at fore-edge), and deep book drop shadow. Book detail hero blends a soft blurred ambient backdrop extracted from the cover fading seamlessly into `#F6F3EC`.
- **Iconography**: Retain full brand Logo, Planet Logo Mark, Rabbit Teacher illustrations, and illustrated hardcover book art. Replace all small 3D garden UI icons with a cohesive `20px` (`1.75px` stroke, round cap/join) architectural line SVG icon system.

## 5. Layout Principles
- **Desktop (>= 1024px)**: Left `248px` warm paper sidebar (logo mark, family switcher pill, Current Family section: Library / Children / Family, hairline divider, Parent section: Messages with unread pill / Enter Unlock Code / Join Family / Profile) + centered main canvas (`max-width: 1024px` for gallery/books, `768px` for reading/settings).
- **Tablet & Phone (< 1024px)**: Translucent blurred sticky top bar (logo mark, family switcher, parent avatar menu trigger) + pinned bottom tab bar with safe-area padding.
- **Visitor Home**: Asymmetric cinematic split-screen on desktop (left editorial value narrative, single primary CTA + secondary child login + quiet 3-platform pill strip; right sunlit ambient stage cradling Rabbit Teacher with floating speech bubble), collapsing cleanly to single column on phone.
- **Public Footer**: Subtle translucent hairline bar carrying Legal links on left and ICP/MPS filing badges + copyright on right.

## 6. Motion & Interaction
- Fluent 2 inspired physics: enter `cubic-bezier(0.1, 0.9, 0.2, 1)` (250-300ms), exit `cubic-bezier(0.8, 0, 0.78, 1)` (150ms), move `cubic-bezier(0.33, 0, 0.67, 1)`.
- Staggered 40ms cascade rise for gallery cards; gentle 4px vertical float loop for Rabbit Teacher on home; hardware-accelerated `transform` & `opacity` only; full `prefers-reduced-motion` support (<= 100ms, no loops).

## 7. Anti-Patterns (Banned)
- No AI purple/blue neon accents or outer glow buttons.
- No pure black `#000000` or harsh cold gray borders.
- No external web fonts or third-party image CDNs.
- No emojis in UI chrome, no fake stats/metrics cards, no "Scroll to explore" filler, no overlapping text over illustrations.
