# Hướng dẫn phát triển MovieLens Universe

## Chạy thử

1. Mở thư mục này trong VS Code (File → Open Folder).
2. Bấm đúp `chay_thu.bat`, hoặc gõ `.\chay_thu.bat` trong Terminal của VS Code. Trình duyệt tự mở `http://localhost:8000`.
3. Sửa một file trong `src/` rồi lưu. Trang tự tải lại.

Lỗi JavaScript hiện trong khung đỏ ở cuối trang, kèm tên file và số dòng. Trong DevTools (`F12` → Sources) cũng thấy đúng từng file của `src/` để đặt điểm dừng.

Cần Python 3.8 trở lên (Anaconda cũng được), không phải cài thêm thư viện nào.

**Đừng sửa `web/index.html`.** File này được ghép tự động từ `src/`, mọi thay đổi trong đó sẽ bị ghi đè.

## Muốn đổi gì thì mở file nào

| Muốn đổi | File | Tìm |
| --- | --- | --- |
| Màu nền, màu nhấn, kiểu chữ | `src/head.html` | `:root` |
| Chữ trên màn hình mở đầu, các nút, các bảng | `src/head.html` | chữ cần đổi |
| Màu của từng thể loại | `src/a_core.js` | `GENRE_COLORS` |
| Cách đặt vị trí phim | `src/c_layouts.js` | `layoutMovies` |
| Độ sáng, kích thước ngôi sao | `src/c_layouts.js` | `movieLook` |
| Trục, đường kẻ, nhãn trong từng bố cục | `src/c_layouts.js` | `decorFor` |
| Cách gợi ý phim theo gu | `src/d_ui.js` | `recommend` |
| Phím tắt | `src/d_ui.js` | `bindKeys` và `KEYS` (bảng trợ giúp) |
| Tham số huấn luyện k, tốc độ học, hệ số phạt | `src/f_live.js` | `PRESET` |
| Số câu đố vui | `src/f_live.js` | `ROUNDS` |
| Semantic Zoom (nhãn cận cảnh), tooltip mini-histogram | `src/d_ui.js` | `nearLabels`, `showTip` |
| Danh mục 9.742 phim, hồ sơ chi tiết phim/người xem, Du hành tự do | `src/g_explore.js` | `renderCatalog`, `renderMovieDeep`, `renderUserDeep`, `discoverRandom` |
| So sánh hai phim, Khám phá Tag, Poster TMDB | `src/g_explore.js` | `toolCompare`, `renderTagExplorer`, `fetchTmdb` |
| Trợ lý dữ liệu ngoại tuyến & Gemini API | `src/h_assistant.js` | `localAnswer`, `callGemini`, `AI_TOOLS` |
| Nội dung, giọng đọc Web Speech API và lời thuyết trình | `src/e_tour.js` | `buildChapters`, `createBrowserTTS` |
| Hiệu ứng sao, tinh vân, sao băng, vòng xung kích 3D, camera | `src/b_gl.js` | `render`, `stepEffects`, `spawnBurst`, `flyTo` |

Vài tên hay gặp: `N` là số phim, `MV` chứa thông tin phim theo cột (`MV.name[i]`, `MV.n[i]`, `MV.mean[i]`), `NB` là danh sách phim tương tự, `USERS` là người xem, `META` là thống kê chung, `S` là trạng thái đang hiển thị.

## Thêm một chương thuyết trình

Trong `src/e_tour.js`, thêm một mục vào danh sách của `buildChapters`, ở vị trí muốn chiếu:

```js
{ id: 'moi', view: 'timeline', kick: 'Dòng chữ nhỏ', title: 'Tiêu đề chương', big: '',
  text: 'Nội dung ngắn trên màn hình.', notes: 'Lời thuyết trình gợi ý.' },
```

- `view` là bố cục: `galaxy`, `genres`, `timeline`, `popularity`, `distribution`, `matrix`, `audience`.
- Thêm `short: 1` để chương có mặt trong bản rút gọn.

## Thêm một công cụ có bảng riêng

Ví dụ công cụ tên `demo`:

1. Tạo `src/g_demo.js`. File mới trong `src/` được tự ghép vào, không cần khai báo.

   ```js
   function renderDemo() {
     $('#demoBody').innerHTML = `<p>Có ${fmt(N)} phim và ${fmt(USERS.length)} người xem.</p>`;
   }
   ```

