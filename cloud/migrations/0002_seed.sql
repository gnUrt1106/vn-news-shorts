-- 0002_seed.sql: Default Admin, Channels, and Free Multi-Provider AI Gateway

INSERT OR IGNORE INTO users (id, email, name, avatar_url, global_role, status, created_at)
VALUES (
  'usr_admin_root',
  'trungchau1106@gmail.com',
  'Trung Châu',
  '',
  'admin',
  'active',
  '2026-12-26T00:00:00.000Z'
);

INSERT OR IGNORE INTO channels (
  id, slug, name, tagline, accent_color, default_voice, default_speed,
  source_config_json, pillars_json, prompt_config_json, status, sort_order, created_at
) VALUES (
  'ch_trada_kinhte',
  'tra-da-kinh-te',
  'Trà Đá Kinh Tế',
  'Bản tin sâu kinh tế Việt Nam 9:16',
  '#FF3C64',
  'Minh Đức',
  1.15,
  '{"type":"rss","feeds":[{"source":"VnExpress","url":"https://vnexpress.net/rss/kinh-doanh.rss"},{"source":"CafeF","url":"https://cafef.vn/thi-truong-chung-khoan.rss"},{"source":"CafeF","url":"https://cafef.vn/tai-chinh-ngan-hang.rss"},{"source":"CafeF","url":"https://cafef.vn/vi-mo-dau-tu.rss"},{"source":"Tuổi Trẻ","url":"https://tuoitre.vn/rss/kinh-doanh.rss"},{"source":"Thanh Niên","url":"https://thanhnien.vn/rss/kinh-te.rss"},{"source":"Dân Trí","url":"https://dantri.com.vn/rss/kinh-doanh.rss"},{"source":"VnEconomy","url":"https://vneconomy.vn/tai-chinh.rss"},{"source":"VnEconomy","url":"https://vneconomy.vn/chung-khoan.rss"},{"source":"Vietstock","url":"https://vietstock.vn/761/kinh-te/vi-mo.rss"},{"source":"Vietstock","url":"https://vietstock.vn/830/chung-khoan/co-phieu.rss"}],"trends_url":"https://trends.google.com/trending/rss?geo=VN","top_read_url":"https://vnexpress.net/rss/tin-xem-nhieu.rss","impact_keywords":["việt nam","vn-index","vnindex","ngân hàng","lãi suất","tỷ giá","vàng","sjc","xăng dầu","thuế","bất động sản","chứng khoán","tín dụng","huy động","xuất khẩu","nhập khẩu","tiền lương","chi phí","nhnn","fed","gdp","lạm phát"]}',
  '[{"key":"vnindex","label":"VN-Index","color":"#FF3C64","preset_set":"trading_floor","keywords":["vn-index","vnindex","chứng khoán","cổ phiếu","hose","hnx","upcom","khối ngoại","bán ròng","mua ròng","thanh khoản","tự doanh","margin"]},{"key":"banking_trade","label":"Ngân hàng & Lãi suất","color":"#38BDF8","preset_set":"bank_vault","keywords":["ngân hàng","nhnn","nhtw","lãi suất","tỷ giá","usd","tiết kiệm","huy động","tín dụng","nợ xấu","giá vàng","sjc","fed","trái phiếu","lạm phát","cpi","gdp"]},{"key":"import_export","label":"Xuất nhập khẩu","color":"#F59E0B","preset_set":"seaport_trade","keywords":["xuất khẩu","nhập khẩu","xnk","xuất siêu","cảng biển","container","logistics","fdi","dệt may","thủy sản","nông sản","bán dẫn","điện tử","gạo","cà phê","hải quan"]},{"key":"tariffs","label":"Thuế quan","color":"#22C55E","preset_set":"world_map","keywords":["thuế quan","thuế đối ứng","bán phá giá","cbam","thuế nhập khẩu","đàm phán thương mại","wto","fta","evfta","áp thuế","miễn thuế"]},{"key":"geopolitics_vn","label":"Địa chính trị → VN","color":"#C7CBD4","preset_set":"world_map","keywords":["địa chính trị","mỹ - trung","mỹ-trung","chiến tranh","xung đột","trung đông","giá dầu","opec","biển đỏ","đình chiến thương mại","năng lượng"]}]',
  '{"persona":"Biên tập viên trưởng kênh Trà Đá Kinh Tế (MC nam Việt Nam đời thường, dẫn dắt gần gũi nhưng chắc số liệu).","word_target":"560-640 từ tiếng Việt (video khoảng 2 đến 2.5 phút)","rules":["Ưu tiên 5 trụ cột kinh tế Việt Nam; tin quốc tế phải giải thích rõ tác động tới người Việt.","Mỗi tin đi đủ 3 lớp: Số liệu thật, Nguyên nhân, Tác động tới ví tiền người Việt.","Tuyệt đối KHÔNG dùng chữ viết tắt trong lời đọc (vo). Bảng tin dùng chữ ngắn gọn.","Không phím mã cổ phiếu, không khuyên mua/bán.","Luôn kèm câu: Thông tin tham khảo, không phải lời khuyên đầu tư."],"disclaimer":"Thông tin tham khảo, không phải lời khuyên đầu tư.","outro_cta":"Bình luận góc nhìn của bạn bên dưới, sáng mai ngồi trà đá bàn tiếp!"}',
  'active',
  1,
  '2026-12-26T00:00:00.000Z'
);

