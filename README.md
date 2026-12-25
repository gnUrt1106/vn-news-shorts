# VN News 3D Shorts

Pipeline tự động dựng **bản tin dọc TikTok (`9:16`, 3D thật)** với MC Việt Nam phong cách **nam lất cất**, **đổi áo theo chủ đề video**, đạo cụ **điếu cày tre 3D**, giọng đọc **AI tiếng Việt (`VieNeu-TTS`)**, và render bằng **GPU Google Colab Pro (`h264_nvenc`)**.

Dựa trên kiến trúc của [thuann-vn/claude-3d-animated-shorts](https://github.com/thuann-vn/claude-3d-animated-shorts) (MIT) và [mromidev/claude-animated-shorts](https://github.com/mromidev/claude-animated-shorts) (MIT).

## Cấu trúc thư mục
```text
vn-news-shorts/
├── AGENTS.md                 # Tự động nhắc AI agent đọc RULES.md & dùng .agents/skills/
├── RULES.md                  # Bộ quy tắc .md (5 trụ cột VN, 4 series, chống AI flop, camera, TikTok safe zone)
├── .agents/skills/           # 17 GitHub skills cài sẵn (1.5 MB): Three.js, shot-director, watch, rea-video, webapp-testing...
├── config/
│   └── mc.json               # Hồ sơ MC cố định & bảng màu áo theo 5 trụ cột + casual
├── content/
│   ├── 2026-12-26.json                       # Tập mẫu "Bản tin sáng" (VN-Index, bank/tỷ giá, thuế ART, XNK)
│   └── series-giai-thich-lai-suat-vnindex.json  # Tập mẫu "Dịch bình dân" (lãi bank tăng sao VN-Index đỏ?)
├── engine/
│   ├── mc.html               # Trang preview 3D (xoay 360°, đổi áo, thử biểu cảm) & render
│   ├── vn_mc.js              # Stage 3D quán cà phê/trà đá + MC nam lất cất + bảng tin động
│   ├── props/dieu_cay.js     # Đạo cụ điếu cày 3D + ly trà đá (không khói, an toàn TikTok)
│   ├── stickrig.js           # Rig 3D Mixamo (đầu trắng, viền mực nâu mận, tay chân noodle)
│   └── render.cjs            # Renderer đa nền tảng (Mac Metal / Colab GPU Vulkan/EGL + NVENC)
├── tools/
│   ├── tts_vieneu.py         # VieNeu-TTS tiếng Việt (miễn phí trên Colab) + faster-whisper timing
│   ├── captions.py           # Phụ đề nhảy từng từ màu vàng (#ffd400) trong vùng an toàn TikTok
│   └── sheet.py              # Ghép ảnh QA contact_sheet.jpg
├── colab/
│   └── render_colab.ipynb    # Notebook chạy full pipeline trên GPU Colab Pro → Google Drive
└── scripts/
    └── fetch-assets.sh       # Tải Xbot.glb + font tiếng Việt
```

## Xem thử MC 3D ngay trên máy (Mac)
```bash
bash scripts/fetch-assets.sh
cd engine && npm install
npx http-server -p 5310 -c-1 ..
# Mở: http://localhost:5310/engine/mc.html
```
Kéo chuột xoay 360° quanh MC, chọn áo theo 5 trụ cột + casual (`vnindex`, `banking_trade`, `import_export`, `tariffs`, `geopolitics_vn`, `casual`) và bấm thử biểu cảm (`deadpan`, `smug`, `shock`, `sigh`, `suspicious`, `grin`).

## Chạy render bằng GPU trên Google Colab Pro
1. Mở [colab/render_colab.ipynb](colab/render_colab.ipynb) trên **Google Colab Pro** → chọn Runtime **T4 GPU** hoặc **L4 GPU**.
2. Nếu repo đang để **Private**, thêm **Colab Secret** tên `GH_TOKEN` (GitHub fine-grained token quyền `Contents: Read-only` cho repo `vn-news-shorts`) — Cell 2 sẽ tự đọc `GH_TOKEN` để `git clone` / `git pull`.
3. Điền ngày bản tin (vd: `2026-12-26`) → bấm **Run All**.
4. Notebook tự động:
   - Mount Google Drive (cache model TTS/Whisper & xuất video)
   - Tạo giọng AI tiếng Việt (`VieNeu-TTS`) + tách mốc từng từ (`faster-whisper`)
   - Xuất ảnh **`contact_sheet.jpg`** để bạn soi nhanh
   - Render **`final.mp4` (`1080×1920 @ 30fps`, tùy chọn `60fps`)** bằng `h264_nvenc`
   - Lưu ra Google Drive và tùy chọn tự ngắt GPU để tiết kiệm compute unit.

## Quy trình hàng ngày (siêu tiết kiệm token)
1. Nhờ AI soạn file `content/YYYY-MM-DD.json` (kịch bản + phân cảnh + chọn `topic` đổi áo).
2. Bạn liếc duyệt nội dung + kiểm tra lại số liệu giá vàng / BTC / USD.
3. `git push` → mở Colab bấm Run All → lấy `.mp4` từ Google Drive đăng TikTok!
