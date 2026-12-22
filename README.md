# MovieLens Universe

Ứng dụng web 3D cho Bài tập lớn **Lập trình khoa học dữ liệu, Đề tài 11**: phân tích dữ liệu đánh giá phim và sở thích người dùng (MovieLens latest-small).

- Sinh viên thực hiện: Nguyễn Quang An (A52225)
- Giảng viên hướng dẫn: Ngô Mạnh Cường
- Trường Đại học Thăng Long

Toàn bộ 9.742 bộ phim và 100.836 lượt chấm được dựng thành một thiên hà 3D. Mỗi ngôi sao là một phim; vị trí, độ sáng và màu sắc đều tính từ dữ liệu thật.

## Trong thư mục này có gì

| Đường dẫn | Là gì |
| --- | --- |
| `MovieLens_Universe_offline.html` | Bản một file, đã gộp sẵn dữ liệu. Bấm đúp để mở, không cần mạng và không cần máy chủ. |
| `web/` | Bản để đưa lên web: `index.html`, thư mục `data/` (dữ liệu đã tính sẵn) và `fonts/` (phông Be Vietnam Pro, giấy phép OFL). |
| `HUONG_DAN_PHAT_TRIEN.md` | Cách sửa và thêm chức năng. Đọc file này trước khi viết mã. |
| `chay_thu.bat` | Bấm đúp để chạy thử, trang tự tải lại mỗi khi lưu mã. |
| `dong_goi.bat` | Bấm đúp để tạo lại bản offline. |
| `cai_app.bat` / `go_app.bat` | Cài đặt (hoặc gỡ) ứng dụng desktop **MovieLens Universe** ra Desktop và Start Menu Windows với biểu tượng riêng (`app/MovieLens_Universe.ico`). |
| `src/` | Mã nguồn tách theo từng phần để dễ đọc, xem bảng bên dưới. |
| `ml-latest-small/` | Bốn file CSV gốc của MovieLens. |
| `pipeline/build_data.py` | Chương trình Python tính lại toàn bộ dữ liệu và mô hình từ 4 file CSV gốc. |
| `tools/build_web.py` | Ghép các file trong `src/` thành `web/index.html`. |
| `tools/build_offline.py` | Tạo lại bản offline một file từ thư mục `web/`. |
| `tools/verify.py` | Kiểm tra tự động cú pháp Python/JS, toàn vẹn DOM, độ chính xác dữ liệu và gói web/offline. |

Ứng dụng viết bằng HTML, CSS và JavaScript thuần với WebGL 2, không dùng thư viện ngoài.

| File trong `src/` | Phụ trách |
| --- | --- |
| `head.html` | Giao diện: các bảng, nút, kiểu chữ, màu, favicon SVG. |
| `a_core.js` | Đọc dữ liệu, chỉ mục nhanh theo năm & thể loại cho toàn bộ 9.742 phim, huy hiệu ngữ cảnh, độ lệch chuẩn σ / % ≥ 4★, tìm kiếm đa từ khóa, xuất CSV. |
| `b_gl.js` | Đồ họa 3D WebGL 2: sao lấp lánh, tinh vân, hiệu ứng phát sáng (bloom), **sao băng**, **vòng xung kích 3D**, tăng sáng cận cảnh (`uBoost`), camera, tự phục hồi ngữ cảnh WebGL. |
| `c_layouts.js` | Vị trí, màu, độ sáng, ánh xạ chòm sao (`REGION_ID`), bộ lọc (OR/AND thể loại, tag, điểm tối thiểu), phim ẩn mình & gây tranh cãi. |
| `d_ui.js` | **Semantic Zoom** (nhãn phim bấm được khi phóng to), tooltip mini-histogram, hồ sơ chi tiết phim & khán giả, gợi ý k-NN đa dạng (`Phổ biến`/`Đa gu`/`Ẩn mình`), phím tắt, lưu ảnh, đường dẫn `#hash`. |
| `f_live.js` | Tua lịch sử kèm cột mốc, huấn luyện trực tiếp (MAE test, +1 vòng, tốc độ, đường so sánh lần trước), nối phim, đố vui (chế độ Kinh điển ≥50 & Mở rộng ≥10 lượt), âm thanh. |
| `g_explore.js` | **Danh mục toàn bộ 9.742 phim**, phân tích sâu lịch sử chấm điểm & khán giả thật của từng phim/người xem, **gợi ý đồng xem trực tiếp (IDF)** cho phim hiếm (<10 lượt), **Du hành tự do & Phim lạ**, so sánh 2 phim, Khám phá Tag, poster SVG & TMDB. |
| `h_assistant.js` | Trợ lý dữ liệu chạy 100% ngoại tuyến (hỗ trợ cả phim hiếm, phim chưa chấm, mở danh mục & du hành), tùy chọn Gemini API hoặc Claude, điều khiển trực tiếp thiên hà 3D. |
| `e_tour.js` | Chế độ thuyết trình, giọng đọc tự động (Web Speech API + điều chỉnh tốc độ), khởi động ứng dụng. |

