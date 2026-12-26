# RULES.md — Quy tắc vàng của kênh VN News 3D Shorts

Tổng hợp từ 3 workflow viral (Version Six `LESSONS.md`, Goretska AI `threejs-skills` / `cinematic-skills`, mromi `STYLE_BIBLE.md`), repo gốc `thuann-vn/claude-3d-animated-shorts`, và định vị riêng **Việt Nam • nam lất cất • né AI flop**.

## 1. Hình tượng MC & An toàn TikTok
- **Giữ cố định 100% đầu & tỉ lệ:** đầu trắng cel-shade (`headCol: '#ffffff'`, `flatHead: true`, `headR: 0.30`, `headShape: 'rround'`, `inkPx: 4.5` màu nâu mận `#2a1612`). Người xem lướt qua 0.5s phải nhận ra ngay kênh.
- **Đổi áo theo chủ đề video** (`config/mc.json` → `vnindex`, `banking_trade`, `import_export`, `tariffs`, `geopolitics_vn`, `casual`).
- **Đạo cụ nhận diện:** `điếu cày` tre 3D (`engine/props/dieu_cay.js`) dựng cạnh bàn trà đá hoặc cầm tay chỉ bảng.
  - **Cấm tuyệt đối:** khói thuốc, lửa bật, động tác rít/nhả khói (tránh dính kiểm duyệt thuốc lá / bóp reach TikTok).
- **Safe zone TikTok (`1080×1920`):** phụ đề mặc định `CAP_Y=0.63` (cao hơn thanh caption & tên kênh bên dưới), chừa lề phải `>= 140px` tránh nút tim/share/comment.

## 2. Bộ lọc nội dung "Việt Nam là trung tâm" & Chống AI flop
- **Nguyên tắc lọc tin (bắt buộc):**
  - Ưu tiên tin **trực tiếp của Việt Nam**.
  - Tin quốc tế **CHỈ** lên sóng khi chỉ rõ được **đường nối tác động về Việt Nam**.
- **5 trụ cột chính của kênh:**
  1. **Ngân hàng / Giao thương / Lãi suất / Tỷ giá (`banking_trade`)** — NHNN, lãi suất tiết kiệm/vay mua nhà thả nổi, USD/VND, thanh khoản, kiều hối.
  2. **Xuất nhập khẩu (`import_export`)** — đơn hàng FDI, cảng biển, cước tàu, dệt may/thủy sản/nông sản/điện tử.
  3. **Địa chính trị ảnh hưởng VN (`geopolitics_vn`)** — Mỹ–Trung, Biển Đông, tuyến hàng hải/xăng dầu & chi phí sinh hoạt.
  4. **Thuế quan (`tariffs`)** — thỏa thuận VN–Mỹ (ART), phòng vệ thương mại, CBAM EU.
  5. **Chứng khoán (`vnindex`)** — VN-Index, dòng tiền khối ngoại, nhóm Bank/BĐS/CK/KCN/Cảng.
- **Mảng mở rộng chạm ví tiền (khi gắn được về 5 trụ cột):** vàng SJC/vàng nhẫn, giá xăng dầu, lương thưởng Tết, thuế/bảo hiểm người đi làm, việc làm KCN/bán dẫn/IT.

## 3. Bốn tuyến series xoay vòng trong tuần (tránh lặp màu)
1. **Bản tin sáng 60s (`morning`):** 3–4 tin nóng đụng thẳng ví tiền → tạo thói quen xem mỗi sáng.
2. **Dịch sang tiếng Việt bình dân (`explainer` — dễ viral & được lưu nhất):** 1 câu hỏi khó hiểu → giải thích bằng ví dụ đời thường quán trà đá (*"hiểu nôm na giống chuyện..."*).
3. **Phá tin đồn / Đọc kỹ điều khoản (`myth_bust` — kéo bình luận):** bóc mấy câu đồn trên mạng (vd: lãi 9%/năm có điều kiện gì đi kèm?).
4. **Chuỗi domino 1 ngành / Trà đá cuối tuần (`weekend_wrap`):** ai vui nhất tuần / ai toát mồ hôi / tuần tới canh lịch kinh tế gì.

- **Lịch test tuần đầu (5 tập):** 2 `morning` + 2 `explainer` + 1 `myth_bust`/`weekend_wrap` → đo tỉ lệ xem hết, lượt lưu (save) và bình luận để nhân bản tuyến thắng.

## 4. Công thức kịch bản & An toàn pháp lý kênh tài chính
- **Cấu trúc Bumper Intro & Outro bắt buộc:**
  - `type: "intro"` (~`2.2s`): màn mở thương hiệu **TRÀ ĐÁ KINH TẾ** + chủ đề chính + nhạc stinger mở đầu.
  - `type: "outro_card"` (~`2.8s`): end-card câu hỏi kéo bình luận + CTA Follow + dòng disclaimer pháp lý + chuông kết.
