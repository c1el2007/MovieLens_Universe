// ============================================================ presentation mode
const TOUR = { on: false, k: 0, timers: [], speak: false, notes: false, short: false, rate: 1, t0: 0, tick: 0 };
let ALL = [], CHAPTERS = [];
function buildChapters() {
  const st = META.stats, c = META.counts, by = (name) => movieByName(name);
  const gs = (name) => META.genre_stats.find((g) => META.genres[g.g] === name);
  const heat = (name, d) => META.heat.cells[META.genres.indexOf(name)][META.heat.decades.indexOf(d)][0];
  const ev = META.evaluation.models, best = ev.reduce((a, b) => (b.rmse < a.rmse ? b : a)), base = ev[0], mdl = (k) => ev.find((m) => m.key === k);
  const ts = byId.get(1), tsCen = NB.get(ts).cen.slice(0, 3).map(([j]) => MV.name[j]), tsCos = NB.get(ts).cos.slice(1, 3).map(([j]) => MV.name[j]);
  const topComedy = wrTop('Comedy', 1, META.wr.m)[0];
  const act = META.activity, few = act[0].median_mean, many = act[2].median_mean;
  const ps = META.personas.map((p, k) => ({ ...p, k })).sort((a, b) => b.size - a.size);
  const consts = META.constellations.slice().sort((a, b) => b.size - a.size).slice(0, 2).map((x) => x.label);
  const pct = fmt((1 - best.rmse / base.rmse) * 100, 0), g = META.graph;
  const bars = (list) => `<div class="bars">${list}</div>`;
  return [
    { id: 'intro', short: 1, view: 'galaxy', cam: { t: [0, -3, 0], yaw: 0.2, pitch: 0.46, dist: 98 }, kick: 'Đề tài 11 · Lập trình khoa học dữ liệu', title: 'MovieLens Universe',
      big: `${fmt(c.movies)} phim · ${fmt(c.users)} người xem · ${fmt(c.ratings)} lượt chấm`,
      text: 'Mỗi ngôi sao là một bộ phim. Vị trí, độ sáng và màu sắc đều được tính từ dữ liệu đánh giá thật.',
      notes: `Xin chào thầy và các bạn. Đây là MovieLens Universe, phiên bản nâng cấp của mô hình phân tích dữ liệu đánh giá phim MovieLens. Bộ dữ liệu gồm ${fmt(c.ratings)} lượt chấm điểm của ${fmt(c.users)} người xem cho ${fmt(c.rated_movies)} bộ phim. Thay vì những biểu đồ phẳng, toàn bộ dữ liệu được dựng thành một thiên hà ba chiều: mỗi ngôi sao là một bộ phim, và người xem có thể bay vào khám phá.` },
    { id: 'history', short: 1, need: 'toolHistory', view: 'history', panel: 'hist', cam: { t: [0, -2, 0], yaw: 0.3, pitch: 0.44, dist: 100 }, enter: () => historyPlay(0, 26), kick: 'Dữ liệu qua 22 năm', title: 'Thiên hà được thắp sáng thế nào?',
      big: `${c.first_year} → ${c.last_year}`, text: 'Mỗi ngôi sao chỉ hiện ra khi phim có lượt chấm đầu tiên, rồi lớn dần theo số lượt.',
      notes: `Trước hết là toàn bộ dữ liệu theo thời gian. Năm ${c.first_year} bầu trời gần như trống. Mỗi khi một phim có lượt chấm đầu tiên, một ngôi sao được thắp lên. Bảng bên phải là cuộc đua phim được chấm nhiều nhất: Batman dẫn đầu ba năm đầu, Pulp Fiction dẫn từ cuối năm 1999, và Forrest Gump vượt lên từ năm 2015. Đến năm ${c.last_year}, bầu trời đã đầy với hơn 100.000 lượt chấm.` },
    { id: 'dist', short: 1, view: 'distribution', title: 'Khán giả chấm khá rộng tay', kick: 'Phân phối điểm', big: `${fmt(st.high_pct, 1)}% lượt chấm từ 4 điểm`,
      text: `Mỗi hạt ≈ 10 lượt chấm. Mức 4 điểm cao nhất với ${fmt(META.distribution[7])} lượt; điểm tròn chiếm ${fmt(st.whole_pct, 1)}%.`,
      notes: `Tiếp theo là phân phối điểm. Ở đây mỗi hạt sáng tương ứng khoảng mười lượt chấm. Cột cao nhất là 4 điểm với ${fmt(META.distribution[7])} lượt. Điểm trung bình là ${fmt(st.mean, 2)} và có tới ${fmt(st.high_pct, 1)}% lượt chấm từ 4 điểm trở lên, nghĩa là khán giả chấm khá rộng tay. Người xem cũng thích điểm tròn: các mức 1, 2, 3, 4, 5 chiếm ${fmt(st.whole_pct, 1)}% số lượt.` },
    { id: 'genres', view: 'genres', kick: 'Thể loại', title: 'Phổ biến chưa chắc được chấm cao',
      big: `Phim đen ${fmt(gs('Film-Noir').mean, 2)} · Hài ${fmt(gs('Comedy').mean, 2)} · Kinh dị ${fmt(gs('Horror').mean, 2)}`,
      text: 'Mỗi cột là một thể loại, xếp từ điểm cao đến điểm thấp. Vòng sáng là điểm trung bình của cả thể loại.',
      notes: `Chuyển sang thể loại. Mỗi cụm sao là một thể loại, chiều cao của mỗi ngôi sao là điểm trung bình của phim, còn vòng sáng đánh dấu điểm trung bình của cả thể loại. Chính kịch có nhiều lượt đánh giá nhất với ${fmt(gs('Drama').n_ratings)} lượt, phim hài đứng thứ hai với ${fmt(gs('Comedy').n_ratings)} lượt. Nhưng xếp theo điểm thì phim đen, chiến tranh và tài liệu dẫn đầu, còn phim hài và kinh dị đứng cuối. Phổ biến chưa chắc đã được chấm cao.` },
    { id: 'years', view: 'timeline', kick: 'Năm phát hành', title: 'Phim càng cũ càng được chấm cao', big: `Hành động: ${fmt(heat('Action', 1950), 2)} → ${fmt(heat('Action', 1990), 2)}`,
      text: 'Từ thập niên 1950 đến thập niên 1990. Phim cũ còn được xem đến nay thường là phim kinh điển.',
      notes: `Theo trục thời gian, trục ngang là năm phát hành và trục đứng là điểm. Đường đỏ là điểm trung bình của các phim theo từng năm. Phim cũ được chấm cao hơn rõ rệt: phim hành động giảm từ ${fmt(heat('Action', 1950), 2)} điểm ở thập niên 1950 xuống ${fmt(heat('Action', 1990), 2)} ở thập niên 1990. Lý do là phim cũ còn được xem đến ngày nay thường là phim kinh điển, một dạng sai lệch chọn lọc.` },
    { id: 'pop', view: 'popularity', enter: () => { S.wrOn = false; S.wrM = META.wr.m; }, kick: 'Độ phổ biến', title: 'Nhiều lượt xem không đồng nghĩa với điểm cao',
      big: `r = ${fmt(st.corr_log_n_mean, 2)}`, text: 'Tương quan giữa log(số lượt) và điểm chỉ ở mức yếu. Phim ít lượt có điểm rải khắp thang.',
      notes: `Trục ngang bây giờ là số lượt chấm theo thang log. Hệ số tương quan giữa log số lượt và điểm trung bình chỉ là ${fmt(st.corr_log_n_mean, 2)}, dương nhưng yếu. Phim ít lượt có điểm rải khắp thang từ 0,5 đến 5, còn phim nhiều lượt dồn về mức khá. Vì vậy không thể xếp hạng phim bằng điểm trung bình thô.` },
    { id: 'wr', short: 1, view: 'popularity', cam: { t: [0, -1, 0], yaw: 0, pitch: 0.1, dist: 92 }, enter: () => { S.wrOn = false; S.wrM = META.wr.m; later(1500, () => { S.wrOn = true; relayout(2.6); chime(3.5, 0.6); }); },
      kick: 'Xếp hạng có trọng số', title: 'Kéo phim ít lượt về điểm chung', big: `${MV.name[topComedy]} ${fmt(wrAt(topComedy, META.wr.m), 2)}`,
      text: `WR = v/(v+m)·R + m/(v+m)·C, với C = ${fmt(META.wr.C, 2)} và m = ${fmt(META.wr.m)} (phân vị 90). Phim ít lượt trượt về đường C.`,
      notes: `Phim chỉ có một, hai lượt chấm rất dễ đạt điểm tuyệt đối, nên phải dùng điểm có trọng số theo công thức kiểu IMDb. C là điểm trung bình chung ${fmt(META.wr.C, 2)}, m là ngưỡng ${fmt(META.wr.m)} lượt, bằng phân vị 90 của số lượt. Hãy xem các ngôi sao: phim ít lượt trượt dần về đường ${fmt(META.wr.C, 2)}, còn phim nhiều lượt gần như đứng yên. Sau khi hiệu chỉnh, ${MV.name[topComedy]} đứng đầu nhóm phim hài với ${fmt(wrAt(topComedy, META.wr.m), 2)} điểm.` },
    { id: 'matrix', short: 1, view: 'matrix', kick: 'Ma trận thưa', title: 'Gần như cả ma trận bỏ trống', big: `${fmt(st.sparsity_pct, 1)}% ô trống`,
      text: `${fmt(c.users)} người xem × ${fmt(c.rated_movies)} phim. Mỗi người chỉ chấm trung bình ${fmt(st.per_user_mean, 0)} phim.`,
      notes: `Đây là toàn bộ ma trận người xem nhân phim: mỗi hàng là một người, mỗi cột là một nhóm phim, chấm sáng là có lượt chấm. ${fmt(st.sparsity_pct, 1)}% ô còn trống. Mỗi người trung bình chỉ chấm ${fmt(st.per_user_mean, 0)} phim, tức chưa tới 2% danh mục. Độ thưa này là thách thức chính của hệ gợi ý, và là lý do cần các phương pháp học từ dữ liệu.` },
    { id: 'taste', view: 'galaxy', cam: { t: [0, 0, 0], yaw: 1.25, pitch: 0.34, dist: 80 }, kick: 'Thiên hà vị giác', title: 'Phim gần nhau là phim được cùng nhóm người yêu thích',
      big: `SVD ${META.svd.k} nhân tố ẩn → t-SNE 3D`, text: `${fmt(META.svd.movies)} phim có từ ${META.thresholds.emb_min} lượt được định vị bằng học máy; phim ít lượt hơn đặt cạnh phim cùng thể loại.`,
      notes: `Ma trận đánh giá, sau khi trừ điểm trung bình của từng người, được phân rã SVD thành ${META.svd.k} nhân tố ẩn, rồi chiếu xuống ba chiều bằng t-SNE. Hai phim càng gần nhau khi càng được cùng những người xem chấm giống nhau. Các chòm sao tự hình thành và được đặt tên theo bộ phim nổi tiếng nhất trong chòm, như chòm ${consts[0]} hay chòm ${consts[1]}.` },
    { id: 'train', short: 1, need: 'toolTrain', view: 'train', panel: 'train', cam: { t: [0, 0, 0], yaw: 0.3, pitch: 0.12, dist: 112 }, enter: () => trainPlay('good', 40), kick: 'Huấn luyện trực tiếp', title: 'Xem máy học ngay trước mắt',
      big: 'Phim gia đình và phim u tối tự tách nhau', text: `Vàng: hoạt hình, thiếu nhi, nhạc kịch. Tím: kinh dị, phim đen. Mô hình chỉ thấy ${fmt(META.evaluation.train)} con số, không biết thể loại.`,
      notes: `Phần này đang chạy thật, ngay trong trình duyệt. Mô hình phân rã ma trận bắt đầu từ những con số ngẫu nhiên, nên lúc đầu mọi phim nằm lẫn vào nhau. Mỗi vòng học, nó đoán từng lượt chấm, xem sai bao nhiêu rồi chỉnh lại. Khoảng mười vòng đầu nó chỉ học phim nào được ưa chuộng và ai chấm rộng tay; sau đó gu xem phim mới hiện ra và đám mây nở rộng. Đường màu xanh là sai số trên 20% lượt chấm đã giấu đi, giảm từ ${fmt(base.rmse, 2)} xuống khoảng 0,85. Điều thú vị là mô hình không hề được cho biết thể loại phim, nhưng phim hoạt hình, thiếu nhi màu vàng và phim kinh dị, phim đen màu tím tự tách về hai phía.` },
    { id: 'over', need: 'toolTrain', view: 'train', panel: 'train', cam: { t: [0, 0, 0], yaw: 0.9, pitch: 0.16, dist: 112 }, enter: () => trainPlay('over', 45), kick: 'Học vẹt', title: 'Học thuộc lòng thì đoán sai',
      big: 'Tập học giảm, tập kiểm tra tăng', text: 'Bỏ phạt trọng số và tăng số nhân tố: mô hình nhớ từng lượt chấm thay vì học ra quy luật.',
      notes: `Bây giờ thử bỏ phần phạt trọng số và cho mô hình nhiều nhân tố hơn. Sai số trên tập học giảm rất nhanh, nhìn thì tưởng rất giỏi. Nhưng sai số trên tập kiểm tra chỉ giảm vài vòng đầu rồi tăng ngược lên, cuối cùng gần như không hơn gì cách đoán mọi lượt bằng điểm trung bình chung. Đó là hiện tượng học vẹt, hay overfitting. Vì vậy mô hình phải được đánh giá trên dữ liệu nó chưa từng thấy.` },
    { id: 'rec', short: 1, view: 'galaxy', enter: () => { S.simMode = 'cos'; selectMovie(ts, { panel: false }); later(3800, () => { S.simMode = 'cen'; refreshFocus(); flyTo(frameMovie(ts), 1.4); chime(4.4, 0.6); setExtra(`<p class="note" style="margin:0">Đang hiện: cosine trừ trung bình, gồm ${esc(tsCen.join(', '))}.</p>`); }); },
      kick: 'Cỗ máy gợi ý', title: 'Toy Story dẫn tới đâu?', big: tsCen.join(' · '),
      text: 'Cosine thường dễ lẫn phim bom tấn ai cũng xem; trừ điểm trung bình từng người trước khi tính thì gợi ý bám gu hơn.',
      extra: `<p class="note" style="margin:0">Đang hiện: cosine thường, gồm ${esc(tsCos.join(', '))}…</p>`,
      notes: `Chọn Toy Story, mô hình tìm mười phim được chấm giống nó nhất. Với cosine thường như trong báo cáo, kết quả lẫn nhiều phim bom tấn ai cũng xem như ${tsCos.join(' hay ')}. Khi trừ điểm trung bình của từng người trước khi tính, gợi ý bám gu hơn: ${tsCen.join(', ')}. Các đường sáng nối Toy Story với từng phim được gợi ý ngay trong thiên hà.` },
    { id: 'path', need: 'toolPath', view: 'galaxy', panel: 'path', enter: () => pathPlay(by('Toy Story'), by('The Godfather')), kick: 'Nối hai phim', title: 'Từ Toy Story tới The Godfather',
      big: `Trung bình ${fmt(g.mean_hops, 1)} bước`, text: `Nối các phim tương tự thành đồ thị ${fmt(g.movies)} phim, ${fmt(g.edges)} cạnh. Hai phim bất kỳ cách nhau tối đa ${g.max_hops} bước.`,
      notes: `Các danh sách phim tương tự ghép lại thành một đồ thị ${fmt(g.movies)} phim và ${fmt(g.edges)} cạnh. Trên đồ thị này có thể tìm đường ngắn nhất giữa hai phim bất kỳ bằng thuật toán Dijkstra. Ví dụ từ phim hoạt hình Toy Story tới phim mafia The Godfather, camera đang bay qua từng phim trung gian, và mỗi cặp phim liền nhau đều được khán giả chấm giống nhau. Hai phim bất kỳ cách nhau trung bình chỉ ${fmt(g.mean_hops, 1)} bước, xa nhất là ${g.max_hops} bước.` },
    { id: 'audience', view: 'audience', kick: 'Khán giả', title: `${META.personas.length} nhóm khán giả`, big: 'k-means trên tỷ lệ thể loại đã xem',
      text: 'Mỗi chấm là một người xem. Bấm vào một người để vẽ chòm sao các phim họ đã chấm.',
      extra: `<div class="mlist">${ps.map((p) => `<div style="display:flex;gap:8px;align-items:center;font-size:14px"><i style="width:10px;height:10px;border-radius:50%;background:${PERSONA_COLORS[p.k]}"></i><span style="flex:1">${esc(p.label)}</span><span class="mut num">${fmt(p.size)} người</span></div>`).join('')}</div>`,
      notes: `Không chỉ phim, người xem cũng được phân nhóm. Mỗi người được mô tả bằng tỷ lệ các thể loại họ đã xem, rồi thuật toán k-means chia thành ${META.personas.length} nhóm. Lớn nhất là nhóm ${ps[0].label} với ${fmt(ps[0].size)} người, tiếp theo là ${ps.slice(1, -1).map((p) => p.label).join(', ')}, và nhỏ nhất là nhóm ${ps[ps.length - 1].label} với ${fmt(ps[ps.length - 1].size)} người. Mỗi chấm là một người xem; bấm vào để xem gu và chòm sao phim của họ.` },
    { id: 'eval', view: 'galaxy', cam: { t: [0, 0, 0], yaw: 2.2, pitch: 0.55, dist: 104 }, kick: 'Đánh giá mô hình', title: 'Mô hình nào đoán điểm chính xác nhất?',
      big: `RMSE ${fmt(base.rmse, 2)} → ${fmt(best.rmse, 2)}`, text: `Giấu 20% lượt chấm của mỗi người (${fmt(META.evaluation.test)} lượt), học trên phần còn lại rồi so sai số. Thấp hơn là tốt hơn.`,
      extra: bars(ev.map((m) => `<div class="bar" style="grid-template-columns:11.5em 1fr 3.2em"><span>${esc(m.name)}</span><i style="width:${((m.rmse - 0.7) / (base.rmse - 0.7)) * 100}%;background:${m === best ? 'var(--acc2)' : 'rgba(255,255,255,.35)'}"></i><span>${fmt(m.rmse, 3)}</span></div>`).join('')),
      notes: `So sánh công bằng các mô hình trên cùng 20% lượt chấm đã giấu. Đoán mọi lượt bằng trung bình chung cho sai số RMSE ${fmt(base.rmse, 2)}. Thêm độ lệch của từng người và từng phim giảm xuống ${fmt(mdl('bias').rmse, 2)}. Mô hình ${best.name} đạt tốt nhất với ${fmt(best.rmse, 2)}, tốt hơn khoảng ${pct}% so với đường cơ sở. Phân rã ma trận bằng ALS đạt ${fmt(mdl('mf').rmse, 2)}.` },
    { id: 'try', short: 1, view: 'galaxy', panel: 'rec', cam: { t: [0, 0, 0], yaw: 0.9, pitch: 0.42, dist: 84 }, enter: () => {
        S.demo = new Map([[byId.get(1), 5], [byId.get(6377), 5], [byId.get(4306), 4], [byId.get(364), 5], [byId.get(1270), 4]].filter(([i]) => i != null));
        renderRec();
      }, kick: 'Thử ngay', title: 'Chấm vài phim, vẽ chòm sao của bạn', big: '',
      text: 'Ví dụ một người thích phim hoạt hình. Vòng vàng là phim đã chấm, vòng xanh là phim được gợi ý. Mời một bạn lên thử.',
      notes: 'Mô hình có thể dùng ngay. Người xem chấm vài phim mình đã xem, các phim đó nối lại thành chòm sao riêng của họ. Hệ thống dùng chính các láng giềng cosine để dự đoán điểm cho những phim còn lại, giải thích lý do, và cho biết họ giống nhóm khán giả nào nhất trong 610 người. Mời thầy hoặc một bạn đọc tên vài phim đã xem để thử ngay.' },
    { id: 'end', short: 1, view: 'galaxy', cam: { t: [0, -2, 0], yaw: 3.0, pitch: 0.42, dist: 100 }, kick: 'Kết luận', title: 'Sáu điều dữ liệu cho thấy', big: '', text: '',
      extra: `<ol class="find"><li>Gần một nửa lượt chấm (${fmt(st.high_pct, 1)}%) từ 4 điểm trở lên.</li><li>Phim hài nhiều lượt nhưng điểm (${fmt(gs('Comedy').mean, 2)}) thấp hơn hẳn phim đen (${fmt(gs('Film-Noir').mean, 2)}).</li><li>Phim kinh điển còn được xem lại nên được chấm cao.</li><li>Muốn xếp hạng công bằng phải dùng điểm có trọng số.</li><li>Nhóm xem nhiều chấm chặt tay hơn (${fmt(many, 2)} so với ${fmt(few, 2)}).</li><li>Trừ điểm trung bình từng người giúp gợi ý bám gu hơn.</li></ol><p class="note">Hướng phát triển: thêm poster qua TMDB API, dựng API gợi ý bằng FastAPI, mở rộng sang MovieLens 25M.</p>`,
      notes: `Tóm lại, dữ liệu cho thấy sáu điều: gần một nửa lượt chấm từ 4 điểm trở lên; phim hài nhiều lượt nhưng điểm thấp hơn hẳn phim đen; phim kinh điển còn được xem lại nên được chấm cao; muốn xếp hạng công bằng phải dùng điểm có trọng số; người xem nhiều chấm chặt tay hơn; và trừ điểm trung bình của từng người giúp gợi ý bám gu hơn. Ứng dụng này có thể phát triển tiếp thành một website gợi ý phim hoàn chỉnh. Cảm ơn thầy và các bạn đã theo dõi.` },
  ].filter((x) => !x.need || HAVE.has(x.need));
}
const HAVE = new Set([['toolHistory', typeof toolHistory], ['toolTrain', typeof toolTrain], ['toolPath', typeof toolPath], ['toolQuiz', typeof toolQuiz], ['toolSound', typeof toolSound]].filter((x) => x[1] === 'function').map((x) => x[0]));
const minutes = (list) => list.reduce((s, c) => s + vnSpeak(c.notes).split(' ').length / 3.3 + 4, 0) / 60;
function later(ms, fn) { const id = CHAPTERS[TOUR.k].id; TOUR.timers.push(setTimeout(() => { if (TOUR.on && CHAPTERS[TOUR.k].id === id) fn(); }, ms)); }
function setExtra(html) { $('#tExtra').innerHTML = html; }
function listChapters() {
  CHAPTERS = TOUR.short ? ALL.filter((c) => c.short) : ALL;
  $('#tDots').innerHTML = CHAPTERS.map((c, j) => `<button role="tab" aria-label="Chương ${j + 1}: ${esc(c.title)}" title="${esc(c.title)}" data-k="${j}"></button>`).join('');
  $('#tLen').setAttribute('aria-pressed', String(TOUR.short));
  $('#tLen').title = `Đầy đủ: ${ALL.length} chương, khoảng ${Math.round(minutes(ALL))} phút. Rút gọn: ${ALL.filter((c) => c.short).length} chương, khoảng ${Math.round(minutes(ALL.filter((c) => c.short)))} phút.`;
}
function tourStart(k = 0) {
  if (!ALL.length) ALL = buildChapters();
  leaveHero(false);
  if (typeof stopCruise === 'function') stopCruise(true);
  document.body.classList.remove('bare');
  TOUR.on = true; TOUR.t0 = performance.now(); document.body.classList.add('touring'); $('#tour').hidden = false;
  hidePanels(); S.sel = null; S.sky = null; S.path = null; S.duel = null; S.cmp = null; S.focus = -1; S.persona = -1;
  if (filtersActive()) resetFilters();
  listChapters();
  clearInterval(TOUR.tick);
  TOUR.tick = setInterval(() => { const s = Math.floor((performance.now() - TOUR.t0) / 1000); $('#tClock').textContent = `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; }, 500);
  tourGo(k);
}
function tourStep(d) { const k = TOUR.k + d; if (k >= 0 && k < CHAPTERS.length) tourGo(k); }
function tourGo(k) {
  if (!TOUR.on) return;
  k = clamp(k, 0, CHAPTERS.length - 1);
  TOUR.timers.forEach(clearTimeout); TOUR.timers = [];
  TOUR.k = k;
  const c = CHAPTERS[k];
  if (c.id !== 'try') S.demo = null;
  S.sel = null; S.sky = null; S.path = null; S.duel = null; S.cmp = null; S.focus = -1; S.persona = -1;
  if (S.panel) hidePanels();
  if (c.view === 'popularity') { S.wrOn = false; S.wrM = META.wr.m; }
  $('#tKick').textContent = c.kick; $('#tTitle').textContent = c.title; $('#tBig').textContent = c.big; $('#tBig').hidden = !c.big;
  $('#tText').textContent = c.text; $('#tText').hidden = !c.text;
  setExtra(c.extra || '');
  applyView(c.view, { cam: !c.cam && c.id !== 'rec' && c.id !== 'path' });
  if (c.panel) openPanel(c.panel);
  for (const p of PANELS) $('#' + p).classList.toggle('intour', p === c.panel);
  document.body.classList.toggle('withdrawer', !!c.panel);
  if (c.cam) flyTo(viewCam(c.view, c.cam), 2.2);
  c.enter && c.enter();
  CAM.spin = SPIN_VIEWS.has(c.view);
  $('#tNotesText').textContent = c.notes;
  $('#tWhere').textContent = `Lời thuyết trình gợi ý, chương ${k + 1}/${CHAPTERS.length}`;
  $('#tNext2').textContent = k < CHAPTERS.length - 1 ? 'Tiếp theo: ' + CHAPTERS[k + 1].title : 'Đây là chương cuối.';
  $$('#tDots button').forEach((b, j) => { b.classList.toggle('on', j === k); b.setAttribute('aria-selected', String(j === k)); });
  $('#tPrev').disabled = k === 0; $('#tNext').disabled = k === CHAPTERS.length - 1;
  placeNotes();
  if (TOUR.speak) speakChapter();
}
function tourEnd() {
  TOUR.timers.forEach(clearTimeout); TOUR.timers = [];
  clearInterval(TOUR.tick);
  TOUR.on = false; TOUR.speak = false; $('#tSpeak').setAttribute('aria-pressed', 'false');
  try { TTS && TTS.stop(); } catch { /* nothing to stop */ }
  document.body.classList.remove('touring', 'withdrawer'); $('#tour').hidden = true;
  for (const p of PANELS) $('#' + p).classList.remove('intour');
  S.demo = null; S.sel = null; S.path = null; S.cmp = null; S.wrOn = false; S.wrM = META.wr.m; TR.pre = 'good';
  hidePanels();
  applyView(TABS.includes(S.view) ? S.view : 'galaxy', { cam: false }); updateHash();
}
function placeNotes() {
  const n = $('#tNotes'), beside = document.body.classList.contains('withdrawer') && W > 860;
  n.style.maxHeight = beside ? Math.max(140, $('#tCard').getBoundingClientRect().top - 24 - 10) + 'px' : ''; n.scrollTop = 0;
}
function toggleNotes() { TOUR.notes = !TOUR.notes; $('#tNotes').hidden = !TOUR.notes; $('#tNoteB').setAttribute('aria-pressed', String(TOUR.notes)); placeNotes(); }
function bindTour() {
  TOUR.short = store.get('shortTour', false);
  $('#bTour').onclick = () => tourStart(0);
  $('#tPrev').onclick = () => tourStep(-1);
  $('#tNext').onclick = () => tourStep(1);
  $('#tExit').onclick = tourEnd;
  $('#tNoteB').onclick = toggleNotes;
  $('#tFull').onclick = fullscreen;
  $('#tLen').onclick = () => {
    const id = CHAPTERS[TOUR.k].id, order = ALL.findIndex((c) => c.id === id);
    TOUR.short = !TOUR.short; store.set('shortTour', TOUR.short); listChapters();
    toast($('#tLen').title, 5200);
    let k = CHAPTERS.findIndex((c) => c.id === id);
    if (k < 0) { k = CHAPTERS.findIndex((c) => ALL.indexOf(c) > order); tourGo(k < 0 ? CHAPTERS.length - 1 : k); return; }
    TOUR.k = k;
    $$('#tDots button').forEach((b, j) => b.classList.toggle('on', j === k));
    $('#tPrev').disabled = k === 0; $('#tNext').disabled = k === CHAPTERS.length - 1;
    $('#tWhere').textContent = `Lời thuyết trình gợi ý, chương ${k + 1}/${CHAPTERS.length}`;
    $('#tNext2').textContent = k < CHAPTERS.length - 1 ? 'Tiếp theo: ' + CHAPTERS[k + 1].title : 'Đây là chương cuối.';
  };
  $('#tDots').onclick = (e) => { const b = e.target.closest('[data-k]'); if (b) tourGo(+b.dataset.k); };
  $('#tSpeak').onclick = () => {
    TOUR.speak = !TOUR.speak; $('#tSpeak').setAttribute('aria-pressed', String(TOUR.speak));
    if (TOUR.speak) speakChapter(); else try { TTS.stop(); } catch { /* idle */ }
  };
  TOUR.rate = +store.get('voiceRate', 1) || 1;
  $$('#tVoiceRow [data-vr]').forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.vr === TOUR.rate)));
  $('#tVoiceRow').onclick = (e) => {
    const b = e.target.closest('[data-vr]');
    if (!b) return;
    TOUR.rate = +b.dataset.vr; store.set('voiceRate', TOUR.rate);
    $$('#tVoiceRow [data-vr]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    if (TOUR.speak) speakChapter();
  };
}

// ============================================================ narration voice (Web Speech API fallback + Claude TTS when offered)
let TTS = null;
function createBrowserTTS() {
  if (typeof speechSynthesis === 'undefined' || typeof SpeechSynthesisUtterance === 'undefined') return null;
  let runId = 0, cachedVoice = null;
  const pickVoice = () => {
    const vs = speechSynthesis.getVoices();
    if (!vs.length) return null;
    return vs.find((v) => /^vi/i.test(v.lang) && /natural|neural|google|hoaimy|namminh|an\b/i.test(v.name))
      || vs.find((v) => /^vi/i.test(v.lang))
      || vs.find((v) => v.default)
      || vs[0];
  };
  if (speechSynthesis.addEventListener) speechSynthesis.addEventListener('voiceschanged', () => { cachedVoice = pickVoice(); });
  const splitSentences = (text) => {
    const out = [];
    for (const part of String(text).split(/(?<=[.!?…])\s+/)) {
      const s = part.trim();
      if (!s) continue;
      if (s.length <= 180) out.push(s);
      else s.split(/(?<=[,;:])\s+/).forEach((c) => { if (c.trim()) out.push(c.trim()); });
    }
    return out;
  };
  return {
    isBrowser: true,
    stop() { runId++; try { speechSynthesis.cancel(); } catch { /* idle */ } },
    speak(text, opts = {}) {
      this.stop();
      const id = runId, chunks = splitSentences(text);
      if (!chunks.length) return Promise.resolve();
      const voice = cachedVoice || (cachedVoice = pickVoice());
      const rate = opts.rate || TOUR.rate || 1;
      return new Promise((resolve, reject) => {
        let idx = 0;
        const next = () => {
          if (id !== runId) { reject({ code: 'interrupted' }); return; }
          if (idx >= chunks.length) { resolve(); return; }
          const u = new SpeechSynthesisUtterance(chunks[idx++]);
          u.lang = 'vi-VN'; u.rate = rate;
          if (voice) u.voice = voice;
          u.onend = () => next();
          u.onerror = (ev) => {
            if (id !== runId || ev.error === 'interrupted' || ev.error === 'canceled') reject({ code: 'interrupted' });
            else reject(new Error(ev.error || 'speech_error'));
          };
          speechSynthesis.speak(u);
        };
        next();
      });
    },
  };
}
function speakChapter() {
  if (!TTS) return;
  const k = TOUR.k;
  TTS.speak(vnSpeak(CHAPTERS[k].notes), { language: 'vi', rate: TOUR.rate }).then(() => {
    if (!TOUR.on || !TOUR.speak || TOUR.k !== k) return;
    if (k < CHAPTERS.length - 1) TOUR.timers.push(setTimeout(() => { if (TOUR.speak && TOUR.k === k) tourGo(k + 1); }, 900));
    else { TOUR.speak = false; $('#tSpeak').setAttribute('aria-pressed', 'false'); }
  }).catch((err) => {
    if (err && err.code === 'not_granted') $('#tSpeak').hidden = true;
    if (err && err.code === 'rate_limited') toast('Giọng đọc đang bị giới hạn, thử lại sau.');
    if (TOUR.k === k && err && err.code !== 'interrupted') { TOUR.speak = false; $('#tSpeak').setAttribute('aria-pressed', 'false'); }
  });
}

// ============================================================ desktop app (install from the Claude desktop app) and its icon
function drawIcon() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(128, 128, 10, 128, 128, 150);
  g.addColorStop(0, '#0f4650'); g.addColorStop(1, '#04161b');
  x.fillStyle = g; x.beginPath(); x.roundRect(0, 0, 256, 256, 56); x.fill();
  for (let k = 0; k < 220; k++) {
    const t = k / 220, a = t * Math.PI * 5 + (k % 2) * Math.PI, r = 14 + t * 92 + Math.sin(k * 7.1) * 6;
    x.fillStyle = GENRE_COLORS[k % 19]; x.globalAlpha = 0.45 + 0.55 * (1 - t);
    x.beginPath(); x.arc(128 + Math.cos(a) * r, 128 + Math.sin(a) * r * 0.62, 1.6 + (1 - t) * 3.2, 0, 7); x.fill();
  }
  x.globalAlpha = 1; x.fillStyle = '#fff'; x.shadowColor = '#5be3d1'; x.shadowBlur = 24;
  x.beginPath(); x.arc(128, 128, 9, 0, 7); x.fill();
  return c.toDataURL('image/png');
}
async function initDesktop() {
  let d = null;
  try { d = await window.claude?.use?.('desktop'); } catch { d = null; }
  if (!d) return;
  if (d.app && d.app.dock) { d.app.dock.setIcon(drawIcon()).catch(() => {}); return; }
  const b = $('#bInstall');
  const offer = (state) => {
    if (state === 'opened' || state === 'cancelled') return;
    const open = state === 'installed' && d.install.open;
    if (open || state === 'available') {
      b.textContent = open ? 'Mở ứng dụng' : 'Cài thành ứng dụng'; b.hidden = false;
      b.onclick = () => d.install[open ? 'open' : 'request']().then(offer, () => toast('Chưa cài được ứng dụng.'));
    } else b.hidden = true;
  };
  try { offer(await d.install.state()); } catch { /* not offered here */ }
}

// ============================================================ boot
function hotState() { return { v: S.view, m: S.sel && S.sel.type === 'movie' ? MV.id[S.sel.i] : null, t: TOUR.on ? CHAPTERS[TOUR.k].id : null, c: S.colorMode, h: document.body.classList.contains('hero') }; }
function saveHot() { /* hotState reads everything when it is asked */ }
let LAST = 0;
function loop(now) {
  const raw = (now - LAST) / 1000 || 0.016, dt = Math.min(0.05, raw); LAST = now;
  watchFrames(raw);
  stepCamera(dt, now);
  const moving = stepMorph(now);
  if (S.view === 'history' && typeof historyFrame === 'function') historyFrame(dt); else stepLook(dt);
  if (S.view === 'train' && typeof trainFrame === 'function') trainFrame(dt);
  const f = 1 - Math.exp(-dt * 4);
  for (const L of [L_DECOR, L_LINK, L_REC, L_PATH]) L.alpha += (L.target - L.alpha) * f;
  QUAD.alpha += (QUAD.target - QUAD.alpha) * (1 - Math.exp(-dt * 3));
  NEB.alpha += (NEB.target - NEB.alpha) * (1 - Math.exp(-dt * 1.6));
  if (moving && (S.sel || S.focus >= 0 || S.panel === 'rec' || S.path || S.sky || S.duel || S.cmp)) refreshLinks();
  if (typeof stepEffects === 'function') stepEffects(dt);
  if (typeof stepCruise === 'function') stepCruise(dt);
  if (typeof updateHud === 'function') updateHud();
  updateRings();
  render(now);
  placeLabels();
  requestAnimationFrame(loop);
}
async function boot(hot) {
  hot = hot || {};
  const body = document.body.classList;
  if (!gl) { $('#lmsg').textContent = 'Trình duyệt này chưa bật WebGL 2, nên không vẽ được thiên hà 3D. Hãy mở bằng Chrome, Edge hoặc Firefox bản mới.'; return; }
  try { await loadAll(); } catch (e) { $('#lmsg').textContent = 'Không tải được dữ liệu: ' + e.message; return; }
  S.wrM = META.wr.m;
  QLT.pref = store.get('quality', 'auto'); QLT.level = QLT.pref === 'low' ? 0 : 2;
  initGL(); prepareLayouts(); prepareRegions(); loadMatrixTexture();
  loadRatings().then(() => {
    if (S.panel === 'rec') renderRec();
    if (S.panel === 'path' && typeof renderPath === 'function') renderPath();
    if (S.panel === 'cmp' && typeof renderCompare === 'function') renderCompare();
    if (S.sel && S.sel.type === 'movie') { renderMovie(S.sel.i); refreshLinks(); }
    if (S.sel && S.sel.type === 'user') renderUser(S.sel.k);
  }).catch(() => toast('Chưa tải được các lượt chấm, nên vài công cụ tạm thời không chạy.', 6000));
  for (let i = 0; i < N; i++) { const a = rnd(i, 21) * 6.283, r = Math.cbrt(rnd(i, 22)) * 2.5; MOV.pos.set([Math.cos(a) * r, (rnd(i, 23) - 0.5) * 2, Math.sin(a) * r], i * 3); }
  MOV.push('aPos');
  const saved = store.get('ratings', []);
  if (Array.isArray(saved)) for (const [id, r] of saved) if (byId.has(id)) S.ratings.set(byId.get(id), r);
  S.name = String(store.get('name', '') || ''); $('#meName').value = S.name;
  if (['genre', 'rating'].includes(hot.c)) { S.colorMode = hot.c; $$('#cMode button').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.c === hot.c))); }
  const dockReady = [...HAVE].map((n) => ({ toolHistory: 'hist', toolTrain: 'train', toolPath: 'path', toolQuiz: 'quiz', toolSound: 'sound' }[n]))
    .concat(typeof toolCompare === 'function' ? ['cmp'] : [], typeof toolTags === 'function' ? ['tags'] : [], typeof toolCatalog === 'function' ? ['cat'] : [], ['rec', 'ai', 'about', 'photo']);
  buildDock(dockReady);
  buildFilters(); bindPointer(); bindKeys(); bindPanels(); bindTour();
  if (typeof bindExplore === 'function') bindExplore();
  if (typeof bindAI === 'function') bindAI();
  renderAbout();
  if (typeof bindLive === 'function') bindLive();
  TTS = createBrowserTTS();
  if (TTS) { $('#tSpeak').hidden = false; $('#tVoiceRow').hidden = false; }
  $('#hN').textContent = fmt(META.counts.movies); $('#hR').textContent = fmt(META.counts.ratings);
  $('#brandSub').textContent = `${fmt(META.counts.movies)} phim · ${fmt(META.counts.ratings)} lượt chấm`;
  // a saved place, or a link to a view or a film, opens straight there; otherwise the opening screen stays
  const link = location.hash.length > 1, skip = link || hot.t || hot.h === false;
  Object.assign(CAM, { dist: 260, yaw: -0.8, pitch: 0.85 });
  S.view = '';
  applyView(TABS.includes(hot.v) ? hot.v : 'galaxy', { cam: false });
  MORPH.dur = REDUCED ? 1 : 2800;
  if (skip) body.remove('hero');
  flyTo(skip ? viewCam(S.view) : CAM_PRESET.hero, 3.2);
  body.add('ready');
  if (hot.t) { tourStart(0); const k = CHAPTERS.findIndex((c) => c.id === hot.t); if (k > 0) tourGo(k); }
  else if (hot.m && byId.has(hot.m)) selectMovie(byId.get(hot.m));
  else if (link) routeHash();
  addEventListener('hashchange', () => { if (!TOUR.on) routeHash(); });
  requestAnimationFrame((t) => { LAST = t; loop(t); });
  try { window.claude?.hot?.snapshot?.(hotState); } catch { /* not offered */ }
  // capabilities light up later, if this view offers them
  const use = window.claude && window.claude.use ? (n) => Promise.resolve(window.claude.use(n)) : () => Promise.resolve(null);
  use('tts').then((t) => { if (t) { TTS = t; $('#tSpeak').hidden = false; t.onState?.(({ state, reason }) => { if (state === 'idle' && reason === 'viewer_stopped') { TOUR.speak = false; $('#tSpeak').setAttribute('aria-pressed', 'false'); } }); } }).catch(() => {});
  use('sample').then((s) => { if (s) { SAMPLE = s; if (typeof syncAiSettings === 'function') syncAiSettings(); } }).catch(() => {});
  use('downloads').then((d) => { SAVE = d; }).catch(() => {});
  initDesktop();
}
const hotApi = window.claude?.hot;
if (hotApi && hotApi.ready) hotApi.ready(boot); else boot(hotApi?.data ?? {});