## Tính năng

1. **7 bố cục 3D**, các ngôi sao bay chuyển giữa các bố cục:
   - Thiên hà vị giác: SVD 48 nhân tố ẩn, chiếu xuống 3D bằng t-SNE.
   - Thể loại: các cột sắp xếp theo điểm trung bình, kèm sắp xếp bảng theo điểm TB / số lượt / độ phân hóa σ.
   - Dòng thời gian: kèm bản đồ nhiệt thể loại × thập niên có thể bấm trực tiếp để lọc 3D.
   - Độ phổ biến: công tắc điểm có trọng số (WR), thanh trượt & nút nhanh ngưỡng m, cùng 3 bảng **Top WR**, **Kinh điển ẩn mình** và **Gây tranh cãi nhất**.
   - Phân phối điểm: mỗi hạt khoảng 10 lượt chấm.
   - Ma trận thưa 610 × 9.724, kèm biểu đồ 3 nhóm mức hoạt động người xem.
   - Nhóm khán giả: k-means, kèm ô nhảy nhanh theo `userId` (1–610).
2. **Khám phá cận cảnh & Vũ trụ sống động**:
   - **Semantic Zoom (Cận cảnh thông minh)**: khi phóng to vào bất kỳ cụm sao nào hoặc thu hẹp bộ lọc, tên và điểm của từng bộ phim quanh camera tự động hiện dưới dạng thẻ bấm được ngay trong không gian 3D (không chỉ còn 8 tên chòm sao lớn), đồng thời sao hiếm tự sáng lên khi lại gần.
   - **Thanh trạng thái HUD, `🎲 Phim lạ` (`X`) & `✈ Du hành tự do` (`V`)**: bay ngẫu nhiên qua 6 nhóm phim đa dạng (ẩn mình, phim hiếm, gây tranh cãi, kinh điển xưa, giàu tag, góc khuất) kèm thẻ khám phá và nhận xét từ dữ liệu thật; hoặc bật chế độ tự bay ngắm toàn thiên hà.
   - **Hiệu ứng 3D & Tooltip giàu chi tiết**: sao băng thoáng qua nền trời, vòng xung kích 3D khi chọn/chấm phim, vòng định vị quay mượt, tooltip khi rê chuột hiển thị **biểu đồ phân bố điểm mini 10 cột**, huy hiệu phân loại, σ và tag nổi bật; cùng dải **khám phá trực tiếp** bấm được ngay tại màn hình mở đầu.
3. **Danh mục toàn bộ 9.742 phim (`B`)**: duyệt, tìm kiếm đa từ khóa và sắp xếp (8 tiêu chí) toàn bộ 9.742 phim — có 7 nhóm lọc nhanh (*Tất cả*, *Phim hiếm 1–10 lượt*, *Ẩn mình*, *Tranh cãi*, *Trước 1970*, *Có tag*, *Chưa chấm*), đồng bộ hai chiều với bộ lọc cột trái (`Xem danh sách →`), chọn ngẫu nhiên và xuất CSV.
4. **Hồ sơ chi tiết cho từng bộ phim (kể cả phim hiếm <10 lượt) & từng khán giả**:
   - **Hồ sơ phim**: poster SVG ngoại tuyến (hoặc TMDB thật), huy hiệu phân loại (*Kinh điển*, *Viên ngọc ẩn mình*, *Gây tranh cãi*, *Đồng thuận cao*, *Phim hiếm*), **hạng theo năm phát hành**, **top % trong thể loại**, biểu đồ **lịch sử chấm điểm qua các năm (1996–2018)**, **tỷ lệ 5 nhóm khán giả đã xem**, **nhật ký từng khán giả thật** (`#userId`, số sao, tháng chấm — lọc được theo ≥4★ / ≤2,5★ và bấm mở ngay chòm sao của họ), dải phim cùng năm phát hành, và **gợi ý đồng xem trực tiếp (IDF)** cho phim hiếm <10 lượt (chuyển được giữa *Cùng khán giả* và *Cùng thể loại*).
   - **Hồ sơ người xem (610 khán giả)**: biểu đồ phân bố điểm 10 mức cá nhân, độ rộng/chặt tay so với mức chung, số phim hiếm đã khám phá, và **toàn bộ lịch sử phim đã chấm** hỗ trợ tìm kiếm, lọc (*≥4★*, *≤2,5★*, *Phim hiếm*), sắp xếp (5 kiểu) và xuất CSV.