- **Quy tắc "Bảng ngắn — Giọng đầy đủ" (bắt buộc):**
  - Trên bảng tin 3D (`headline` / `bullets`): được dùng từ viết tắt gọn gàng (`NHTW`, `NHNN`, `XNK`, `BĐS`, `CK`, `FDI`, `USD`, `VND`).
  - Trong lời thoại đọc (`vo`): **luôn viết đầy đủ bằng tiếng Việt** (vd: *"Ngân hàng Trung ương"*, *"Ngân hàng Nhà nước"*, *"xuất nhập khẩu"*, *"bất động sản"*). Pipeline tự động mở rộng thêm qua [config/tts_glossary.json](config/tts_glossary.json) khi sinh TTS.
- **Cấm câu mở đầu sáo rỗng:** *"Trong bối cảnh hiện nay..."*, *"Hôm nay chúng ta cùng điểm qua..."*, *"Hãy cùng tìm hiểu..."*.
- **Thời lượng mặc định bản tin sâu (`morning` / `weekend_wrap`): 2–3 phút (`140–175s`, ~`4.200–5.250 frame @ 30fps`, ~`520–620 từ tiếng Việt`).**
  - Chia thành **`10–12` cảnh ngắn (`10–16s`/cảnh)** để đổi góc máy + ảnh thật liên tục, không bao giờ giữ 1 ảnh nhàm chán lâu quá 16 giây.
  - Mỗi tin phải đủ 3 lớp: **Số liệu cụ thể → Nguyên nhân → Tác động trực tiếp tới ví tiền người Việt**.
  - Các tuyến ngắn như `myth_bust` vẫn có thể làm gọn `60s` khi cần.
  1. **Hook (0–8s):** Phản ứng đời thường + điểm mặt 4–5 tin lớn đụng thẳng ví tiền.
  2. **Thân (9–10 nhịp sâu):** Đi sâu từng mảng (`VN-Index`, `Ngân hàng/Lãi suất`, `Vàng/FED`, `Địa chính trị/XNK`, `Góc nhìn tuần/năm tới`).
  3. **Outro (cuối):** Câu hỏi mở kéo bình luận + end-card CTA.
- **Tuân thủ an toàn tài chính:** luôn giữ vai trò dịch tin tham khảo; **không** phím mã cổ phiếu cụ thể, **không** kêu gọi tất tay/mua bán. Luôn gắn caption nhỏ: *"Thông tin tham khảo, không phải lời khuyên đầu tư."*
- **Luôn xác minh số liệu** từ nguồn chính thống (HOSE, NHNN, Tổng cục Hải quan/BCT, báo lớn) trước khi bấm render final.

## 5. Quy tắc 3D, Camera & Đo lường (từ Version Six + mromi + `cinematic-skills`)
- **Nói bằng số thật, cấm nói "to hơn / nhỏ hơn / đẹp hơn":**
  - Người cao `~1.7 m`, cửa `2.3 m`, trần `3.5 m`.
  - Ghi rõ tọa độ camera, điểm nhìn và `fov` cho từng scene (`cam: [[x,y,z], [tx,ty,tz], fov]`).
- **Camera không bao giờ đứng yên > 1 giây & Đa dạng bối cảnh (v2):**
  - **6 bối cảnh 3D động (`set`):** `cafe` (trà đá vỉa hè), `trading_floor` (sàn CK neon + mũi tên 3D xu hướng), `bank_vault` (kho ngân hàng/vàng + bánh răng két quay), `seaport_trade` (cảng biển tàu container chạy sóng + mũi tên tuyến biển), `world_map` (bản đồ thế giới với **mũi tên cong phát sáng bay giữa các nước** qua `map_routes`), `outlook_city` (sân thượng skyline Sài Gòn bình minh).
  - **6 cỡ góc máy (`shot`):** `medium`, `closeup` (cận mặt + Dutch tilt), `board_hero` (zoom sát bảng tin xem rõ chart/ảnh thật), `low_angle`, `side_3q`, `wide_set`.
  - **Ánh sáng (`light`):** `morning`, `alert_red`, `studio_blue`, `gold_warm`, `sunrise_2027`.
  - **Diễn xuất:** `gesture` (`point_board`, `open_hands`, `lean_secret`), nhân vật phụ phản ứng (`guest`: `neighbor` / `trader` / `captain`), `impact: true` (rung + tia tốc độ + boom SFX).
  - **Motion graphics mũi tên & số liệu:** `callout` (`{ value, label, trend }`), `flow_arrows` (thanh 2–3 bước có mũi tên chạy liên tục), `map_routes` (`[["US","CN","#ffd400","Đình chiến 6T"], ...]`).
- **Mỗi scene đổi 1 góc máy mới** (wide establish → góc thấp hero → cận mặt → zoom bảng tin → 3/4 có nhân vật phụ).
- **Nói gì hình phải có cái đó & Ảnh ẩn dụ trực quan:**
  - Giọng đọc nhắc `VN-Index`, `Lãi suất`, `Thuế ART` thì bảng tin 3D + biểu cảm MC đổi khớp ngay lúc đó.
  - `art_prompt` phải tả **1 hình ảnh ẩn dụ cụ thể** cho đúng nội dung tin (vd: mũi tên đỏ phá vỡ sàn kính cho VN-Index thủng mốc, cán cân vàng giữa đô la và đồng tiền + đồng hồ nhiệt lãi suất, tàu container đi qua cổng hải quan VN–Mỹ). Cấm tả chung chung phòng họp/sảnh ngân hàng mơ hồ, cấm sinh chữ trong ảnh.
