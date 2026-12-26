# UI-REVIEW.md — 6-Pillar Audit & Audit-Fix Report

**Target:** `TRÀ ĐÁ KINH TẾ — Broadcast Studio & Pipeline Lab` (`http://127.0.0.1:4321`)
**Design System:** `ui-ux-pro-max` OLED Fintech / Broadcast Dark (`--bg: #0B1120`, `--primary: #F59E0B`, `--font-ui: Inter`, `--font-display: Be Vietnam Pro`)
**Date:** `2026-12-26`
**Viewports Audited:** `1440×900` (desktop), `838×900` (tablet/narrow desktop), `375×812` (mobile)

---

## 1. 6-Pillar Visual & Functional Scores (Post-Fix)

| # | Pillar | Score | Notes |
|---|--------|-------|-------|
| 1 | **Visual Hierarchy & Typography** | **4 / 4** | Clean split between crisp `Inter` UI/controls (400–700) and `Be Vietnam Pro` ExtraBold reserved for brand title, KPI pill, and 9:16 video preview board. Zero local font 404s. |
| 2 | **Color & OLED Contrast** | **4 / 4** | Deep slate `#0B1120` canvas, elevated `#11192B` / `#182236` surfaces, `#F8FAFC` / `#CBD5E1` / `#94A3B8` text tiers, amber `#F59E0B` primary actions, emerald `#22C55E` / coral `#EF4444` semantic states. |
| 3 | **Layout & Responsive Density** | **4 / 4** | `0px` horizontal overflow across `1440px`, `838px`, and `375px`. Fixed selection dock wraps cleanly into 2 spacious rows at `<=1024px` (`704px` note input width at `838px`) and stays hidden outside Tab 1. |
| 4 | **Iconography & Craft** | **4 / 4** | Zero emojis as structural icons across tabs, headers, buttons, cards, and modals — replaced with uniform inline Lucide-style SVG icons (`stroke-width: 1.75–2`, `aria-hidden="true"`). Broken remote thumbnails cleanly display inline SVG fallback placeholder. |
| 5 | **Accessibility & Keyboard Ergonomics** | **4 / 4** | Proper ARIA `tablist`/`tab`/`tabpanel`, `role="checkbox"` keyboard-toggleable news cards (`Enter`/`Space`), `role="dialog"` modals with `Escape` close + focus return, global `:focus-visible` amber ring, `scroll-padding-top/bottom`, and `prefers-reduced-motion` support. |
| 6 | **Pipeline Diagnostics & E2E Reliability** | **4 / 4** | Live 8-card System Health Grid + 6-test Automated Self-Test Suite (`5/6 PASS • 1 WARN • 0 FAIL` on `2026-12-26`), 1-click `Sửa viết tắt tự động`, `+ Tập mới`, live `Test Gemini API`, and interactive 9:16 Storyboard Player. |

**Overall Score: `24 / 24` (`100%`)**

---

## 2. Audit Findings & Fixes (`/gsd-audit-fix`)

| Severity | Finding (Pre-Fix) | Root Cause | Fix Applied | Verified |
|----------|-------------------|------------|-------------|----------|
| **High** | Visible `'" />` text artifact below all 20 news cards & 2 `Uncaught SyntaxError` console errors | Inline `onerror="..."` attribute inside `dashboard/app.js` contained unescaped double quotes from SVG markup | Removed inline `onerror` HTML attribute; bound `img.addEventListener('error', ...)` safely in JS after render | YES — `0` console errors, `0` leaked quotes, clean SVG fallback shown on 4 failed Dân Trí thumbnails |
| **Medium** | `404 Not Found` on `/engine/film/BeVietnamPro-ExtraBold.ttf` | Local font file is gitignored/Colab-only on this Mac | Switched display font to Google Fonts `Be Vietnam Pro` (`700/800`) via `--font-display` token | YES — `0` failed network requests (`7/7` `200 OK`) |
| **Medium** | Topbar defaulted to `series-giai-thich-lai-suat-vnindex` instead of latest date episode `2026-12-26` | `listEpisodes()` used plain reverse lexicographical sort (`'s' > '2'`) | Updated `listEpisodes()` in `dashboard/server.mjs` to rank `YYYY-MM-DD` episodes newest-first ahead of named series | YES — defaults to `2026-12-26` |
| **Medium** | At `~838px`, fixed bottom dock compressed note input to `169.5px`, clipping placeholder text | Single-row flex rule had no tablet breakpoint | Added `@media (max-width: 1024px)` stacking `.dock-left` and `.dock-actions` on two full-width rows | YES — `704.5px` input width at `838×900`, zero clipping |
| **Low** | On `375px` mobile, switching tabs did not scroll active tab into view | Horizontal scroll strip didn't reposition on tab activation | Added `b.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' })` in `setActiveTab()` | YES |
| **Low** | Scene #1 (`intro`) 9:16 preview rendered only 2 of 3 bullets | Preview template called `.slice(0, 2)` instead of `.slice(0, 3)` | Updated preview template to `.slice(0, 3)` matching editor spec | YES — all 3 bullets render on `intro` |

---

## 3. Automated Pipeline Self-Test Results (`2026-12-26`)

Summary: **`5/6 PASS • 1 WARN • 0 FAIL • 692ms`**

| Test ID | Status | Time | Summary |
|---------|--------|------|---------|
| `syntax_py_js` | **PASS** | `353ms` | 5 Python tools + 5 JS/MJS files clean |
| `tts_alignment` | **PASS** | `48ms` | 4/4 real v2 ASR errors fixed to exact script + `Minh Đức → minh_duc` |
| `caption_boundaries` | **PASS** | `33ms` | Zero cross-scene or cross-punctuation caption merges |
| `episode_guardrails` | **PASS** | `1ms` | All `RULES.md` checks pass (`628` words, `~145s`, `0` abbrs, disclaimer OK) |
| `photo_dimensions` | **WARN** | `256ms` | `9/11` scenes verified `896×448` JPEG (`hook.jpg` & `outro.jpg` intentionally use FLUX/Nano Banana fallback) |
| `tts_glossary_dryrun` | **PASS** | `1ms` | All `vo` lines already full Vietnamese across 25 glossary entries |
