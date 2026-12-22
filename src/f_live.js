// ============================================================ tools that run on the raw ratings
function needRatings(fn) {
  if (RAT.done) { fn(); return; }
  toast('Đang tải các lượt chấm…');
  RAT.ready.then(fn).catch(() => toast('Chưa tải được các lượt chấm. Hãy tải lại trang.', 5000));
}
const css = (c) => `rgb(${c.map((v) => Math.round(clamp(v, 0, 1) * 255)).join(',')})`;
const sizeOf = (n) => 0.34 + 1.2 * Math.min(1, Math.log10(n + 1) / 2.52) ** 2.4;       // how large a film's star is, from its number of ratings

// ============================================================ replay of 1996-2018
const HI = { t: 0, p: 0, play: false, rate: 6, speed: 1, stars: 0, total: 0, sum: 0, viewers: 0, top: -1, paint: 0, rows: new Map(), cnt: null, flash: null, seen: null };
const monthName = (m) => `Tháng ${(m % 12) + 1}, ${1996 + Math.floor(m / 12)}`;
const HIST_MILESTONES = [
  [0, '1996 · MovieLens bắt đầu ghi nhận những lượt chấm đầu tiên — Batman dẫn đầu.'],
  [45, 'Cuối 1999 · Pulp Fiction vượt lên ngôi đầu bảng xếp hạng số lượt chấm.'],
  [85, '2003 · MovieLens bổ sung thang chấm nửa sao (0,5★ – 4,5★) bên cạnh điểm tròn.'],
  [144, '2008 · Thế hệ phim 2000s (The Matrix, LOTR, The Dark Knight) tăng tốc mạnh.'],
  [228, '2015 · Forrest Gump vượt qua Pulp Fiction để trở thành phim nhiều lượt chấm nhất.'],
  [264, '2018 · Hoàn tất 100.836 lượt chấm trên 9.724 bộ phim và 610 khán giả.'],
];
function toolHistory() {
  leaveHero(false);
  if (S.view === 'history') { closePanel(); return; }
  needRatings(() => {
    S.sel = null; S.sky = null; S.path = null; S.duel = null; S.focus = -1;
    applyView('history'); openPanel('hist'); historyPlay(0, 48);
  });
}
function historyReset() {
  if (!HI.cnt) { HI.cnt = new Uint16Array(N); HI.flash = new Float32Array(N); HI.seen = new Uint8Array(USERS.length); }
  HI.cnt.fill(0); HI.flash.fill(0); HI.seen.fill(0);
  HI.t = HI.p = HI.stars = HI.total = HI.sum = HI.viewers = 0; HI.top = -1;
}
// move to month t (fractions allowed): ratings are replayed in their real order, so going back means starting over
function historySeek(t, spark = true) {
  t = clamp(t, 0, RAT.months);
  if (t < HI.t || !HI.cnt) historyReset();
  const m = Math.min(RAT.months - 1, Math.floor(t)), goal = t >= RAT.months ? RAT.n : Math.floor(RAT.mo[m] + (t - m) * (RAT.mo[m + 1] - RAT.mo[m]));
  for (; HI.p < goal; HI.p++) {
    const j = RAT.ord[HI.p], i = RAT.i[j];
    if (!HI.cnt[i]++) HI.stars++;
    if (!HI.seen[RAT.u[j]]) { HI.seen[RAT.u[j]] = 1; HI.viewers++; }
    HI.total++; HI.sum += RAT.r[j];
    if (spark) HI.flash[i] = 1;
  }
  HI.t = t;
}
function historyPlay(from, seconds) {
  needRatings(() => {
    historyReset(); historySeek(from, false);
    HI.rate = RAT.months / seconds; HI.play = true; HI.paint = 0;
    $('#scrub').hidden = TOUR.on; drawMonths(); historyPanel();
  });
}
function historyFrame(dt) {
  if (!HI.cnt) { stepLook(dt); return; }
  if (HI.play) {
    historySeek(HI.t + dt * HI.rate * HI.speed);
    if (HI.t >= RAT.months) { HI.play = false; historyPanel(); }
  }
  const k = 1 - Math.exp(-dt * 8), fade = Math.exp(-dt * 2.1);
  for (let i = 0; i < N; i++) {
    const n = HI.cnt[i], fl = HI.flash[i], a = n ? (n < 5 ? 0.5 : 0.95) + fl * 1.6 : 0, s = n ? (n < 5 ? 0.28 : sizeOf(n)) + fl * 0.55 : 0.2;
    MOV.alpha[i] += (a - MOV.alpha[i]) * k; MOV.size[i] += (s - MOV.size[i]) * k;
    const w = fl * 0.75, o = i * 3;
    MOV.col[o] = REGION[o] + (1 - REGION[o]) * w; MOV.col[o + 1] = REGION[o + 1] + (0.93 - REGION[o + 1]) * w; MOV.col[o + 2] = REGION[o + 2] + (0.7 - REGION[o + 2]) * w;
    HI.flash[i] = fl < 0.01 ? 0 : fl * fade;
  }
  MOV.push('aAlpha'); MOV.push('aSize'); MOV.push('aCol');
  for (let u = 0; u < USERS.length; u++) if (USR.alpha[u] > 0) USR.alpha[u] = Math.max(0, USR.alpha[u] - dt * 2);
  USR.push('aAlpha');
  HI.paint -= dt;
  if (HI.paint <= 0) { HI.paint = 0.13; historyPanel(); }
}
function historyPanel() {
  const m = Math.min(RAT.months - 1, Math.floor(HI.t));
  $('#hDate').textContent = monthName(m);
  $('#hCnt').textContent = fmt(HI.total); $('#hUsr').textContent = fmt(HI.viewers); $('#hAvg').textContent = HI.total ? fmt(HI.sum / HI.total, 2) : '–';
  const ms = HIST_MILESTONES.filter(([mm]) => mm <= m);
  if ($('#hMile') && ms.length) $('#hMile').textContent = ms[ms.length - 1][1];
  $('#hPlay').textContent = HI.play ? 'Dừng' : HI.t >= RAT.months ? 'Xem lại' : 'Phát';
  if (document.activeElement !== $('#hT') || HI.play) $('#hT').value = HI.t;
  const clip = $('#hClip'); if (clip) clip.setAttribute('width', String((HI.t / RAT.months) * 1000));
  // the race: ten films with the most ratings so far
  const top = [];
  for (let i = 0; i < N; i++) {
    const n = HI.cnt[i];
    if (!n || (top.length === 10 && n <= HI.cnt[top[9]])) continue;
    let k = top.length;
    while (k > 0 && HI.cnt[top[k - 1]] < n) k--;
    top.splice(k, 0, i); if (top.length > 10) top.pop();
  }
  const box = $('#race'), max = top.length ? HI.cnt[top[0]] : 1;
  box.style.height = '290px';
  for (const [i, el] of HI.rows) if (!top.includes(i)) { el.style.opacity = 0; HI.rows.delete(i); setTimeout(() => el.remove(), 260); }
  top.forEach((i, k) => {
    let el = HI.rows.get(i);
    if (!el) {
      el = document.createElement('div'); el.className = 'rw'; el.dataset.hfilm = String(i); el.style.transform = `translateY(${(k + 0.6) * 29}px)`; el.style.opacity = 0;
      el.innerHTML = `<span class="rk"></span><span class="tr"><i style="background:${css([REGION[i * 3], REGION[i * 3 + 1], REGION[i * 3 + 2]])}"></i><span>${esc(MV.name[i])}</span></span><span class="n"></span>`;
      box.appendChild(el); HI.rows.set(i, el); el.getBoundingClientRect();
    }
    el.style.opacity = 1; el.style.transform = `translateY(${k * 29}px)`;
    el.children[0].textContent = k + 1; el.children[1].firstChild.style.width = (HI.cnt[i] / max) * 100 + '%'; el.children[2].textContent = fmt(HI.cnt[i]);
  });
  if (top.length && top[0] !== HI.top) { if (HI.top >= 0 && HI.play) chime(4.6, 0.5); HI.top = top[0]; }
}
function drawMonths() {
  const c = [...Array(RAT.months)].map((_, m) => RAT.mo[m + 1] - RAT.mo[m]), mx = Math.sqrt(Math.max(...c)), w = 1000 / c.length;
  const d = 'M0 36' + c.map((v, m) => `H${(m * w).toFixed(2)}V${(36 - (Math.sqrt(v) / mx) * 34).toFixed(1)}`).join('') + 'H1000V36Z';
  const yrs = [1998, 2002, 2006, 2010, 2014, 2018].map((y) => `<line x1="${(y - 1996) * 12 * w}" x2="${(y - 1996) * 12 * w}" y1="0" y2="36" stroke="rgba(255,255,255,.18)" vector-effect="non-scaling-stroke"/>`).join('');
  const s = $('#hBars'); s.setAttribute('viewBox', '0 0 1000 36');
  s.innerHTML = `<defs><clipPath id="hc"><rect id="hClip" x="0" y="-2" width="0" height="42"/></clipPath></defs>${yrs}<path d="${d}" fill="rgba(147,182,178,.35)"/><path d="${d}" fill="#5be3d1" clip-path="url(#hc)"/>`;
}

