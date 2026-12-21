# AuvaDesk Design Direction (`DESIGN.md`)

## Design Read
Desktop music streaming, local library, DSP audio shaping, and creative music studio (`AuvaDesk`) by Arrasyd Nanda Fairuz (`zyuudev`), designed for Indonesian and English music listeners in a warm acoustic-editorial plus cover-reactive tonal surface language, dial **ENERGY 2 / RHYTHM 2 / MOTION 2**.

- **Dial:** `ENERGY 2 / RHYTHM 2 / MOTION 2`

## Identity & Personality
- **Voice:** Intimate, grounded, musical, bilingual (Bahasa Indonesia primary, English full parity). Direct and practical labels ("Bentuk suara", "Ruang dan laju", "Kilas balik", "Tanya Auva", "Layar malam"), zero marketing buzzwords, zero em dashes.
- **Identity Motif:** Tactile squircle cards and artwork frames (`16px` surface cards, `12px` covers, `10px` buttons/inputs, `999px` reserved strictly for the primary play/pause transport disc and seek thumb) paired with a live cover-reactive ambient wash restricted to the active listening focal stage.
- **Logo:** Minimal geometric squircle mark enclosing three asymmetric acoustic bars (`AuvaDesk`), rendered cleanly in vector SVG without decorative glow.

## Color System (Max 2-3 Neutrals + 1 Deliberate Accent)
- **Dark Mode (Default for desktop media studio):**
  - Canvas: `#0F0F12` (warm obsidian)
  - Elevated Surface: `#17171B`
  - Recessed Surface: `#0B0B0D`
  - Hairline Border: `rgba(255, 255, 255, 0.08)`
  - Primary Ink: `#F4F4F6` (>15:1 contrast)
  - Secondary Ink: `#A6A6B2` (>7.2:1 contrast)
- **Pure Black OLED Mode ("Hitam pekat"):**
  - Canvas: `#000000`, Elevated Surface: `#0D0D0F`, Border: `rgba(255, 255, 255, 0.10)`
- **Light Mode ("Terang"):**
  - Canvas: `#F6F4F0` (warm acoustic paper)
  - Elevated Surface: `#FFFFFF`
  - Recessed Surface: `#ECE8E1`
  - Hairline Border: `rgba(24, 24, 27, 0.10)`
  - Primary Ink: `#18181B` (>15:1 contrast)
  - Secondary Ink: `#57534E` (>6.8:1 contrast)
- **Single Deliberate Accent (User-selectable presets or cover-extracted):**
  - Default **Senja** (Warm Terracotta Amber): `#D97736` (Dark mode text accent `#F09A5E`, Light mode `#B5581C` for >=4.5:1 AA contrast)
  - Presets: **Senja** (`#D97736`), **Matcha** (`#4E8A60`), **Ocean** (`#2B7F9E`), **Sakura** (`#C75E75`), **Kopi** (`#A6724D`), **Ruby** (`#C24150`), **Gold** (`#B88D2D`), **Mono** (`#71717A`)
  - **Cover-reactive mode:** Samples dominant harmonic hue from active track artwork and clamps lightness/chroma to preserve WCAG AA contrast on both dark and light surfaces.

## Typography (Bundled OFL-1.1 Fonts)
- **Display & Section Headings:** `Bricolage Grotesque` (tight `-0.025em` tracking for hero display headings)
- **UI Body Default:** `Plus Jakarta Sans` (clear Indonesian/Latin readability, balanced geometric proportions)
- **Timecodes, EQ Hz/dB & Technical Readouts:** `Red Hat Mono` with `font-variant-numeric: tabular-nums`
- **Selectable User Typefaces in Settings:** Plus Jakarta Sans, Manrope, Onest, Hanken Grotesk, DM Sans, Sora, Lexend, Atkinson Hyperlegible Next, Fraunces

## Purpose-Gate Decisions
- **Cover Glow:** Restricted solely to the top ambient wash behind the active hero / expanded player canvas; toggleable off in Settings.
- **Frosted Surface:** Applied strictly to the single bottom docked player bar (`backdrop-filter: blur(18px)`) when "Kaca buram" material is selected.
- **Shadows:** Flat hairline elevation for static cards; medium shadow reserved exclusively for floating menus, modals, and the expanded album cover.
- **Motion:** Crisp `180ms cubic-bezier(0.2, 0.8, 0.2, 1)` state transitions; respects `prefers-reduced-motion` and the "Animasi halus" setting.
- **Icons:** Bespoke minimal inline SVG icons drawn on a unified 24px grid for music transport, audio shaping, lyrics, chords, and navigation.
