# Chande Bootcamp Preloader — Reverse-Engineering & Adaptation Report

- **Source Target:** `https://chandebootcamp.com/` (shipped artifacts inspected 2026-12-26)
- **Captured Artifacts (`/tmp/chande_rea/`):**
  - `index.html` (`74,896` bytes)
  - `chande-loading.js` (`52,981` bytes, `1,116` lines)
  - `site.css` (`47,037` bytes)
- **Adaptation Target:** `#preloader` on Trà Đá Studio (`https://vn.trada-studio.workers.dev`), rendered in vanilla ES modules with zero external dependencies.

---

## 1. Observed Facts (From Shipped `chande-loading.js`)

| Mechanic | Observed Implementation in `chande-loading.js` |
| --- | --- |
| **Full-bleed 4-cell grid** | Exact ratios `25.625% \| 24.375% \| 24.375% \| 25.625%` (`barHeight: 80px` desktop, `64px` mobile), stroked with `1px` hairlines while loading. |
| **Ordered-dither backdrop** | Full-screen dark canvas (`cl__dither`) painted procedurally using a Bayer 4×4 ordered-dither matrix (`paintDither()`). |
| **Master timeline clock** | Every step is a paused Web Animations API animation (`node.animate(..., { fill: 'both' }).pause()`); a single `requestAnimationFrame` clock writes `anim.currentTime = T`. |
| **Center wipe-in** | `cl__bar` expands from the center via `clipPath: inset(0 50% 0 50%) -> inset(0 0 0 0)`. |
| **Per-word block reveal** | Each word wraps into `.cl__w > (.cl__wt + .cl__wb)`: accent block sweeps `scaleX(0 -> 1)` from `left center`, text snaps `opacity: 0 -> 1` while covered, then block sweeps `scaleX(1 -> 0)` toward `right center` (stagger `55ms`). |
| **Stepped loading curve** | `[0,0] → [0.14,0.15] → [0.3,0.16] → [0.46,0.5] → [0.6,0.53] → [0.8,0.88] → [0.92,0.93] → [1,1]` with smoothstep interpolation between knots. |
| **Center → Top dock & curtain** | Bar slides `translateY(calc(50vh - 40px)) -> translateY(0)`, track fill slides off `translateX(0 -> 101%)`, 3 vertical text flippers roll to post-load labels (`LOADING% -> HANOI clock`, `WORKJAM -> GALLERY`, `CHILL & FUN -> ABOUT`), and backdrop retracts downward `clipPath: inset(0 0 0 0) -> inset(100% 0 0 0)` starting at `35%` of dock progress. |

---

## 2. Trà Đá Studio Adaptation

- **Visual Tokens:** Obsidian `#020305` backdrop with subtle crimson `#FF3C64` ordered-dither warmth, `1px solid rgba(255,255,255,0.16)` cell hairlines, `#FF3C64` crimson progress fill & word-sweep blocks, bespoke 9:16 × trà đá SVG logo.
- **Content (Zero internal tech names):**
  - Cell 1 (`25.625%`): Logo + `TRÀ ĐÁ / STUDIO` | Flipper: `ĐANG TẢI 00%` → `HÀ NỘI HH:MM GMT+7`.
  - Cell 2 (`24.375%`): Full-height `#FF3C64` progress fill (`#clFill`).
  - Cell 3 (`24.375%`): `01` | Flipper: `TIN NÓNG 9:16` → `SẢN PHẨM`.
  - Cell 4 (`25.625%`): `02` | Flipper: `TRÀ ĐÁ KINH TẾ` → `HỆ SINH THÁI`.
- **Snappy Pacing:** Tuned for repeat daily visits (`enter: 420ms`, `load: 1200ms`, `hold: 180ms`, `dock: 680ms`, `reveal: 580ms`, seamless `200ms` cross-fade into `.landing-nav`, total `~2.68s`).
- **Accessibility & Safety:** Plays once per fresh page load (in-memory flag, skips on SPA logout or `prefers-reduced-motion: reduce`), skippable immediately via click, `#clSkipBtn`, or `Escape`, and cleanly unlocks document scroll on completion or skip.
