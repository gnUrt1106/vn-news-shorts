# Kế hoạch triển khai nền tảng đa mảng trên Cloud

> Ghi chú về lệnh `/gsd-ultraplan-phase`: tính năng ultraplan chạy trên cloud hiện cần Claude Code CLI và tài khoản `claude.ai`. Tài liệu này là bản kế hoạch tương đương lưu ngay trong repo để bạn và đội ngũ duyệt rồi triển khai theo từng giai đoạn.

## 1. Mục tiêu

Đưa bảng điều khiển hiện chạy cục bộ tại `http://127.0.0.1:4321` thành một ứng dụng web nội bộ mà bạn và đồng nghiệp mở được từ bất kỳ đâu:

- Màn hình chờ (`preloader`) gọn nhẹ dưới 0.85 giây khi mới mở trang.
- Trang giới thiệu (`landing page`) giới thiệu các mảng nội dung đang vận hành và nút đăng nhập bằng Google.
- Đăng nhập bằng Gmail (`Google OAuth 2.0`), kiểm soát truy cập theo danh sách email được duyệt để người lạ không thể tiêu tốn hạn mức Gemini API hay Colab Pro.
- Kiến trúc đa mảng (`multi-channel`): **Trà Đá Kinh Tế** là một mảng đầu tiên; sau này thêm **Có Thể Bạn Chưa Biết**, lịch sử, công nghệ, hoặc bất kỳ chủ đề nào khác bằng tab chuyển mảng ngay trên thanh điều hướng mà không phải sửa code.
- Tab **Quản trị viên** riêng cho `admin` để duyệt thành viên, phân quyền theo từng mảng, tạo mảng mới, cấu hình khoá API và xem nhật ký thao tác.

## 2. So sánh phương án deploy miễn phí (0₫/tháng)

Cả Cloudflare lẫn Vercel đều không chạy được `ffmpeg`, Python và các job dựng video GPU kéo dài 15 phút trong gói miễn phí. Vì vậy kiến trúc bắt buộc tách làm 2 tầng: **Tầng Web/Điều phối** đặt trên cloud miễn phí và **Tầng Dựng Video (Worker)** chạy Colab GPU bên ngoài.

| Hạng mục | Cloudflare Stack (Khuyến nghị) | Vercel Hobby + Supabase Free |
| --- | --- | --- |
| Chi phí hàng tháng | 0₫ | 0₫ |
| Điều khoản dùng cho nhóm/thương mại | Cho phép trên gói miễn phí | Vercel Hobby giới hạn phi thương mại |
| Web + API | Pages + Workers (100.000 req/ngày) | Serverless Functions (timeout ngắn) |
| Cơ sở dữ liệu | D1 SQLite (5 GB, 5 triệu lượt đọc/ngày) | Supabase Postgres (500 MB, tự ngủ sau 7 ngày không dùng) |
| Lưu ảnh & video MP4 | R2 Storage (10 GB, 0₫ phí tải ra) | Không có sẵn, phải nối thêm dịch vụ ngoài |
| Lập lịch cào tin sáng | Workers Cron Triggers miễn phí | Vercel Cron giới hạn 1 lần/ngày trên Hobby |
| Đánh giá | Phù hợp nhất cho công cụ đa mảng có media | Nhanh khi dựng Next.js nhưng hẹp quota DB và media |

### Kiến trúc 2 tầng đề xuất

1. **Tầng 1 trên Cloudflare (Web & Điều phối):** phục vụ landing page, preloader, đăng nhập Google, giao diện biên tập đa mảng, trang quản trị, cron cào tin mỗi sáng, lưu dữ liệu vào D1 và lưu ảnh/video vào R2.
2. **Tầng 2 cho tác vụ nặng (Dựng GPU Colab & Đăng video, 0₫):** dùng cùng một API ký token (`WORKER_SHARED_SECRET`) nên có thể chọn một trong hai cách sau hoặc chạy song song:
   - **Cách A (Mac Worker gọn nhẹ):** một script chạy nền trên máy Mac của bạn, định kỳ hỏi hàng đợi `/api/worker/next`, tái sử dụng `.venv/bin/colab auth` và `ffmpeg` đã cài sẵn, dựng xong tải MP4 lên R2 và đăng lên YouTube/TikTok. Dễ bật nhanh nhất, không cần đưa phiên đăng nhập Colab lên GitHub.
   - **Cách B (GitHub Actions `workflow_dispatch`):** repo private được 2.000 phút/tháng miễn phí trên GitHub Actions. Cloudflare bắn sự kiện kích hoạt workflow để runner Linux chạy `colab_render_job.py`, tải MP4 lên R2 rồi tắt máy. Ưu điểm là không cần bật máy Mac; cần lưu token Colab/OAuth vào GitHub Secrets và kiểm tra định kỳ khi token hết hạn.

