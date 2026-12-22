// ============================================================ smart data assistant (Offline local engine + optional Gemini API + Claude)
let SAMPLE = null;
const CHAT = [];
const brief = (i) => ({
  id: MV.id[i], title: MV.name[i], year: MV.year[i] || null,
  genres: genresOf(i).map((g) => META.genres[g]).join('|'),
  ratings: MV.n[i], mean: MV.n[i] ? +MV.mean[i].toFixed(2) : null,
  wr: MV.n[i] ? +MV.wr[i].toFixed(2) : null,
  std: Number.isNaN(MV.std[i]) ? null : +MV.std[i].toFixed(2),
});
const genreIndex = (s) => {
  if (!s) return -1;
  const f = fold(s);
  return META.genres.findIndex((g, k) => fold(g) === f || fold(META.genres_vi[k]) === f);
};

// change the 3D scene while keeping the assistant drawer open
function showBeside(fn) {
  const chat = S.panel === 'ai';
  if (!SPATIAL.has(S.view)) applyView('galaxy', { cam: false });
  S.sel = null; S.sky = null; S.path = null; S.duel = null; S.cmp = null; S.focus = -1;
  if (chat && S.panel !== 'ai') openPanel('ai');
  fn();
}

const AI_TOOLS = [
  { name: 'search_movies', description: 'Tìm phim theo tên (tên gốc tiếng Anh, gõ thiếu cũng được). Trả về tối đa 8 phim với năm, thể loại, số lượt chấm, điểm trung bình, điểm WR.',
    inputSchema: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] },
    execute: ({ query }) => searchMovies(String(query), 8).map(brief) },
  { name: 'movie_details', description: 'Thông tin một phim (theo tên hoặc movieId), tag người xem gắn và 10 phim được chấm giống nhất.',
    inputSchema: { type: 'object', properties: { title: { type: 'string' } }, required: ['title'] },
    execute: ({ title }) => {
      const i = movieByName(title);
      if (i < 0) throw new Error('Không tìm thấy phim: ' + title);
      const nb = NB.get(i), sim = nb && nb.cen ? { list: nb.cen, kind: 'pop' } : nb && nb.rec && nb.rec.length ? { list: nb.rec.slice(0, 10), kind: 'rec' } : { list: contentSimilar(i), kind: 'content' };
      return { ...brief(i), wr_rank: wrRank(i) || null, high_pct: Number.isNaN(MV.highPct[i]) ? null : +MV.highPct[i].toFixed(1), tags: MV.tags[i],
        similar_method: sim.kind === 'pop' ? 'cosine trừ trung bình (phim ≥ 50 lượt)' : sim.kind === 'rec' ? 'cosine trừ trung bình (phim ≥ 10 lượt)' : 'cùng thể loại (phim quá ít lượt)',
        similar: sim.list.map(([j, s]) => ({ title: MV.name[j], year: MV.year[j] || null, similarity: +s.toFixed(3) })) };
    } },
  { name: 'compare_movies', description: 'So sánh trực tiếp hai bộ phim (điểm TB, WR, độ lệch chuẩn σ, khán giả đã xem cả hai, khoảng cách trên đồ thị tương tự) và nối hai phim trên thiên hà 3D.',
    inputSchema: { type: 'object', properties: { a: { type: 'string' }, b: { type: 'string' } }, required: ['a', 'b'] },
    execute: async ({ a: fa, b: fb }) => {
      const a = movieByName(fa), b = movieByName(fb);
      if (a < 0 || b < 0) throw new Error('Không tìm thấy phim: ' + (a < 0 ? fa : fb));
      await RAT.ready;
      const sh = typeof sharedAudienceStats === 'function' ? sharedAudienceStats(a, b) : null;
      const path = inGraph(a) && inGraph(b) ? shortestPath(a, b) : null;
      showBeside(() => { S.cmp = { a, b }; refreshFocus(); const P = [tgtPos(a), tgtPos(b)], c = middle(P); flyTo({ t: c, dist: fitDist(P, c, 36) }, 1.5); });
      return { movie_a: brief(a), movie_b: brief(b), shared_viewers: sh, graph_hops: path ? path.nodes.length - 1 : null };
    } },
  { name: 'top_movies', description: 'Xếp hạng phim theo điểm WR (mặc định), điểm trung bình (mean), số lượt (n), gây tranh cãi (polarizing) hoặc viên ngọc ẩn mình (gems).',
    inputSchema: { type: 'object', properties: { genre: { type: 'string' }, year_from: { type: 'integer' }, year_to: { type: 'integer' }, min_ratings: { type: 'integer' }, sort_by: { type: 'string', enum: ['wr', 'mean', 'n', 'polarizing', 'gems'] }, limit: { type: 'integer' } } },
    execute: ({ genre, year_from: y0, year_to: y1, min_ratings: mn, sort_by: by = 'wr', limit = 10 }) => {
      const lim = clamp(limit, 1, 25);
      if (by === 'polarizing') return mostPolarizing(genre || 'all', lim).map(brief);
      if (by === 'gems') return hiddenGems(genre || 'all', lim).map(brief);
      const g = genreIndex(genre), m = mn ?? (by === 'n' ? 1 : META.wr.m), key = by === 'n' ? (i) => MV.n[i] : by === 'mean' ? (i) => MV.mean[i] : (i) => wrAt(i, META.wr.m);
      return CAND.filter((i) => MV.n[i] >= m && (g < 0 || (MV.mask[i] >> g) & 1) && (!y0 || MV.year[i] >= y0) && (!y1 || (MV.year[i] && MV.year[i] <= y1)))
        .sort((a, b) => key(b) - key(a)).slice(0, lim).map(brief);
    } },
  { name: 'tag_movies', description: 'Tra cứu các phim mang một tag do khán giả MovieLens gắn, hoặc liệt kê các tag phổ biến nhất.',
    inputSchema: { type: 'object', properties: { tag: { type: 'string' }, limit: { type: 'integer' } } },
    execute: ({ tag, limit = 10 }) => {
      if (typeof buildTagIndex === 'function' && !TAG_LIST.length) buildTagIndex();
      if (!tag) return TAG_LIST.slice().sort((a, b) => b.count - a.count).slice(0, clamp(limit, 1, 20)).map((t) => ({ tag: t.tag, movies: t.count, mean: Number.isNaN(t.mean) ? null : +t.mean.toFixed(2) }));
      const hits = typeof searchTags === 'function' ? searchTags(tag, 3) : [];
      if (!hits.length) throw new Error('Không tìm thấy tag: ' + tag);
      const top = hits[0];
      const mvs = top.movies.slice().sort((a, b) => (MV.n[b] ? wrAt(b, 10) : -1) - (MV.n[a] ? wrAt(a, 10) : -1)).slice(0, clamp(limit, 1, 20));
      return { tag: top.tag, total_movies: top.count, mean: Number.isNaN(top.mean) ? null : +top.mean.toFixed(2), movies: mvs.map(brief) };
    } },
  { name: 'genre_table', description: 'Bảng thống kê 19 thể loại: số lượt chấm, số phim được chấm, điểm trung bình, độ lệch chuẩn.',
    inputSchema: { type: 'object', properties: {} },
    execute: () => META.genre_stats.map((g) => ({ genre: META.genres[g.g], genre_vi: META.genres_vi[g.g], ratings: g.n_ratings, movies: g.n_movies, mean: g.mean, std: g.std })) },
  { name: 'recommend', description: 'Gợi ý phim cho một người thích (và có thể không thích) vài phim, bằng k-NN theo phim có hiệu chỉnh độ lệch người dùng.',
    inputSchema: { type: 'object', properties: { liked: { type: 'array', items: { type: 'string' } }, disliked: { type: 'array', items: { type: 'string' } } }, required: ['liked'] },
    execute: ({ liked = [], disliked = [] }) => {
      const rated = new Map(), found = [];
      for (const t of liked) { const i = movieByName(t); if (i >= 0) { rated.set(i, 5); found.push(MV.name[i]); } }
      for (const t of disliked) { const i = movieByName(t); if (i >= 0) { rated.set(i, 1.5); found.push(MV.name[i]); } }
      if (!rated.size) throw new Error('Không tìm thấy phim nào trong danh sách');
      return { matched: found, recommendations: recommend(rated, 10).map((r) => ({ title: MV.name[r.j], year: MV.year[r.j] || null, predicted: +r.pred.toFixed(2), because: r.why >= 0 ? MV.name[r.why] : 'cùng thể loại' })) };
    } },
  { name: 'dataset_facts', description: 'Số liệu tổng quan, tham số điểm WR, độ thưa, mô hình SVD/t-SNE, kết quả đánh giá các mô hình dự đoán điểm, các nhóm khán giả và nhóm theo mức hoạt động.',
    inputSchema: { type: 'object', properties: {} },
    execute: () => ({ counts: META.counts, stats: META.stats, distribution_0_5_to_5: META.distribution, wr: META.wr, svd: META.svd, evaluation: META.evaluation, similarity_graph: META.graph,
      personas: META.personas.map((p) => ({ name: p.label, users: p.size, watches_more_of: p.top.map((g) => META.genres[g]) })), activity_groups: META.activity }) },
  { name: 'connect_movies', description: 'Tìm và vẽ đường đi ngắn nhất giữa hai phim trên đồ thị phim tương tự (Dijkstra). Chỉ dùng được cho phim có từ 10 lượt chấm.',
    inputSchema: { type: 'object', properties: { from: { type: 'string' }, to: { type: 'string' } }, required: ['from', 'to'] },
    execute: ({ from, to }) => {
      const a = movieByName(from), b = movieByName(to);
      if (a < 0 || b < 0) throw new Error('Không tìm thấy phim: ' + (a < 0 ? from : to));
      const p = shortestPath(a, b);
      if (!p) throw new Error('Một trong hai phim có dưới 10 lượt chấm nên không nằm trong đồ thị');
      showBeside(() => { PA.a = a; PA.b = b; S.path = p; refreshFocus(); framePath(); setTimeout(ridePath, 1800); });
      return { path: p.nodes.map((i, k) => ({ title: MV.name[i], year: MV.year[i] || null, similarity_to_previous: k ? +plainSim(p.nodes[k - 1], i, p.sims[k - 1]).toFixed(3) : null })), graph: META.graph };
    } },
  { name: 'show_viewer', description: 'Vẽ chòm sao các phim mà một người xem trong dữ liệu đã chấm (userId từ 1 đến 610).',
    inputSchema: { type: 'object', properties: { user_id: { type: 'integer' } }, required: ['user_id'] },
    execute: async ({ user_id: id }) => {
      const k = USERS.findIndex((u) => +u[0] === +id);
      if (k < 0) throw new Error('Không có người xem số ' + id + ' (userId từ 1 đến 610)');
      await RAT.ready;
      const sky = skyOf(k), u = USERS[k];
      showBeside(() => { S.sky = sky; S.sel = { type: 'user', k }; refreshFocus(); frameSky(); });
      return { user_id: u[0], ratings: u[1], mean: u[2], group: META.personas[u[3]].label, favourites: sky.top.slice(0, 10).map((i) => ({ title: MV.name[i], stars: sky.map.get(i) })) };
    } },
  { name: 'open_tool', description: 'Mở một công cụ của ứng dụng: history, train (scenario: good|over|slow), quiz, taste, compare, tags, catalog.',
    inputSchema: { type: 'object', properties: { tool: { type: 'string', enum: ['history', 'train', 'quiz', 'taste', 'compare', 'tags', 'catalog'] }, scenario: { type: 'string', enum: ['good', 'over', 'slow'] } }, required: ['tool'] },
    execute: ({ tool: t, scenario }) => {
      setTimeout(() => {
        if (t === 'train' && S.view === 'train') { TR.stop = 45; trainPreset(scenario || 'good'); }
        else if (t === 'train') { TR.pre = scenario || 'good'; toolTrain(); }
        else tool({ history: 'hist', quiz: 'quiz', taste: 'rec', compare: 'cmp', tags: 'tags', catalog: 'cat' }[t]);
      }, 4500);
      return { opening_in_seconds: 4.5 };
    } },
  { name: 'show_movie', description: 'Cho người xem thấy một phim trong thiên hà 3D: camera bay tới phim và đánh dấu nó.',
    inputSchema: { type: 'object', properties: { title: { type: 'string' } }, required: ['title'] },
    execute: ({ title }) => { const i = movieByName(title); if (i < 0) throw new Error('Không tìm thấy phim: ' + title); focusMovie(i); return { shown: MV.name[i] }; } },
  { name: 'show_view', description: 'Đổi bố cục 3D: galaxy, genres, timeline, popularity, distribution, matrix, audience.',
    inputSchema: { type: 'object', properties: { view: { type: 'string', enum: TABS } }, required: ['view'] },
    execute: ({ view }) => { applyView(view); return { view }; } },
];

