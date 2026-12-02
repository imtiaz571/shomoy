# SOMOY Design System — Final

**The design system for SOMOY**, the AI-powered family healthcare assistant for Bangladesh.
Built from three evidence bases: (1) recent.design and its featured work, (2) published research on how beautiful websites are designed and judged, (3) the best-designed health apps in SOMOY's category (Ada, Medisafe, Counsel Health).

Status: **v2.0 (final)** · 2026-11-29 · Applies to: SOMOY web app (PHP 8 + Bootstrap) and the `somoy-web-design` prototype.
Companion research: `BEAUTIFUL_WEB_DESIGN_RESEARCH.md` in this folder.

> Values marked *(est.)* are visual estimates from screenshots (recent.design publishes no specs). Research statistics are cited with their studies. Everything else is a binding rule for SOMOY.

---

Apply the design tokens and shared layouts through the PHP pages and includes in `frontend/`. Use JavaScript for browser interactions and keep the same typography, theme, and accessibility rules across PHP screens.

## 1. Why this system looks the way it does (the evidence)

- Users judge a website's visual appeal in **~50 milliseconds**; low visual complexity and category-typical design are rated most appealing (Lindgaard et al., 2006; Google).
- For **health websites specifically, 94% of mistrust reasons were design-related** — busy layout, weak navigation, colour misuse, small print, too much text (Sillence et al., 2004). For SOMOY, design *is* the first safety signal.
- **75%** of people judge credibility from design alone (Stanford); **53%** of mobile users abandon pages slower than 3 seconds (Google); **88%** don't return after one bad experience.
- The universal finding across design guides: beautiful = **restraint + repetition**. Few colours, two typefaces, three text sizes, one spacing rhythm, repeated everywhere. Professional design looks expensive because it repeats itself.

## 2. Principles