Đề xuất: triển khai Cách A trong giai đoạn đầu để dùng được ngay, sau đó bổ sung Cách B khi cần chạy hoàn toàn không phụ thuộc máy Mac.

## 3. Sơ đồ luồng hệ thống

```mermaid
flowchart LR
  U["Đồng nghiệp (Trình duyệt)"] --> CF["Cloudflare Pages + Workers"]
  CF --> AUTH["Google OAuth 2.0 (Gmail)"]
  CF --> D1[("Cloudflare D1 (SQLite)")]
  CF --> R2[("Cloudflare R2 (Ảnh & MP4)")]
  CRON["Cron Trigger mỗi sáng"] --> CF
  W["Worker dựng video (Mac hoặc GitHub Actions)"] <-->|"Signed Poll API"| CF
  W --> COLAB["Colab Pro GPU L4"]
  W --> R2
  W --> SOC["YouTube Shorts & TikTok API"]
```

## 4. Thiết kế các tính năng chính

### 4.1 Preloader (Màn hình chờ)
- Hiển thị bộ đếm `00` đến `100` kết hợp hiệu ứng dải sóng mảnh đã có trong `nzn-motion.js`.
- Thời lượng tối đa 850ms, chỉ chạy một lần mỗi phiên trình duyệt (`sessionStorage`).
- Tôn trọng thiết lập giảm chuyển động (`prefers-reduced-motion`).

### 4.2 Landing Page (`/`)
- Giữ ngôn ngữ trình bày gọn gàng, chữ lớn rõ ràng và hỗ trợ đổi sáng/tối.
- Gồm 3 khối chính: giới thiệu ngắn quy trình làm bản tin từ duyệt tin đến đăng kênh, danh sách các mảng nội dung đang mở (`01 Trà Đá Kinh Tế`, `02 Có Thể Bạn Chưa Biết`, nút `+ Thêm mảng`), và nút **Đăng nhập bằng Google**.
- Người chưa đăng nhập chỉ thấy trang giới thiệu công khai, không truy cập được API biên tập hay dữ liệu nội bộ.

### 4.3 Đăng nhập Gmail và Kiểm soát quyền truy cập
- Dùng Google OAuth 2.0 (OIDC) trực tiếp trên Cloudflare Worker, không cần thuê dịch vụ auth ngoài.
- Phiên đăng nhập lưu trong cookie `HttpOnly`, `Secure`, `SameSite=Lax`, ký HMAC bằng `SESSION_SECRET`.
- Email khai báo trong biến môi trường `ADMIN_EMAIL` tự động nhận quyền `admin` ngay lần đăng nhập đầu tiên.
- Gmail lạ chưa nằm trong danh sách duyệt sẽ được đưa vào trạng thái `pending` và thấy màn hình **Đang chờ quản trị viên duyệt**, tránh tốn API key của nhóm.

### 4.4 Kiến trúc đa mảng (Multi-Channel Studio)
- Thanh chuyển mảng cố định ngay dưới topbar (ví dụ: `Trà Đá Kinh Tế` | `Có Thể Bạn Chưa Biết` | `+ Mảng mới`).
- Mỗi mảng có cấu hình riêng lưu trong D1, nhờ vậy cùng một pipeline dựng video 3D dùng lại được cho nhiều kênh hoàn toàn khác nhau:
  - **Nguồn dữ liệu:** RSS báo chí (cho tin kinh tế), bộ sự kiện/Wikipedia/Reddit hoặc nhập tay (cho mảng "Có Thể Bạn Chưa Biết").
  - **Chủ đề con (`pillars`):** danh sách nhãn lọc riêng của mảng.
  - **Quy tắc viết kịch bản (`script_prompt_json`):** độ dài mục tiêu, giọng văn, các điều cấm, câu kết kênh.
  - **Cấu hình MC & Giọng đọc:** giọng VieNeu mặc định, tốc độ đọc, bối cảnh ưu tiên, màu nhấn bảng tin.
  - **Kênh xuất bản riêng:** tài khoản YouTube và TikTok riêng cho từng mảng.