// ============================================================ connect two films: shortest path over the similarity graph
const PA = { a: -1, b: -1, graph: null };
const inGraph = (i) => { const nb = NB.get(i); return !!(nb && nb.rec && nb.rec.length); };
// the graph stores cosine × n / (n + 10), n being the shared viewers; panels show the plain cosine, as elsewhere in the app
const plainSim = (a, b, s) => { const n = sharedViewers(a, b); return n ? (s * (n + 10)) / n : s; };
function simGraph() {
  if (PA.graph) return PA.graph;
  const g = new Map(), put = (a, b, s) => { if (!g.has(a)) g.set(a, new Map()); const m = g.get(a); if (!(m.get(b) >= s)) m.set(b, s); };
  for (const [i, nb] of NB) if (nb.rec) for (const [j, s] of nb.rec) { put(i, j, s); put(j, i, s); }
  return (PA.graph = g);
}
// Dijkstra; two films are 1 / similarity² apart, so a path prefers several close steps to one loose jump
function shortestPath(a, b) {
  const g = simGraph(), dist = new Map([[a, 0]]), prev = new Map(), done = new Set(), heap = [[0, a]];
  const push = (x) => { heap.push(x); let k = heap.length - 1; while (k) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; } };
  const pop = () => { const t = heap[0], l = heap.pop(); if (heap.length) { heap[0] = l; let k = 0; for (;;) { let c = 2 * k + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[k][0] <= heap[c][0]) break; [heap[c], heap[k]] = [heap[k], heap[c]]; k = c; } } return t; };
  if (!g.has(a) || !g.has(b)) return null;
  while (heap.length) {
    const [d, u] = pop();
    if (done.has(u)) continue;
    if (u === b) break;
    done.add(u);
    for (const [v, s] of g.get(u)) { const nd = d + 1 / (s * s); if (nd < (dist.get(v) ?? Infinity)) { dist.set(v, nd); prev.set(v, u); push([nd, v]); } }
  }
  if (a !== b && !prev.has(b)) return null;
  const nodes = [b];
  while (nodes[0] !== a) nodes.unshift(prev.get(nodes[0]));
  return { nodes, sims: nodes.slice(1).map((v, k) => g.get(nodes[k]).get(v)) };
}
function toolPath(from) {
  leaveHero();
  if (S.panel === 'path' && from == null) { closePanel(); return; }
  if (S.view === 'history' || S.view === 'train') applyView('galaxy', { cam: false });
  if (from != null && inGraph(from)) { PA.a = from; if (PA.b === from || PA.b < 0) PA.b = movieByName(from === movieByName('The Godfather') ? 'Toy Story' : 'The Godfather'); }
  if (PA.a < 0) { PA.a = movieByName('Toy Story'); PA.b = movieByName('The Godfather'); }
  S.sel = null; S.sky = null; S.duel = null; S.focus = -1;
  openPanel('path'); setPath();
}
function setPath(frame = true) {
  $('#pa').value = PA.a >= 0 ? MV.name[PA.a] : ''; $('#pb').value = PA.b >= 0 ? MV.name[PA.b] : '';
  S.path = PA.a >= 0 && PA.b >= 0 && PA.a !== PA.b ? shortestPath(PA.a, PA.b) : null;
  if (!SPATIAL.has(S.view)) { const keep = S.path; applyView('galaxy', { cam: false }); S.path = keep; openPanel('path'); }
  refreshFocus(); renderPath();
  if (S.path && frame) framePath();
  chime(3.6, 0.4);
}
// how far away the camera must stand, at its present angle, to keep these points inside the free part of the window
function fitDist(P, c, lo = 34, hi = 150) {
  const small = W <= 860, f = freeArea(), hw = Math.max(80, (f[2] - f[0]) / 2 - (small ? 50 : 90)), hh = Math.max(small ? 46 : 80, (f[3] - f[1]) / 2 - (small ? 36 : 60)), k = H / (2 * Math.tan(CAM.fov / 2)), along = (v, a) => v[0] * a[0] + v[1] * a[1] + v[2] * a[2];
  let d = lo;
  for (const p of P) { const v = p.map((x, j) => x - c[j]), z = along(v, AX.f); d = Math.max(d, (Math.abs(along(v, AX.r)) * k) / hw - z, (Math.abs(along(v, AX.u)) * k) / hh - z); }
  return Math.min(small ? hi * 1.9 : hi, d);
}
const middle = (P) => [0, 1, 2].map((j) => (Math.min(...P.map((p) => p[j])) + Math.max(...P.map((p) => p[j]))) / 2);
function framePath() {
  const P = S.path.nodes.map(tgtPos), c = middle(P);
  flyTo({ t: c, dist: fitDist(P, c, 36) }, 1.6);
}
function ridePath() {
  if (!S.path) return;
  S.focus = -1; refreshLinks();
  rideAlong(S.path.nodes.map(tgtPos), 27, (k) => {
    if (!S.path) return;
    chime(2.6 + k * 0.45, 0.8);
    $$('#pathSteps .no').forEach((e, j) => (e.style.outline = j === k ? '3px solid #fff' : ''));
    if (k === S.path.nodes.length - 1) setTimeout(() => { if (S.path && !CAM.fly && !DRAG.on) framePath(); }, 1700);
  });
}
function renderPath() {
  const g = META.graph, p = S.path, same = (a, b) => META.genres.map((_, k) => k).filter((k) => META.genres[k] !== 'IMAX' && (MV.mask[a] >> k) & 1 && (MV.mask[b] >> k) & 1);
  $('#paIntro').textContent = `${fmt(g.movies)} phim có từ ${META.thresholds.rec_min} lượt chấm được nối thành đồ thị ${fmt(g.edges)} cạnh. Thuật toán Dijkstra tìm đường gần nhất: hai phim càng giống nhau và càng nhiều người chấm chung thì càng gần.`;
  $('#paRide').disabled = !p;
  $('#pathSteps').innerHTML = !p ? `<p class="note">${PA.a === PA.b ? 'Hãy chọn hai phim khác nhau.' : 'Hãy chọn hai phim.'}</p>` : p.nodes.map((i, k) => {
    const nx = p.nodes[k + 1], gs = nx == null ? [] : same(i, nx), both = nx == null ? 0 : sharedViewers(i, nx);
    return `<div class="stp"><span class="no">${k + 1}</span><button data-focus="${i}">${esc(MV.name[i])} <span class="mut" style="font-weight:400">${MV.year[i] || ''}</span></button>${nx == null ? '' : `<div class="lk">Độ tương đồng ${fmt(plainSim(i, nx, p.sims[k]), 2)}${both ? `, ${fmt(both)} người đã chấm cả hai` : ''}${gs.length ? `<br>Cùng thể loại: ${gs.map((x) => esc(gName(x).toLowerCase())).join(', ')}` : '<br>Khác hẳn thể loại, chỉ chung khán giả'}</div>`}</div>`;
  }).join('');
  $('#paNote').textContent = p ? `Đường này có ${p.nodes.length - 1} bước. Nếu chỉ đếm số bước, hai phim bất kỳ trong đồ thị cách nhau trung bình ${fmt(g.mean_hops, 1)} bước và tối đa ${g.max_hops} bước.` : '';
}
function pathPlay(a, b) { PA.a = a; PA.b = b; setPath(true); later(2600, ridePath); }

