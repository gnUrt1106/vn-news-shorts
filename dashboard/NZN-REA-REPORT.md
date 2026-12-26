# NZN-REA-REPORT.md — Motion & Design System Extraction (`https://nzn.co.jp/en/`)

**Source Analyzed:** Shipped production bundles of `https://nzn.co.jp/en/` (Astro + Three.js + Tailwind v4)
**Date:** `2026-12-26`
**Reconstructed Into:** [nzn-motion.js](file:///Users/thetrung/Projects/vn-news-shorts/dashboard/nzn-motion.js) & [styles.css](file:///Users/thetrung/Projects/vn-news-shorts/dashboard/styles.css)

---

## 1. Shipped Artifact Inventory
- **Stylesheets:** `abk1uov.css` (Adobe Typekit `neue-haas-grotesk-display`), `Layout.D0116nVE.css`, `IndexMenu.IT0sShoV.css`, `WorkOutline.BS83E7x1.css`, `IndexPage.oCEq048K.css`.
- **Entry Scripts:** `PageTransition.astro_astro_type_script_index_0_lang.D5bhj4Kr.js`, `IndexPage.astro_astro_type_script_index_0_lang.pRmrj_eV.js`.
- **Key Motion Modules Extracted:**
  - `scrollFollow.EhtRaAyI.js` (795 B) — FPS-independent damped scroll follower with median frame-interval estimator.
  - `textBlockMotion.DMoJ_kLF.js` (3,144 B) — `Intl.Segmenter` grapheme-level redaction reveal engine with Mulberry32 PRNG.
  - `loadingIntroMotion.BchmqbF8.js` (2,027 B) — `easeInOutQuint` intro timeline.
  - `config.BueEbtHV.js` (885 B) — 120-band vortex ribbon constants & page-transition timing curve.

---

## 2. Extracted Design System Tokens → Dashboard Mapping

| Token Role | `nzn.co.jp/en/` Observed | Dashboard Obsidian Dark (Default) | Dashboard Editorial Light (`[data-theme="light"]`) |
|------------|-------------------------|-------------------------------------|----------------------------------------------------|
| Background | `#FFFFFF` (editorial) / `#020305` (menu dark) | `#020305` | `#FFFFFF` |
| Surface / Block | `--blk-bg: #F2F2F2` | `#0A0C10` / `#111318` | `#FAFAFA` / `#F2F2F2` |
| Hairline Border | `#D1D1D1`, `#DDD` | `rgba(255,255,255,0.14)` | `#D1D1D1` |
| Primary Ink | `#000`, `#3C3C3C`, `#6A6A6A` | `#FFFFFF`, `#C7CBD4`, `#8B92A0` | `#000000`, `#3C3C3C`, `#6A6A6A` |
| Wireframe Accent | `#FF3C64` (`#ff3c641f` soft) | `#FF3C64` (`rgba(255,60,100,0.14)`) | `#FF3C64` (`rgba(255,60,100,0.10)`) |
| Serif Display | `PP Eiko` / `UZU Index Serif` (`-0.04em`) | `Cormorant Garamond` (`500/600`, Vietnamese-safe) | `Cormorant Garamond` (`500/600`) |
| Sans UI | `neue-haas-grotesk-display` / `Helvetica Neue` | `Inter` (`400–700`) | `Inter` (`400–700`) |
| Easing | `cubic-bezier(.23, 1, .32, 1)` & `(.33, 1, .68, 1)` | `--ease-out-quint` & `--ease-out-cubic` | `--ease-out-quint` & `--ease-out-cubic` |
| Radii | Architectural sharp (`0px`) | `0px` cards/panels, `2px` controls | `0px` cards/panels, `2px` controls |

---

## 3. Reconstructed Motion Primitives (`dashboard/nzn-motion.js`)
1. **`ScrollFollow` + `initScrollRail()`:** Exact analytical drop-frame damping formula (`dampedStep`), tracking median of last 12 frame intervals (`4..24ms`), driving the 2px top `#FF3C64` progress hairline.
2. **`TextBlockMotion` (`playTextBlockEnter`, `attachHoverTextBlock`):** Vietnamese-safe `Intl.Segmenter(granularity: 'grapheme')` splitting + Mulberry32 PRNG (`1831565813`) mixed `fill` / `outline` redaction sweep on section mastheads, episode title switches, and top-nav tab hovers.
3. **`VortexRibbonEngine` (`createVortexBackground`, `createVortexTransition`):** Exact 120-band parameters (`width: 1.15`, `bandLength: 0.54`, `flowSpeed: 0.02`, `inflowAccel: 3`, `precessSpeed: 1`, `lineWidth: 0.5`, `easeInOutQuint`). Ambient background pauses when `document.hidden`; transition veil sweeps smoothly on load & tab switches.
4. **`observeCardReveals()`:** `IntersectionObserver` staggered card entrances + `0.7s var(--ease-out-quint)` thumbnail zoom.
5. **Optical Blur Hover (`.nzn-blur-link`):** Subtle `filter: blur(0.06em)` (`0.2s ease-out`) inside `@media (hover: hover)`.

> All motion primitives automatically respect `@media (prefers-reduced-motion: reduce)`.