Đường dẫn dự kiến:
- `/` : Landing page + preloader + nút đăng nhập Google.
- `/pending` : Màn hình chờ admin duyệt.
- `/app` : Chọn mảng nội dung hoặc vào mảng gần nhất.
- `/app/:channelSlug/news` : Duyệt nguồn tin / ý tưởng của mảng.
- `/app/:channelSlug/studio` : Biên tập kịch bản & xem trước 9:16.
- `/app/:channelSlug/publish` : Dựng video & đăng lên kênh của mảng đó.
- `/app/:channelSlug/checks` : Kiểm tra kỹ thuật và trạng thái Worker.
- `/app/admin` : Tab quản trị viên (chỉ hiện khi `role === 'admin'`).

### 4.5 Tab Quản trị viên (`/app/admin`)
Chia làm 4 mục rõ ràng:
1. **Thành viên & Phân quyền:** duyệt yêu cầu Gmail mới (`pending`), mời trước theo email, gán vai trò toàn hệ thống (`admin`, `editor`, `viewer`) và chọn từng mảng mà mỗi người được phép sửa hoặc xuất bản.
2. **Quản lý mảng nội dung:** tạo, sửa, bật/tắt các mảng như `Trà Đá Kinh Tế`, `Có Thể Bạn Chưa Biết`, chỉnh nguồn lấy tin, prompt viết kịch bản, giọng đọc mặc định và nhãn màu.
3. **Kết nối & Tài nguyên:** kiểm tra nhịp hoạt động của Worker dựng video, trạng thái token YouTube/TikTok theo từng mảng, cấu hình Gemini API key mã hoá (AES-GCM bằng `ENCRYPTION_KEY`), xem thống kê số lượt dựng GPU theo từng thành viên.
4. **Nhật ký hoạt động (`audit_logs`):** ghi lại ai đã duyệt thành viên, sửa kịch bản, kích hoạt dựng video hoặc bấm đăng lên kênh lúc nào.

## 5. Thiết kế cơ sở dữ liệu Cloudflare D1

```sql
CREATE TABLE users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  avatar_url TEXT,
  global_role TEXT NOT NULL DEFAULT 'editor', -- admin | editor | viewer
  status TEXT NOT NULL DEFAULT 'pending',     -- pending | active | disabled
  created_at TEXT NOT NULL,
  last_login_at TEXT
);

CREATE TABLE channels (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,                  -- tra-da-kinh-te | co-the-ban-chua-biet
  name TEXT NOT NULL,
  tagline TEXT,
  accent_color TEXT NOT NULL DEFAULT '#FF3C64',
  default_voice TEXT NOT NULL DEFAULT 'Minh Đức',
  default_speed REAL NOT NULL DEFAULT 1.15,
  source_config_json TEXT NOT NULL,           -- RSS feeds, keyword filters, or fact seeds
  pillars_json TEXT NOT NULL,                 -- [{ key, label, color, preset_set }]
  prompt_config_json TEXT NOT NULL,           -- system rules, word target, outro CTA
  social_config_enc TEXT,                     -- encrypted YouTube/TikTok tokens
  is_active INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE channel_members (
  channel_id TEXT NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'editor',        -- manager | editor | viewer
  PRIMARY KEY (channel_id, user_id)
);

CREATE TABLE digests (
  id TEXT PRIMARY KEY,
  channel_id TEXT NOT NULL REFERENCES channels(id),
  digest_date TEXT NOT NULL,
  items_json TEXT NOT NULL,
  collected_at TEXT NOT NULL,
  UNIQUE (channel_id, digest_date)
);

CREATE TABLE episodes (
  id TEXT PRIMARY KEY,
  channel_id TEXT NOT NULL REFERENCES channels(id),
  episode_code TEXT NOT NULL,                 -- 2026-12-26 | fact-001
  title TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft',       -- draft | ready | rendering | published
  payload_json TEXT NOT NULL,
  word_count INTEGER NOT NULL DEFAULT 0,
  updated_by TEXT REFERENCES users(id),
  updated_at TEXT NOT NULL,
  UNIQUE (channel_id, episode_code)
);

CREATE TABLE jobs (
  id TEXT PRIMARY KEY,
  channel_id TEXT NOT NULL REFERENCES channels(id),
  episode_id TEXT NOT NULL REFERENCES episodes(id),
  requested_by TEXT REFERENCES users(id),
  status TEXT NOT NULL DEFAULT 'queued',      -- queued | claimed | running | done | failed | cancelled
  options_json TEXT NOT NULL,
  steps_json TEXT NOT NULL,
  logs_text TEXT NOT NULL DEFAULT '',
  r2_mp4_key TEXT,
  r2_sheet_key TEXT,
  youtube_url TEXT,
  tiktok_status TEXT,
  error_message TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE audit_logs (
  id TEXT PRIMARY KEY,
  actor_id TEXT REFERENCES users(id),
  channel_id TEXT,
  action TEXT NOT NULL,
  target TEXT,
  meta_json TEXT,
  created_at TEXT NOT NULL
);
```

