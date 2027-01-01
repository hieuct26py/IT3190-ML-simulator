# ML Lab – Mô phỏng thi thử & Luyện tập Nhập môn Học máy & Khai phá dữ liệu (IT3190 / IT3191E)

Ứng dụng web mô phỏng thi thử và luyện tập cho môn **Nhập môn Học máy và Khai phá dữ liệu (IT3190 / IT3191E – HUST)**.

Được xây dựng hoàn toàn bằng **HTML5 + CSS3 + Vanilla JavaScript thuần**, chạy **100% trực tiếp trên trình duyệt** (qua `file://` hoặc GitHub Pages), **không cần cài đặt Node/Python/server** và **không cần Internet** (đã tích hợp sẵn thư viện toán học KaTeX offline).

> **Lưu ý:** Đây là dự án ôn tập cộng đồng không chính thức, không kết nối với hệ thống thi của nhà trường. Thời lượng mặc định (60 phút cuối kỳ, 45 phút giữa kỳ) và quy tắc chấm điểm là cấu hình luyện tập tham khảo.

---

## Cách sử dụng nhanh

Bạn có thể dùng ngay bằng 1 trong 3 cách sau:

### Cách 1: Tải về máy (khuyên dùng, không cần biết Git)
1. Trên trang GitHub này, nhấn nút xanh **Code** → chọn **Download ZIP**.
2. Giải nén file `.zip` vừa tải về.
3. Mở thư mục vừa giải nén và **nhấp đúp vào file `index.html`** để mở bằng trình duyệt (Chrome, Edge, Firefox, Safari) và bắt đầu ôn tập ngay.

### Cách 2: Clone bằng Git
```bash
git clone https://github.com/hieuct26py/IT3190-ML-simulator.git
```
Sau đó mở trực tiếp file `index.html` trong trình duyệt.

### Cách 3: Bật GitHub Pages để dùng online (không cần tải về)
1. Vào tab **Settings** → **Pages** trên repository GitHub.
2. Ở mục **Source**, chọn **Deploy from a branch** → chọn nhánh `main` và thư mục `/ (root)` → nhấn **Save**.
3. Chờ khoảng 1 phút rồi truy cập đường dẫn `https://hieuct26py.github.io/IT3190-ML-simulator/` từ mọi thiết bị (máy tính hoặc điện thoại).

---

## Tính năng nổi bật

- **Làm đề gốc theo từng kỳ thi:** Đầy đủ 6 đề thi (`20211`, `20212`, `20221`, `20222`, `20242` cuối kỳ và `20261_gk` giữa kỳ), giữ nguyên thứ tự câu hỏi gốc.
- **Sinh đề thi thử mô phỏng HUST (Stratified Random Sampling):**
  - Lấy mẫu phân tầng theo tỷ lệ chủ đề/tag thực tế của đề HUST.
  - Tự động chống trùng câu hỏi giữa các năm.
  - Hỗ trợ **mã Seed** cố định để bạn bè có thể tạo cùng một đề thi thử và so sánh kết quả.
- **Hai chế độ học linh hoạt (cho cả đề gốc lẫn đề mô phỏng):**
  - **Chế độ Thi thử (Exam Mode):** Đồng hồ đếm ngược, lưu nháp & nộp từng câu, ẩn toàn bộ đáp án và lời giải cho đến khi nộp bài hoàn tất.
  - **Chế độ Luyện tập (Practice Mode):** Không bắt buộc đồng hồ, có nút **Kiểm tra đáp án** ngay tại từng câu; tô màu xanh/đỏ rõ ràng (kể cả đáp án đúng bị bỏ sót ở câu nhiều lựa chọn), hiển thị lời giải chi tiết có công thức LaTeX, cho phép thu gọn/mở rộng lời giải, làm lại câu và tách riêng thống kê lần trả lời đầu tiên.
- **Lưu tiến độ hoàn toàn cục bộ & riêng tư:** Toàn bộ tiến độ làm bài và lịch sử được lưu ngay trên trình duyệt của bạn (IndexedDB / localStorage), không gửi dữ liệu ra ngoài. Hỗ trợ **Xuất / Nhập lịch sử JSON** trong mục **Lịch sử** để sao lưu hoặc chuyển sang máy khác.