1. **One loud element per screen.** A single dominant element — the next dose, the pending verification, the chart. Nothing competes at the same scale. *(recent.design's featured sites, unanimous)*
2. **Colour is rationed.** Near-monochrome neutrals carry the UI; SOMOY green is the one brand accent; marigold and red are semantic only (§4).
3. **Whitespace is the grid.** Sections separate by air, not by boxes and background changes. Proximity shows relationship.
4. **Operate, don't decorate.** SOMOY is a task tool: scanability, consistency, familiar patterns. Brand lives in precise details.
5. **Calm technology.** Like Ada: complex AI hides behind a calm, step-by-step surface. Plain language first, detail on demand (progressive disclosure).
6. **Animate the object or the state, never the page.** Motion means something or it doesn't ship.
7. **Safety is a visual language.** The extracted → confirmed gate has one consistent treatment everywhere (§8.6), and it outranks every other rule in this document.

## 3. Inspiration map

| Source | What SOMOY takes |
|---|---|
| recent.design (the gallery itself) | White/grey chrome, pill filters, hairline metadata tables, quiet grey labels |
| Augen (health tech) | Airy clinical whitespace, all-pill controls, soft diffused depth, outlined accent chips |
| X Advertising | Slim left rail, flat panels, one black pill primary |
| Interfere | Grotesque headline + one italic-serif accent word; label–value rows; glow behind hero panel only |
| Becane Paris / Icebug | Editorial restraint; colour delegated to content; dark gradient only as a legibility layer |
| Nothing to Watch | "Cinema dark" dark mode: pure black, colour only inside content |
| Ada Health | Calm conversational AI; progressive disclosure in explanations (plain first, detail on tap) |
| Medisafe | Visual pillbox for medicines; family pillboxes in one place; caregiver alerted on missed dose |
| Counsel Health | Messaging-first UI can be award-grade — the assistant is a first-class screen, not a popup |

## 4. Colour

### 4.1 Tokens

| Token | Value | Use |
|---|---|---|
| `--bg` | `#FFFFFF` | Page canvas (light) |
| `--bg-subtle` | `#F6F6F4` *(est.)* | App shell ground |
| `--surface` | `#F0F0EF` *(est.)* | Inactive pills, panels, rail fill |
| `--ink` | `#111111` | Headlines, primary buttons, active states |
| `--text-2` | `#6F6F6C` *(est.)* | Body copy, labels, inactive nav |
| `--border` | `#E5E5E2` *(est.)*, 1px | Every hairline divider and card border |
| `--palm` | Deep palm green (project colour) | Brand accent; care/confirmed; taken doses |
| `--marigold` | Marigold (project colour) | **Verify / confirm only** (§8.6) |
| `--alert` | Report red (project colour) | Out-of-range values only, always shown with the report's own printed range |
| `--accent-blue` | `#2563EB` *(est.)* | Functional indicators only: active nav marker, links |

### 4.2 Rules

- **60 / 30 / 10:** 60% background, 30% surfaces, 10% accent. Total palette ≤ 5 colours on any screen.
- One accent per view. A marigold (verify) screen does not also decorate with green.
- **Contrast floors (WCAG):** body text ≥ **4.5:1**, large text ≥ 3:1 — checked for Bangla text too, not just English.
- No gradient background fills. Permitted gradients: a soft glow *behind* a hero panel; a legibility scrim over photography.
- Functional colour is small: dots, rings, deltas. Never a coloured banner — except the marigold verify banner (§8.6).

### 4.3 Dark mode — Cinema dark

Pure black `#000000` ground, white type, colour only inside content (charts, report paper, status). Chrome reduces to hairlines and small circular icon buttons. Never a mechanical inversion of light mode. Theme is chosen **in-app** (explicit Light/Dark switch), never left to the OS setting alone.

## 5. Typography

Two working faces + one accent + one Bangla face. No second sans, no light weights.

| Role | Face | Spec |
|---|---|---|
| Working sans | **DM Sans** | 400 body · 500 nav/sub-heads · 700 headlines; sentence case; tight leading on headlines |
| Serif accent | **Newsreader** italic | Headlines only; **max one italic serif word per headline** |
| Bangla | **Hind Siliguri** | Same roles/scale as DM Sans; all Bangla UI and explanations |
| Numerals | DM Sans `tabular-nums`, bold | Readings, doses, adherence; mono only for true data/code |

### Type scale (modular, ratio 1.25)

| Token | Size | Line-height | Use |
|---|---|---|---|
| `type.display` | 40–64px | 1.0–1.1 | Screen hero headline, max 2 lines |
| `type.h2` | 28–36px | 1.15 | Section titles |
| `type.h3` | 20–22px | 1.25 | Card titles |
| `type.body` | 16px (min 14) | 1.5 | Body copy, `--text-2` |
| `type.micro` | 10–12px, uppercase, wide tracking | — | Eyebrows, section labels, stat labels — always grey |

Reading measure: **50–75 characters** per line (≈480–560px column) for explanations and assistant answers.

## 6. Space, radius, elevation

- **Spacing system:** multiples of 8px (4px half-step allowed inside components). Pill padding ≈ 8–10 × 14–20px; nav gaps 24–32px; chip gaps 6–8px; label–value rows 10–12px with a hairline between. Statement surfaces: 80–120px between sections (48–64px mobile); app screens compress the same rhythm (24/32/48px).
- **Radius — either/or rule:** **pill (999px)** for buttons, chips, nav, inputs, toasts, dose rows; **sharp (0)** for data/diagram panels and outline buttons over photos; **small (8–20px) only for cards and media** (report paper, cards, hero panel). Nothing else gets a radius.
- **Elevation:** default shadow is **none**. Depth = hairline borders, soft diffused glow, stacking. `--shadow-soft` (large blur, low opacity, no offset) for toasts and the hero panel only. Never border + hard shadow together.
- **Layout:** slim left rail + one wide content column; no right widget rail. Underlying 12-column grid (Bootstrap); asymmetry is allowed only as a deliberate, single break.

## 7. Layout patterns per screen

- **Dashboard:** hero = today's doses as a **visual pillbox** (Medisafe pattern: morning/afternoon/evening/night quadrants) + the one marigold verification banner if anything is pending. Stats as bold tabular numerals with micro labels, divider-separated.
- **Report Explained:** the report is the hero. Plain-Bangla summary first; each value in label–value rows; tap a value to expand the detail (Ada's progressive disclosure). Out-of-range = `--alert` + the printed range from the report itself.
- **Medicines:** pillbox first, list second. Family members' pillboxes visible in one place; a missed dose surfaces to the caregiver view (Medfriend pattern).
- **Timeline:** the chart is the hero; everything else is hairline rows beneath it.
- **Assistant:** messaging-first (Counsel pattern): user = ink pill bubbles; assistant = flat text on canvas, ≤560px measure; one question/step at a time for anything complex.

## 8. Components

### 8.1 Buttons
Primary: ink pill, white text, ~36–40px, verb + outcome ("Upload report", "Confirm & save") — one per view. Secondary: outlined pill or text link beside it. Inverted: white pill on ink panels. On photos: sharp outline, white micro uppercase. Press feedback: `scale(0.97)` on `:active`, 160ms ease-out; never animate from `scale(0)`.

### 8.2 Chips & pills
Filter chips: `--surface` pill; **active = ink pill, white text**. Outlined blue chips = functional filters only. Status pills: micro text, white-on-dark / ink-on-light.

### 8.3 Navigation
Slim rail: logo top; grey micro section labels; items in `--text-2`; **active = ink/bold + at most one accent marker**; ≤ 8 items per group; no tagline lockups. Mobile: rail → drawer; floating pill bar is the approved alternative for top-level switching.

### 8.4 Cards & panels
Flat, hairline border, card radius only, no shadow. Media cards: one circular icon button max. Hero panel may sit on a soft glow.

### 8.5 Inputs & search
Search: pill, `--surface` fill, no border, grey placeholder. Forms: visible labels always (never placeholder-only); errors inline at the field in `--alert`, stating the fix; helper text in micro grey. Touch targets ≥ 44px.

### 8.6 The verification gate (non-negotiable)
- Anything extracted and unconfirmed is framed in **marigold** — banner, border, or pill — identically on Verify Report, Verify Prescription, and the Dashboard banner.
- Extracted values appear as editable label–value rows beside the paper mock of the original document.
- Confirm stays disabled until the "checked against the original" box is ticked.
- On confirm, marigold leaves the screen; confirmed content renders neutral/palm. **Marigold present = not yet trusted. Marigold absent = confirmed.**

### 8.7 Toasts
White pill, soft shadow, stacked ghost edge; bold title + grey subtitle with tiny green/red deltas. For dose confirmations and upload results.

### 8.8 Assistant refusals
Dose-change and diagnosis refusals use the same calm flat treatment as normal answers — no alarm styling. State the rule, offer the safe alternative ("I can show your confirmed schedule, or help you note a question for your doctor").

## 9. Motion

Motion tokens, used system-wide (never one-off timings):

| Token | Value | Use |
|---|---|---|
| `motion.fast` | 150ms | Hovers, chips, toggles |
| `motion.normal` | 300ms | Panels, toasts, tab changes |
| `motion.slow` | 500ms | Rare deliberate moments (first confirmed report) |
| `ease.out` | `cubic-bezier(0.23, 1, 0.32, 1)` | Default UI easing; never ease-in for UI |

Animate `transform`/`opacity` only; never `transition: all`. Keyboard-initiated and high-frequency actions (dose marking, nav) get no animation. Respect `prefers-reduced-motion`.

## 10. Performance & accessibility budgets

- Page load < **3s** on a mid-range Android phone over 4G (the abandonment threshold); keep pages light — this is a PHP/Bootstrap app for Bangladesh, not a JS showcase.
- Animations at 60fps; no layout shift on load (reserve space for images/charts).
- Contrast §4.2, focus always visible, every action keyboard-reachable, labels on all icon buttons.
- The **squint test** before shipping: squint until text is grey blocks — the intended hierarchy must still read.

## 11. Do / Don't

| Do | Don't |
|---|---|
| Neutrals + one accent per view; content carries colour | Second brand colour, gradient fills, coloured buttons |
| One hero per screen, then air | Competing widgets above the fold |
| One sans 400/500/700, sentence case, ≤1 serif-italic word per headline | Second sans, light weights, all-caps headlines |
| Radius 0 or pill; small radius for cards/media only | Mid-radius everything, hard shadows |
| Ink pill primary + quiet secondary | A new button style per screen |
| Grey micro labels; tabular numerals | Micro type for body; shouty black labels |
| State = text + one tiny visual | Colour alone; big status banners |
| Marigold = unverified, always and only | Marigold as decoration |
| Plain language first, detail on tap | Full medical detail dumped at once |
| Motion from the token table | Entrance choreography, parallax, decorative loops |

## 12. Consistency checklist (run before any screen ships)

- [ ] Only tokens from §4–§6 — no raw hex, no one-off radius/spacing/shadow
- [ ] Exactly one loud element and one primary button
- [ ] First screen reads correctly at a glance (the 50ms test) and passes the squint test
- [ ] Labels grey micro; body 16px/1.5; numerals tabular; measure 50–75 chars
- [ ] Verification states follow §8.6 exactly; marigold means unverified everywhere
- [ ] Dark mode is Cinema dark (§4.3), chosen in-app
- [ ] Bangla set in Hind Siliguri at the same scale; contrast checked in both languages
- [ ] Motion uses §9 tokens; reduced-motion respected; load < 3s on 4G
- [ ] Screen still makes sense in greyscale (state never carried by colour alone)

## 13. Token quick reference (CSS)

```css
:root{
  --bg:#FFFFFF; --bg-subtle:#F6F6F4; --surface:#F0F0EF;
  --ink:#111111; --text-2:#6F6F6C; --border:#E5E5E2;
  --palm:/* deep palm green — brand/confirmed */;
  --marigold:/* verify/confirm ONLY */;
  --alert:/* out-of-range ONLY, with printed range */;
  --accent-blue:#2563EB;
  --radius-pill:999px; --radius-card:16px; --radius-sharp:0;
  --shadow-soft:0 24px 48px rgba(0,0,0,.08);
  --motion-fast:150ms; --motion-normal:300ms; --motion-slow:500ms;
  --ease-out:cubic-bezier(0.23,1,0.32,1);
}
[data-theme="dark"]{ --bg:#000000; /* Cinema dark: white type, colour in content only */ }
```

## Sources

- recent.design — home, Websites, Info (visited 2026-11-29); featured: Nothing to Watch, Augen, X Advertising, Interfere, Becane Paris, Icebug; feed studies: Bending Nav Indicator, Agentic Toast Notifications, Outcome Profile Cards, Allo Font Iteration.
- Lindgaard et al. (2006), 50ms first impressions; Sillence et al. (2004), health-site trust; Stanford Web Credibility Research; Google mobile-speed research — via CXL and Colorlib compilations.
- Tropic Arts, "Color, type, and whitespace"; Beautiful Web Design, "Five Principles"; Framer, "Website Design Basics" (2026); Digital Futures, "Visual Design Principles".
- Awwwards/CSSDA/Godly winner analyses, Q1–Q3 2026 (design-trends specs and art-direction notes).
- Merge, "8 best designed Health apps" (Ada); ScreensDesign Ada breakdown; Medisafe App Store listing and design reviews; The Healthies awards (Counsel Health, Best Product Design UX/UI).
- Installed guidance skills: Frontend Design (Anthropic), Impeccable, UI/UX Pro Max, Web Design Guidelines (Vercel), Emil Design Engineering.