// ============================================================ live training: matrix factorisation by stochastic gradient descent, in the browser
const TR = { on: false, run: false, k: 16, lr: 0.02, lam: 0.1, ep: 0, pos: 0, stop: 45, speed: 3.2, carry: 0, pt: 0, hist: [], prevHist: null, prevLabel: '', best: null, paint: 'poles', pre: 'good', watch: -1, axis: [], seed: 7 };
const PRESET = { good: { k: 16, lr: 0.02, lam: 0.1 }, over: { k: 32, lr: 0.02, lam: 0 }, slow: { k: 16, lr: 0.001, lam: 0.1 } };
const PRESET_LABEL = { good: 'Cân bằng', over: 'Học vẹt', slow: 'Học chậm' };
const FAMILY = () => ['Animation', 'Children', 'Musical'].reduce((m, g) => m | (1 << META.genres.indexOf(g)), 0);
const DARK = () => ['Horror', 'Film-Noir'].reduce((m, g) => m | (1 << META.genres.indexOf(g)), 0);
function rng() { TR.seed = (Math.imul(TR.seed, 1664525) + 1013904223) >>> 0; return TR.seed / 4294967296; }
const gauss = () => Math.sqrt(-2 * Math.log(rng() + 1e-9)) * Math.cos(6.283185 * rng());
function populateTrainWatch() {
  const sel = $('#trWatch');
  if (!sel) return;
  const picks = [1, 2571, 858, 296, 318, 260, 79132, 1258, 4306, 356].map((id) => byId.get(id)).filter((i) => i != null);
  if (TR.watch >= 0 && !picks.includes(TR.watch)) picks.unshift(TR.watch);
  sel.innerHTML = picks.map((i) => `<option value="${i}" ${i === TR.watch ? 'selected' : ''}>${esc(MV.name[i])}</option>`).join('');
}
function trainWatchMovie(i) {
  if (!MV.learned[i]) { toast('Phim này có quá ít lượt chấm nên chưa nằm trong phòng huấn luyện.'); return; }
  TR.watch = i; populateTrainWatch(); trainPanel();
  toast(`Đang theo dõi hàng xóm trong không gian ẩn của ${MV.name[i]}.`);
}
function trainInit(keepPrev = true) {
  if (keepPrev && TR.hist && TR.hist.length >= 6) {
    TR.prevHist = TR.hist.slice();
    TR.prevLabel = PRESET_LABEL[TR.lastPre] || `k=${TR.lastK}, λ=${fmt(TR.lastLam, 2)}`;
  }
  const k = TR.k, U = USERS.length;
  if (!TR.tr) {
    const tr = [], te = [];
    for (let j = 0; j < RAT.n; j++) (RAT.t[j] ? te : tr).push(j);
    TR.tr = Uint32Array.from(tr); TR.te = Uint32Array.from(te);
    TR.shown = Uint32Array.from(CAND.filter((i) => MV.learned[i]));
    TR.known = CAND.filter((i) => MV.n[i] >= 50);
    let s = 0; for (const j of tr) s += RAT.r[j]; TR.mu = s / tr.length;
    // five held-out ratings of well-known films, by five viewers, spread over the scale
    TR.guess = [5, 4, 3, 2, 1].map((r, q) => te.filter((j) => RAT.r[j] === r && MV.n[RAT.i[j]] >= 130)[17 + q * 5]).filter((j) => j != null);
    TR.watch = byId.get(1);
    populateTrainWatch();
  }
  TR.seed = 7;
  TR.P = new Float32Array(U * k).map(() => (gauss() * 0.1) / Math.sqrt(k)); TR.Q = new Float32Array(N * k).map(() => (gauss() * 0.1) / Math.sqrt(k));
  TR.bu = new Float32Array(U); TR.bi = new Float32Array(N);
  TR.B = new Float64Array(k * 3).map(() => gauss());
  TR.ord = TR.tr.slice(); shuffle(TR.ord);
  Object.assign(TR, { ep: 0, pos: 0, carry: 0, hist: [], best: null, on: true, axis: [], lastPre: TR.pre, lastK: TR.k, lastLam: TR.lam, rot: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] });
  trainScore(); trainProject(); trainPanel();
}
function shuffle(a) { for (let x = a.length - 1; x > 0; x--) { const y = Math.floor(rng() * (x + 1)), t = a[x]; a[x] = a[y]; a[y] = t; } }
function guessOf(j) {
  const k = TR.k, u = RAT.u[j] * k, q = RAT.i[j] * k;
  let d = TR.mu + TR.bu[RAT.u[j]] + TR.bi[RAT.i[j]];
  for (let f = 0; f < k; f++) d += TR.P[u + f] * TR.Q[q + f];
  return clamp(d, 0.5, 5);
}
function rmseMae(set) {
  let s2 = 0, s1 = 0;
  for (let x = 0; x < set.length; x++) { const e = RAT.r[set[x]] - guessOf(set[x]); s2 += e * e; s1 += Math.abs(e); }
  return [Math.sqrt(s2 / set.length), s1 / set.length];
}
function trainScore() {
  const [a] = rmseMae(TR.tr), [b, mae] = rmseMae(TR.te);
  TR.hist.push([TR.ep, a, b, mae]);
  if (!TR.best || b < TR.best[1]) TR.best = [TR.ep, b, mae];
}
// look at `count` ratings: guess, measure the error, nudge the numbers behind the guess
function trainSome(count) {
  const { P, Q, bu, bi, mu, k, lr, lam, ord } = TR, lb = Math.min(lam, 0.03);
  for (let c = 0; c < count; c++) {
    const j = ord[TR.pos], u = RAT.u[j], i = RAT.i[j], pu = u * k, qi = i * k;
    let d = mu + bu[u] + bi[i];
    for (let f = 0; f < k; f++) d += P[pu + f] * Q[qi + f];
    const e = RAT.r[j] - d;
    bu[u] += lr * (e - lb * bu[u]); bi[i] += lr * (e - lb * bi[i]);
    for (let f = 0; f < k; f++) { const p = P[pu + f], q = Q[qi + f]; P[pu + f] = p + lr * (e * q - lam * p); Q[qi + f] = q + lr * (e * p - lam * q); }
    if (++TR.pos === ord.length) {
      TR.pos = 0; TR.ep++; shuffle(ord); trainScore(); trainAxes(); trainPanel();
      if (TR.ep >= TR.stop) { TR.run = false; trainPanel(); chime(4.2, 0.7); return; }
    }
  }
}
// the learned film vectors have k numbers; show their three strongest directions (principal axes, tracked smoothly while learning)
function trainProject() {
  const { Q, B, k, shown } = TR, C = new Float64Array(k * k), Y = new Float64Array(k * 3);
  for (const i of shown) for (let a = 0; a < k; a++) { const v = Q[i * k + a]; for (let b = a; b < k; b++) C[a * k + b] += v * Q[i * k + b]; }
  for (let a = 0; a < k; a++) for (let b = 0; b < a; b++) C[a * k + b] = C[b * k + a];
  for (let it = 0; it < 3; it++) {
    for (let a = 0; a < k; a++) for (let c = 0; c < 3; c++) { let s = 0; for (let b = 0; b < k; b++) s += C[a * k + b] * B[b * 3 + c]; Y[a * 3 + c] = s; }
    for (let c = 0; c < 3; c++) {
      for (let q = 0; q < c; q++) { let s = 0; for (let a = 0; a < k; a++) s += Y[a * 3 + c] * B[a * 3 + q]; for (let a = 0; a < k; a++) Y[a * 3 + c] -= s * B[a * 3 + q]; }
      let l = 0; for (let a = 0; a < k; a++) l += Y[a * 3 + c] ** 2; l = Math.sqrt(l) || 1;
      for (let a = 0; a < k; a++) B[a * 3 + c] = Y[a * 3 + c] / l;
    }
  }
  if (k < 3) for (let a = 0; a < k; a++) B[a * 3 + 2] = 0;
  const T = TGT.pos && S.view === 'train' ? TGT.pos : new Float32Array(N * 3);
  for (const i of shown) {
    const v = [0, 0, 0];
    let p0 = 0, p1 = 0, p2 = 0;
    for (let a = 0; a < k; a++) { const q = Q[i * k + a]; p0 += q * B[a * 3]; p1 += q * B[a * 3 + 1]; p2 += q * B[a * 3 + 2]; }
    for (let c = 0; c < 3; c++) v[c] = TR.rot[c][0] * p0 + TR.rot[c][1] * p1 + TR.rot[c][2] * p2;
    const r = Math.hypot(v[0], v[1], v[2]) || 1e-6, m = (56 * (1 - Math.exp(-((r / 0.75) ** 0.8) * 1.3))) / r;       // spread the crowded centre a little
    for (let c = 0; c < 3; c++) T[i * 3 + c] = v[c] * m;
  }
  let sp = 0; for (const i of TR.known) { let q = 0; for (let c = 0; c < 3; c++) { let v = 0; for (let a = 0; a < k; a++) v += Q[i * k + a] * B[a * 3 + c]; q += v * v; } sp += Math.sqrt(q) / TR.known.length; }
  TR.spread = sp; if (TR.ep === 0 && !TR.run) TR.spread0 = sp;
  TR.xyz = T;
}
// Turn the view (a pure rotation, distances stay as learned) so that family films are on top and big-screen films on the right,
// then name the ends of each axis after the genres found there. The model itself never sees genres; each genre names one axis at most.
function trainAxes() {
  const { Q, B, k } = TR, G = META.genres.length, ids = TR.shown.filter((i) => MV.n[i] >= 20), bitsOf = (names) => names.reduce((m, g) => m | (1 << META.genres.indexOf(g)), 0);
  const pc = Array.from(ids, (i) => [0, 1, 2].map((c) => { let s = 0; for (let a = 0; a < k; a++) s += Q[i * k + a] * B[a * 3 + c]; return s; }));
  const gap = (yes, no) => {            // centre of one family of genres minus the centre of the other
    const a = [0, 0, 0, 0], b = [0, 0, 0, 0], y = bitsOf(yes), n = bitsOf(no);
    ids.forEach((i, r) => { const p = !!(MV.mask[i] & y), q = !!(MV.mask[i] & n); if (p === q) return; const t = p ? a : b; for (let c = 0; c < 3; c++) t[c] += pc[r][c]; t[3]++; });
    return [0, 1, 2].map((c) => a[c] / (a[3] || 1) - b[c] / (b[3] || 1));
  };
  const unit = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); }, dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
  const up = unit(gap(['Animation', 'Children', 'Musical'], ['Horror', 'Film-Noir', 'Thriller'])), side = gap(['Action', 'Adventure', 'Sci-Fi'], ['War', 'Film-Noir', 'Drama']), d = dot(side, up);
  const right = unit(side.map((x, c) => x - d * up[c])), front = [right[1] * up[2] - right[2] * up[1], right[2] * up[0] - right[0] * up[2], right[0] * up[1] - right[1] * up[0]];
  TR.rot = [right, up, front];
  const load = TR.rot.map((ax) => {
    const x = pc.map((p) => dot(p, ax)), m = x.reduce((s, v) => s + v, 0) / x.length, sd = Math.sqrt(x.reduce((s, v) => s + (v - m) ** 2, 0) / x.length) || 1;
    return [...Array(G)].map((_, g) => { if (META.genres[g] === 'IMAX') return NaN; let t = 0, n = 0; ids.forEach((i, r) => { if ((MV.mask[i] >> g) & 1) { t += (x[r] - m) / sd; n++; } }); return n >= 15 ? t / n : NaN; });
  });
  const own = [...Array(G)].map((_, g) => [0, 1, 2].reduce((b, c) => (Math.abs(load[c][g]) > Math.abs(load[b][g]) ? c : b), 0));
  TR.axis = load.map((l, c) => {
    const mineOf = l.map((v, g) => [v, g]).filter(([v, g]) => own[g] === c && Math.abs(v) >= 0.3), end = (s) => mineOf.filter(([v]) => v * s > 0).sort((p, q) => (q[0] - p[0]) * s).slice(0, 2).map(([, g]) => gName(g)).join(', ');
    return [end(1), end(-1)];
  });
  if (S.view === 'train') DECOR_LABELS = trainLabels();
}
function trainLabels() {
  const T = [];
  if (TR.spread < TR.spread0 * 1.3) return T;            // until tastes emerge the axes mean nothing
  TR.axis.forEach(([hi, lo], c) => {
    for (const [t, s] of [[hi, 1], [lo, -1]]) if (t) { const p = [0, 0, 0]; p[c] = s * (c === 1 ? 42 : 48); T.push({ p, t, c: 'axis', pri: 8 }); }
  });
  return T;
}
function trainLook(i, f, sz, c) {
  if (!MV.learned[i]) return [0, sz, c];
  if (TR.paint !== 'poles') return [0.9, sz * 1.15, TR.paint === 'cluster' ? [REGION[i * 3], REGION[i * 3 + 1], REGION[i * 3 + 2]] : GC[MV.prim[i]]];
  const fam = !!(MV.mask[i] & FAMILY()), dark = !!(MV.mask[i] & DARK());
  return fam === dark ? [0.2, sz * 0.8, [0.45, 0.66, 0.7]] : [1, 0.5 + sz * 0.95, fam ? [1, 0.8, 0.34] : [0.72, 0.46, 1]];
}
function trainFrame(dt) {
  if (!TR.on) return;
  if (TR.run) {
    let want = TR.speed * TR.tr.length * dt + TR.carry;
    const t0 = performance.now();
    while (want >= 400 && TR.run && performance.now() - t0 < 10) { trainSome(400); want -= 400; }
    TR.carry = Math.min(want, 8000);
  }
  TR.pt += dt;
  if (TR.pt > 0.09 && (TR.run || TR.moved)) { TR.pt = 0; TR.moved = false; trainProject(); }
  if (!MORPH.on) {
    const k = 1 - Math.exp(-dt * 5), X = TR.xyz;
    for (const i of TR.shown) for (let c = i * 3; c < i * 3 + 3; c++) MOV.pos[c] += (X[c] - MOV.pos[c]) * k;
    MOV.push('aPos');
  }
}
function toolTrain() {
  leaveHero(false);
  if (S.view === 'train') { closePanel(); return; }
  needRatings(() => {
    S.sel = null; S.sky = null; S.path = null; S.duel = null; S.focus = -1;
    trainPreset(TR.pre in PRESET ? TR.pre : 'good', false); TR.stop = 45;
    applyView('train'); openPanel('train'); trainPanel();
    setTimeout(() => { if (S.view === 'train' && TR.ep === 0) { TR.run = true; trainPanel(); } }, 1500);
  });
}
function trainPreset(name, go = true) {
  Object.assign(TR, PRESET[name], { pre: name }); trainInit();
  TR.run = go; trainPanel();
}
function trainPlay(name, stop) { needRatings(() => { trainPreset(name, false); TR.stop = stop; TR.speed = 2.6; TR.paint = 'poles'; refreshLook(); later(2200, () => { TR.run = true; trainPanel(); }); }); }
function trainPanel() {
  const h = TR.hist, now = h[h.length - 1], over = TR.best && TR.ep > TR.best[0] + 2 && now[2] > TR.best[1] + 0.004, knn = META.evaluation.models.find((m) => m.key === 'knn').rmse;
  $('#trIntro').textContent = `Phân rã ma trận học bằng SGD ngay trong trình duyệt này, trên ${fmt(TR.tr.length)} lượt chấm. ${fmt(TR.te.length)} lượt còn lại được giấu đi để kiểm tra.`;
  $('#trGo').textContent = TR.run ? 'Tạm dừng' : TR.ep === 0 ? 'Bắt đầu học' : 'Học tiếp';
  $('#trEp').textContent = fmt(TR.ep); $('#trA').textContent = fmt(now[1], 3); $('#trB').textContent = fmt(now[2], 3); $('#trMae').textContent = fmt(now[3], 3);
  $('#trBestLine').textContent = `RMSE kiểm tra tốt nhất: ${fmt(TR.best[1], 3)} (MAE ${fmt(TR.best[2], 3)}) tại vòng ${TR.best[0]}.`;
  $('#trKo').textContent = TR.k; $('#trLo').textContent = fmt(TR.lr, TR.lr < 0.01 ? 4 : 3); $('#trRo').textContent = fmt(TR.lam, 2);
  $('#trK').value = TR.k; $('#trL').value = Math.round(TR.lr * 1000); $('#trR').value = Math.round(TR.lam * 100);
  $$('#trPre button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.pre === TR.pre)));
  $$('#trPaint button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.pt === TR.paint)));
  $$('#trSpd button').forEach((b) => b.setAttribute('aria-pressed', String(Math.abs(+b.dataset.tsp - TR.speed) < 0.2)));
  $('#trGhostKey').hidden = !TR.prevHist;
  if (TR.prevHist) $('#trGhostLbl').textContent = `Lần trước (${TR.prevLabel})`;
  $('#trPaintNote').textContent = { poles: 'Vàng: hoạt hình, thiếu nhi, nhạc kịch. Tím: kinh dị, phim đen. Mô hình không hề biết các nhãn này. Bấm một ngôi sao bất kỳ để xem hàng xóm của nó.', cluster: 'Màu theo chòm sao của thiên hà vị giác: các phim cùng màu dần về cùng một phía.', genre: 'Màu theo thể loại đặc trưng của phim.' }[TR.paint];
  $('#trSay').textContent = TR.ep === 0 ? `Chưa học gì: mọi lượt đều đoán ${fmt(TR.mu, 2)} điểm, sai số ${fmt(now[2], 2)}.`
    : over ? `Học vẹt: sai số học vẫn giảm nhưng sai số kiểm tra đã tăng từ vòng ${TR.best[0]}. Lẽ ra nên dừng ở đó${now[2] > h[0][2] ? '; giờ đoán còn tệ hơn lúc chưa học' : ''}.`
      : TR.run ? (TR.spread < TR.spread0 * 1.3 ? 'Giai đoạn 1: mô hình mới học độ lệch, tức phim nào được ưa chuộng và ai chấm rộng tay. Các phim gần như chưa tách nhau.' : 'Giai đoạn 2: các nhân tố ẩn bắt đầu có nghĩa. Phim hợp cùng một gu trôi về cùng phía, dù mô hình không biết thể loại.')
        : TR.pre === 'slow' && TR.ep >= TR.stop ? `Tốc độ học quá nhỏ: sau ${TR.ep} vòng mô hình mới chỉ học được độ lệch, chưa kịp học gu (${fmt(TR.best[1], 3)}).` : `Dừng ở vòng ${TR.ep}. Tốt nhất ${fmt(TR.best[1], 3)} ở vòng ${TR.best[0]}; mô hình k-NN đạt ${fmt(knn, 3)} trên cùng tập kiểm tra.`;
  trainChart();
  // nearest films to the watched movie in the learned space
  const a = TR.watch >= 0 ? TR.watch : byId.get(1), k = TR.k, Q = TR.Q, len = (i) => { let s = 0; for (let f = 0; f < k; f++) s += Q[i * k + f] ** 2; return Math.sqrt(s) || 1; }, la = len(a);
  const nb = TR.known.filter((i) => i !== a).map((i) => { let d = 0; for (let f = 0; f < k; f++) d += Q[a * k + f] * Q[i * k + f]; return [d / la / len(i), i]; }).sort((x, y) => y[0] - x[0]).slice(0, 5);
  $('#trNb').textContent = nb.map(([, i]) => MV.name[i]).join(', ') + (TR.ep < 3 ? ' (còn ngẫu nhiên)' : '');
  $('#trGuess').innerHTML = TR.guess.map((j) => { const g = guessOf(j), e = Math.abs(g - RAT.r[j]); return `<tr><td>${esc(MV.name[RAT.i[j]])}<br><span class="mut" style="font-size:12px">người xem #${USERS[RAT.u[j]][0]}</span></td><td>${fmt(RAT.r[j], 1)}</td><td style="color:${e < 0.6 ? 'var(--acc2)' : e > 1.4 ? 'var(--acc)' : 'inherit'}">${fmt(g, 1)}</td></tr>`; }).join('');
}
function trainChart() {
  const s = $('#trChart'), w = s.clientWidth || 334, hh = 190, L = 34, R = 8, T = 8, B = 20, h = TR.hist, last = h[h.length - 1];
  const allTest = h.map((r) => r[2]).concat(TR.prevHist ? TR.prevHist.map((r) => r[2]) : []);
  const x1 = Math.max(TR.stop, TR.ep, TR.prevHist ? TR.prevHist[TR.prevHist.length - 1][0] : 0);
  const y1 = Math.max(1.1, Math.ceil((Math.max(...allTest) + 0.03) * 10) / 10);
  const y0 = Math.max(0, Math.min(0.75, Math.floor((last[1] - 0.03) * 20) / 20));
  const X = (e) => L + (e / x1) * (w - L - R), Yy = (v) => T + ((y1 - clamp(v, y0, y1)) / (y1 - y0)) * (hh - T - B);
  const line = (arr, c, col, wd, dash = '') => `<path d="${arr.map((r, k) => `${k ? 'L' : 'M'}${X(r[0]).toFixed(1)} ${Yy(r[c]).toFixed(1)}`).join('')}" fill="none" stroke="${col}" stroke-width="${wd}" stroke-linejoin="round"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`;
  const step = y1 - y0 > 0.6 ? 0.2 : 0.1, ticks = [];
  for (let v = Math.ceil(y0 / step - 1e-6) * step; v <= y1 + 1e-6; v += step) ticks.push(v);
  const ref = [['bias', 'chỉ dùng độ lệch'], ['knn', 'k-NN']].map(([key, t]) => { const v = META.evaluation.models.find((m) => m.key === key).rmse; return `<line x1="${L}" x2="${w - R}" y1="${Yy(v)}" y2="${Yy(v)}" stroke="rgba(255,224,138,.55)" stroke-dasharray="3 4"/><text x="${w - R}" y="${Yy(v) + (key === 'bias' ? -4 : 13)}" text-anchor="end" style="fill:#ffe08a">${t} ${fmt(v, 3)}</text>`; }).join('');
  s.setAttribute('viewBox', `0 0 ${w} ${hh}`);
  s.innerHTML = ticks.map((v) => `<line x1="${L}" x2="${w - R}" y1="${Yy(v)}" y2="${Yy(v)}" stroke="rgba(255,255,255,.08)"/><text x="${L - 6}" y="${Yy(v) + 4}" text-anchor="end">${fmt(v, 1)}</text>`).join('')
    + [0, x1 / 2, x1].map((e) => `<text x="${X(e)}" y="${hh - 4}" text-anchor="${e === 0 ? 'start' : e === x1 ? 'end' : 'middle'}">${e === 0 ? 'vòng 0' : Math.round(e)}</text>`).join('')
    + ref + (TR.prevHist ? line(TR.prevHist, 2, 'rgba(255,146,43,.8)', 2, '5 4') : '') + line(h, 1, '#93b6b2', 2) + line(h, 2, '#5be3d1', 2.6)
    + (TR.ep ? `<circle cx="${X(TR.best[0])}" cy="${Yy(TR.best[1])}" r="4.5" fill="none" stroke="#fff" stroke-width="1.6"/><circle cx="${X(last[0])}" cy="${Yy(last[2])}" r="3.5" fill="#5be3d1"/>` : '');
}

// ============================================================ quiz: which of two films is rated higher?
const QZ = { teams: 1, pool: 'pop', turn: 0, round: 0, score: [0, 0], streak: 0, best: 0, pair: null, picked: -1, used: new Set() };
const ROUNDS = 10;
function toolQuiz() { togglePanel('quiz', () => quizStart()); }
function quizStart() { Object.assign(QZ, { turn: 0, round: 0, score: [0, 0], streak: 0, best: store.get('quizBest', 0), used: new Set() }); quizNext(); }
function quizNext() {
  if (QZ.round >= ROUNDS) { S.duel = null; refreshFocus(); quizEnd(); return; }
  // rounds get harder: the two averages move closer together
  const minN = QZ.pool === 'all' ? 10 : 50;
  const pool = CAND.filter((i) => MV.n[i] >= minN && !QZ.used.has(i)), gap = Math.max(0.12, 0.95 - QZ.round * 0.095);
  let pair = null;
  for (let t = 0; t < 4000 && !pair; t++) {
    const a = pool[Math.floor(Math.random() * pool.length)], b = pool[Math.floor(Math.random() * pool.length)], d = Math.abs(MV.mean[a] - MV.mean[b]);
    if (a !== b && d >= gap && d <= gap + 0.3) pair = [a, b];
  }
  if (!pair) pair = [pool[0], pool[1]];
  pair.forEach((i) => QZ.used.add(i));
  QZ.pair = pair; QZ.picked = -1; S.duel = pair;
  if (!SPATIAL.has(S.view)) { applyView('galaxy', { cam: false }); S.duel = pair; openPanel('quiz'); }
  refreshFocus();
  freeAt = -9;
  const P = pair.map(tgtPos), c = middle(P);
  flyTo({ t: c, dist: fitDist(P, c, 40) }, 1.5);
  if (typeof spawnBurst === 'function') { spawnBurst(P[0], [1, 0.88, 0.54]); spawnBurst(P[1], [0.36, 0.89, 0.82]); }
  renderQuiz();
}
function quizPick(k) {
  if (QZ.picked >= 0) return;
  QZ.picked = k;
  const ok = MV.mean[QZ.pair[k]] > MV.mean[QZ.pair[1 - k]];
  if (ok) { QZ.score[QZ.turn]++; QZ.streak++; } else QZ.streak = 0;
  chime(ok ? 4.8 : 1.4, 1); if (ok) setTimeout(() => chime(5, 0.8), 130);
  renderQuiz();
}
function renderQuiz() {
  const two = QZ.teams === 2, done = QZ.picked >= 0;
  $$('#qzMode button').forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.tm === QZ.teams)));
  $$('#qzPool button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.qp === QZ.pool)));
  $('#qzTop').innerHTML = two ? `<span>Câu <b>${QZ.round + 1}</b>/${ROUNDS}</span><span style="${QZ.turn === 0 ? 'color:var(--you)' : ''}">Đội A <b>${QZ.score[0]}</b></span><span style="${QZ.turn === 1 ? 'color:var(--you)' : ''}">Đội B <b>${QZ.score[1]}</b></span>` : `<span>Câu <b>${QZ.round + 1}</b>/${ROUNDS}</span><span>Đúng <b>${QZ.score[0]}</b></span><span>Kỷ lục <b>${QZ.best}</b></span>`;
  $('#qzBody').innerHTML = `<p class="note">${two ? `Lượt của đội ${'AB'[QZ.turn]}. ` : ''}Phim nào có điểm trung bình cao hơn? Hai phim đang sáng trong thiên hà.</p><div class="duel">${QZ.pair.map((i, k) => {
    const hi = MV.mean[i] > MV.mean[QZ.pair[1 - k]];
    return `<button data-pick="${k}" class="${done ? (hi ? 'ok' : QZ.picked === k ? 'no' : '') : ''}" ${done ? 'disabled style="opacity:1"' : ''}><b>${esc(MV.name[i])}</b><span>${MV.year[i] || ''} · ${genresOf(i).filter((g) => META.genres[g] !== 'IMAX').slice(0, 3).map((g) => esc(gName(g).toLowerCase())).join(', ')}</span>${done ? `<span class="pt">${fmt(MV.mean[i], 2)}</span><span>${fmt(MV.n[i])} lượt chấm</span>` : ''}</button>`;
  }).join('')}</div>${done ? `<p class="note" style="color:var(--ink);font-size:15px">${MV.mean[QZ.pair[QZ.picked]] > MV.mean[QZ.pair[1 - QZ.picked]] ? (QZ.streak > 2 && !two ? `Đúng, chuỗi ${QZ.streak} câu liên tiếp!` : 'Đúng rồi!') : 'Chưa đúng.'}</p><button class="wide pri" id="qzNext">${QZ.round + 1 < ROUNDS ? 'Câu tiếp theo' : 'Xem kết quả'}</button>` : ''}`;
}
function quizEnd() {
  const two = QZ.teams === 2, [a, b] = QZ.score, rec = !two && a > QZ.best;
  if (rec) { QZ.best = a; store.set('quizBest', a); }
  $('#qzTop').innerHTML = '';
  $('#qzBody').innerHTML = `<p style="font-size:34px;font-weight:800;margin:14px 0 4px">${two ? `${a} – ${b}` : `${a}/${ROUNDS} câu đúng`}</p><p class="note" style="font-size:15px">${two ? (a === b ? 'Hai đội hòa nhau.' : `Đội ${a > b ? 'A' : 'B'} thắng!`) : rec ? 'Kỷ lục mới!' : `Kỷ lục hiện tại: ${QZ.best} câu.`} Chọn bừa thì trung bình đúng một nửa.</p><button class="wide pri" id="qzAgain">Chơi lại</button>`;
  chime(5, 1);
}