5. **So sánh hai phim** (`C`): đối chiếu song song mọi chỉ số, biểu đồ phân bố điểm chồng 2 màu, phân tích **khán giả đã xem cả hai phim** (điểm TB họ chấm từng phim, tỷ lệ chọn A / hòa / chọn B, tương quan gu `r`), khoảng cách trên đồ thị tương tự và tia nối trực tiếp trên thiên hà 3D.
6. **Khám phá Tag** (`K`): duyệt, tìm kiếm và sắp xếp 1.199 tag do khán giả gắn (theo độ phổ biến hoặc điểm TB cao nhất), bấm để thắp sáng cụm phim mang tag đó trên thiên hà 3D và xuất CSV.
7. **Tua lại lịch sử** (`L`): 100.836 lượt chấm được phát lại đúng thứ tự từ 1996 đến 2018, kèm dải cột mốc sự kiện và bảng đua Top 10 bấm được để rọi từng phim.
8. **Huấn luyện trực tiếp** (`M`): phân rã ma trận học bằng SGD ngay trong trình duyệt trên 80.672 lượt chấm thật, có nút **+1 vòng**, điều chỉnh tốc độ (1×/2×/4×), **MAE kiểm tra** trực tiếp, chọn phim bất kỳ để theo dõi hàng xóm ẩn, và **đường nét đứt so sánh lần chạy trước (ghost curve)** để đối chiếu trực quan giữa *Cân bằng* và *Học vẹt*.
9. **Nối hai phim** (`P`): tìm đường ngắn nhất giữa hai phim trên đồ thị phim tương tự bằng thuật toán Dijkstra, camera bay qua từng phim trung gian.
10. **Gu của bạn** (`G`): chấm phim trực tiếp (hỗ trợ **nửa sao 0,5–5,0★**), bộ chọn nhanh đa dạng (*Phổ biến* / *Đa gu* / *Ẩn mình* / nút `↻` đổi bộ mới), 4 **gu mẫu một bấm**, lọc gợi ý theo thập kỷ phát hành, biểu đồ hồ sơ thể loại cá nhân, mô hình k-NN hiệu chỉnh độ lệch người dùng + phim kèm lý do rõ ràng, tìm người xem giống bạn nhất trong 610 người và xuất danh sách gợi ý ra CSV.
11. **Bộ lọc nâng cao & Xuất CSV**: lọc đồng thời theo nhiều thể loại (chế độ **Bất kỳ / Tất cả**), tag, khoảng năm, điểm tối thiểu, số lượt tối thiểu, nút `Xem danh sách →` mở ngay trong Danh mục, nút đặt lại nhanh và xuất danh sách phim đang lọc ra file CSV chuẩn UTF-8 cho Excel. Thanh tìm kiếm `Ctrl K` hỗ trợ tìm đồng thời tên phim, năm, tag (`#tag`) và người xem (`#userId`).
12. **Trợ lý dữ liệu** (`A`): hoạt động **100% ngoại tuyến** trên mọi trình duyệt (kể cả bản 1 file), trả lời câu hỏi tiếng Việt từ số liệu thật (so sánh, nối phim, gợi ý, phim hiếm/chưa chấm/ẩn mình/tranh cãi, người xem, tag, RMSE/overfitting…) kèm nút bấm tương tác và điều khiển trực tiếp thiên hà 3D. Có mục cài đặt tùy chọn (lưu trong `localStorage`) để nhập khóa **Gemini API** và **TMDB API**.
13. **Đố vui** (`Y`): phim nào có điểm cao hơn? Chơi một người hoặc hai đội, 10 câu khó dần, có thể chọn kho câu hỏi **Kinh điển (≥50 lượt)** hoặc **Mở rộng (≥10 lượt, 2.269 phim)**.
14. **Âm thanh** (`O`, tắt sẵn) và **lưu ảnh** thiên hà rộng 3.000 điểm ảnh để đưa vào báo cáo hoặc slide.
15. **Chế độ thuyết trình** (`T`): bản đầy đủ 17 chương (khoảng 9 phút) và bản rút gọn 9 chương (khoảng 5 phút), kèm **giọng đọc tự thuyết trình** dùng Web Speech API trên trình duyệt (chọn tốc độ 0,9× / 1,0× / 1,2×, hoặc dùng giọng đọc Claude nếu mở trong Claude).
16. **Đánh giá mô hình** trên tập kiểm tra (giấu 20% lượt chấm của mỗi người). Kết quả RMSE:

    | Mô hình | RMSE |
    | --- | --- |
    | Trung bình chung | 1,045 |
    | Trung bình của phim | 0,973 |
    | Độ lệch người xem + phim | 0,873 |
    | k-NN theo phim | **0,840** (tốt nhất) |
    | Phân rã ma trận ALS | 0,854 |