// ============================================================ offline NLP parser & MovieLens knowledge engine
const STOP_TITLE = new Set([
  'the', 'and', 'for', 'with', 'from', 'into', 'over', 'out', 'all', 'one', 'two', 'big', 'new', 'old', 'bad', 'man', 'men', 'day', 'end', 'run', 'war', 'red', 'top', 'her', 'him', 'its', 'you', 'who', 'why', 'how', 'not', 'but',
  'cho', 'hay', 'nao', 'cua', 'voi', 'cung', 'xem', 'phim', 'diem', 'cao', 'thap', 'nhat', 'nhieu', 'moi', 'nam', 'nha', 've', 'la', 'gi', 'tu', 'den', 'toi', 'va', 'so', 'sanh', 'noi', 'goi', 'hoc', 'vet', 'the', 'loai',
  'nguoi', 'thich', 'giong', 'khac', 'bao', 'luot', 'cham', 'tim', 'thu', 'giup', 'ban', 'biet', 'tai', 'sao', 'can', 'trong', 'chi', 'tiet', 'thong', 'tin', 'tag', 'user', 'mo', 'xem', 'chay', 'xep', 'hang', 'tranh', 'cai', 'an', 'minh',
  'hai', 'den', 'kinh', 'di', 'hanh', 'dong', 'tinh', 'cam', 'chien', 'vien', 'tuong', 'toi', 'pham', 'hoat', 'hinh', 'gia', 'bi', 'an', 'nhac', 'kich', 'tay', 'phieu', 'luu', 'tai', 'lieu', 'thieu', 'nhi', 'chinh', 'giat', 'gan', 'khan',
  'may', 'mo', 'hinh', 'ma', 'tran', 'thua', 'do', 'pho', 'bien', 'phan', 'phoi', 'lich', 'su', 'tua', 'lai', 'nhom', 'con', 'khong', 'nhung', 'duoc', 'nhu', 'the', 'nao', 'la', 'gi',
]);
let TITLE_IDX = null;
function buildTitleIndex() {
  TITLE_IDX = [];
  for (let i = 0; i < N; i++) {
    const clean = MV.fold[i].replace(/[^a-z0-9]+/g, ' ').trim();
    if (!clean) continue;
    if (clean.length >= 4 || (clean.length >= 2 && MV.n[i] >= 35 && !STOP_TITLE.has(clean))) {
      if (!STOP_TITLE.has(clean)) TITLE_IDX.push([clean, i]);
    }
    if (clean.startsWith('the ') && MV.n[i] >= 25) {
      const bare = clean.slice(4);
      if (bare.length >= 5 && !STOP_TITLE.has(bare)) TITLE_IDX.push([bare, i]);
    }
  }
  TITLE_IDX.sort((a, b) => b[0].length - a[0].length || MV.n[b[1]] - MV.n[a[1]]);
}
function findMoviesInText(q) {
  if (!TITLE_IDX) buildTitleIndex();
  const padded = ' ' + fold(q).replace(/[^a-z0-9]+/g, ' ').trim() + ' ';
  if (padded.length < 4) return [];
  const picked = [], used = [];
  for (const [key, i] of TITLE_IDX) {
    const needle = ' ' + key + ' ';
    const pos = padded.indexOf(needle);
    if (pos < 0) continue;
    const end = pos + needle.length - 1;
    if (used.some(([s, e]) => pos < e && end > s)) continue;
    if (picked.some((p) => p.i === i)) continue;
    used.push([pos, end]);
    picked.push({ i, pos, key });
    if (picked.length >= 6) break;
  }
  picked.sort((a, b) => a.pos - b.pos);
  return picked.map((p) => p.i);
}
function extractMoviesLoose(q, found) {
  const out = found.slice();
  const cleaned = q.replace(/\b(so sánh|đối chiếu|nối|tìm đường|từ|phim nào|giống|tương tự|gợi ý|cho người thích|giúp tôi|nhất|với nhau)\b/gi, ' ');
  for (const part of cleaned.split(/\s+(?:và|với|vs\.?|tới|đến|sang|cùng)\s+|[,;&→]|->/i)) {
    const t = part.replace(/[?.,!"]/g, '').trim();
    if (t.length < 3 || STOP_TITLE.has(fold(t))) continue;
    const i = movieByName(t);
    if (i >= 0 && !out.includes(i)) out.push(i);
  }
  return out;
}
const GENRE_SYN = [
  ['khoa hoc vien tuong', 'Sci-Fi'], ['vien tuong', 'Sci-Fi'], ['sci fi', 'Sci-Fi'], ['scifi', 'Sci-Fi'],
  ['hoat hinh', 'Animation'], ['phim den', 'Film-Noir'], ['film noir', 'Film-Noir'], ['noir', 'Film-Noir'],
  ['kinh di', 'Horror'], ['hanh dong', 'Action'], ['phieu luu', 'Adventure'], ['chinh kich', 'Drama'],
  ['tinh cam', 'Romance'], ['lang man', 'Romance'], ['toi pham', 'Crime'], ['chien tranh', 'War'],
  ['tai lieu', 'Documentary'], ['thieu nhi', 'Children'], ['tre em', 'Children'], ['nhac kich', 'Musical'],
  ['giat gan', 'Thriller'], ['hoi hop', 'Thriller'], ['bi an', 'Mystery'], ['gia tuong', 'Fantasy'],
  ['vien tay', 'Western'], ['phim hai', 'Comedy'], ['hai huoc', 'Comedy'], ['hai', 'Comedy'],
];
function extractGenre(q) {
  const f = ' ' + fold(q).replace(/[^a-z0-9]+/g, ' ').trim() + ' ';
  for (const [kw, en] of GENRE_SYN) if (f.includes(' ' + kw + ' ')) return META.genres.indexOf(en);
  for (let k = 0; k < META.genres.length; k++) {
    const en = fold(META.genres[k]).replace(/[^a-z0-9]+/g, ' ').trim();
    const vi = fold(META.genres_vi[k]).replace(/[^a-z0-9]+/g, ' ').trim();
    if ((en.length >= 3 && f.includes(' ' + en + ' ')) || (vi.length >= 3 && f.includes(' ' + vi + ' '))) return k;
  }
  return -1;
}
function extractYears(q) {
  const f = fold(q);
  const dec = /(?:thap nien|decade|nhung nam)\s*(19\d0|20\d0|\d0s?)/.exec(f) || /\b(19\d0|20\d0)s\b/.exec(f);
  if (dec) {
    let y = parseInt(dec[1], 10);
    if (y < 100) y = y >= 20 ? 1900 + y : 2000 + y;
    return [y, y + 9];
  }
  const rng = /\b(19\d\d|20\d\d)\s*(?:-|–|den|toi|to)\s*(19\d\d|20\d\d)\b/.exec(f);
  if (rng) return [Math.min(+rng[1], +rng[2]), Math.max(+rng[1], +rng[2])];
  const since = /(?:tu|sau|since|from)\s+(19\d\d|20\d\d)\b/.exec(f);
  if (since) return [+since[1], YEAR1];
  const yr = /\b(19\d\d|20\d\d)\b/.exec(f);
  if (yr && +yr[1] >= YEAR0 && +yr[1] <= YEAR1) return [+yr[1], +yr[1]];
  return null;
}
function mvChip(i) {
  return { label: MV.name[i], act: () => focusMovie(i) };
}
function openMvChip(i, label) {
  return { label: label || ('Chi tiết ' + MV.name[i]), act: () => selectMovie(i) };
}

async function localAnswer(q) {
  const raw = q.trim(), f = fold(raw);
  const movies = findMoviesInText(raw);
  const gIdx = extractGenre(raw);
  const yrs = extractYears(raw);
  const c = META.counts, st = META.stats;

  // 1. Overfitting / live training
  if (/(hoc vet|overfit|huan luyen|tap kiem tra|phat trong so|lambda|sgd|hoc cham)/.test(f)) {
    const ev = META.evaluation.models, base = ev[0], mf = ev.find((m) => m.key === 'mf');
    return {
      text: `**Học vẹt (overfitting)** xảy ra khi mô hình có quá nhiều tham số (nhiều nhân tố ẩn k) mà không có phạt trọng số λ: nó "học thuộc" từng lượt chấm trên tập học (RMSE học giảm sâu), nhưng đoán kém trên 20% lượt chấm chưa từng thấy (RMSE test tăng ngược lên, tệ ngang đoán bằng trung bình chung **${fmt(base.rmse, 2)}**).\n• Khi bật phạt trọng số λ = 0,10, mô hình phân rã ma trận học được gu xem phim thực sự (ALS đạt **${fmt(mf.rmse, 3)}** trên tập test).\n• Bấm nút bên dưới để xem mô hình chạy trực tiếp ngay trong trình duyệt!`,
      chips: [
        { label: '▶ Xem Học vẹt trực tiếp', act: () => { TR.pre = 'over'; toolTrain(); } },
        { label: '▶ Xem mô hình Cân bằng', act: () => { TR.pre = 'good'; toolTrain(); } },
      ],
    };
  }

  // 2. Compare two movies
  if (/(so sanh|doi chieu|\bvs\.?\b|hay hon|khac gi)/.test(f)) {
    const pair = movies.length >= 2 ? movies : extractMoviesLoose(raw, movies);
    if (pair.length >= 2) {
      const [a, b] = pair;
      await RAT.ready;
      const sh = typeof sharedAudienceStats === 'function' ? sharedAudienceStats(a, b) : null;
      const path = inGraph(a) && inGraph(b) ? shortestPath(a, b) : null;
      showBeside(() => { S.cmp = { a, b }; refreshFocus(); const P = [tgtPos(a), tgtPos(b)], mid = middle(P); flyTo({ t: mid, dist: fitDist(P, mid, 36) }, 1.5); });
      const lines = [
        `So sánh **${MV.name[a]}** (${yearTxt(a)}) và **${MV.name[b]}** (${yearTxt(b)}):`,
        `• **${MV.name[a]}**: ${fmt(MV.n[a])} lượt · TB **${fmt(MV.mean[a], 2)}★** · WR **${fmt(MV.wr[a], 2)}** · σ = ${fmt(MV.std[a], 2)} (${fmt(MV.highPct[a], 0)}% ≥ 4★).`,
        `• **${MV.name[b]}**: ${fmt(MV.n[b])} lượt · TB **${fmt(MV.mean[b], 2)}★** · WR **${fmt(MV.wr[b], 2)}** · σ = ${fmt(MV.std[b], 2)} (${fmt(MV.highPct[b], 0)}% ≥ 4★).`,
      ];
      if (sh && sh.both > 0) {
        lines.push(`• **${fmt(sh.both)} khán giả** đã xem cả hai: họ chấm ${MV.name[a]} **${fmt(sh.meanA, 2)}★** so với ${MV.name[b]} **${fmt(sh.meanB, 2)}★** (${fmt(sh.winA)} chấm A cao hơn, ${fmt(sh.tie)} bằng nhau, ${fmt(sh.winB)} chấm B cao hơn${!Number.isNaN(sh.corr) ? `, tương quan r = ${fmt(sh.corr, 2)}` : ''}).`);
      }
      if (path) lines.push(`• Khoảng cách trên đồ thị tương tự: **${path.nodes.length - 1} bước**.`);
      return {
        text: lines.join('\n'),
        chips: [
          { label: 'Mở bảng So sánh đầy đủ', act: () => toolCompare(a, b) },
          ...(path ? [{ label: 'Nối hai phim', act: () => { PA.a = a; PA.b = b; toolPath(); } }] : []),
          openMvChip(a, MV.name[a]), openMvChip(b, MV.name[b]),
        ],
      };
    }
  }

  // 3. Connect / shortest path between two movies
  if (/(noi |duong di|lien quan|khoang cach|cach nhau|dijkstra|connect|path|tu .+ (toi|den|sang) )/.test(f)) {
    const pair = movies.length >= 2 ? movies : extractMoviesLoose(raw, movies);
    if (pair.length >= 2) {
      const [a, b] = pair;
      const p = shortestPath(a, b);
      if (!p) {
        return {
          text: `Không thể nối **${MV.name[a]}** và **${MV.name[b]}** vì ít nhất một phim có dưới 10 lượt chấm nên không nằm trong đồ thị ${fmt(META.graph.movies)} phim.`,
          chips: [openMvChip(a), openMvChip(b)],
        };
      }
      showBeside(() => { PA.a = a; PA.b = b; S.path = p; refreshFocus(); framePath(); });
      const hops = p.nodes.map((i, k) => k ? `→ **${MV.name[i]}** (tương đồng ${fmt(plainSim(p.nodes[k - 1], i, p.sims[k - 1]), 2)})` : `**${MV.name[i]}**`).join('\n');
      return {
        text: `Đường ngắn nhất (Dijkstra) từ **${MV.name[a]}** tới **${MV.name[b]}** gồm **${p.nodes.length - 1} bước** (trung bình toàn đồ thị là ${fmt(META.graph.mean_hops, 1)} bước):\n${hops}`,
        chips: [
          { label: '▶ Bay dọc đường', act: () => { PA.a = a; PA.b = b; S.path = p; ridePath(); } },
          { label: 'Mở bảng Nối phim', act: () => { PA.a = a; PA.b = b; toolPath(); } },
          { label: 'So sánh 2 phim', act: () => toolCompare(a, b) },
        ],
      };
    }
  }

  // 4. Personal recommendation from liked movies
  if (/(goi y|de xuat|nen xem|recommend|hop gu)/.test(f)) {
    const picked = movies.length ? movies : extractMoviesLoose(raw, movies);
    if (picked.length >= 1) {
      const rated = new Map();
      for (const i of picked) rated.set(i, 5);
      const recs = recommend(rated, 6, yrs ? yrs[0] : 0);
      if (recs.length) showBeside(() => { S.focus = recs[0].j; refreshLinks(); flyTo({ t: tgtPos(recs[0].j), dist: 42 }, 1.4); });
      const list = recs.slice(0, 5).map((r, k) => `${k + 1}. **${MV.name[r.j]}** (${yearTxt(r.j)}) — dự đoán **${fmt(r.pred, 1)}★**${r.why >= 0 ? ` (vì giống ${MV.name[r.why]})` : ' (cùng thể loại)'}`).join('\n');
      return {
        text: `Gợi ý k-NN (hiệu chỉnh độ lệch người dùng + phim) cho người thích **${picked.map((i) => MV.name[i]).join(', ')}**:\n${list}`,
        chips: [
          ...recs.slice(0, 3).map((r) => mvChip(r.j)),
          { label: 'Mở trong Gu của bạn', act: () => { S.demo = null; for (const i of picked) S.ratings.set(i, 5); store.set('ratings', [...S.ratings].map(([j, r]) => [MV.id[j], r])); togglePanel('rec', () => renderRec()); } },
        ],
      };
    }
  }

  // 5. Similar movies
  if (/(giong|tuong tu|na na|similar|hang xom|lang gieng)/.test(f)) {
    const picked = movies.length ? movies : extractMoviesLoose(raw, movies);
    if (picked.length >= 1) {
      const i = picked[0], sim = simList(i);
      showBeside(() => { S.sel = { type: 'movie', i }; refreshFocus(); flyTo(frameMovie(i), 1.4); });
      const top = sim.list.slice(0, 6);
      const list = top.map(([j, s], k) => `${k + 1}. **${MV.name[j]}** (${yearTxt(j)}) — độ tương đồng **${fmt(s, sim.kind === 'content' ? 2 : 3)}** (${fmt(MV.mean[j], 2)}★)`).join('\n');
      return {
        text: `Các phim được khán giả chấm giống **${MV.name[i]}** (${yearTxt(i)}) nhất (${sim.kind === 'content' ? 'theo thể loại do phim ít lượt' : 'cosine trừ trung bình từng người'}):\n${list}`,
        chips: [openMvChip(i), ...top.slice(0, 3).map(([j]) => mvChip(j)), ...(top.length ? [{ label: 'So sánh với #1', act: () => toolCompare(i, top[0][0]) }] : [])],
      };
    }
  }

  // 6. Polarizing / consensus / hidden gems
  if (/(tranh cai|phan hoa|chia re|polariz|dong thuan|it tranh cai|an minh|vien ngoc|it nguoi biet|hidden gem)/.test(f)) {
    const isGems = /(an minh|vien ngoc|it nguoi biet|hidden gem)/.test(f);
    const isCons = /(dong thuan|it tranh cai|on dinh)/.test(f);
    const gKey = gIdx >= 0 ? META.genres[gIdx] : 'all';
    const gTxt = gIdx >= 0 ? ` thể loại **${gName(gIdx)}**` : '';
    let list;
    if (isGems) list = hiddenGems(gKey, 6);
    else if (isCons) list = CAND.filter((i) => MV.n[i] >= 30 && !Number.isNaN(MV.std[i]) && (gIdx < 0 || (MV.mask[i] >> gIdx) & 1)).sort((a, b) => MV.std[a] - MV.std[b] || MV.mean[b] - MV.mean[a]).slice(0, 6);
    else list = mostPolarizing(gKey, 6);
    showBeside(() => { if (list.length) { S.focus = list[0]; refreshLinks(); flyTo({ t: tgtPos(list[0]), dist: 44 }, 1.4); } });
    const head = isGems ? `**Phim ẩn mình**${gTxt} (10–45 lượt chấm nhưng điểm ≥ 3,9★):`
      : isCons ? `**Phim đồng thuận cao nhất**${gTxt} (≥ 30 lượt, độ lệch chuẩn σ nhỏ nhất):`
        : `**Phim gây tranh cãi nhất**${gTxt} (≥ 30 lượt, độ lệch chuẩn σ lớn nhất):`;
    const rows = list.slice(0, 5).map((i, k) => `${k + 1}. **${MV.name[i]}** (${yearTxt(i)}) — **${fmt(MV.mean[i], 2)}★**, σ = **${fmt(MV.std[i], 2)}** (${fmt(MV.n[i])} lượt)`).join('\n');
    return {
      text: `${head}\n${rows}`,
      chips: [
        ...list.slice(0, 3).map(openMvChip),
        { label: 'Xem tab Độ phổ biến', act: () => { S.popTab = isGems ? 'gems' : 'polar'; applyView('popularity'); } },
      ],
    };
  }

  // 6b. Rare / unrated movies / full catalog / cosmic cruise
  if (/(phim hiem|it luot nhat|chua cham|chua co luot|danh muc|toan bo phim|du hanh|phim la|ngau nhien)/.test(f) && !movies.length) {
    if (/(du hanh|phim la|ngau nhien)/.test(f)) {
      if (typeof discoverRandom === 'function') discoverRandom(false);
      return {
        text: `Đang đưa bạn bay ngẫu nhiên tới một bộ phim ít gặp trong **9.742 phim**! Bạn cũng có thể bấm **✈ Du hành** (phím **V**) ở thanh trên để máy tự bay khám phá liên tục.`,
        chips: [
          { label: '🎲 Bay tới phim lạ khác', act: () => typeof discoverRandom === 'function' && discoverRandom(false) },
          { label: '✈ Bật Du hành tự do', act: () => typeof toggleCruise === 'function' && toggleCruise() },
          { label: 'Mở Danh mục 9.742 phim', act: () => typeof openCatalog === 'function' && openCatalog({ preset: 'rare', useFilter: false }) },
        ],
      };
    }
    const zero = [];
    for (let i = 0; i < N; i++) if (!MV.n[i]) zero.push(i);
    const rare = CAND.filter((i) => MV.n[i] >= 1 && MV.n[i] <= 10 && (gIdx < 0 || (MV.mask[i] >> gIdx) & 1)).sort((a, b) => MV.mean[b] - MV.mean[a] || MV.n[b] - MV.n[a]);
    const isZero = /(chua cham|chua co luot)/.test(f);
    const sample = (isZero ? zero : rare).slice(0, 5);
    return {
      text: isZero
        ? `Trong **${fmt(N)} phim** của danh mục MovieLens, có **${fmt(zero.length)} phim** chưa có lượt chấm nào trong tập 610 người xem (ví dụ: ${sample.map((i) => `**${MV.name[i]}**`).join(', ')}).`
        : `Có tới **${fmt(rare.length)} phim hiếm** (1–10 lượt chấm${gIdx >= 0 ? `, thể loại **${gName(gIdx)}**` : ''}) chiếm phần lớn đuôi dài của dữ liệu. Mở **Danh mục 9.742 phim** (phím **B**) hoặc phóng to vào bất kỳ cụm sao nào để xem tên từng phim và lịch sử khán giả thật đã chấm!`,
      chips: [
        { label: isZero ? 'Mở 18 phim chưa chấm' : 'Mở Danh mục Phim hiếm', act: () => typeof openCatalog === 'function' && openCatalog({ preset: isZero ? 'zero' : 'rare', useFilter: false }) },
        ...sample.slice(0, 3).map(openMvChip),
      ],
    };
  }

  // 7. Weighted Rating explanation
  if (/(trong so|\bwr\b|cong thuc imdb|phim it luot|xep hang cong bang)/.test(f)) {
    const top1 = wrTop('all', 1, META.wr.m)[0];
    const topCom = wrTop('Comedy', 1, META.wr.m)[0];
    const raw5 = CAND.filter((i) => MV.mean[i] === 5).length;
    if (S.view !== 'popularity') { const keep = S.panel === 'ai'; S.wrOn = true; applyView('popularity'); if (keep) openPanel('ai'); }
    else { S.wrOn = true; relayout(1.4); }
    return {
      text: `**Vì sao cần điểm có trọng số (WR)?**\n• Trong dữ liệu có tới **${fmt(raw5)} phim** đạt 5,00★ tuyệt đối nhưng đa số chỉ có 1–2 lượt chấm; tương quan log(số lượt) và điểm chỉ r = ${fmt(st.corr_log_n_mean, 2)}.\n• Công thức **WR = v/(v+m)·R + m/(v+m)·C** với C = **${fmt(META.wr.C, 2)}** (điểm TB chung) và m = **${fmt(META.wr.m)}** (phân vị 90 số lượt) kéo phim ít lượt về gần C, giữ vững phim nhiều lượt.\n• Sau hiệu chỉnh, dẫn đầu toàn bảng là **${MV.name[top1]}** (${fmt(wrAt(top1, META.wr.m), 2)}); dẫn đầu phim Hài là **${MV.name[topCom]}** (${fmt(wrAt(topCom, META.wr.m), 2)}).`,
      chips: [openMvChip(top1), openMvChip(topCom), { label: 'Thử kéo ngưỡng m', act: () => { S.wrOn = true; applyView('popularity'); } }],
    };
  }

  // 8. Specific viewer #userId or audience personas
  const uMatch = /(?:nguoi xem|user|khan gia|#)\s*#?(\d{1,3})\b/.exec(f);
  if (uMatch) {
    const id = +uMatch[1], k = USERS.findIndex((u) => u[0] === id);
    if (k < 0) return { text: `Không có người xem #${id} trong dữ liệu (userId từ 1 đến 610).`, chips: [{ label: 'Mở bản đồ Khán giả', act: () => applyView('audience') }] };
    await RAT.ready;
    const sky = skyOf(k), u = USERS[k], p = META.personas[u[3]];
    showBeside(() => { S.sky = sky; S.sel = { type: 'user', k }; refreshFocus(); frameSky(); });
    const favs = sky.top.slice(0, 5).map((i) => `**${MV.name[i]}** (${fmt(sky.map.get(i), sky.map.get(i) % 1 ? 1 : 0)}★)`).join(', ');
    return {
      text: `**Người xem #${u[0]}** thuộc nhóm **${p.label}** (${fmt(p.size)} người):\n• Đã chấm **${fmt(u[1])} phim**, điểm trung bình **${fmt(u[2], 2)}★**.\n• Xem nhiều hơn mức chung: ${u[7].map(gName).join(', ')}.\n• Phim thích nhất: ${favs}.`,
      chips: [{ label: `Mở thẻ #${u[0]}`, act: () => showSky(k) }, ...sky.top.slice(0, 3).map(mvChip)],
    };
  }
  if (/(nhom khan gia|khan gia|persona|k-means|kmeans|cham chat|hoat dong)/.test(f)) {
    const keep = S.panel === 'ai';
    applyView('audience');
    if (keep) openPanel('ai');
    const ps = META.personas.slice().sort((a, b) => b.size - a.size);
    const act = META.activity;
    return {
      text: `Thuật toán **k-means** chia **${fmt(c.users)} khán giả** thành ${ps.length} nhóm theo tỷ lệ thể loại đã xem:\n${ps.map((p) => `• **${p.label}**: ${fmt(p.size)} người`).join('\n')}\n• Theo mức hoạt động: nhóm chấm ít nhất (${fmt(act[0].min_n)}–${fmt(act[0].max_n)} lượt) có trung vị điểm **${fmt(act[0].median_mean, 2)}★**, còn nhóm chấm nhiều nhất (${fmt(act[2].min_n)}–${fmt(act[2].max_n)} lượt) chấm chặt tay hơn (**${fmt(act[2].median_mean, 2)}★**).`,
      chips: [{ label: 'Chọn 1 người ngẫu nhiên', act: () => { applyView('audience'); selectUser(Math.floor(Math.random() * USERS.length)); } }],
    };
  }

  // 9. Genre statistics comparison (when not asking for a movie list of a specific genre)
  if (/(the loai|genre)/.test(f) && !/(top|phim hay|nhung phim|danh sach|goi y)/.test(f)) {
    const keep = S.panel === 'ai';
    applyView('genres');
    if (keep) openPanel('ai');
    const gs = META.genre_stats.filter((g) => META.genres[g.g] !== 'IMAX');
    const byM = gs.slice().sort((a, b) => b.mean - a.mean);
    const byN = gs.slice().sort((a, b) => b.n_ratings - a.n_ratings);
    const byS = gs.slice().sort((a, b) => b.std - a.std);
    if (gIdx >= 0) {
      const one = gs.find((g) => g.g === gIdx);
      const top3 = wrTop(META.genres[gIdx], 3, META.wr.m);
      return {
        text: `Thống kê thể loại **${gName(gIdx)}** (${META.genres[gIdx]}):\n• **${fmt(one.n_ratings)}** lượt chấm trên **${fmt(one.n_movies)}** phim · Điểm TB **${fmt(one.mean, 2)}★** · Độ lệch chuẩn σ = **${fmt(one.std, 2)}**.\n• Dẫn đầu WR: ${top3.map((i) => `**${MV.name[i]}** (${fmt(wrAt(i, META.wr.m), 2)})`).join(', ')}.`,
        chips: [{ label: `Lọc ${gName(gIdx)} trên 3D`, act: () => { S.filters.genres.clear(); S.filters.genres.add(gIdx); syncFilters(); } }, ...top3.map(openMvChip)],
      };
    }
    return {
      text: `Thống kê **19 thể loại** trong MovieLens:\n• **Điểm TB cao nhất**: ${byM.slice(0, 3).map((g) => `**${gName(g.g)}** (${fmt(g.mean, 2)}★)`).join(', ')}.\n• **Điểm TB thấp nhất**: ${byM.slice(-2).reverse().map((g) => `**${gName(g.g)}** (${fmt(g.mean, 2)}★)`).join(', ')}.\n• **Nhiều lượt chấm nhất**: ${byN.slice(0, 3).map((g) => `**${gName(g.g)}** (${fmt(g.n_ratings)})`).join(', ')}.\n• **Phân hóa cao nhất**: **${gName(byS[0].g)}** (σ = ${fmt(byS[0].std, 2)}). Phổ biến chưa chắc đã được chấm cao!`,
      chips: [
        { label: 'Lọc Phim đen', act: () => { S.filters.genres.clear(); S.filters.genres.add(META.genres.indexOf('Film-Noir')); syncFilters(); } },
        { label: 'Lọc Phim hài', act: () => { S.filters.genres.clear(); S.filters.genres.add(META.genres.indexOf('Comedy')); syncFilters(); } },
        { label: 'Lọc Kinh dị', act: () => { S.filters.genres.clear(); S.filters.genres.add(META.genres.indexOf('Horror')); syncFilters(); } },
      ],
    };
  }

  // 10. Tag queries
  if (/(^tag\b|\btag\b|tu khoa|#([a-z]))/.test(f)) {
    if (typeof buildTagIndex === 'function' && !TAG_LIST.length) buildTagIndex();
    const cleaned = raw.replace(/.*?(?:tag|từ khóa|#)/i, '').replace(/[?.,!]/g, '').trim();
    const hits = cleaned ? searchTags(cleaned, 4) : [];
    if (hits.length) {
      const t = hits[0];
      const top = t.movies.slice().sort((a, b) => (MV.n[b] ? wrAt(b, 10) : -1) - (MV.n[a] ? wrAt(a, 10) : -1)).slice(0, 5);
      return {
        text: `Tag **#${t.tag}** xuất hiện ở **${fmt(t.count)} phim** (điểm TB **${fmt(t.mean, 2)}★**):\n${top.map((i, k) => `${k + 1}. **${MV.name[i]}** (${yearTxt(i)}) — ${fmt(MV.mean[i], 2)}★ (${fmt(MV.n[i])} lượt)`).join('\n')}`,
        chips: [{ label: `Thắp sáng #${t.tag} trên 3D`, act: () => openTag(t.tag) }, ...top.slice(0, 3).map(openMvChip)],
      };
    }
    const topT = TAG_LIST.slice().sort((a, b) => b.count - a.count).slice(0, 8);
    return {
      text: `Dữ liệu có **${fmt(TAG_LIST.length)} tag** khác nhau do khán giả gắn cho **${fmt(MV.tags.filter((x) => x.length).length)} phim**.\n• Phổ biến nhất: ${topT.map((t) => `**#${t.tag}** (${t.count})`).join(', ')}.`,
      chips: [{ label: 'Mở Khám phá Tag', act: () => toolTags() }, ...topT.slice(0, 3).map((t) => ({ label: '#' + t.tag, act: () => openTag(t.tag) }))],
    };
  }

  // 11. Model evaluation / SVD / Matrix / Distribution / Timeline / History
  if (/(mo hinh|danh gia|rmse|mae|chinh xac|\bsvd\b|t-sne|tsne|\bals\b|k-nn|knn|thuat toan)/.test(f)) {
    const ev = META.evaluation, ms = ev.models, base = ms[0], best = ms.reduce((a, b) => (b.rmse < a.rmse ? b : a));
    return {
      text: `Đánh giá mô hình trên **${fmt(ev.test)} lượt kiểm tra** (20% mỗi người, học trên ${fmt(ev.train)} lượt):\n${ms.map((m) => `• **${m.name}**: RMSE **${fmt(m.rmse, 3)}** · MAE ${fmt(m.mae, 3)}`).join('\n')}\n• **${best.name}** giảm RMSE **${fmt((1 - best.rmse / base.rmse) * 100, 0)}%** so với trung bình chung. Thiên hà 3D dùng SVD ${META.svd.k} nhân tố ẩn → t-SNE 3D cho ${fmt(META.svd.movies)} phim (≥ ${META.thresholds.emb_min} lượt).`,
      chips: [{ label: 'Mở bảng Về mô hình', act: () => tool('about') }, { label: 'Xem Huấn luyện trực tiếp', act: () => toolTrain() }],
    };
  }
  if (/(do thua|ma tran|sparsity|o trong)/.test(f)) {
    const keep = S.panel === 'ai'; applyView('matrix'); if (keep) openPanel('ai');
    return {
      text: `Ma trận đánh giá gồm **${fmt(c.users)} người xem × ${fmt(c.rated_movies)} phim** nhưng **${fmt(st.sparsity_pct, 1)}% ô bị bỏ trống**.\n• Mỗi người chỉ chấm trung bình **${fmt(st.per_user_mean, 0)} phim** (trung vị ${fmt(st.per_user_median, 1)} phim, chưa tới 2% danh mục).\n• Chính độ thưa cao này là lý do hệ gợi ý cần học nhân tố ẩn (SVD/ALS) hoặc lọc cộng tác k-NN.`,
      chips: [{ label: 'Xem Ma trận thưa', act: () => applyView('matrix') }],
    };
  }
  if (/(phan phoi|diem tron|nua sao|rong tay|muc diem|thong ke tong quan|bao nhieu phim|du lieu)/.test(f) && !movies.length && gIdx < 0) {
    const keep = S.panel === 'ai'; applyView('distribution'); if (keep) openPanel('ai');
    return {
      text: `Tổng quan **MovieLens latest-small** (${c.first_year}–${c.last_year}):\n• **${fmt(c.movies)} phim** (${fmt(c.rated_movies)} phim có lượt chấm), **${fmt(c.users)} người xem**, **${fmt(c.ratings)} lượt chấm**, **${fmt(c.tags)} tag**.\n• Điểm TB **${fmt(st.mean, 2)}★**, **${fmt(st.high_pct, 1)}%** lượt chấm từ 4★ trở lên (đỉnh ở 4★ với ${fmt(META.distribution[7])} lượt), điểm tròn chiếm **${fmt(st.whole_pct, 1)}%**.`,
      chips: [{ label: 'Xem Phân phối điểm', act: () => applyView('distribution') }, { label: 'Tua lại Lịch sử', act: () => toolHistory() }],
    };
  }
  if (/(nam phat hanh|phim cu|sai lech chon loc|thap nien)/.test(f) && !/(top|hay nhat|nhieu luot)/.test(f)) {
    const keep = S.panel === 'ai'; applyView('timeline'); if (keep) openPanel('ai');
    const a50 = META.heat.cells[META.genres.indexOf('Action')][META.heat.decades.indexOf(1950)][0];
    const a90 = META.heat.cells[META.genres.indexOf('Action')][META.heat.decades.indexOf(1990)][0];
    return {
      text: `**Phim càng cũ càng được chấm cao hơn**: ví dụ phim Hành động giảm từ **${fmt(a50, 2)}★** (thập niên 1950) xuống **${fmt(a90, 2)}★** (thập niên 1990).\n• Nguyên nhân là **sai lệch chọn lọc (survivorship bias)**: những phim từ nhiều thập kỷ trước vẫn còn được khán giả hiện đại tìm xem thường là phim kinh điển.`,
      chips: [{ label: 'Mở biểu đồ Năm phát hành', act: () => applyView('timeline') }],
    };
  }
  if (/(lich su|tua lai|dan dau|1996|2018)/.test(f) && !movies.length && gIdx < 0) {
    return {
      text: `Lịch sử **22 năm** dữ liệu MovieLens (${c.first_year}–${c.last_year}):\n• **1996**: Batman dẫn đầu sớm.\n• **Cuối 1999**: Pulp Fiction vươn lên vị trí số 1 lượt chấm.\n• **2003**: thang nửa sao (0,5★) chính thức xuất hiện.\n• **2015–2018**: Forrest Gump vượt lên dẫn đầu toàn bộ dữ liệu với **329 lượt chấm**.`,
      chips: [{ label: '▶ Tua lại 22 năm lịch sử', act: () => toolHistory() }],
    };
  }

  // 12. Top movies by genre / decade / year / metric
  if (/(top|hay nhat|diem cao|nhieu luot|noi tieng|xuat sac|dang xem|xep hang)/.test(f) || gIdx >= 0 || yrs) {
    const byN = /(nhieu luot|pho bien|xem nhieu|noi tieng)/.test(f);
    const byMean = /(diem trung binh|diem tho)/.test(f);
    const minN = byN ? 1 : (yrs && yrs[0] === yrs[1] ? 10 : META.wr.m);
    const key = byN ? (i) => MV.n[i] : byMean ? (i) => MV.mean[i] : (i) => wrAt(i, META.wr.m);
    const list = CAND.filter((i) => MV.n[i] >= minN && (gIdx < 0 || (MV.mask[i] >> gIdx) & 1) && (!yrs || (MV.year[i] >= yrs[0] && MV.year[i] <= yrs[1])))
      .sort((a, b) => key(b) - key(a)).slice(0, 6);
    if (list.length) {
      showBeside(() => { S.focus = list[0]; refreshLinks(); flyTo({ t: tgtPos(list[0]), dist: 46 }, 1.4); });
      const desc = `${byN ? 'nhiều lượt chấm nhất' : byMean ? 'điểm TB cao nhất' : 'điểm WR cao nhất'}${gIdx >= 0 ? ' thể loại **' + gName(gIdx) + '**' : ''}${yrs ? (yrs[0] === yrs[1] ? ` năm **${yrs[0]}**` : ` giai đoạn **${yrs[0]}–${yrs[1]}**`) : ''}`;
      return {
        text: `Top phim ${desc}:\n${list.map((i, k) => `${k + 1}. **${MV.name[i]}** (${yearTxt(i)}) — **${fmt(MV.mean[i], 2)}★** · WR ${fmt(wrAt(i, META.wr.m), 2)} (${fmt(MV.n[i])} lượt)`).join('\n')}`,
        chips: list.slice(0, 4).map(openMvChip),
      };
    }
  }

  // 13. Single movie detail lookup
  if (movies.length >= 1) {
    const i = movies[0], rank = wrRank(i), sim = simList(i);
    showBeside(() => { S.sel = { type: 'movie', i }; refreshFocus(); flyTo(frameMovie(i), 1.4); });
    const tgs = MV.tags[i].length ? `\n• Tag khán giả gắn: ${MV.tags[i].slice(0, 6).map((t) => '#' + t).join(', ')}.` : '';
    const sims = sim.list.slice(0, 3).map(([j]) => `**${MV.name[j]}**`).join(', ');
    return {
      text: `**${MV.name[i]}** (${yearTxt(i)}) · ${genresOf(i).map(gName).join(', ') || 'Chưa rõ thể loại'}:\n• **${fmt(MV.n[i])} lượt chấm** · Điểm TB **${fmt(MV.mean[i], 2)}★** · WR **${fmt(MV.wr[i], 2)}**${rank ? ` (hạng **#${fmt(rank)}**)` : ''}${!Number.isNaN(MV.std[i]) ? ` · σ = ${fmt(MV.std[i], 2)} (${fmt(MV.highPct[i], 0)}% ≥ 4★)` : ''}.${tgs}\n• Phim tương tự nhất: ${sims}.`,
      chips: [
        openMvChip(i, 'Mở thẻ chi tiết'),
        ...(sim.list.length ? [{ label: `So sánh với ${MV.name[sim.list[0][0]]}`, act: () => toolCompare(i, sim.list[0][0]) }] : []),
        ...(inGraph(i) ? [{ label: 'Nối phim', act: () => toolPath(i) }] : []),
      ],
    };
  }

  // 14. Fuzzy fallback search across movies & tags
  const fuzzyM = searchMovies(raw, 4);
  if (fuzzyM.length) {
    return {
      text: `Mình tìm thấy vài phim gần với "${raw}":\n${fuzzyM.map((i) => `• **${MV.name[i]}** (${yearTxt(i)}) — ${fmt(MV.mean[i], 2)}★ (${fmt(MV.n[i])} lượt)`).join('\n')}\nBấm một phim bên dưới để bay tới hoặc hỏi chi tiết hơn.`,
      chips: fuzzyM.map(openMvChip),
    };
  }
  return {
    text: `Mình là trợ lý dữ liệu cục bộ của **MovieLens Universe** (${fmt(c.movies)} phim, ${fmt(c.ratings)} lượt chấm). Bạn có thể hỏi:\n• **Tìm & xem phim**: "Inception", "Phim nào giống The Matrix?"\n• **So sánh / Nối phim**: "So sánh Toy Story và Shrek", "Nối Forrest Gump tới Pulp Fiction"\n• **Gợi ý & Khám phá**: "Gợi ý cho người thích Interstellar", "Phim ẩn mình thể loại Kinh dị", "Phim hiếm", "Top phim thập niên 1990"\n• **Người xem & Tag**: "Người xem #414", "Tag atmospheric"\n• **Mô hình & Thống kê**: "Đánh giá RMSE", "Độ thưa ma trận", "Học vẹt là gì?"`,
    chips: [
      { label: 'Mở Danh mục 9.742 phim', act: () => typeof openCatalog === 'function' && openCatalog({ preset: 'rare', useFilter: false }) },
      { label: '🎲 Bay tới phim lạ', act: () => typeof discoverRandom === 'function' && discoverRandom(false) },
      { label: 'So sánh Dark Knight & Inception', act: () => ask('So sánh The Dark Knight và Inception') },
      { label: 'Đánh giá mô hình RMSE', act: () => ask('Đánh giá các mô hình RMSE') },
    ],
  };
}

function aiIntro() {
  const c = META.counts, st = META.stats;
  return `Bạn là trợ lý dữ liệu bên trong ứng dụng web "MovieLens Universe" (bài tập lớn môn Lập trình khoa học dữ liệu, đề tài 11, sinh viên Nguyễn Quang An, GVHD Ngô Mạnh Cường). Dữ liệu: MovieLens latest-small của GroupLens, ${fmt(c.ratings)} lượt chấm (0,5 đến 5 sao) của ${fmt(c.users)} người xem cho ${fmt(c.rated_movies)} phim; điểm trung bình ${fmt(st.mean, 2)}; điểm WR = v/(v+m)·R + m/(v+m)·C với C = ${fmt(META.wr.C, 2)}, m = ${fmt(META.wr.m)}.
Quy tắc: chỉ dùng số liệu đã xác thực từ công cụ/ngữ cảnh, không bịa số hay tên phim. Trả lời bằng tiếng Việt ngắn gọn (tối đa khoảng 130 chữ, có thể gạch đầu dòng), số viết kiểu Việt Nam (3,50; 100.836), tên phim giữ nguyên tiếng Anh. Chỉ dùng gạch đầu dòng và **in đậm**.`;
}

async function callGemini(q, localContext) {
  const key = String(store.get('geminiKey', '') || '').trim();
  if (!key) return null;
  const prompt = `${aiIntro()}\n\nKết quả tra cứu trực tiếp từ dữ liệu MovieLens cho câu hỏi này:\n${localContext}\n\nCâu hỏi của người dùng: ${q}\nHãy trả lời tự nhiên, súc tích dựa trên đúng số liệu trên (không bịa thêm số).`;
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(key)}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { temperature: 0.35, maxOutputTokens: 420 } }),
  });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const data = await res.json();
  const txt = data?.candidates?.[0]?.content?.parts?.map((p) => p.text).join('').trim();
  if (!txt) throw new Error('Empty response');
  return txt;
}

function renderChat() {
  const box = $('#chat');
  box.innerHTML = '';
  for (const m of CHAT) {
    const d = document.createElement('div');
    d.className = 'msg ' + (m.role === 'user' ? 'me' : 'bot');
    // **bold** becomes <b>, built as DOM nodes so text is never parsed as raw HTML
    String(m.content).split(/(\*\*[^*]+\*\*)/).forEach((part) => {
      if (/^\*\*[^*]+\*\*$/.test(part)) { const b = document.createElement('b'); b.textContent = part.slice(2, -2); d.appendChild(b); }
      else d.appendChild(document.createTextNode(part));
    });
    if (m.chips && m.chips.length) {
      const row = document.createElement('div');
      row.className = 'msg-chips';
      for (const ch of m.chips) {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = ch.label;
        b.onclick = ch.act;
        row.appendChild(b);
      }
      d.appendChild(row);
    }
    box.appendChild(d);
  }
  $('#ai').scrollTop = $('#ai').scrollHeight;
}

async function ask(q) {
  if (!q || !q.trim()) return;
  const text = q.trim();
  CHAT.push({ role: 'user', content: text });
  const bot = { role: 'assistant', content: 'Đang tra dữ liệu…', chips: [] };
  CHAT.push(bot); renderChat();
  $('#aiSend').disabled = true;
  try {
    if (SAMPLE) {
      const hist = CHAT.slice(0, -1).slice(-9);
      while (hist.length && hist[0].role !== 'user') hist.shift();
      const msgs = hist.map((m, k) => ({ role: m.role, content: k === 0 ? aiIntro() + '\n\nCâu hỏi: ' + m.content : m.content }));
      try {
        const res = await SAMPLE(msgs, { tools: AI_TOOLS, modelTier: 'default', cache: false, onText: ({ text: t }) => { if (t) { bot.content = t; renderChat(); } } });
        bot.content = res.text || '(không có câu trả lời)';
      } catch (err) {
        const loc = await localAnswer(text);
        bot.content = loc.text;
        bot.chips = loc.chips || [];
      }
    } else {
      const loc = await localAnswer(text);
      bot.content = loc.text;
      bot.chips = loc.chips || [];
      if (store.get('geminiKey', '')) {
        renderChat();
        try {
          const g = await callGemini(text, loc.text);
          if (g) bot.content = g;
        } catch {
          bot.content = loc.text + '\n\n(Không kết nối được Gemini API — đang hiển thị kết quả cục bộ.)';
        }
      }
    }
  } catch (err) {
    bot.content = 'Không xử lý được câu hỏi: ' + ((err && err.message) || 'lỗi không rõ');
  }
  $('#aiSend').disabled = false;
  renderChat();
}

function syncAiSettings() {
  const tk = String(store.get('tmdbKey', '') || '').trim();
  const gk = String(store.get('geminiKey', '') || '').trim();
  const cT = $('#cfgTmdb'), cG = $('#cfgGemini');
  if (cT && document.activeElement !== cT) cT.value = tk;
  if (cG && document.activeElement !== cG) cG.value = gk;
  if ($('#tmdbSt')) $('#tmdbSt').textContent = tk ? 'đã bật' : 'tắt';
  if ($('#gemSt')) $('#gemSt').textContent = gk ? 'đã bật' : 'tắt';
  const badge = $('#aiModeBadge'), desc = $('#aiDesc');
  if (badge) {
    badge.textContent = SAMPLE ? 'Claude AI' : gk ? 'Gemini API' : 'Offline';
  }
  if (desc) {
    desc.textContent = SAMPLE
      ? 'Đang kết nối Claude với toàn bộ công cụ tra cứu MovieLens và điều khiển thiên hà 3D.'
      : gk
        ? 'Đang kết hợp tra cứu cục bộ chính xác + Gemini API để diễn giải tự nhiên và điều khiển thiên hà 3D.'
        : 'Chạy 100% cục bộ không cần mạng: tra cứu toàn bộ dữ liệu MovieLens và tự động điều khiển thiên hà 3D.';
  }
}

function bindAI() {
  syncAiSettings();
  $('#aiForm').addEventListener('submit', (e) => { e.preventDefault(); const q = $('#aiQ').value; $('#aiQ').value = ''; ask(q); });
  $('#aiTry').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) ask(b.textContent); });
  $('#cfgSave').onclick = () => {
    const tk = $('#cfgTmdb').value.trim(), gk = $('#cfgGemini').value.trim();
    store.set('tmdbKey', tk); store.set('geminiKey', gk);
    if (typeof TMDB_CACHE !== 'undefined') TMDB_CACHE.clear();
    syncAiSettings();
    if (S.panel === 'right' && S.sel && S.sel.type === 'movie') renderMovie(S.sel.i);
    if (S.panel === 'cmp' && S.cmp && typeof renderCompare === 'function') renderCompare();
    toast('Đã lưu cài đặt trên trình duyệt.');
  };
  $('#cfgClear').onclick = () => {
    store.set('tmdbKey', ''); store.set('geminiKey', '');
    $('#cfgTmdb').value = ''; $('#cfgGemini').value = '';
    if (typeof TMDB_CACHE !== 'undefined') TMDB_CACHE.clear();
    syncAiSettings();
    toast('Đã xóa khóa API khỏi trình duyệt.');
  };
}