// ============================================================ sound: a slow synthesised pad with bells, and short chimes tuned to the films' ratings
const AU = { ctx: null, on: false, out: null, wet: null, next: 0, bar: 0, timer: 0, last: 0 };
const hz = (m) => 440 * 2 ** ((m - 69) / 12), SCALE5 = [57, 60, 62, 64, 67, 69, 72, 74, 76, 79, 81];
function toolSound() {
  AU.on = !AU.on;
  const b = $('#t-sound'); if (b) b.setAttribute('aria-pressed', String(AU.on));
  if (!AU.on) {
    if (AU.ctx && AU.out) {
      const t = AU.ctx.currentTime;
      AU.out.gain.cancelScheduledValues(t); AU.out.gain.setValueAtTime(AU.out.gain.value, t); AU.out.gain.linearRampToValueAtTime(0, t + 0.6);
    }
    clearInterval(AU.timer); return;
  }
  if (!AU.ctx) {
    try {
      const C = (AU.ctx = new (window.AudioContext || window.webkitAudioContext)()), comp = C.createDynamicsCompressor(), wg = C.createGain(), len = Math.floor(C.sampleRate * 3.4), ir = C.createBuffer(2, len, C.sampleRate);
      for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2.8; }
      AU.out = C.createGain(); AU.out.gain.value = 0; AU.wet = C.createConvolver(); AU.wet.buffer = ir; wg.gain.value = 0.5;
      AU.wet.connect(wg); wg.connect(AU.out); AU.out.connect(comp); comp.connect(C.destination);
      document.addEventListener('visibilitychange', () => { if (document.hidden) C.suspend(); else if (AU.on) C.resume(); });
    } catch { AU.on = false; if (b) b.setAttribute('aria-pressed', 'false'); toast('Trình duyệt không hỗ trợ Web Audio.'); return; }
  }
  AU.ctx.resume();
  const t = AU.ctx.currentTime;
  AU.out.gain.cancelScheduledValues(t); AU.out.gain.setValueAtTime(AU.out.gain.value, t); AU.out.gain.linearRampToValueAtTime(1.5, t + 2);
  AU.next = Math.max(AU.next, t + 0.1);
  clearInterval(AU.timer); AU.timer = setInterval(playBars, 500); playBars();
}
function note(f, t, dur, peak, type, attack, cut, hold) {
  const C = AU.ctx, o = C.createOscillator(), g = C.createGain(), lp = C.createBiquadFilter();
  o.type = type; o.frequency.value = f; o.detune.value = (Math.random() - 0.5) * 12; lp.type = 'lowpass'; lp.frequency.value = cut;
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + attack);
  if (hold) { g.gain.linearRampToValueAtTime(peak * 0.85, t + dur * 0.68); g.gain.linearRampToValueAtTime(0.0001, t + dur); } else g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(lp); lp.connect(g); g.connect(AU.wet); g.connect(AU.out); o.start(t); o.stop(t + dur + 0.05);
}
function playBars() {
  const chords = [[45, 52, 57, 60, 64], [41, 48, 57, 60, 65], [48, 55, 60, 64, 67], [43, 50, 59, 62, 67]];
  while (AU.next < AU.ctx.currentTime + 1.4) {
    const c = chords[AU.bar++ % 4], t = AU.next;
    c.forEach((m, k) => { note(hz(m), t, 10, k ? 0.022 : 0.04, 'triangle', 2.8, 900, true); note(hz(m) * 1.003, t, 10, 0.007, 'sawtooth', 3.2, 520, true); });
    for (let k = 0; k < 6; k++) if (Math.random() < 0.75) note(hz(c[1 + Math.floor(Math.random() * 4)] + 24), t + 0.4 + k * 1.1 + Math.random() * 0.3, 2.6, 0.018, 'sine', 0.01, 6000);
    AU.next += 7;
  }
}
function chime(v, gain = 0.6) {
  if (!AU.on || !AU.ctx || Number.isNaN(v)) return;
  const t = AU.ctx.currentTime;
  if (gain < 0.3 && t - AU.last < 0.09) return;
  AU.last = t;
  const f = hz(SCALE5[clamp(Math.round(((v - 0.5) / 4.5) * (SCALE5.length - 1)), 0, SCALE5.length - 1)] + 12);
  note(f, t, 1.5, 0.09 * gain, 'sine', 0.006, 9000); note(f * 2.01, t, 0.7, 0.03 * gain, 'sine', 0.004, 9000);
}