---

## Ngân hàng câu hỏi hiện có

- **Tổng số câu hỏi:** **236 câu** từ 6 kỳ thi (`20211`: 44, `20212`: 39, `20221`: 29, `20222`: 45, `20242`: 39, `20261_gk`: 40).
- **Đã có đáp án & lời giải:** **229/236 câu** (`answer_source: "ai_generated"`) kèm lời giải chi tiết bằng tiếng Việt và công thức toán LaTeX (bao gồm 4 câu điền đáp án số ở đề `20261_gk`).
- **7 câu chưa đủ dữ kiện (`needs_review: true`, `correct_answers: []`):** 6 câu bị che/cắt mất dữ kiện trong bản chụp gốc `20222` (`ML_20222_003`, `014`, `018`, `034`, `038`, `045`) và 1 câu điền số `ML_20261_GK_011` chưa nêu rõ thuật toán rời rạc hóa — hệ thống sẽ tự động đánh dấu *Chưa thể chấm* thay vì chấm sai oan.

> *Ghi chú:* Đáp án và lời giải mang tính chất tham khảo phục vụ ôn tập. Nếu phát hiện câu hỏi hoặc đáp án cần chỉnh sửa, bạn có thể tạo Issue hoặc Pull Request để cùng hoàn thiện.

---

## Tự chỉnh sửa / cập nhật ngân hàng câu hỏi (tùy chọn)

Nếu bạn muốn bổ sung hoặc chỉnh sửa đáp án/lời giải:
1. Chỉnh sửa file dữ liệu trong thư mục `data/` (ví dụ `data/questions_all.json`).
2. Mở trực tiếp file `tools/rebuild-data.html` bằng trình duyệt.
3. Chọn `data/questions_all.json` (và tùy chọn `exam_blueprints.json`, `tags_catalog.json`), bấm **Tạo và tải về questions-data.js**, rồi chép đè vào `data/questions-data.js`.

---

## Kiểm thử nhanh

Mở trực tiếp file `tests/test.html` trong trình duyệt để chạy bộ kiểm thử tự động (11 bài test: nạp dữ liệu, sinh đề phân tầng, chấm điểm `single_choice`/`multiple_choice`/`short_answer`, chế độ Luyện tập, render bảng & KaTeX offline, bảo mật XSS).

---

## Cấu trúc thư mục

```text
index.html                  # Trang chính (mở trực tiếp bằng trình duyệt)
css/
  style.css                 # Giao diện học thuật tối giản, hỗ trợ desktop & mobile
js/
  app.js                    # Điều hướng và quản lý giao diện các màn hình
  bank-loader.js            # Nạp và kiểm tra tính hợp lệ ngân hàng câu hỏi
  exam-generator.js         # Chọn đề gốc & Stratified Random Sampling
  exam-engine.js            # Quản lý trạng thái làm bài, nháp/nộp, đồng hồ
  grading.js                # Chấm điểm và thống kê kết quả theo chủ đề
  renderer.js               # Render Markdown, bảng, công thức KaTeX offline, modal
  storage.js                # Lưu trữ cục bộ & Xuất/Nhập lịch sử JSON
data/
  questions_all.json        # Tổng hợp 236 câu hỏi từ 6 kỳ thi
  questions_*.json          # Dữ liệu tách riêng theo từng kỳ
  exam_blueprints.json      # Phân bố chủ đề/tag theo từng đề
  tags_catalog.json         # Danh mục tag kiến thức
  extraction_report.json    # Thống kê ngân hàng câu hỏi
  questions-data.js         # File dữ liệu nạp sẵn cho chế độ offline file://
  images/                   # Thư mục chứa ảnh minh họa (nếu có)
vendor/
  katex/                    # Thư viện KaTeX & font chữ chạy offline
tools/
  rebuild-data.html         # Công cụ trình duyệt để tái sinh questions-data.js
tests/
  test.html                 # Giao diện chạy bộ test offline
  test-runner.js            # Các ca kiểm thử tự động
```