2. Trong `src/head.html`, thêm bảng ngay trước `<aside id="about"`:

   ```html
   <aside id="demo" class="panel drawer" hidden aria-label="Thống kê">
     <button class="x" data-close="demo">Đóng</button>
     <h2>Thống kê</h2>
     <div id="demoBody"></div>
   </aside>
   ```

3. Trong `src/d_ui.js`, sửa ba chỗ:
   - `PANELS`: thêm `'demo'`.
   - `ICON`: thêm `demo: '<circle cx="12" cy="12" r="8"/>',`
   - `TOOLS`: thêm `['demo', 'Thống kê', 'Mô tả khi rê chuột', () => togglePanel('demo', renderDemo)],`
4. Trong `src/e_tour.js`, tìm `buildDock(` và thêm `'demo'` vào cuối phần `.concat(...)`.

## Thêm một bố cục

Ví dụ bố cục tên `spiral`:

| File | Việc cần làm |
| --- | --- |
| `src/a_core.js` | Thêm `'spiral'` vào `TABS`. |
| `src/head.html` | Thêm `<button role="tab" data-v="spiral">Xoắn ốc</button>` sau nút Khán giả. |
| `src/c_layouts.js` | `layoutMovies`: thêm `case 'spiral'` gán `x`, `y`, `z` cho phim `i`. |
| `src/c_layouts.js` | `movieLook`: thêm `case 'spiral': a = rated ? 0.8 : 0.2; break;`. **Thiếu bước này thì các ngôi sao không hiện.** |
| `src/d_ui.js` | Thêm vào `CAM_PRESET` (góc nhìn), `VIEW_TITLE` (tiêu đề) và mô tả trong `renderViewInfo`. |
| `src/d_ui.js` | Thêm vào `SPATIAL` nếu muốn bấm chọn được phim. |
| `src/d_ui.js` | Trong `bindKeys`, đổi `[1-7]` thành `[1-8]` để có phím tắt. |

## Đóng gói & Kiểm tra

Bấm đúp `dong_goi.bat` để tạo lại `MovieLens_Universe_offline.html`, rồi chạy kiểm tra tự động (cú pháp Python/JS, toàn vẹn DOM, độ chính xác dữ liệu và gói xuất bản):

```bash
python tools/verify.py
```

Khi đưa lên web thì chỉ cần thư mục `web/`, cách làm có trong `README.md`.

## Tính lại dữ liệu và mô hình

Chỉ cần khi sửa `pipeline/build_data.py`. Dữ liệu gốc đã có sẵn trong `ml-latest-small/`. Mở Terminal trong thư mục này (nếu dùng Anaconda thì mở Anaconda Prompt):

```bash
pip install -r pipeline/requirements.txt
python pipeline/build_data.py --data ml-latest-small --out web/data
```

Sau đó bấm đúp `dong_goi.bat`.

## Lưu các phiên bản bằng Git

Nên làm ngay từ đầu để quay lại được khi sửa hỏng:

```bash
git init
git add .
git commit -m "Bản đầu tiên"
```

## Điều cần biết

- **Trợ lý dữ liệu** (`A`) và **Giọng đọc tự thuyết trình** (`T` → `Tự thuyết trình`) hoạt động trên mọi trình duyệt (kể cả bản offline một file): trợ lý dùng bộ tra cứu cục bộ và hỗ trợ thêm khóa Gemini API (hoặc tự nâng cấp nếu mở trong Claude); giọng đọc dùng Web Speech API có sẵn của trình duyệt (nên dùng Edge/Chrome có giọng tiếng Việt).
- **Poster phim & tóm tắt**: mặc định mỗi phim có poster SVG chòm sao tạo tự động không cần mạng; muốn hiện poster thật từ TMDB, mở **Trợ lý** → **Cài đặt mở rộng** và dán khóa TMDB API (chỉ lưu trong `localStorage` của trình duyệt).
- `meta.json` lưu thống kê thể loại với độ chính xác 4 chữ số thập phân (ví dụ thể loại Hài `3.3847` hiển thị đúng `3,38`). Chạy `python tools/verify.py` sau mỗi lần sửa để đảm bảo không sai lệch.
