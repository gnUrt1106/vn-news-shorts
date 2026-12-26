# Awwwards Motion Reverse-Engineering Report (`landing-motion.js`)

## 1. Targets Inspected
- **VisualBusiness (Awwwards SOTD):** `https://www.vvisual.biz/`
  - Shipped bundle inspected: `/_astro/Canvas.astro_astro_type_script_index_0_lang.CAtcVYRk.js` (257 KB), `/_astro/studio-route.CTiW9q-o.css`, `/_astro/_locations_.B9ZIAX8s.css`.
- **NZN (Prior extraction in repo):** `https://nzn.co.jp/en/` (reused vortex ambient ribbon and editorial typography system).

## 2. Observed Patterns vs. Reconstructed Implementation

### A. Frame-Rate-Independent Exponential Damping (`observed`)
- In `vvisual.biz` (`Canvas.astro...js`, offset ~222,411):
  ```js
  function Sp(s, t, e) { return (1 - e) * s + e * t; }
  function Fp(s, t, e, i) { return Sp(s, t, 1 - Math.exp(-e * i)); }
  ```
- **Reconstructed in `cloud/public/landing-motion.js`:** `damp(cur, target, lambda, dtSec)` drives both the scroll blur-to-sharp reveal and the tilted 3D orbital carousel physics identically across 60Hz, 120Hz, and 144Hz monitors.

### B. Viewport Entry & Staggered Text Choreography (`observed`)
- In `vvisual.biz` (`class Kc`, offset ~130,705):
  - Uses `IntersectionObserver` (`threshold: 0.5`) paired with `duration: 1.2`, `ease: "expo.out"`, and `stagger: { each: 0.05 }` to transition typography into place cleanly.
- **Reconstructed in `initScrollFocusReveal()`:** upgraded to continuous scroll progress mapping `p ∈ [0, 1]` with `filter: blur(14px → 0px)`, `opacity: 0.08 → 1`, `translateY(42px → 0)`, and `scale(0.972 → 1)` so headings and cards visibly sharpen into focus as you scroll down.

### C. Drag / Scroll Velocity Mechanics & Orbital Projection (`derived`)
- In `vvisual.biz` (`class Bp` Lenis wrapper + `class mp` drag slider): pointer drag maps horizontal delta to continuous position, while scroll listener exposes normalized `progress`.
- **Reconstructed in `initObliqueOrbitShowcase()`:** projects `5` vertical 9:16 show cards onto a diagonally slanted ellipse (`slant = -13.5°`) with camera depth-of-field (`scale`, `opacity`, `blur`, `rotateY`, `rotateZ`, `zIndex`), synchronized with scroll progress, pointer drag + snap inertia, idle drift, and a live annotation callout panel.

### D. VIP Split-Shutter Orbital Preloader (`custom editorial`)
- Dual counter-rotating SVG orbital rings, `00 → 100` `Cormorant Garamond` `easeOutExpo` counter (900ms), expanding `#FF3C64` hairline laser (170ms), and top/bottom split-shutter exit (`cubic-bezier(0.76, 0, 0.24, 1)`), cached once per `sessionStorage` with click-to-skip and `prefers-reduced-motion` support.

## 3. Public Landing Privacy Audit
All internal tooling references (`Cloudflare`, `D1`, `Workers`, `9Router`, `Gemini`, `OpenRouter`, `Groq`, `GPU Colab`, `RSS`) are removed from the public landing page markup and reserved exclusively for the authenticated workspace.