## Phím tắt khi thuyết trình & khám phá

| Phím | Tác dụng |
| --- | --- |
| `T` | Bắt đầu thuyết trình |
| `←` `→` | Chương trước, chương sau |
| `N` | Mở lời thuyết trình gợi ý, có đồng hồ & tốc độ đọc |
| `F` | Toàn màn hình |
| `L` `M` `P` `C` `K` `B` `G` `Y` `A` | Lịch sử, huấn luyện, nối phim, so sánh, tag, danh mục 9.742 phim, gu của bạn, đố vui, trợ lý |
| `X` / `V` | Bay tới phim lạ ngẫu nhiên / Bật tắt Du hành tự do |
| `I` / `?` | Mở bảng Về mô hình & phím tắt |
| `1` đến `7` | Đổi bố cục dữ liệu |
| `Ctrl K` | Tìm nhanh phim, năm, tag hoặc `#userId` |
| `H` | Ẩn hoặc hiện giao diện |
| `Esc` | Đóng bảng, thoát thuyết trình |

## Mô hình chạy trong trình duyệt hoạt động thế nào

**Huấn luyện trực tiếp.** Điểm dự đoán là `r̂ = μ + b_u + b_i + p_u · q_i`, trong đó `μ` là điểm trung bình chung, `b_u` và `b_i` là độ lệch của người xem và của phim, `p_u` và `q_i` là các nhân tố ẩn. Với mỗi lượt chấm, mô hình tính sai số `e = r − r̂` rồi cập nhật:

- `b_u ← b_u + η(e − λ_b · b_u)`, tương tự cho `b_i`, với `λ_b = min(λ, 0,03)`;
- `p_u ← p_u + η(e · q_i − λ · p_u)`, tương tự cho `q_i`.

| Kịch bản | k | η | λ | Kết quả sau 45 vòng |
| --- | --- | --- | --- | --- |
| Cân bằng | 16 | 0,020 | 0,10 | RMSE kiểm tra tốt nhất 0,851 ở khoảng vòng 37 |
| Học vẹt | 32 | 0,020 | 0 | RMSE học còn 0,20 nhưng RMSE kiểm tra tăng từ 0,860 lên 1,02 |
| Học chậm | 16 | 0,001 | 0,10 | Mới học được độ lệch, chưa kịp học gu |

Vị trí của phim là ba hướng mạnh nhất của các nhân tố ẩn (phân tích thành phần chính). Góc nhìn được xoay để phim thiếu nhi ở trên và phim kinh dị ở dưới; phép xoay này không làm đổi khoảng cách giữa các phim.

**Nối hai phim.** 2.269 phim có từ 10 lượt chấm được nối thành đồ thị 34.647 cạnh. Độ dài mỗi cạnh là `1 / s²`, với `s = cosine trừ trung bình × n / (n + 10)` và `n` là số người đã chấm cả hai phim. Vì vậy hai phim càng giống nhau và càng nhiều người chấm chung thì càng gần. Nếu chỉ đếm số bước, hai phim bất kỳ cách nhau trung bình 2,9 bước và xa nhất 5 bước.

## Chạy trên máy