// ============================================================ controls of the live tools
function bindLive() {
  $('#hPlay').onclick = () => { if (!HI.play && HI.t >= RAT.months) historyReset(); HI.play = !HI.play; historyPanel(); };
  $('#hT').oninput = () => { const t = +$('#hT').value; HI.play = false; historySeek(t, Math.abs(t - HI.t) < 3); historyPanel(); };
  $('#hSpeed').onclick = (e) => { const b = e.target.closest('[data-sp]'); if (!b) return; HI.speed = +b.dataset.sp; $$('#hSpeed button').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); };
  $('#race').onclick = (e) => { const rw = e.target.closest('[data-hfilm]'); if (!rw) return; const i = +rw.dataset.hfilm; S.focus = S.focus === i ? -1 : i; refreshLinks(); if (S.focus >= 0) toast(`${MV.name[i]}: ${fmt(HI.cnt[i])} lượt chấm tính đến ${$('#hDate').textContent}.`); };
  $('#paRide').onclick = ridePath;
  $('#paSwap').onclick = () => { [PA.a, PA.b] = [PA.b, PA.a]; setPath(); };
  $('#paRand').onclick = () => { const p = CAND.filter((i) => MV.n[i] >= 60 && inGraph(i)), r = () => p[Math.floor(Math.random() * p.length)]; PA.a = r(); do PA.b = r(); while (PA.b === PA.a); setPath(); };
  bindSearch($('#pa'), $('#pas'), (i) => { PA.a = i; setPath(); return MV.name[i]; }, inGraph);
  bindSearch($('#pb'), $('#pbs'), (i) => { PA.b = i; setPath(); return MV.name[i]; }, inGraph);
  for (const id of ['pa', 'pb']) $('#' + id).addEventListener('focus', (e) => e.target.select());
  $('#trGo').onclick = () => { if (!TR.run && TR.ep >= TR.stop) TR.stop = TR.ep + 40; TR.run = !TR.run; trainPanel(); };
  $('#trStep').onclick = () => { TR.run = false; if (TR.ep >= TR.stop) TR.stop = TR.ep + 10; trainSome(TR.ord.length - TR.pos); trainProject(); trainPanel(); };
  $('#trReset').onclick = () => { trainInit(); TR.stop = 45; TR.moved = true; TR.run = true; trainPanel(); };
  $('#trSpd').onclick = (e) => { const b = e.target.closest('[data-tsp]'); if (!b) return; TR.speed = +b.dataset.tsp; trainPanel(); };
  $('#trWatch').onchange = () => { TR.watch = +$('#trWatch').value; trainPanel(); };
  $('#trPre').onclick = (e) => { const b = e.target.closest('[data-pre]'); if (!b) return; TR.stop = 45; trainPreset(b.dataset.pre); TR.moved = true; };
  $('#trK').onchange = () => { TR.k = +$('#trK').value; TR.pre = ''; trainInit(); TR.stop = 45; TR.moved = true; TR.run = true; trainPanel(); };
  $('#trK').oninput = () => ($('#trKo').textContent = $('#trK').value);
  $('#trL').oninput = () => { TR.lr = +$('#trL').value / 1000; TR.pre = ''; trainPanel(); };
  $('#trR').oninput = () => { TR.lam = +$('#trR').value / 100; TR.pre = ''; trainPanel(); };
  $('#trPaint').onclick = (e) => { const b = e.target.closest('[data-pt]'); if (b) { TR.paint = b.dataset.pt; refreshLook(); trainPanel(); } };
  $('#qzMode').onclick = (e) => { const b = e.target.closest('[data-tm]'); if (b) { QZ.teams = +b.dataset.tm; quizStart(); } };
  $('#qzPool').onclick = (e) => { const b = e.target.closest('[data-qp]'); if (b) { QZ.pool = b.dataset.qp; quizStart(); } };
  $('#qzBody').onclick = (e) => {
    const p = e.target.closest('[data-pick]');
    if (p) quizPick(+p.dataset.pick);
    else if (e.target.id === 'qzNext') { QZ.round++; if (QZ.teams === 2) QZ.turn = 1 - QZ.turn; quizNext(); }
    else if (e.target.id === 'qzAgain') quizStart();
  };
}