## 6. Lộ trình triển khai 4 giai đoạn

| Giai đoạn | Hạng mục chính | Ước tính | Tiêu chí hoàn tất |
| --- | --- | --- | --- |
| Giai đoạn 1 | Khởi tạo Cloudflare Workers + D1 + R2, migrate dữ liệu `Trà Đá Kinh Tế`, thêm sẵn seed cho `Có Thể Bạn Chưa Biết`, gắn preloader và landing page tại `/` | 1 đến 2 ngày | Mở được landing page trên domain `*.pages.dev` hoặc domain riêng, preloader dưới 850ms, dữ liệu hiển thị từ D1 |
| Giai đoạn 2 | Đăng nhập Gmail (Google OAuth 2.0), cookie phiên ký HMAC, trang `/pending`, tab Quản trị viên `/app/admin` (duyệt email, phân quyền mảng, nhật ký) | 1 đến 2 ngày | Tài khoản `ADMIN_EMAIL` vào được `/app/admin`; email lạ bị chặn ở `/pending` cho đến khi được duyệt |
| Giai đoạn 3 | Bộ chuyển mảng trong Studio, hỗ trợ CRUD mảng mới không cần sửa code, Cron cào tin mỗi sáng theo nguồn của từng mảng, nối Gemini API viết kịch bản lưu thẳng vào D1 | 2 ngày | Đồng nghiệp chuyển qua lại giữa `Trà Đá Kinh Tế` và `Có Thể Bạn Chưa Biết`, tạo kịch bản và sửa song song không lẫn dữ liệu |
| Giai đoạn 4 | Nối Worker dựng video (bắt đầu bằng Mac Worker, sau bổ sung GitHub Actions), upload MP4 vào R2 để xem trực tiếp trên web, kết nối OAuth YouTube/TikTok riêng theo từng mảng | 2 ngày | Bấm dựng từ web cloud, MP4 tự lên R2 và phát được trong trình duyệt, trạng thái đăng kênh cập nhật về bảng `jobs` |

## 7. Quyết định cần chốt trước khi bắt đầu Giai đoạn 1

1. **Nền tảng deploy:** chốt **Cloudflare Stack** (0₫, có sẵn D1 + R2 + Cron, không vướng giới hạn phi thương mại).
2. **Cách chạy tác vụ nặng (dựng Colab GPU):** chọn bắt đầu với **Cách A (Mac Worker)** hay làm thẳng **Cách B (GitHub Actions)** để không phụ thuộc máy Mac bật.
3. **Danh sách Gmail ban đầu:** email nào làm `admin` chính và email các đồng nghiệp cần mở sẵn quyền `editor`.
4. **Cấu trúc mảng số 2 (`Có Thể Bạn Chưa Biết`):** nguồn nội dung chính lấy từ đâu (nhập ý tưởng tay, Wikipedia, hay nguồn báo khoa học/lịch sử) và có dùng chung giọng đọc `Minh Đức` hay đổi sang giọng khác.