- **Cài thành ứng dụng desktop Windows**: bấm đúp `cai_app.bat` (chạy `python tools/install_app.py`) để tạo ứng dụng **MovieLens Universe** trên **Desktop** và **Start Menu** với biểu tượng thiên hà riêng, mở trong cửa sổ ứng dụng độc lập không cần mạng (muốn gỡ chỉ cần bấm `go_app.bat`).
- **Mở nhanh không cần cài**: bấm đúp `MovieLens_Universe_offline.html` (nên dùng Chrome hoặc Edge).
- **Khi muốn sửa mã**: bấm đúp `chay_thu.bat`.

Cách chạy từ mã nguồn trên máy không dùng Windows (trình duyệt không cho đọc file JSON khi mở trực tiếp từ ổ đĩa, nên cần một máy chủ nhỏ):

```bash
python3 tools/dev.py
```

## Đưa lên web miễn phí

Cả ba cách dưới đây đều chỉ cần thư mục `web/`, không cần máy chủ riêng.

- **GitHub Pages**:
  1. Tạo repository mới.
  2. Tải nội dung thư mục `web/` lên.
  3. Vào Settings → Pages, chọn nhánh `main`, thư mục `/ (root)`.
  4. Vài phút sau trang có địa chỉ dạng `https://<tên-tài-khoản>.github.io/<tên-repo>/`.
- **Netlify Drop**: kéo thả thư mục `web/` vào trang app.netlify.com/drop.
- **Vercel** hoặc **Cloudflare Pages**: tạo dự án tĩnh, thư mục xuất bản là `web/`.

## Tính lại dữ liệu và mô hình

```bash
pip install -r pipeline/requirements.txt
python pipeline/build_data.py --data ml-latest-small --out web/data
python tools/build_web.py
python tools/build_offline.py
python tools/verify.py
```

Mọi bước ngẫu nhiên đều dùng `seed = 42` nên kết quả lặp lại được. Trên máy thường chương trình chạy khoảng 1 đến 2 phút.

Các bước chính trong `build_data.py`:

1. Làm sạch dữ liệu, tách năm phát hành, chuẩn hóa thể loại và tag.
2. Thống kê từng phim: số lượt, điểm trung bình, WR với C = 3,50 và m = 27 (phân vị 90).
3. Tìm phim tương tự cho 450 phim có từ 50 lượt, bằng cosine và cosine trừ trung bình (giống báo cáo). Tính thêm danh sách láng giềng cho 2.269 phim có từ 10 lượt để dùng trong phần gợi ý.
4. Phân rã SVD (48 nhân tố) ma trận đã trừ điểm trung bình từng người, rồi chạy t-SNE 3D cho 3.650 phim có từ 5 lượt. Phim ít lượt hơn được đặt cạnh phim cùng thể loại.
5. Chia người xem thành 5 nhóm bằng k-means trên tỷ lệ thể loại họ xem.
6. Đánh giá 5 mô hình dự đoán điểm. Tham số được chọn trên một tập kiểm định riêng, tập kiểm tra chỉ dùng một lần.
7. Dựng đồ thị phim tương tự và ghi gọn toàn bộ lượt chấm vào `ratings.json`, có đánh dấu 20% lượt đã giấu, để phần huấn luyện trực tiếp dùng đúng tập kiểm tra này.

## Hướng phát triển tiếp theo

- Tách phần gợi ý thành API (FastAPI hoặc Flask) để phục vụ nhiều người dùng, lưu điểm người dùng vào cơ sở dữ liệu.
- Mở rộng sang MovieLens 25M. Khi đó nên huấn luyện ALS hoặc dùng mô hình học sâu, còn trình duyệt chỉ nhận kết quả đã tính.
- Viết lại giao diện bằng React kết hợp Three.js nếu cần nhiều màn hình hơn.

## Giấy phép

Phông chữ Be Vietnam Pro dùng theo SIL Open Font License 1.1, xem `web/fonts/OFL.txt`.

Dữ liệu MovieLens của GroupLens Research, Đại học Minnesota. Bộ dữ liệu chỉ được dùng cho mục đích nghiên cứu và học tập, không thương mại. Được phân phối lại (kể cả bản đã biến đổi như thư mục `web/data/`) theo cùng điều kiện giấy phép, và không được ngụ ý rằng Đại học Minnesota hay GroupLens bảo trợ.

Trích dẫn: F. Maxwell Harper and Joseph A. Konstan. 2015. The MovieLens Datasets: History and Context. ACM Transactions on Interactive Intelligent Systems (TiiS) 5, 4: 19:1–19:19. https://doi.org/10.1145/2827872
