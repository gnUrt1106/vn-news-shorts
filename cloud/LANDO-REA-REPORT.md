# Lando Norris Landing Page — Reverse-Engineering & Adaptation Report

- **Source Target:** `https://landonorris.com/` (shipped artifacts inspected 2026-12-26)
- **Captured Artifacts (local `/tmp/lando_rea/`):**
  - `index.html` (`221,552` bytes, Webflow published `2026-12-10T16:45:22Z`)
  - `lando.js` (`1,323,370` bytes, `lando-by-OFF+BRAND.05.js`)
  - `lando.css` (`186,727` bytes, `lando-offbrand.shared.4f53262f0.css`)
- **Adaptation Target:** Trà Đá Studio public landing page (`#viewLanding` in `cloud/public/{index.html,styles.css,landing-motion.js,app.js}`), blended with our NZN dual-theme editorial design system (`#020305` / `#FFFFFF`, `1px` hairlines, `#FF3C64`, `Cormorant Garamond` + `Be Vietnam Pro` + `Inter`).

---

## 1. Observed Facts (From Shipped HTML / JS / CSS)

### 1.1 Section Cadence (12 Sections in DOM Order)
1. `<section class="s home-hero">` — Full-viewport (`min-height: 100svh`) centered hero with corner HUD labels.
2. `<section class="s home-marquee">` — Full-bleed horizontal ticker band.
3. `<section class="s">` — Oversized editorial statement band.
4. `<section class="s is-horizontal-track" data-horizontal-section>` — Pinned sticky horizontal scroll reel (`height = trackWidth - innerWidth`) with inner image parallax.
5. `<section class="s is-otot-home" data-otot-top>` — Split dual-column editorial showcase ("ON TRACK / OFF TRACK").
6. `<section class="s is-otot-end" data-otot-bottom>` — Closing parallax visual.
7. `<section class="s home-helmets">` — 4-column cascading vertical-parallax showcase (`[data-helmet-grid]`).
8. `<section class="s" data-nav-theme-target="light">` — Highlight bridge section.
9. `<section class="s is-lando-exe" data-exe-section>` — Elliptical visor clip reveal section.
10. `<section class="s is-home-collabs">` — Campaigns / partnerships section.
11. `<section class="s is-callout-socials">` — Curved fan-out card arc (`[data-social-callout="wrap"]`) + TikTok / Instagram / YouTube callouts.
12. `<section class="s is-footer">` — Clean editorial footer.

### 1.2 Shipped Motion Mechanisms (`lando.js`)
| Selector / Function | Observed Implementation |
| --- | --- |
| `e0()` (`[data-oval-scroll]`) | Wraps each `.line` in `.oval-line-clip-wrap`, starts at `clip-path: ellipse(20% 0% at 50% 0%)` + `y: -40%` (or `40%` bottom), transitions to `ellipse(100% 120% at 50% 0%)` + `y: 0%` with `stagger: 0.15s`, `duration: 1.5s`, `power2.inOut`. |
| `[data-marquee-scroll-direction-target]` | Duplicates `[data-marquee-collection-target]`, loops continuously via `xPercent: -100`, reverses `timeScale` based on scroll direction (`normal` vs `inverted`), and adds scrubbed lateral drift across `0% 100% -> 100% 0%`. |
| `I_()` (`[data-horizontal-section]`) | Measures `.horizontal-track.offsetWidth`, sets outer section `height`, pins `.horizontal-pin-sticky` (`position: sticky; top: 0`), scrubs `x: -(trackWidth - innerWidth)`, and translates inner `.image.is-horizontal-scroll` across `±4rem`. |
| `H_()` (`[data-otot-section]`) | Starts opposing images at `x: -20rem` / `+20rem` and text columns at `-5rem` / `+5rem`, scrubbing both back to `x: 0` with `power2.out`. |
| `ZZ()` (`[data-helmet-grid]`) | Splits `.helmet-grid-item-w` into 4 columns (`index % 4`), starts columns `1..3` offset downward by `C * 5rem`, and scrubs all columns to `y: 0` on scroll. |
| `q8()` (`[data-social-callout="wrap"]`) | Fans cards into a symmetric curved arc: center `{ scale: 1, rotation: 0, x: 0, y: 0, zIndex: 10 }`, outer steps scaling down (`0.9346`, `0.8498`, `0.7756`), rotating (`±7°`, `±14°`, `±21°`), and dropping (`1.3`, `4`, `7.3`). |

### 1.3 CSS Sticky Constraint
- `.horizontal-pin-sticky` requires ancestors without `overflow-x: hidden`. Our existing `cloud/public/styles.css` used `html, body { overflow-x: hidden; }`, which disables sticky pinning in Chromium/WebKit. Switched to `overflow-x: clip`.

---

## 2. Reconstructed Adaptation (Zero External Dependencies)

We rebuilt all 6 motion mechanics in pure vanilla ES modules (`cloud/public/landing-motion.js`) without GSAP, jQuery, Rive, or Webflow:
1. **`runVipPreloader`** — Snappy split-shutter orbital preloader (`750ms` count + `140ms` `#FF3C64` laser, skippable, once per `sessionStorage`).
2. **`initOvalScrollReveals`** — One-shot elliptical mask reveal (`[data-oval-scroll]`) + crisp slide-up reveal (`[data-reveal]`) with **zero continuous `blur()`** and a **bottom-of-page guarantee** so the footer and member CTA always reach `opacity: 1; filter: none`.
3. **`initDirectionMarquee`** — Infinite scroll-direction-reactive marquee featuring crisp inline SVG logos for **TikTok**, **YouTube Shorts**, and **Instagram Reels**.
4. **`initHorizontalTrack`** — Desktop sticky pinned horizontal reel showcasing 6 real 9:16 scenes extracted from our morning render (`/assets/shows/`), degrading cleanly to a native touch-snap horizontal strip on mobile (`<= 900px`).
5. **`initSplitConverge`** — Opposing `TRONG XƯỞNG` / `LÊN SÓNG` editorial columns that converge smoothly to `x = 0` on scroll.
6. **`initCascadingGallery`** — 4-column staggered gallery displaying 8 real 9:16 frames from the morning output, with click-to-zoom lightbox preview.
7. **`initFanOutShowcase`** — Interactive 5-card curved fan-out arc (no `overflow: hidden` clipping) synced to an editorial annotation panel, keyboard/button controls, and live channel statuses from `/api/public/landing`.

## 3. Root-Cause Bug Fixed from Previous Version
- Previously, `initScrollFocusReveal()` continuously mapped `blur()` and `opacity` to `rect.top / viewportHeight`. Near the bottom of the page, `footer.landing-footer-vip` can never scroll high enough to satisfy `(vh * 0.94 - rect.top) / (vh * 0.38) >= 1`, leaving it permanently blurred at max scroll.
- Replacing continuous scroll-blur with one-shot `IntersectionObserver` reveals + a max-scroll safety pass fixes that completely.

## 4. Public Privacy Guardrail
- `#viewLanding` contains zero internal infrastructure or vendor names (no `Cloudflare`, `D1`, `Workers`, `9Router`, `Gemini`, `OpenRouter`, `Groq`, `GPU`, `Colab`, `RSS`, or `GitHub`).
