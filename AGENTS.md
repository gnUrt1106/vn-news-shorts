# AGENTS.md — VN News 3D Shorts

- Always read and follow `RULES.md` when drafting scripts, modifying MC presets (`config/mc.json`), or editing the 3D engine (`engine/`).
- Keep daily episodes lightweight: create/edit only `content/YYYY-MM-DD.json` or `content/series-*.json` instead of rewriting engine files.
- Use project skills in `.agents/skills/` on demand:
  - **3D & rendering:** `claude-3d-animated-shorts`, `threejs-fundamentals`, `threejs-animation`, `threejs-geometry`, `threejs-lighting`, `threejs-materials`, `threejs-loaders`, `threejs-textures`, `threejs-shaders`, `threejs-postprocessing`, `threejs-labels`, `threejs-performance`.
  - **Camera & directing:** `shot-director`, `still-to-film`.
  - **Reference analysis & QA:** `watch`, `rea-video`, `webapp-testing`.
- Content guardrails:
  - Vietnam-first news only; international items must explicitly connect to Vietnam (banking/rates/FX, import-export, geopolitics, tariffs, VN-Index).
  - Never include investment advice or specific stock picks ("thông tin tham khảo, không phải lời khuyên đầu tư").
  - Keep the `điếu cày` prop strictly smoke-free and lighting-free for TikTok safety.
  - Default render spec is `1080×1920 @ 30fps` (code stays FPS-independent so `FPS=60` works via Colab toggle).
  - Default TTS voice is **`Minh Đức`** (News style) at **`1.15x`** speed (`--speed`), with **script-locked subtitle alignment** (Whisper supplies timestamps only; displayed captions always come from the original Vietnamese script).
  - Local News & Video Studio Dashboard: run `bash scripts/studio.sh` (`http://127.0.0.1:4321`) to review 20 daily news items, generate scripts via Gemini API or Antigravity, edit scenes/photos, preview 9:16 frames, run headless background Colab GPU renders (`.venv/bin/colab` + `pipeline/colab_render_job.py`), auto-publish to YouTube Shorts (`tools/publish_youtube.mjs`) & TikTok (`tools/publish_tiktok.mjs`), and check Drive outputs.
  - Include branded `type: "intro"` (`~2.2s`) and `type: "outro_card"` (`~2.8s`) scenes in episodes; write short abbreviations on board `headline`/`bullets` but full Vietnamese words in `vo` (backed by `config/tts_glossary.json`).
  - Default daily briefing length is **2–3 minutes deep-dive (`140–175s`, ~`4.200–5.250 frames @ 30fps`, ~`520–620` Vietnamese words, `10–12` short scenes)** with Số liệu → Nguyên nhân → Tác động tới ví tiền người Việt.
  - Write concrete visual-metaphor `art_prompt`s for every spoken scene (no vague rooms/lobbies, no text in generated art).
  - Use v2 scene fields in episode JSONs so visuals stay dynamic: `set` (`cafe` | `trading_floor` | `bank_vault` | `seaport_trade` | `world_map` | `outlook_city`), `shot` (`medium` | `closeup` | `board_hero` | `low_angle` | `side_3q` | `wide_set`), `light` (`morning` | `alert_red` | `studio_blue` | `gold_warm` | `sunrise_2027`), `gesture` (`point_board` | `open_hands` | `lean_secret`), `guest` (`neighbor` | `trader` | `captain`), `impact`, `callout`, `flow_arrows`, and `map_routes`.
- Daily 20-news + photo pipeline:
  1. Run `python3 tools/collect_news.py --limit 20 --out content/digest/YYYY-MM-DD.json` to gather 20 fresh VN economic news items and real article photo URLs.
  2. Download & normalize usable photos (`>= 480×240` -> `896×448` JPG) into `content/images/<episode_id>/<scene_id>.jpg` with `tools/collect_news.py --fetch-image ...` (or `--download-for-episode`) and set `"art_credit": "Ảnh: <Nguồn>"`.
  3. Whenever a scene has no usable crawled photo (or is a metaphor/explainer), generate a text-free landscape illustration with Nano Banana (`image-generator`), crop to `896×448` JPG in `content/images/<episode_id>/<scene_id>.jpg`, and set `"art_credit": "Ảnh minh họa"`.
  4. Push the episode JSON + `content/images/<episode_id>/` to GitHub so Colab skips GPU diffusion model download.