- **Không sửa toàn bộ file code dài:** mỗi ngày chỉ tạo/sửa `content/YYYY-MM-DD.json` để tiết kiệm tối đa token AI.

## 6. FPS & Chuẩn xuất TikTok
- **Mặc định: `30fps` @ `1080×1920`** (giữ viền mực 3D + chữ phụ đề sắc nét sau nén TikTok, hợp chất hoạt hình, và rẻ gấp ~2–2.7× compute unit Colab so với 60fps 2 phút).
- **Giọng đọc & Tốc độ mặc định:** `VieNeu-TTS` preset **`Minh Đức`** (nam miền Bắc, chuẩn News / Biên tập) với tốc độ **`1.15x`** (giữ nguyên cao độ qua `ffmpeg atempo`).
- **Phụ đề 100% chuẩn kịch bản:** `tools/tts_vieneu.py` khóa cứng chữ phụ đề theo đúng kịch bản gốc (`script-locked alignment`), chỉ mượn mốc thời gian `(start, end)` từ Whisper để triệt tiêu lỗi sai chính tả ASR. `tools/captions.py` ngắt cụm 1–3 chữ trong từng cảnh & dấu câu.
- Code chuyển động **độc lập FPS** (`t = frame / fps`). Khi cần quay whip-pan / 3D orbit rất nhanh, bật `FPS=60` trong Colab mà không phải sửa code.

## 7. Quy trình gom 20 tin mỗi ngày & Ảnh thực tế / Nano Banana
- **Bước 1 — Gom 20 tin VN mỗi ngày:** chạy `python3 tools/collect_news.py --limit 20 --out content/digest/YYYY-MM-DD.json` (tổng hợp từ VnExpress, CafeF, Tuổi Trẻ, Thanh Niên, Dân Trí, VnEconomy, Vietstock; tự phân loại theo 5 trụ cột VN kèm link ảnh thực tế).
- **Bước 2 — Chọn 3–4 tin mạnh nhất & lấy ảnh thực tế:** tải và chuẩn hoá ảnh bài báo hợp lệ (>= `480×240`, đúng nội dung tin, không dính logo/watermark xấu) về `896×448` JPEG tại `content/images/<episode_id>/<scene_id>.jpg` qua `python3 tools/collect_news.py --fetch-image "<url>" --save content/images/<episode_id>/<scene_id>.jpg` và ghi `"art_credit": "Ảnh: <Nguồn>"` trong scene.
- **Bước 3 — Fallback bằng Nano Banana (`image-generator`):** bất kỳ cảnh nào không có ảnh crawl phù hợp (hoặc cảnh mở đầu / giải thích ẩn dụ / outro) thì gen trực tiếp bằng **Nano Banana** (khổ ngang `16:9` / `2:1`, không chữ trong ảnh), chuẩn hoá về `896×448` JPEG vào `content/images/<episode_id>/<scene_id>.jpg` và ghi `"art_credit": "Ảnh minh họa"`.
- **Bước 4 — Đẩy GitHub & Render Colab:** khi toàn bộ ảnh đã nằm sẵn trong `content/images/<episode_id>/`, Colab sẽ dùng thẳng ảnh thực tế/Nano Banana và **bỏ qua bước tải FLUX**, tiết kiệm 2–3 phút GPU mỗi tập.
- **Dashboard duyệt tin & thao tác local:** chạy `bash scripts/studio.sh` (mở `http://127.0.0.1:4321`) để cào 20 tin, tick chọn, viết kịch bản qua **Gemini API** hoặc **Antigravity**, kéo/crop ảnh 896×448, soi preview 9:16, **chạy render GPU Colab ngầm (`google-colab-cli` qua `pipeline/colab_render_job.py`)**, và **tự đẩy lên YouTube Shorts (`tools/publish_youtube.mjs`) / TikTok (`tools/publish_tiktok.mjs`, Inbox/Draft mặc định hoặc Direct Post sau Audit)**.

## 8. Checklist QA trước khi render full (tiết kiệm unit & token)
- [ ] Chụp **still frames / `contact_sheet.jpg`** (mỗi 0.5–1.5s một frame) trước khi render full video.
- [ ] Kiểm tra không cắt đầu, không lơ lửng chân/điếu cày, nón không xuyên đầu.
- [ ] Kiểm tra dấu tiếng Việt trên phụ đề (`Be Vietnam Pro`) hiển thị sắc nét, không ô vuông.
- [ ] Âm thanh chuẩn hóa `-14 LUFS`, ngắt GPU Colab ngay sau khi lưu `.mp4` ra Google Drive.