INSERT OR IGNORE INTO channels (
  id, slug, name, tagline, accent_color, default_voice, default_speed,
  source_config_json, pillars_json, prompt_config_json, status, sort_order, created_at
) VALUES (
  'ch_ban_chua_biet',
  'co-the-ban-chua-biet',
  'Có Thể Bạn Chưa Biết',
  'Sự thật thú vị, khoa học và lịch sử ngắn gọn (mẫu chờ kích hoạt)',
  '#38BDF8',
  'Minh Đức',
  1.15,
  '{"type":"manual","feeds":[],"impact_keywords":["bí ẩn","khoa học","lịch sử","não bộ","vũ trụ","cơ thể","kỷ lục"]}',
  '[{"key":"khoa_hoc","label":"Khoa học","color":"#38BDF8","preset_set":"outlook_city","keywords":["khoa học","vũ trụ","vật lý","công nghệ"]},{"key":"lich_su","label":"Lịch sử","color":"#F59E0B","preset_set":"world_map","keywords":["lịch sử","cổ đại","văn minh"]},{"key":"co_the","label":"Cơ thể người","color":"#22C55E","preset_set":"cafe","keywords":["não","cơ thể","giấc ngủ","tâm lý"]},{"key":"the_gioi","label":"Chuyện lạ thế giới","color":"#FF3C64","preset_set":"seaport_trade","keywords":["thế giới","quốc gia","địa lý"]}]',
  '{"persona":"Người kể chuyện dí dỏm kênh Có Thể Bạn Chưa Biết.","word_target":"300-420 từ tiếng Việt (video khoảng 60 đến 90 giây)","rules":["Mở đầu 3 giây bằng 1 câu hỏi gây tò mò.","Giải thích dễ hiểu, có dẫn chứng rõ ràng, không giật tít sai sự thật.","Không dùng viết tắt trong lời đọc (vo)."],"disclaimer":"","outro_cta":"Bạn còn biết sự thật thú vị nào tương tự không? Bình luận bên dưới nhé!"}',
  'draft',
  2,
  '2026-12-26T00:00:00.000Z'
);

-- Pre-configured Free Multi-Provider AI Gateway (live model fetching enabled in Admin)
INSERT OR IGNORE INTO ai_providers (id, name, provider_type, base_url, api_key, default_model, purpose, is_enabled, priority, updated_at)
VALUES
  ('9router', '9Router (Free AI Gateway)', 'openai_compatible', 'http://localhost:20128/v1', '', 'auto', 'both', 1, 5, '2026-12-26T00:00:00.000Z'),
  ('gemini', 'Google AI Studio (Gemini)', 'gemini', 'https://generativelanguage.googleapis.com/v1beta', '', 'gemini-3.8-flash', 'script', 1, 10, '2026-12-26T00:00:00.000Z'),
  ('groq', 'Groq Free', 'openai_compatible', 'https://api.groq.com/openai/v1', '', 'llama-3.3-70b-versatile', 'scoring', 1, 15, '2026-12-26T00:00:00.000Z'),
  ('openrouter', 'OpenRouter (:free)', 'openai_compatible', 'https://openrouter.ai/api/v1', '', 'openrouter/free', 'both', 1, 20, '2026-12-26T00:00:00.000Z'),
  ('workers_ai', 'Cloudflare Workers AI (Miễn phí sẵn có)', 'workers_ai', '', '', '@cf/meta/llama-3.1-8b-instruct', 'scoring', 1, 50, '2026-12-26T00:00:00.000Z');

INSERT OR IGNORE INTO settings (key, value_json, updated_at)
VALUES
  ('github_repo', '"gnUrt1106/vn-news-shorts"', '2026-12-26T00:00:00.000Z'),
  ('github_workflow', '"colab-render.yml"', '2026-12-26T00:00:00.000Z'),
  ('drive_url', '"https://drive.google.com/drive/folders/16aFU0WdKM_IfsSJUqL46iBxkzAsYnt5P"', '2026-12-26T00:00:00.000Z'),
  ('colab_url', '"https://colab.research.google.com/github/gnUrt1106/vn-news-shorts/blob/main/colab/render_colab.ipynb"', '2026-12-26T00:00:00.000Z');
