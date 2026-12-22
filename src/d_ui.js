// ============================================================ app state
const S = {
  view: 'galaxy', layoutKey: '', colorMode: 'cluster',
  filters: { genres: new Set(), genreMode: 'any', tag: '', y0: YEAR0, y1: YEAR1, rmin: 0, nmin: 0 },
  wrOn: false, wrM: 27, wrGenre: '', popTab: 'wr', genreSort: 'mean', recEra: 0,
  sel: null, hover: null, simMode: 'cen', nicheSim: 'cowatch', persona: -1, panel: null,
  quickDeck: 'pop', quickSeed: 1,
  ratings: new Map(), demo: null, name: '', focus: -1, spinPref: true,
  sky: null,       // one viewer's films, drawn as a constellation: { k, map: movie -> stars, top: [movies joined by lines] }
  path: null,      // the way between two films: { nodes: [movies], sims: [...] }
  duel: null,      // the two films of the current quiz round
  cmp: null,       // two films being compared side by side: { a, b }
};
const NMIN_STEPS = [0, 1, 2, 3, 5, 8, 10, 15, 20, 30, 50, 100, 150];
const CAM_PRESET = {
  hero: { t: [0, -1, 0], yaw: 0.35, pitch: 0.3, dist: 78 },
  galaxy: { t: [0, 0, 0], yaw: 0.75, pitch: 0.4, dist: 86 },
  genres: { t: [0, -1, -2], yaw: 0, pitch: 0.18, dist: 128 },
  timeline: { t: [0, -2, 0], yaw: 0, pitch: 0.1, dist: 118 },
  popularity: { t: [0, -1, 0], yaw: 0, pitch: 0.1, dist: 104 },
  distribution: { t: [0, 1, 0], yaw: 0.22, pitch: 0.2, dist: 90 },
  matrix: { t: [0, 0, 0], yaw: 0, pitch: 0, dist: 98 },
  audience: { t: [0, 0, 0], yaw: 0.6, pitch: 0.35, dist: 70 },
  history: { t: [0, 0, 0], yaw: 0.6, pitch: 0.42, dist: 92 },
  train: { t: [0, 0, 0], yaw: 0.35, pitch: 0.14, dist: 112 },
};
// charts are always shown whole: the camera stands just far enough away for them to fit beside the panels
const FLAT = new Set(['genres', 'timeline', 'popularity', 'distribution', 'matrix']);
function viewCam(view, base = CAM_PRESET[view]) {
  if (!FLAT.has(view) || !TGT.pos) return W <= 860 ? { ...base, dist: base.dist * 1.3 } : base;
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], see = (p) => { for (let j = 0; j < 3; j++) { lo[j] = Math.min(lo[j], p[j]); hi[j] = Math.max(hi[j], p[j]); } };
  for (let i = 0; i < N; i++) if (TGT.a[i] > 0.05) see(tgtPos(i));
  const d = decorFor(view);
  d.lines.forEach((l) => { see(l.a); see(l.b); }); d.labels.forEach((l) => l.p && see(l.p));
  freeAt = -9;
  const k = H / (2 * Math.tan(CAM.fov / 2)), c = lo.map((v, j) => (v + hi[j]) / 2), dot = (v, a) => v[0] * a[0] + v[1] * a[1] + v[2] * a[2];
  const cp = Math.cos(base.pitch), sp = Math.sin(base.pitch), cy = Math.cos(base.yaw), sy = Math.sin(base.yaw), F = [-cp * sy, -sp, -cp * cy], R = [cy, 0, -sy], U = [-sp * sy, cp, -sp * cy];
  const fit = (f) => {
    const hw = (f[2] - f[0]) / 2 - (W <= 860 ? 12 : 34), hh = (f[3] - f[1]) / 2 - 24;
    if (hw < 60 || hh < 60) return 999;
    let d = 60;
    for (let q = 0; q < 8; q++) { const v = [q & 1 ? hi[0] : lo[0], q & 2 ? hi[1] : lo[1], q & 4 ? hi[2] : lo[2]].map((x, j) => x - c[j]), z = dot(v, F); d = Math.max(d, (Math.abs(dot(v, R)) * k) / hw - z, (Math.abs(dot(v, U)) * k) / hh - z); }
    return d;
  };
  // in a presentation the chart goes beside the caption, or above it when that lets it be clearly larger
  let f = freeArea(), dist = fit(f);
  ABOVE = false;
  const card = document.body.classList.contains('touring') && $('#tCard').getBoundingClientRect();
  if (card && card.width) { const g = [8, f[1], f[2], card.top - 8], d2 = fit(g); if (d2 < dist * 0.88) { f = g; dist = d2; ABOVE = true; } }
  dist = Math.min(dist, W <= 860 ? 330 : 230);
  const up = W <= 860 ? 0 : (((f[1] + f[3]) / 2 - H / 2) * dist) / k;                                      // the free part is not centred vertically either
  return { t: c.map((v, j) => v + U[j] * up), yaw: base.yaw, pitch: base.pitch, dist };
}
let ABOVE = false;
const SPIN_VIEWS = new Set(['galaxy', 'audience', 'history', 'train']);
const SPATIAL = new Set(['galaxy', 'genres', 'timeline', 'popularity']);       // views where a film can be chosen and linked
const VIEW_TITLE = { galaxy: 'Thiên hà vị giác', genres: 'Chòm sao thể loại', timeline: 'Dòng thời gian', popularity: 'Độ phổ biến và điểm',
  distribution: 'Phân phối điểm', matrix: 'Ma trận thưa', audience: 'Nhóm khán giả', history: 'Lịch sử chấm phim', train: 'Phòng huấn luyện' };

// ============================================================ animation of positions and looks
const MORPH = { on: false, t0: 0, dur: 1, from: null, to: null, ufrom: null, uto: null, stag: null };
const TGT = { a: null, s: null, c: null, ua: null, us: null, uc: null, pos: null, upos: null };
let VIS_DIRTY = true;
function startMorph(mpos, upos, dur) {
  if (!MORPH.stag) MORPH.stag = new Float32Array(N + USERS.length).map((_, k) => rnd(k, 11));
  MORPH.from = MOV.pos.slice(); MORPH.to = mpos; MORPH.ufrom = USR.pos.slice(); MORPH.uto = upos;
  TGT.pos = mpos; TGT.upos = upos;
  MORPH.t0 = performance.now(); MORPH.dur = REDUCED ? 1 : dur * 1000; MORPH.on = true;
}
function stepMorph(now) {
  if (!MORPH.on) return false;
  const T = (now - MORPH.t0) / MORPH.dur;
  const go = (from, to, dst, n, off) => {
    for (let i = 0; i < n; i++) {
      const k = ease(clamp((T - MORPH.stag[i + off] * 0.3) / 0.7, 0, 1));
      for (let j = 0; j < 3; j++) dst[i * 3 + j] = from[i * 3 + j] + (to[i * 3 + j] - from[i * 3 + j]) * k;
    }
  };
  go(MORPH.from, MORPH.to, MOV.pos, N, 0); go(MORPH.ufrom, MORPH.uto, USR.pos, USERS.length, N);
  MOV.push('aPos'); USR.push('aPos');
  if (T >= 1) MORPH.on = false;
  return true;
}
function findHot() {
  HOT.clear();
  if (!SPATIAL.has(S.view)) return;
  if (S.path) S.path.nodes.forEach((i) => HOT.add(i));
  else if (S.cmp) { HOT.add(S.cmp.a); HOT.add(S.cmp.b); }
  else if (S.duel) S.duel.forEach((i) => HOT.add(i));
  else if (S.sel && S.sel.type === 'movie') { HOT.add(S.sel.i); simList(S.sel.i).list.forEach(([j]) => HOT.add(j)); }
  else if (mine()) { for (const i of activeRatings().keys()) HOT.add(i); RECS.slice(0, 8).forEach((r) => HOT.add(r.j)); }
}
// the visitor's own constellation is on show
const mine = () => S.panel === 'rec' && SPATIAL.has(S.view) && !S.sky && activeRatings().size > 0;
function frameMine() {
  const P = [...activeRatings().keys(), ...RECS.slice(0, 5).map((r) => r.j)].map(tgtPos);
  if (!mine() || P.length < 2) return;
  freeAt = -9;
  const c = middle(P); flyTo({ t: c, dist: fitDist(P, c, 42, 104) }, 1.4);
}
let PASS_CNT = 0;
function refreshLook() {
  const o = [0, 0, 0, 0, 0];
  findHot();
  TGT.a = new Float32Array(N); TGT.s = new Float32Array(N); TGT.c = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) { movieLook(S.view, i, o); TGT.a[i] = o[0]; TGT.s[i] = o[1]; TGT.c.set([o[2], o[3], o[4]], i * 3); }
  const U = USERS.length;
  TGT.ua = new Float32Array(U); TGT.us = new Float32Array(U); TGT.uc = new Float32Array(U * 3);
  for (let k = 0; k < U; k++) { userLook(S.view, k, o); TGT.ua[k] = o[0]; TGT.us[k] = o[1]; TGT.uc.set([o[2], o[3], o[4]], k * 3); }
  VIS_DIRTY = true;
  PASS_CNT = filtersActive() ? countPassing() : N;
  $('#fCount').textContent = filtersActive() ? `Đang làm nổi ${fmt(PASS_CNT)} / ${fmt(N)} phim` : `${fmt(N)} phim, ${fmt(USERS.length)} người xem`;
}
function countPassing() { let c = 0; for (let i = 0; i < N; i++) if (passes(i)) c++; return c; }
function stepLook(dt) {
  if (!VIS_DIRTY) return;
  const k = 1 - Math.exp(-dt * 7);
  let d = 0;
  const go = (set, ta, ts, tc, n) => {
    for (let i = 0; i < n; i++) {
      const da = ta[i] - set.alpha[i], ds = ts[i] - set.size[i];
      set.alpha[i] += da * k; set.size[i] += ds * k;
      d = Math.max(d, Math.abs(da), Math.abs(ds));
      for (let j = 0; j < 3; j++) { const dc = tc[i * 3 + j] - set.col[i * 3 + j]; set.col[i * 3 + j] += dc * k; if (dc > d || -dc > d) d = Math.abs(dc); }
    }
    set.push('aAlpha'); set.push('aSize'); set.push('aCol');
  };
  go(MOV, TGT.a, TGT.s, TGT.c, N); go(USR, TGT.ua, TGT.us, TGT.uc, USERS.length);
  if (d < 0.002) VIS_DIRTY = false;
}

// ============================================================ views
let DECOR_LABELS = [], SEL_LABELS = [], REC_LABELS = [], PLACED = [];
function applyView(view, { cam = true, instant = false } = {}) {
  if (!VIEWS.includes(view)) view = 'galaxy';
  // leaving a view also leaves the tool that belongs to it
  if (view !== 'history' && S.panel === 'hist') hidePanels();
  if (view !== 'train' && S.panel === 'train') hidePanels();
  if (view !== 'galaxy') S.sky = null;
  if (!SPATIAL.has(view)) { S.path = null; S.duel = null; S.cmp = null; S.focus = -1; if (S.panel === 'path' || S.panel === 'quiz' || S.panel === 'cmp') hidePanels(); }
  if (S.sel && ((S.sel.type === 'user' && view !== 'audience' && !S.sky) || (S.sel.type === 'movie' && !SPATIAL.has(view)))) { S.sel = null; if (S.panel === 'right') hidePanels(); }
  const key = layoutKey(view), changed = key !== S.layoutKey || !TGT.pos;
  S.view = view; S.layoutKey = key;
  $$('#views button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.v === view)));
  if (changed || instant) startMorph(layoutMovies(view), layoutUsers(view), instant ? 0.01 : 2.0);
  refreshLook();
  QUAD.target = view === 'matrix' ? 1 : 0;
  refreshDecor();
  if (cam) flyTo(viewCam(view), instant ? 0.01 : 2.1);
  CAM.spin = S.spinPref && SPIN_VIEWS.has(view);
  renderViewInfo();
  refreshLinks();
  markDock(); updateHash();
  if (typeof updateHud === 'function') updateHud(true);
}
function refreshDecor() {
  const d = decorFor(S.view);
  L_DECOR.set(d.lines); L_DECOR.alpha = 0; L_DECOR.target = 1;
  DECOR_LABELS = d.labels;
  NEB.target = S.view === 'galaxy' || S.view === 'history' ? (S.sky || S.path || S.cmp || mine() ? 0.45 : S.sel || S.duel ? 0.7 : 1) : S.view === 'train' ? 0.25 : 0;
}
function layoutKey(view) { return view === 'popularity' ? `popularity:${S.wrOn}:${S.wrM}` : view === 'history' ? 'galaxy' : view; }
function relayout(dur = 1.2) { S.layoutKey = layoutKey(S.view); startMorph(layoutMovies(S.view), layoutUsers(S.view), dur); refreshDecor(); refreshLinks(); }
// everything that depends on what is chosen: brightness, guide labels, links
function refreshFocus() { refreshLook(); refreshDecor(); refreshLinks(); }

// ============================================================ labels on top of the 3D scene
const labPool = [], labSize = new Map();
if (document.fonts && document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', () => labSize.clear());      // widths change when the font arrives
let FREE = [0, 0, 0, 0], freeAt = -9;
function freeArea() {
  if (Math.abs(TIME - freeAt) < 0.3) return FREE;
  freeAt = TIME;
  FREE = [8, 8, W - 8, H - 8];
  for (const e of $$('claude-header,#left,#dock,#scrub,#tBar,#tCard,.drawer,#tNotes')) {
    const r = e.getBoundingClientRect();
    if (!r.width || getComputedStyle(e).visibility === 'hidden') continue;
    if (e.id === 'tNotes' && r.left > W / 2 && r.left - FREE[0] < 640) continue;          // no room to spare: notes may lie over the picture
    if (r.width > W * 0.6 || e.id === 'dock' || e.id === 'tBar' || e.id === 'scrub') { if (r.top < H / 3) FREE[1] = Math.max(FREE[1], r.bottom + 6); else FREE[3] = Math.min(FREE[3], r.top - 6); }
    else if (r.left < W / 2) FREE[0] = Math.max(FREE[0], r.right + 8); else FREE[2] = Math.min(FREE[2], r.left - 8);
  }
  return FREE;
}
function nearLabels() {
  if (!SPATIAL.has(S.view) || TOUR.on || CAM.photo || document.body.classList.contains('hero')) return [];
  const fAct = filtersActive(), narrow = fAct && PASS_CNT > 0 && PASS_CNT <= 55;
  if (CAM.dist >= 62 && !narrow) return [];
  const skip = new Set();
  for (const l of SEL_LABELS) if (l.i != null) skip.add(l.i);
  for (const l of REC_LABELS) if (l.i != null) skip.add(l.i);
  const f = freeArea(), tx = CAM.t[0], ty = CAM.t[1], tz = CAM.t[2];
  const rad = narrow ? 9999 : CAM.dist * 0.92, rad2 = rad * rad;
  const close = CAM.dist < 36;
  const cand = [];
  for (let i = 0; i < N; i++) {
    if (MOV.alpha[i] < 0.14 || skip.has(i)) continue;
    const x = MOV.pos[i * 3], y = MOV.pos[i * 3 + 1], z = MOV.pos[i * 3 + 2];
    const d2 = (x - tx) ** 2 + (y - ty) ** 2 + (z - tz) ** 2;
    if (d2 > rad2) continue;
    const s = toScreen(x, y, z);
    if (!s || s[0] < f[0] + 12 || s[0] > f[2] - 12 || s[1] < f[1] + 16 || s[1] > f[3] - 12) continue;
    const d = Math.sqrt(d2), pop = Math.log10(MV.n[i] + 1);
    const sc = narrow ? pop * 3 + (MV.n[i] ? MV.mean[i] : 0) - d * 0.04 : close ? -d + pop * 1.1 : -d * 0.72 + pop * 5.2;
    cand.push([i, sc]);
  }
  cand.sort((a, b) => b[1] - a[1]);
  return cand.slice(0, 22).map(([i]) => {
    const nm = MV.name[i].length > 26 ? MV.name[i].slice(0, 25) + '…' : MV.name[i];
    const tag = MV.n[i] ? ` · ${fmt(MV.mean[i], 1)}★` : ' · 0 lượt';
    return { i, t: nm + tag, c: 'near', dot: GC[MV.prim[i]], pri: 4.5, clickMovie: i };
  });
}
function placeLabels() {
  const all = DECOR_LABELS.concat(REC_LABELS, SEL_LABELS, nearLabels()), items = [];
  for (const l of all) {
    let p = l.p;
    if (l.i != null) { if (MOV.alpha[l.i] < 0.12) continue; p = [MOV.pos[l.i * 3], MOV.pos[l.i * 3 + 1], MOV.pos[l.i * 3 + 2]]; }
    else if (l.u != null) { if (USR.alpha[l.u] < 0.08) continue; p = [USR.pos[l.u * 3], USR.pos[l.u * 3 + 1], USR.pos[l.u * 3 + 2]]; }
    const s = toScreen(p[0], p[1], p[2]);
    if (!s || s[0] < -80 || s[0] > W + 80 || s[1] < -30 || s[1] > H + 30) continue;
    items.push([l, s]);
  }
  items.sort((a, b) => b[0].pri - a[0].pri || a[1][2] - b[1][2]);
  const boxes = [], fade = L_DECOR.alpha;
  let used = 0;
  PLACED = [];
  for (const [l, s] of items) {
    if (used >= 90) break;
    let el = labPool[used];
    if (!el) { el = document.createElement('div'); $('#labels').appendChild(el); labPool.push(el); }
    const key = (l.c || '') + '|' + (l.no || '') + '|' + l.t + '|' + (l.s || '') + '|' + (l.clickMovie ?? '');
    if (el.dataset.k !== key) {
      el.dataset.k = key; el.className = 'lab ' + (l.c || '');
      el.textContent = '';
      if (l.no) { const b = document.createElement('b'); b.textContent = l.no; el.appendChild(b); }
      el.appendChild(document.createTextNode(l.t));
      if (l.s) { const sm = document.createElement('small'); sm.textContent = l.s; el.appendChild(sm); }
      el.style.color = l.col || '';
      if (l.dot) el.style.setProperty('--c', `rgb(${l.dot.map((v) => Math.round(v * 255)).join(',')})`);
      if (l.clickMovie != null) { el.dataset.movie = String(l.clickMovie); el.title = `${MV.name[l.clickMovie]} (${yearTxt(l.clickMovie)}) — bấm để mở chi tiết`; }
      else { delete el.dataset.movie; el.title = ''; }
    }
    let sz = labSize.get(key);
    if (!sz) { el.style.display = 'block'; sz = [el.offsetWidth, el.offsetHeight]; labSize.set(key, sz); }
    const mid = l.p && (l.c === 'tick' || l.c === 'axis'), f = (l.c === 'axis' && S.view === 'train') || l.pri >= 9 ? freeArea() : null, x0 = s[0] - sz[0] / 2, y0 = mid ? s[1] - sz[1] / 2 : s[1] - sz[1] - (l.i != null || l.u != null ? 10 : 0);
    if (f && l.pri >= 9 && (s[0] < f[0] - 60 || s[0] > f[2] + 60)) continue;      // the star itself is behind a panel
    const x = f ? clamp(x0, f[0], Math.max(f[0], f[2] - sz[0])) : x0;
    let y = f ? clamp(y0, f[1], f[3] - sz[1]) : y0;
    let box = [x - 3, y - 2, x + sz[0] + 3, y + sz[1] + 2];
    const hits = (q) => boxes.some((b) => q[0] < b[2] && q[2] > b[0] && q[1] < b[3] && q[3] > b[1]);
    if (hits(box)) {
      if (l.pri < 9) continue;
      if (l.i != null) for (const dy of [sz[1] + 24, -sz[1] - 6, 2 * sz[1] + 30]) { const q = [box[0], box[1] + dy, box[2], box[3] + dy]; if (!hits(q)) { y += dy; box = q; break; } }
    }
    boxes.push(box);
    const o = l.i != null || l.u != null || DECOR_LABELS.indexOf(l) < 0 ? 1 : fade;
    el.style.display = 'block'; el.style.opacity = o;
    el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
    PLACED.push({ l, x, y, w: sz[0], h: sz[1], o });
    used++;
  }
  for (let k = used; k < labPool.length; k++) if (labPool[k].style.display !== 'none') labPool[k].style.display = 'none';
}

// ============================================================ selection, links and rings
const bits = (x) => { let c = 0; while (x) { x &= x - 1; c++; } return c; };
function contentSimilar(i, k = 10) {
  const mi = MV.mask[i], out = [];
  for (const j of CAND) {
    if (j === i || MV.n[j] < 20) continue;
    const inter = bits(mi & MV.mask[j]);
    if (!inter) continue;
    const jac = inter / bits(mi | MV.mask[j]);
    out.push([j, jac, jac * 2 + (MV.wr[j] - 3.5)]);
  }
  return out.sort((a, b) => b[2] - a[2]).slice(0, k).map(([j, jac]) => [j, jac]);
}
function simList(i) {
  const nb = NB.get(i);
  if (nb && nb.cen) return { list: S.simMode === 'cos' ? nb.cos : nb.cen, kind: 'pop' };
  if (nb && nb.rec && nb.rec.length) return { list: nb.rec.slice(0, 10), kind: 'rec' };
  if (S.nicheSim !== 'content' && typeof liveCoWatchSimilar === 'function' && RAT.done && MV.n[i] >= 1) {
    const cw = liveCoWatchSimilar(i, 10);
    if (cw && cw.list.length) return { list: cw.list, kind: 'cowatch', voters: cw.voters };
  }
  return { list: contentSimilar(i), kind: 'content' };
}
const curPos = (i) => [MOV.pos[i * 3], MOV.pos[i * 3 + 1], MOV.pos[i * 3 + 2]];
const tgtPos = (i) => (TGT.pos ? [TGT.pos[i * 3], TGT.pos[i * 3 + 1], TGT.pos[i * 3 + 2]] : curPos(i));
function refreshLinks() {
  const segs = [];
  SEL_LABELS = [];
  if (S.sel && S.sel.type === 'movie' && MOV.alpha[S.sel.i] > 0.02 && SPATIAL.has(S.view)) {
    const i = S.sel.i, a = curPos(i), { list } = simList(i);
    list.forEach(([j, s], k) => {
      segs.push({ a, b: curPos(j), c: [1, 0.36, 0.38, 0.9], c2: [0.36, 0.89, 0.82, 0.95], w: 1.4 + s * 3.5, f: 2 });
      if (k < 6) SEL_LABELS.push({ i: j, t: MV.name[j], c: 'nb', pri: 7 - k * 0.1 });
    });
    SEL_LABELS.push({ i, t: MV.name[i], s: `${yearTxt(i)} · ${fmt(MV.n[i])} lượt · ${fmt(MV.mean[i], 2)}`, c: 'sel', pri: 10 });
  }
  if (S.cmp && SPATIAL.has(S.view)) {
    const { a, b } = S.cmp;
    segs.push({ a: curPos(a), b: curPos(b), c: [1, 0.88, 0.54, 0.95], c2: [0.36, 0.89, 0.82, 0.95], w: 3.4, f: 1.8 });
    SEL_LABELS.push({ i: a, no: 'A', t: MV.name[a], s: `${yearTxt(a)} · ${fmt(MV.mean[a], 2)}★`, c: 'step', pri: 10 });
    SEL_LABELS.push({ i: b, no: 'B', t: MV.name[b], s: `${yearTxt(b)} · ${fmt(MV.mean[b], 2)}★`, c: 'step', pri: 10 });
  }
  if (S.focus >= 0) SEL_LABELS.push({ i: S.focus, t: MV.name[S.focus], c: 'sel', pri: 10 });
  if (S.duel) S.duel.forEach((i) => SEL_LABELS.push({ i, t: MV.name[i], c: 'sel', pri: 10 }));
  if (S.sel && S.sel.type === 'user' && S.view === 'audience') {
    const u = USERS[S.sel.k];
    SEL_LABELS.push({ u: S.sel.k, t: `Người xem #${u[0]}`, s: META.personas[u[3]].label, c: 'sel', pri: 10 });
  }
  L_LINK.set(segs); L_LINK.target = segs.length ? 1 : 0; if (segs.length && L_LINK.alpha < 0.05) L_LINK.alpha = 0.05;
  refreshRecLinks(); refreshPathLinks();
}
// constellation figures: the viewer's own rated films, or those of one of the 610 viewers
function refreshRecLinks() {
  const segs = [];
  REC_LABELS = [];
  const own = mine(), join = (ids, col, w) => starLines(ids).forEach(([a, b]) => segs.push({ a: curPos(a), b: curPos(b), c: col, w }));
  const title = (ids, t) => {
    const m = ids.reduce((s, i) => { const p = tgtPos(i); return [s[0] + p[0] / ids.length, Math.max(s[1], p[1]), s[2] + p[2] / ids.length]; }, [0, -99, 0]);
    REC_LABELS.push({ p: [m[0], m[1] + 7, m[2]], t, c: 'sky', pri: 11 });
  };
  if (S.sky && S.view === 'galaxy') {
    join(S.sky.top, [1, 0.9, 0.66, 0.85], 2);
    S.sky.top.slice(0, 9).forEach((i, k) => REC_LABELS.push({ i, t: MV.name[i], c: 'you', pri: 7 - k * 0.1 }));
    if (S.sky.top.length > 1) title(S.sky.top, `Chòm sao của người xem #${USERS[S.sky.k][0]}`);
  } else if (own) {
    const rated = activeRatings(), ids = [...rated.keys()];
    if (ids.length > 1) { join(ids, [1, 0.88, 0.54, 0.95], 2.4); title(ids, S.demo ? 'Chòm sao ví dụ' : S.name ? `Chòm sao của ${S.name}` : 'Chòm sao của bạn'); }
    for (const i of ids) REC_LABELS.push({ i, t: MV.name[i], c: 'you', pri: 8 });
    RECS.slice(0, 8).forEach((r, k) => {
      if (r.why >= 0) segs.push({ a: curPos(r.why), b: curPos(r.j), c: [0.36, 0.89, 0.82, 0.25], c2: [0.36, 0.89, 0.82, 0.75], w: 1.3, f: 2 });
      if (k < 5) REC_LABELS.push({ i: r.j, t: MV.name[r.j], c: 'rec', pri: 7 });
    });
  }
  L_REC.set(segs); L_REC.target = segs.length ? 1 : 0; if (segs.length && L_REC.alpha < 0.05) L_REC.alpha = 0.05;
}
function refreshPathLinks() {
  const segs = [];
  if (S.path && SPATIAL.has(S.view)) {
    const n = S.path.nodes;
    n.forEach((i, k) => {
      SEL_LABELS.push({ i, no: String(k + 1), t: MV.name[i], c: 'step', pri: 10 });
      if (k) segs.push({ a: curPos(n[k - 1]), b: curPos(i), c: [1, 0.86, 0.48, 1], w: 4.5, f: 1.5 });
    });
  }
  L_PATH.set(segs); L_PATH.target = segs.length ? 1 : 0; if (segs.length && L_PATH.alpha < 0.05) L_PATH.alpha = 0.05;
}
function updateRings() {
  const R = [], add = (p, col, size, a) => R.push([p, col, size, a]), pulse = 0.85 + 0.15 * Math.sin(TIME * 3), sp = SPATIAL.has(S.view);
  const gold = [1, 0.88, 0.54], teal = [0.36, 0.89, 0.82], red = [1, 0.35, 0.37], white = [1, 1, 1];
  if (S.panel === 'rec' && sp) {
    for (const [i] of activeRatings()) add(curPos(i), gold, 1.7, 0.85);
    RECS.slice(0, 8).forEach((r) => add(curPos(r.j), teal, 1.5, 0.8 * pulse));
  }
  if (S.sky && S.view === 'galaxy') S.sky.top.slice(0, 9).forEach((i) => add(curPos(i), gold, 1.5, 0.7));
  if (S.sel && S.sel.type === 'movie' && sp) {
    simList(S.sel.i).list.forEach(([j]) => add(curPos(j), teal, 1.1, 0.55));
    add(curPos(S.sel.i), red, 2.6, pulse);
  }
  if (S.path && sp) S.path.nodes.forEach((i, k) => add(curPos(i), gold, k && k < S.path.nodes.length - 1 ? 1.8 : 2.6, 0.95));
  if (S.cmp && sp) { add(curPos(S.cmp.a), gold, 2.8, pulse); add(curPos(S.cmp.b), teal, 2.8, pulse); }
  if (S.duel && sp) S.duel.forEach((i, k) => add(curPos(i), k ? teal : gold, 2.8, pulse));
  if (S.view === 'train' && typeof TR !== 'undefined' && TR.watch >= 0) add(curPos(TR.watch), gold, 2.5, pulse);
  if (S.sel && S.sel.type === 'user' && S.view === 'audience') add([USR.pos[S.sel.k * 3], USR.pos[S.sel.k * 3 + 1], USR.pos[S.sel.k * 3 + 2]], white, 2.4, pulse);
  if (S.focus >= 0) add(curPos(S.focus), white, 2.4, pulse);
  if (S.hover) {
    const h = S.hover;
    add(h.type === 'movie' ? curPos(h.i) : [USR.pos[h.k * 3], USR.pos[h.k * 3 + 1], USR.pos[h.k * 3 + 2]], white, 1.8, 0.75);
  }
  if (typeof BURSTS !== 'undefined') {
    for (const b of BURSTS) {
      const k = clamp(b.t / b.dur, 0, 1);
      add(b.p, b.c, 1.5 + ease(k) * 5.8, (1 - k) * (1 - k) * 0.92);
    }
  }
  const n = Math.min(R.length, RINGS.n);
  for (let k = 0; k < n; k++) {
    const [p, c, s, a] = R[k];
    RINGS.pos.set(p, k * 3); RINGS.col.set(c, k * 3); RINGS.size[k] = s; RINGS.alpha[k] = a;
  }
  RINGS.count = n;
  if (n) ['aPos', 'aCol', 'aSize', 'aAlpha'].forEach((x) => RINGS.push(x));
}

function selectMovie(i, { fly = true, panel = true } = {}) {
  if (i == null || i < 0) return;
  leaveHero();
  if (typeof stopCruise === 'function') stopCruise(true);
  S.sky = null; S.path = null; S.duel = null; S.cmp = null; S.focus = -1;
  S.sel = { type: 'movie', i };
  if (!SPATIAL.has(S.view)) { S.sel = null; applyView('galaxy', { cam: false }); S.sel = { type: 'movie', i }; }
  if (panel) renderMovie(i);
  refreshFocus();
  if (typeof spawnBurst === 'function' && SPATIAL.has(S.view)) spawnBurst(tgtPos(i), [1, 0.36, 0.38]);
  if (fly) flyTo(frameMovie(i), 1.5);
  updateHash();
}
// camera target and distance that show a film together with the neighbours that carry a label
function frameMovie(i) {
  const p = tgtPos(i), P = [p, ...simList(i).list.slice(0, 6).map(([j]) => tgtPos(j))], m = middle(P), c = p.map((v, j) => lerp(v, m[j], 0.85));
  freeAt = -9;
  return { t: c, dist: fitDist(P, c, 34, 96) };
}
function focusMovie(i) {
  if (i < 0) return;
  leaveHero();
  if (!SPATIAL.has(S.view)) applyView('galaxy', { cam: false });
  S.focus = i; refreshLinks();
  if (typeof spawnBurst === 'function') spawnBurst(tgtPos(i), [0.36, 0.89, 0.82]);
  flyTo({ t: tgtPos(i), dist: Math.min(Math.max(CAM.dist * 0.55, 30), 46) }, 1.4);
}
function selectUser(k) {
  if (typeof stopCruise === 'function') stopCruise(true);
  S.sel = { type: 'user', k }; S.focus = -1; S.sky = null; S.cmp = null;
  renderUser(k); refreshLinks();
  if (S.view === 'audience') {
    const p = [TGT.upos[k * 3], TGT.upos[k * 3 + 1], TGT.upos[k * 3 + 2]];
    if (typeof spawnBurst === 'function') spawnBurst(p, [1, 1, 1]);
    flyTo({ t: p, dist: Math.min(CAM.dist, 50) }, 1.3);
  }
  updateHash();
}
function skyOf(k) {
  const map = new Map();
  for (let j = RAT.us[k]; j < RAT.us[k + 1]; j++) map.set(RAT.i[j], RAT.r[j]);
  return { k, map, top: [...map].sort((a, b) => b[1] - a[1] || MV.n[b[0]] - MV.n[a[0]]).slice(0, 24).map((x) => x[0]) };
}
function frameSky() { freeAt = -9; const P = S.sky.top.map(tgtPos), c = middle(P); flyTo({ t: c, pitch: 0.42, dist: fitDist(P, c, 60, 124) }, 1.8); }
// light up every film one viewer has rated, and join their favourites into a figure
function showSky(k) {
  if (!RAT.done) { toast('Đang tải các lượt chấm…'); RAT.ready.then(() => showSky(k)); return; }
  S.path = null; S.duel = null; S.cmp = null; S.focus = -1;
  S.sky = skyOf(k); S.sel = { type: 'user', k };
  applyView('galaxy', { cam: false });
  renderUser(k); refreshFocus(); frameSky();
}
function clearSel() {
  const had = S.sky;
  S.sel = null; S.focus = -1; S.sky = null; S.path = null; S.duel = null; S.cmp = null;
  if (S.panel === 'right') hidePanels();
  refreshFocus(); updateHash();
  if (had) renderViewInfo();
}

// ============================================================ tools: the dock below, one panel at a time on the right
const PANELS = ['right', 'rec', 'ai', 'about', 'hist', 'train', 'path', 'quiz', 'cmp', 'tags', 'cat'];
const ICON = {
  hist: '<path d="M3.6 12a8.4 8.4 0 1 0 2.6-6.1"/><path d="M3.6 4.4v4.2h4.2"/><path d="M12 7.6V12l3 2"/>',
  train: '<circle cx="5" cy="6" r="2"/><circle cx="5" cy="18" r="2"/><circle cx="12" cy="12" r="2.3"/><circle cx="19" cy="6" r="2"/><circle cx="19" cy="18" r="2"/><path d="m6.6 7.4 3.6 3M6.6 16.6l3.6-3M13.8 10.4l3.6-3M13.8 13.6l3.6 3"/>',
  path: '<circle cx="5.5" cy="18" r="2.2"/><circle cx="18.5" cy="6" r="2.2"/><path d="M7.7 18H15a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h7.3"/>',
  cmp: '<rect x="3.5" y="5" width="7" height="14" rx="2"/><rect x="13.5" y="5" width="7" height="14" rx="2"/><path d="M10.5 12h3"/>',
  tags: '<path d="M4 11V5.5A1.5 1.5 0 0 1 5.5 4H11l8.5 8.5a1.5 1.5 0 0 1 0 2.1l-4.9 4.9a1.5 1.5 0 0 1-2.1 0z"/><circle cx="8.5" cy="8.5" r="1.2"/>',
  cat: '<rect x="3.5" y="4.5" width="4" height="4" rx="1"/><path d="M10 6.5h10.5"/><rect x="3.5" y="10" width="4" height="4" rx="1"/><path d="M10 12h10.5"/><rect x="3.5" y="15.5" width="4" height="4" rx="1"/><path d="M10 17.5h10.5"/>',
  rec: '<path d="m12 3.6 2.5 5.2 5.7.8-4.1 4 1 5.7-5.1-2.7-5.1 2.7 1-5.7-4.1-4 5.7-.8z"/>',
  quiz: '<path d="M7 4h10v4.6a5 5 0 0 1-10 0z"/><path d="M7 5.6H4.2c0 3 1.100 4.600 3.200 5M17 5.600h2.800c0 3-1.100 4.600-3.200 5M12 13.600V17M8.500 20h7M10 17h4"/>',
  ai: '<path d="M4 5.500h16V16h-9l-4.500 3.600V16H4z"/><path d="M8.500 9.300h7M8.500 12.300H13"/>',
  about: '<path d="M4 20h16.500M6.500 16.800v-5M11 16.800V7M15.500 16.800v-7.300M20 16.800V4.500"/>',
  sound: '<path d="M4 9.500v5h3.200l4.800 4V5.500l-4.800 4z"/><path d="M15.200 9a4.200 4.200 0 0 1 0 6M17.800 6.600a7.600 7.600 0 0 1 0 10.800"/>',
  photo: '<path d="M4 8h3.400L9 5.500h6L16.600 8H20v11H4z"/><circle cx="12" cy="13" r="3.400"/>',
};
const TOOLS = [
  ['hist', 'Lịch sử', 'Tua lại 22 năm chấm phim (L)', () => toolHistory()],
  ['train', 'Huấn luyện', 'Xem mô hình học trực tiếp (M)', () => toolTrain()],
  ['path', 'Nối phim', 'Đường đi giữa hai phim (P)', () => toolPath()],
  ['cmp', 'So sánh', 'So sánh trực tiếp hai bộ phim (C)', () => toolCompare()],
  ['tags', 'Tag', 'Khám phá cụm tag khán giả gắn (K)', () => toolTags()],
  ['cat', 'Danh mục', 'Duyệt toàn bộ 9.742 phim (B)', () => toolCatalog()],
  ['rec', 'Gu của bạn', 'Chấm phim, vẽ chòm sao của bạn (G)', () => togglePanel('rec', () => { S.demo = null; renderRec(); })],
  ['quiz', 'Đố vui', 'Phim nào điểm cao hơn? (Y)', () => toolQuiz()],
  ['ai', 'Trợ lý', 'Hỏi đáp dữ liệu thông minh (A)', () => togglePanel('ai', () => { if (typeof syncAiSettings === 'function') syncAiSettings(); setTimeout(() => $('#aiQ').focus(), 50); })],
  ['about', 'Mô hình', 'Quy trình và kết quả đánh giá (I)', () => togglePanel('about', renderAbout)],
  ['sound', 'Âm thanh', 'Nhạc nền và âm báo (O)', () => toolSound()],
  ['photo', 'Lưu ảnh', 'Lưu ảnh nét cao để đưa vào báo cáo', () => photo()],
];
function buildDock(ready) {
  $('#dock').innerHTML = TOOLS.filter(([id]) => ready.includes(id)).map(([id, t, tip]) => `<button id="t-${id}" data-tool="${id}" title="${tip}" aria-label="${t}: ${tip}" ${id === 'photo' ? '' : 'aria-pressed="false"'}><svg viewBox="0 0 24 24" aria-hidden="true">${ICON[id]}</svg><span>${t}</span></button>`).join('');
  $('#dock').onclick = (e) => { const b = e.target.closest('[data-tool]'); if (b) TOOLS.find((x) => x[0] === b.dataset.tool)[3](); };
}
function markDock() { for (const id of PANELS) { const b = $('#t-' + id); if (b) b.setAttribute('aria-pressed', String(S.panel === id)); } }
function hidePanels() {
  $('#scrub').hidden = true;
  for (const p of PANELS) $('#' + p).hidden = true;
  S.panel = null; document.body.classList.remove('paneled'); markDock();
}
function openPanel(id) {
  if (typeof stopCruise === 'function') stopCruise(true);
  for (const p of PANELS) $('#' + p).hidden = p !== id;
  S.panel = id; document.body.classList.add('paneled'); markDock();
  $('#scrub').hidden = id !== 'hist' || TOUR.on;
  refreshRecLinks(); refit();
}
// a chart keeps fitting when a panel opens or closes beside it
function refit() { if (!TOUR.on && FLAT.has(S.view) && !S.sel && !S.path && !S.duel && !S.cmp && S.focus < 0) flyTo(viewCam(S.view), 0.9); }
function closePanel() {
  const was = S.panel;
  hidePanels();
  if (was === 'hist' || was === 'train') applyView('galaxy');
  else {
    if (was === 'path' || was === 'quiz' || was === 'cmp') { S.path = null; S.duel = null; S.cmp = null; }
    if (was !== 'ai' && was !== 'about' && was !== 'tags' && was !== 'cat') S.focus = -1;
    refreshFocus();
    if ((was === 'path' || was === 'quiz' || was === 'rec' || was === 'cmp') && S.view === 'galaxy') flyTo(viewCam('galaxy'), 1.6);      // back to the whole galaxy
    else refit();
  }
}
function togglePanel(id, render) {
  leaveHero();
  if (S.panel === id) { closePanel(); return; }
  if (S.view === 'history' || S.view === 'train') applyView('galaxy');
  if (S.sel || S.sky || S.path || S.duel || S.cmp || S.focus >= 0) { S.sel = null; S.sky = null; S.path = null; S.duel = null; S.cmp = null; S.focus = -1; refreshFocus(); updateHash(); }
  if (['path', 'quiz', 'rec', 'cmp'].includes(S.panel) && S.view === 'galaxy') flyTo(viewCam('galaxy'), 1.4);
  openPanel(id); render && render();
}

// ============================================================ opening screen
function leaveHero(cam = true) {
  const b = document.body.classList;
  if (!b.contains('hero')) return;
  b.remove('hero'); CAM.idle = 0;
  if (cam) flyTo(viewCam(S.view), 1.8);
}
function goHero() { if (TOUR.on) tourEnd(); if (typeof stopCruise === 'function') stopCruise(true); hidePanels(); S.sel = null; S.sky = null; S.path = null; S.duel = null; S.cmp = null; S.focus = -1; applyView('galaxy', { cam: false }); document.body.classList.add('hero'); flyTo(CAM_PRESET.hero, 1.8); }

function starsHtml(i) {
  const r = activeRatings().get(i) || 0;
  return `<span class="stars" role="group" aria-label="Chấm điểm ${esc(MV.name[i])}" title="Bấm lần 2 vào cùng sao để chấm nửa sao">${[1, 2, 3, 4, 5].map((v) => {
    const full = v <= r, half = !full && v - 0.5 === r;
    return `<button data-rate="${i}" data-v="${v}" class="${full ? 'on' : ''}" style="${half ? 'color:var(--you);opacity:.55' : ''}" aria-label="${v} sao">${half ? '⯪' : '★'}</button>`;
  }).join('')}${r ? `<span class="star-half">${fmt(r, r % 1 ? 1 : 0)}</span>` : ''}</span>`;
}
function wrRank(i, m = META.wr.m) {
  if (MV.n[i] < m) return 0;
  const w = wrAt(i, m);
  let r = 1;
  for (const j of CAND) if (MV.n[j] >= m && wrAt(j, m) > w) r++;
  return r;
}
function renderMovie(i) {
  openPanel('right');
  const gs = genresOf(i), n = MV.n[i], rank = wrRank(i), sim = simList(i), h = MV.hist[i];
  const hmax = h ? Math.max(...h) : 0;
  const simHead = { pop: 'Phim được chấm giống nhất', rec: 'Phim được chấm giống nhất', cowatch: 'Phim cùng nhóm khán giả thích', content: 'Phim cùng thể loại được chấm cao' }[sim.kind];
  const simNote = {
    pop: S.simMode === 'cos' ? 'Cosine trên ma trận điểm, ô trống = 0, giữa các phim có từ 50 lượt (như báo cáo). Phim bom tấn ai cũng xem dễ lọt vào.' : 'Cosine sau khi trừ điểm trung bình của từng người, giữa các phim có từ 50 lượt: gợi ý bám gu hơn.',
    rec: 'Phim có 10 đến 49 lượt: cosine trừ trung bình trong nhóm phim có từ 10 lượt, đã hiệu chỉnh cho cặp phim có ít người cùng xem.',
    cowatch: `Phim hiếm (<10 lượt): tính trực tiếp từ ${fmt(sim.voters)} khán giả thật đã chấm phim này, cân bằng theo độ hiếm (IDF) để gợi ý sát gu thay vì lặp bom tấn.`,
    content: 'Phim chưa có dữ liệu đồng xem để so cosine, nên gợi ý dựa trên độ trùng thể loại và điểm WR.',
  }[sim.kind];
  const max = Math.max(...sim.list.map((x) => x[1]), 0.001);
  const std = MV.std[i], hiPct = MV.highPct[i];
  const polLabel = Number.isNaN(std) ? '' : std >= 1.15 ? 'Gây tranh cãi' : std <= 0.78 ? 'Đồng thuận cao' : 'Bình thường';
  const posterSrc = typeof posterSvg === 'function' ? posterSvg(i) : '';
  const badge = typeof movieBadge === 'function' ? movieBadge(i) : null;
  const ys = typeof yearStatsOf === 'function' ? yearStatsOf(i) : null;
  const gp = typeof genrePctOf === 'function' ? genrePctOf(i) : null;
  const clId = REGION_ID ? REGION_ID[i] : -1;
  const cl = clId >= 0 && META.constellations[clId] ? META.constellations[clId] : null;
  const ctxPills = [
    ys ? `<button class="ctx-pill" data-yearcat="${ys.year}" title="Mở tất cả ${fmt(ys.total)} phim năm ${ys.year} trong Danh mục">Năm ${ys.year}: hạng #${fmt(ys.rank)}/${fmt(ys.total)}</button>` : '',
    gp ? `<button class="ctx-pill" data-gencat="${gp.g}" title="Lọc & duyệt phim ${esc(gName(gp.g))}">Top ${gp.pct}% ${esc(gName(gp.g))}</button>` : '',
    cl ? `<button class="ctx-pill" data-const="${clId}" title="Bay tới vùng chòm sao">Chòm ${esc(cl.label)}</button>` : '',
  ].filter(Boolean).join('');
  const yrAll = MV.year[i] && typeof YEAR_IDX !== 'undefined' ? (YEAR_IDX.get(MV.year[i]) || []) : [];
  const yrPeers = yrAll.filter((j) => j !== i).slice(0, 6);
  const nicheToggle = n >= 1 && n < 10 && RAT.done && (sim.kind === 'cowatch' || sim.kind === 'content');
  $('#right').innerHTML = `<button class="x" data-close="right">Đóng</button>
    <div class="mv-head">
      ${posterSrc ? `<img id="mvPoster" class="mv-poster" src="${posterSrc}" alt="Poster ${esc(MV.name[i])}">` : ''}
      <div style="flex:1;padding-right:54px">
        <p class="kick" style="display:flex;align-items:center;gap:6px;flex-wrap:wrap"><span>${MV.learned[i] ? 'Phim' : 'Phim ít dữ liệu'} · ${esc(yearTxt(i))}</span>${badge ? `<span class="badge ${badge.cls}">${esc(badge.label)}</span>` : ''}</p>
        <h2 style="padding-right:0">${esc(MV.name[i])}</h2>
        <div class="gch">${gs.length ? gs.map((g) => `<span class="chip"><i style="background:${GENRE_COLORS[g]}"></i>${esc(gName(g))}</span>`).join('') : '<span class="chip">Không rõ thể loại</span>'}</div>
      </div>
    </div>
    ${ctxPills ? `<div class="ctx-row">${ctxPills}</div>` : ''}
    <p id="mvOv" class="mv-ov" hidden></p>
    <div class="stats"><div><b>${fmt(n)}</b><span>lượt chấm</span></div><div><b>${fmt(MV.mean[i], 2)}</b><span>điểm TB</span></div><div><b>${fmt(MV.wr[i], 2)}</b><span>điểm WR</span></div><div><b>${rank ? '#' + fmt(rank) : '–'}</b><span>hạng WR</span></div></div>
    ${!Number.isNaN(std) ? `<div class="stats t3" style="margin-top:-6px"><div><b>${fmt(std, 2)}</b><span>độ lệch σ</span></div><div><b>${fmt(hiPct, 0)}%</b><span>từ 4★</span></div><div><b style="font-size:13.5px;line-height:1.3;color:${std >= 1.15 ? 'var(--acc)' : std <= 0.78 ? 'var(--acc2)' : 'var(--ink)'}">${polLabel}</b><span>mức phân hóa</span></div></div>` : ''}
    ${h ? `<div class="hist" aria-label="Phân bố điểm của phim">${h.map((v, l) => `<i title="${fmt((l + 1) / 2, 1)} điểm: ${fmt(v)} lượt" style="height:${Math.max(3, (v / hmax) * 100)}%;background:rgb(${LEVEL_COL[l].map((x) => Math.round(x * 255)).join(',')})"></i>`).join('')}</div><div class="histx">${h.map((_, l) => `<span>${l % 2 ? fmt((l + 1) / 2) : ''}</span>`).join('')}</div>` : ''}
    ${MV.tags[i].length ? `<div class="sub" style="margin-top:10px"><span>Tag người xem gắn</span><span class="mut" style="font-weight:400;font-size:11.5px">bấm để lọc</span></div><div class="chips">${MV.tags[i].map((tg) => `<button class="tag-chip" data-tag="${esc(tg)}" aria-pressed="${S.filters.tag === tg}">#${esc(tg)}</button>`).join('')}</div>` : ''}
    ${rank ? '' : n ? `<p class="note">Chưa xếp hạng WR vì dưới m = ${fmt(META.wr.m)} lượt chấm.</p>` : ''}
    <div id="mvDeep"></div>
    <div class="sub"><span>${simHead}</span>${sim.kind === 'pop' ? `<span class="mini" style="width:176px"><button data-sim="cen" aria-pressed="${S.simMode === 'cen'}">Trừ TB</button><button data-sim="cos" aria-pressed="${S.simMode === 'cos'}">Cosine</button></span>` : nicheToggle ? `<span class="mini" style="width:196px"><button data-nsim="cowatch" aria-pressed="${S.nicheSim !== 'content'}" style="min-height:28px;padding:2px 6px;font-size:11.5px">Cùng khán giả</button><button data-nsim="content" aria-pressed="${S.nicheSim === 'content'}" style="min-height:28px;padding:2px 6px;font-size:11.5px">Cùng thể loại</button></span>` : ''}</div>
    <div class="mlist">${sim.list.map(([j, s, c], k) => `<button data-movie="${j}"><span class="rk">${k + 1}</span><span style="flex:1">${esc(MV.name[j])} <span class="mut">${MV.year[j] || ''}</span></span><span class="simrow" style="width:58px"><i style="width:${Math.max(0, (s / max) * 100)}%"></i></span><small>${sim.kind === 'cowatch' && c ? `${c} chung` : fmt(s, sim.kind === 'content' ? 2 : 3)}</small></button>`).join('')}</div>
    <p class="note">${simNote}</p>
    ${yrPeers.length ? `<div class="sub"><span>Cùng ra mắt năm ${MV.year[i]} (${fmt(yrAll.length)} phim)</span><button data-yearcat="${MV.year[i]}" style="min-height:24px;padding:1px 8px;font-size:11.5px;font-weight:400">Xem tất cả →</button></div><div class="yr-strip">${yrPeers.map((j) => `<button data-movie="${j}">${esc(MV.name[j])} <span class="mut">${MV.n[j] ? fmt(MV.mean[j], 1) + '★' : ''}</span></button>`).join('')}</div>` : ''}
    <div class="sub"><span>Bạn đã xem phim này?</span>${starsHtml(i)}</div>
    <div class="links">${MV.imdb[i] ? `<a href="https://www.imdb.com/title/${esc(MV.imdb[i])}/" target="_blank" rel="noopener">IMDb ↗</a>` : ''}${MV.tmdb[i] ? `<a href="https://www.themoviedb.org/movie/${esc(MV.tmdb[i])}" target="_blank" rel="noopener">TMDB ↗</a>` : ''}<button data-act="cmp">So sánh phim</button>${NB.get(i) && NB.get(i).rec ? '<button data-act="path">Nối phim</button>' : ''}<button data-act="fly">Bay tới phim</button></div>`;
  if (typeof renderMovieDeep === 'function') renderMovieDeep(i);
  if (typeof loadTmdbInto === 'function') loadTmdbInto(i, '#mvPoster', '#mvOv');
}
function renderUser(k) {
  openPanel('right');
  const u = USERS[k], p = META.personas[u[3]], on = S.sky && S.sky.k === k;
  $('#right').innerHTML = `<button class="x" data-close="right">Đóng</button>
    <p class="kick" style="color:${PERSONA_COLORS[u[3]]}">Nhóm ${esc(p.label)}</p>
    <h2>Người xem #${esc(u[0])}</h2>
    <div class="stats t3"><div><b>${fmt(u[1])}</b><span>lượt chấm</span></div><div><b>${fmt(u[2], 2)}</b><span>điểm trung bình</span></div><div><b>${fmt(p.size)}</b><span>người cùng nhóm</span></div></div>
    ${on ? `<p class="note">Đang sáng: ${fmt(S.sky.map.size)} phim người này đã chấm. Xanh là chấm cao, đỏ là chấm thấp; đường nối đi qua ${S.sky.top.length} phim họ thích nhất.</p><button class="wide" data-act="audience">Về bản đồ khán giả</button>` : `<button class="wide pri" data-sky="${k}">Vẽ chòm sao phim của người này</button>`}
    <div class="sub"><span>Xem nhiều hơn mức chung</span></div>
    <div class="gch">${u[7].map((g) => `<span class="chip"><i style="background:${GENRE_COLORS[g]}"></i>${esc(gName(g))}</span>`).join('')}</div>
    <div class="sub"><span>Mô hình gợi ý thêm</span></div>
    <div class="mlist">${u[9].map(([j, pr, w]) => `<button data-movie="${j}"><span style="flex:1">${esc(MV.name[j])}<br><span class="mut" style="font-size:12.5px">${w >= 0 ? 'vì đã chấm cao ' + esc(MV.name[w]) : ''}</span></span><small>${fmt(pr, 1)}★</small></button>`).join('')}</div>
    <p class="note">Gợi ý tính bằng k-NN theo phim trên chính các lượt chấm của người này, giống mục Gu của bạn.</p>
    <div id="usrDeep"></div>`;
  if (typeof renderUserDeep === 'function') renderUserDeep(k);
}

// ============================================================ left card: what the view shows, with its own controls
function renderViewInfo() {
  const v = S.view, st = META.stats, ev = $('#viExtra');
  $('#viTitle').textContent = VIEW_TITLE[v];
  $('#fRows').hidden = !['galaxy', 'genres', 'timeline', 'popularity'].includes(v);
  $('#filters summary').textContent = $('#fRows').hidden ? 'Hiển thị' : 'Bộ lọc và hiển thị';
  const T = {
    galaxy: `Mỗi ngôi sao là một phim. Hai phim càng gần nhau khi càng được cùng những người xem chấm giống nhau: ${fmt(META.svd.movies)} phim có từ ${META.thresholds.emb_min} lượt được định vị bằng SVD (${META.svd.k} nhân tố ẩn) rồi t-SNE 3D. Sao mờ là phim ít lượt, đặt cạnh phim cùng thể loại.`,
    genres: 'Mỗi cụm là một thể loại, theo thể loại đặc trưng nhất của phim. Chiều cao là điểm trung bình của phim; vòng sáng là điểm trung bình của cả thể loại.',
    timeline: 'Trục ngang là năm phát hành, trục đứng là điểm trung bình. Đường đỏ là điểm trung bình các phim theo năm: phim càng cũ càng được chấm cao.',
    popularity: `Trục ngang là số lượt chấm (thang log), trục đứng là điểm. Tương quan giữa log(số lượt) và điểm chỉ r = ${fmt(st.corr_log_n_mean, 2)}. Bật điểm có trọng số để xem phim ít lượt bị kéo về C.`,
    distribution: `Mỗi hạt là khoảng 10 lượt chấm. Điểm trung bình ${fmt(st.mean, 2)}; ${fmt(st.high_pct, 1)}% lượt chấm từ 4 điểm; điểm tròn chiếm ${fmt(st.whole_pct, 1)}%.`,
    matrix: `Mỗi hàng là một người xem, mỗi cột là 8 phim; chấm sáng là có lượt chấm. Mỗi người trung bình chấm ${fmt(st.per_user_mean, 0)} phim (trung vị ${fmt(st.per_user_median, 1)}).`,
    audience: 'Mỗi chấm là một người xem, đặt theo tỷ lệ các thể loại họ đã xem (t-SNE 3D) và chia 5 nhóm bằng k-means. Bấm một nhóm để làm nổi, bấm một người để xem gu và chòm sao phim của họ.',
    history: `Thiên hà lúc còn trống, rồi đầy dần theo đúng thứ tự ${fmt(META.counts.ratings)} lượt chấm từ ${META.counts.first_year} đến ${META.counts.last_year}. Kéo thanh thời gian để tua tới bất kỳ tháng nào.`,
    train: `Lúc đầu mọi phim nằm ngẫu nhiên thành một cụm. Mỗi vòng học, mô hình sửa vị trí để đoán đúng hơn ${fmt(META.evaluation.train)} lượt chấm. Nó không hề được cho biết thể loại phim; góc nhìn được xoay để phim thiếu nhi ở trên và phim kinh dị ở dưới cho dễ thấy.`,
  };
  $('#viText').textContent = T[v];
  if (v === 'galaxy') {
    ev.innerHTML = `<div class="lbl"><span>Chòm sao (đặt tên theo phim nổi tiếng nhất)</span></div><div class="mlist">${META.constellations.map((c, k) => `<button data-const="${k}"><i class="cd" style="background:rgb(${REGION_COL[k].map((v) => Math.round(v * 255)).join(',')})"></i><span style="flex:1">${esc(c.label)}</span><small>${fmt(c.size)} phim</small></button>`).join('')}</div>`;
  } else if (v === 'genres') {
    const gs = META.genre_stats.filter((g) => META.genres[g.g] !== 'IMAX').slice();
    const srt = S.genreSort;
    if (srt === 'n') gs.sort((a, b) => b.n_ratings - a.n_ratings);
    else if (srt === 'std') gs.sort((a, b) => b.std - a.std);
    else gs.sort((a, b) => b.mean - a.mean);
    const maxN = Math.max(...gs.map((g) => g.n_ratings));
    ev.innerHTML = `<div class="mini" id="gSort" style="margin-bottom:8px"><button data-gs="mean" aria-pressed="${srt === 'mean'}">Điểm TB</button><button data-gs="n" aria-pressed="${srt === 'n'}">Số lượt</button><button data-gs="std" aria-pressed="${srt === 'std'}">Phân hóa σ</button></div>
      <div class="lbl"><span>Thống kê thể loại</span><span>bấm để lọc</span></div><div class="bars">${gs.map((g) => {
        const w = srt === 'n' ? (g.n_ratings / maxN) * 100 : srt === 'std' ? ((g.std - 0.78) / 0.4) * 100 : ((g.mean - 3.2) / 0.8) * 100;
        const val = srt === 'n' ? fmt(g.n_ratings) : fmt(srt === 'std' ? g.std : g.mean, 2);
        return `<button class="bar${S.filters.genres.has(g.g) ? ' on' : ''}" data-genre="${g.g}" style="border:0;background:none;padding:2px 0;min-height:0;text-align:left"><span>${esc(gName(g.g))}</span><i style="width:${clamp(w, 4, 100)}%;background:${GENRE_COLORS[g.g]}"></i><span>${val}</span></button>`;
      }).join('')}</div>`;
  } else if (v === 'timeline') {
    const H = META.heat, rows = H.cells.map((r, g) => [g, r]).filter(([g]) => META.genres[g] !== 'IMAX');
    const f = S.filters;
    const cell = (g, d, c) => {
      if (!c) return '<div></div>';
      const [r, gr, b] = ratingColor(c[0]).map((x) => Math.round(x * 255));
      const on = f.genres.size === 1 && f.genres.has(g) && f.y0 === d && f.y1 === d + 9;
      return `<button class="${on ? 'on' : ''}" data-hcell="${g}:${d}" title="${esc(gName(g))} (${d}s): ${fmt(c[0], 2)} điểm · ${fmt(c[1])} lượt — bấm để lọc" style="background:rgba(${r},${gr},${b},.78);color:#04161b">${fmt(c[0], 1)}</button>`;
    };
    ev.innerHTML = `<div class="lbl"><span>Điểm theo thể loại & thập niên</span><span>bấm ô để lọc</span></div><div class="heat"><div class="h"></div>${H.decades.map((d) => `<div class="h" style="text-align:center">${String(d).slice(2)}s</div>`).join('')}${rows.map(([g, r]) => `<div class="h">${esc(gName(g))}</div>${r.map((c, j) => cell(g, H.decades[j], c)).join('')}`).join('')}</div>`;
  } else if (v === 'popularity') {
    const genres = META.genres.filter((g) => g !== 'IMAX');
    ev.innerHTML = `<div class="mini" id="wrMode"><button data-wr="0" aria-pressed="${!S.wrOn}">Điểm thô</button><button data-wr="1" aria-pressed="${S.wrOn}">Điểm có trọng số</button></div>
      <div class="lbl"><span>Ngưỡng m (mặc định = phân vị 90)</span><b id="mOut">${fmt(S.wrM)}</b></div><input id="mSl" type="range" min="1" max="150" step="1" value="${S.wrM}" aria-label="Ngưỡng m">
      <div class="mini" style="margin-top:4px">${[10, 27, 50, 100].map((v_) => `<button data-mval="${v_}" aria-pressed="${S.wrM === v_}" style="min-height:28px;padding:2px;font-size:12px">m=${v_}</button>`).join('')}</div>
      <div class="mini" id="popTabs" style="margin-top:10px"><button data-ptab="wr" aria-pressed="${S.popTab === 'wr'}">Top WR</button><button data-ptab="gems" aria-pressed="${S.popTab === 'gems'}">Ẩn mình</button><button data-ptab="polar" aria-pressed="${S.popTab === 'polar'}">Tranh cãi</button></div>
      <div class="lbl"><span>Thể loại</span><select id="wrG" style="background:var(--bg2);border:1px solid var(--line);border-radius:8px;padding:4px 6px;font-size:13px"><option value="">Mọi thể loại</option>${genres.map((g) => `<option value="${g}" ${g === S.wrGenre ? 'selected' : ''}>${esc(META.genres_vi[META.genres.indexOf(g)])}</option>`).join('')}</select></div>
      <div class="mlist" id="wrList"></div><p class="note" id="popNote"></p>`;
    renderWrList();
  } else if (v === 'distribution') {
    const d = META.distribution, mx = Math.max(...d);
    ev.innerHTML = `<div class="bars">${d.map((c, l) => `<div class="bar"><span>${fmt((l + 1) / 2, l % 2 ? 0 : 1)} điểm</span><i style="width:${(c / mx) * 100}%;background:rgb(${LEVEL_COL[l].map((x) => Math.round(x * 255)).join(',')})"></i><span>${fmt(c)}</span></div>`).join('')}</div>`;
  } else if (v === 'matrix') {
    ev.innerHTML = `<div class="stats t2"><div><b>${fmt(st.sparsity_pct, 1)}%</b><span>ô trống, toàn bộ</span></div><div><b>${fmt(st.pop_sparsity_pct, 1)}%</b><span>ô trống, ${fmt(META.counts.pop_movies)} phim ≥ 50 lượt</span></div><div><b>${fmt(st.per_user_min)}</b><span>lượt ít nhất / người</span></div><div><b>${fmt(st.per_user_max)}</b><span>lượt nhiều nhất / người</span></div></div>
      <div class="lbl"><span>Mức hoạt động & độ chặt tay</span></div>
      <div class="bars">${META.activity.map((a) => `<div class="bar" style="grid-template-columns:8.5em 1fr 3em"><span>${esc(a.group)} (${fmt(a.min_n)}–${fmt(a.max_n)})</span><i style="width:${((a.median_mean - 3.2) / 0.7) * 100}%;background:var(--acc2)"></i><span>${fmt(a.median_mean, 2)}</span></div>`).join('')}</div>
      <p class="note">Trung vị điểm theo 3 nhóm hoạt động: người chấm nhiều có xu hướng chấm chặt tay hơn (${fmt(META.activity[2].median_mean, 2)} so với ${fmt(META.activity[0].median_mean, 2)}).</p>`;
  } else if (v === 'audience') {
    ev.innerHTML = `<div class="mlist">${META.personas.map((p, k) => `<button data-persona="${k}" aria-pressed="${S.persona === k}" style="${S.persona === k ? 'background:rgba(255,255,255,.08)' : ''}"><i style="width:10px;height:10px;border-radius:50%;background:${PERSONA_COLORS[k]};flex:none;align-self:center"></i><span style="flex:1"><b style="font-weight:600">${esc(p.label)}</b><br><span class="mut" style="font-size:12px">${p.top.map((g, j) => `${esc(gName(g))} +${fmt(p.diff[j], 1)}`).join(' · ')} điểm %</span></span><small>${fmt(p.size)}</small></button>`).join('')}</div><p class="note">Số sau thể loại: nhóm này dành cho thể loại đó nhiều hơn mức chung bao nhiêu điểm phần trăm số lượt chấm.</p>
      <div style="display:flex;gap:6px;margin-top:10px"><input id="uFind" type="number" min="1" max="610" placeholder="ID người xem (1–610)" style="flex:1;height:40px;padding:0 10px;border-radius:10px;border:1px solid var(--line);background:rgba(0,0,0,.22);font-size:13.5px" aria-label="Tìm người xem theo ID"><button data-act="finduser" style="flex:none">Mở</button></div>
      <button class="wide" data-act="anyone">Chọn ngẫu nhiên một người xem</button>`;
  } else ev.innerHTML = '';
}
function renderWrList() {
  const el = $('#wrList');
  if (!el) return;
  const note = $('#popNote');
  if (S.popTab === 'gems') {
    const list = hiddenGems(S.wrGenre, 10);
    el.innerHTML = list.length ? list.map((i, k) => `<button data-movie="${i}"><span class="rk">${k + 1}</span><span style="flex:1">${esc(MV.name[i])}</span><small>${fmt(MV.n[i])} lượt · ${fmt(MV.mean[i], 2)}★</small></button>`).join('') : '<p class="note">Không có phim phù hợp trong thể loại này.</p>';
    if (note) note.textContent = 'Kinh điển ẩn mình: phim có 10–45 lượt chấm nhưng đạt từ 3,90★ trở lên.';
  } else if (S.popTab === 'polar') {
    const list = mostPolarizing(S.wrGenre, 10);
    el.innerHTML = list.length ? list.map((i, k) => `<button data-movie="${i}"><span class="rk">${k + 1}</span><span style="flex:1">${esc(MV.name[i])}</span><small>σ ${fmt(MV.std[i], 2)} · ${fmt(MV.mean[i], 2)}★</small></button>`).join('') : '<p class="note">Không có phim ≥ 30 lượt trong thể loại này.</p>';
    if (note) note.textContent = 'Phim gây tranh cãi nhất (≥ 30 lượt): độ lệch chuẩn σ lớn nhất giữa các lượt chấm.';
  } else {
    el.innerHTML = wrTop(S.wrGenre, 10).map((i, k) => `<button data-movie="${i}"><span class="rk">${k + 1}</span><span style="flex:1">${esc(MV.name[i])}</span><small>${fmt(MV.n[i])} lượt · ${fmt(wrAt(i, S.wrM), 2)}</small></button>`).join('');
    if (note) note.textContent = `WR = v/(v+m)·R + m/(v+m)·C, với C = ${fmt(META.wr.C, 2)}; chỉ xếp phim có v ≥ m.`;
  }
}

// ============================================================ filters
function buildFilters() {
  $('#gchips').innerHTML = META.genres.map((g, k) => (g === 'IMAX' ? '' : `<button class="chip" data-g="${k}" aria-pressed="false"><i style="background:${GENRE_COLORS[k]}"></i>${esc(gName(k))}</button>`)).join('');
  $('#gchips').addEventListener('click', (e) => { const b = e.target.closest('[data-g]'); if (b) toggleGenre(+b.dataset.g); });
  $('#gMode').onclick = () => { S.filters.genreMode = S.filters.genreMode === 'any' ? 'all' : 'any'; syncFilters(); };
  $('#gClear').onclick = () => { S.filters.genres.clear(); syncFilters(); };
  const yr = () => {
    let a = +$('#y0').value, b = +$('#y1').value;
    if (a > b) [a, b] = [b, a];
    S.filters.y0 = a; S.filters.y1 = b; syncFilters();
  };
  $('#y0').oninput = yr; $('#y1').oninput = yr;
  $('#rmin').oninput = () => { S.filters.rmin = +$('#rmin').value; syncFilters(); };
  $('#nmin').oninput = () => { S.filters.nmin = NMIN_STEPS[+$('#nmin').value]; syncFilters(); };
  $('#fReset').onclick = resetFilters;
  $('#fCsv').onclick = exportFilteredCSV;
  $('#cMode').onclick = (e) => { const b = e.target.closest('[data-c]'); if (!b) return; S.colorMode = b.dataset.c; $$('#cMode button').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); refreshLook(); };
  $('#bSpin').onclick = () => { S.spinPref = !S.spinPref; $('#bSpin').setAttribute('aria-pressed', String(S.spinPref)); CAM.spin = S.spinPref && SPIN_VIEWS.has(S.view); };
  $('#bReset').onclick = () => flyTo(viewCam(S.view), 1.4);
  $('#qMode').onclick = (e) => { const b = e.target.closest('[data-q]'); if (b) setQuality(b.dataset.q); };
}
function toggleGenre(g) { const s = S.filters.genres; s.has(g) ? s.delete(g) : s.add(g); syncFilters(); }
function resetFilters() {
  const f = S.filters;
  f.genres.clear(); f.genreMode = 'any'; f.tag = ''; f.y0 = YEAR0; f.y1 = YEAR1; f.rmin = 0; f.nmin = 0;
  $('#y0').value = YEAR0; $('#y1').value = YEAR1; $('#rmin').value = 0; $('#nmin').value = 0;
  syncFilters();
}
function syncFilters() {
  const f = S.filters;
  $$('#gchips [data-g]').forEach((b) => b.setAttribute('aria-pressed', String(f.genres.has(+b.dataset.g))));
  $('#gMode').textContent = f.genreMode === 'all' ? 'Khớp: tất cả' : 'Khớp: bất kỳ';
  $('#y0').value = f.y0; $('#y1').value = f.y1;
  $('#yOut').textContent = `${f.y0}–${f.y1}`;
  $('#rOut').textContent = f.rmin > 0 ? `≥ ${fmt(f.rmin, 1)}★` : 'Tất cả';
  $('#nOut').textContent = fmt(f.nmin);
  const tb = $('#tagBar');
  if (f.tag) { tb.hidden = false; tb.innerHTML = `<span class="mut" style="font-size:12px">Tag:</span><button class="tag-chip" data-cleartag="1" aria-pressed="true">#${esc(f.tag)} ×</button>`; }
  else { tb.hidden = true; tb.innerHTML = ''; }
  $('#fReset').hidden = !filtersActive();
  refreshLook();
  if (S.view === 'genres' || S.view === 'timeline') renderViewInfo();
  if (S.panel === 'tags' && typeof renderTagExplorer === 'function') renderTagExplorer();
  if (S.panel === 'cat' && typeof renderCatalog === 'function') renderCatalog();
  if (typeof updateHud === 'function') updateHud(true);
}
function exportFilteredCSV() {
  const list = [];
  for (let i = 0; i < N; i++) if (!filtersActive() || passes(i)) list.push(i);
  list.sort((a, b) => (MV.n[b] ? wrAt(b, S.wrM) : -1) - (MV.n[a] ? wrAt(a, S.wrM) : -1) || MV.n[b] - MV.n[a]);
  exportCSV('MovieLens_Universe_movies.csv',
    ['movieId', 'TenPhim', 'Nam', 'TheLoai', 'SoLuot', 'DiemTB', 'DiemWR', 'DoLechChuan', 'Tag'],
    list.map((i) => [MV.id[i], MV.name[i], MV.year[i] || '', genresOf(i).map(gName).join(' | '), MV.n[i],
      Number.isNaN(MV.mean[i]) ? '' : MV.mean[i].toFixed(3), Number.isNaN(MV.wr[i]) ? '' : wrAt(i, S.wrM).toFixed(3),
      Number.isNaN(MV.std[i]) ? '' : MV.std[i].toFixed(3), MV.tags[i].join('; ')]));
}

// ============================================================ search
function bindSearch(input, box, choose, only, omni = false) {
  let items = [], on = -1;
  const queryItems = (q) => {
    const raw = q.trim();
    if (!raw) return [];
    const res = [];
    if (omni) {
      const um = /^#?(\d+)$/.exec(raw);
      if (um) {
        const uk = USERS.findIndex((u) => u[0] === +um[1]);
        if (uk >= 0) res.push({ type: 'user', k: uk, label: `Người xem #${USERS[uk][0]}`, sub: `${META.personas[USERS[uk][3]].label} · ${fmt(USERS[uk][1])} lượt` });
      }
      if (typeof searchTags === 'function' && raw.length >= 2) {
        for (const t of searchTags(raw, 2)) res.push({ type: 'tag', tag: t.tag, label: `#${t.tag}`, sub: `Tag · ${fmt(t.count)} phim` });
      }
    }
    const f = fold(raw);
    for (const i of searchMovies(raw, omni ? 7 : 8, only)) {
      const tagHit = !MV.fold[i].includes(f) && MV.tags[i].find((tg) => fold(tg).includes(f));
      res.push({ type: 'movie', i, label: MV.name[i], sub: `${MV.year[i] || ''} · ${fmt(MV.n[i])} lượt${tagHit ? ' · #' + tagHit : ''}` });
    }
    return res;
  };
  const pickItem = (it) => {
    if (!it) return;
    const r = it.type === 'movie' ? choose(it.i) : it.type === 'user' ? (document.body.classList.remove('finding'), showSky(it.k)) : (document.body.classList.remove('finding'), typeof openTag === 'function' && openTag(it.tag));
    input.value = typeof r === 'string' ? r : ''; items = []; draw(); input.blur();
  };
  const draw = () => {
    box.innerHTML = items.map((it, k) => `<button role="option" data-k="${k}" class="${k === on ? 'on' : ''}"><span>${esc(it.label)}</span><small>${esc(it.sub)}</small></button>`).join('');
    box.hidden = !items.length;
  };
  input.addEventListener('input', () => { items = queryItems(input.value); on = items.length ? 0 : -1; draw(); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { on = Math.min(items.length - 1, on + 1); draw(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { on = Math.max(0, on - 1); draw(); e.preventDefault(); }
    else if (e.key === 'Enter' && on >= 0) { e.preventDefault(); pickItem(items[on]); }
    else if (e.key === 'Escape') { input.value = ''; items = []; draw(); input.blur(); }
  });
  box.addEventListener('pointerdown', (e) => { const b = e.target.closest('[data-k]'); if (b) { e.preventDefault(); pickItem(items[+b.dataset.k]); } });
  input.addEventListener('blur', () => setTimeout(() => (box.hidden = true), 150));
}

// ============================================================ personal recommender (item-based k-NN with user+item bias)
let RECS = [];
const activeRatings = () => S.demo || S.ratings;
function shrunkMean(i) { const n = MV.n[i]; return n ? (n * MV.mean[i] + 10 * META.wr.C) / (n + 10) : META.wr.C; }
function recommend(rated, k = 12, minYear = 0) {
  if (!rated.size) return [];
  let buSum = 0;
  for (const [i, r] of rated) buSum += r - shrunkMean(i);
  const bu = buSum / (rated.size + 5);
  const numP = new Map(), numA = new Map(), den = new Map(), why = new Map();
  for (const [i, r] of rated) {
    const nb = NB.get(i);
    if (!nb || !nb.rec) continue;
    const res = r - (shrunkMean(i) + bu);
    const aff = (r - 3.0) + 0.35 * res;
    for (const [j, s] of nb.rec) {
      if (rated.has(j) || (minYear && (!MV.year[j] || MV.year[j] < minYear))) continue;
      numP.set(j, (numP.get(j) || 0) + s * res);
      numA.set(j, (numA.get(j) || 0) + s * aff);
      den.set(j, (den.get(j) || 0) + Math.abs(s));
      const w = why.get(j);
      if (s * aff > (w ? w[0] : 0)) why.set(j, [s * aff, i]);
    }
  }
  const out = [];
  for (const [j, sc] of numA) {
    const d = den.get(j);
    if (d < 0.15) continue;
    out.push({ j, pred: clamp(shrunkMean(j) + bu + numP.get(j) / (d + 0.5), 0.5, 5), d, score: sc, why: why.has(j) ? why.get(j)[1] : -1 });
  }
  out.sort((a, b) => b.score - a.score || b.pred - a.pred);
  if (out.length < k && rated.size) {           // cold start: same-genre favourites
    const have = new Set([...rated.keys(), ...out.map((o) => o.j)]);
    const seed = [...rated].sort((a, b) => b[1] - a[1])[0][0];
    for (const [j] of contentSimilar(seed, 40)) {
      if (!have.has(j) && (!minYear || MV.year[j] >= minYear) && out.length < k) out.push({ j, pred: shrunkMean(j), d: 0, why: -1, content: true });
    }
  }
  return out.slice(0, k);
}
function rate(i, v) {
  const map = activeRatings(), cur = map.get(i) || 0;
  if (v === 0 || cur === v - 0.5) map.delete(i);
  else if (cur === v) map.set(i, Math.max(0.5, v - 0.5));
  else map.set(i, v);
  if (!S.demo) store.set('ratings', [...S.ratings].map(([j, r]) => [MV.id[j], r]));
  if (v > 0 && SPATIAL.has(S.view) && typeof spawnBurst === 'function') spawnBurst(curPos(i), [1, 0.88, 0.54]);
  renderRec();
  if (S.panel === 'right' && S.sel && S.sel.type === 'movie') renderMovie(S.sel.i);
  saveHot();
}
const TASTE_PRESETS = {
  anim: [[1, 5], [6377, 5], [4306, 4.5], [364, 5], [8961, 5]],          // Toy Story, Finding Nemo, Shrek, Lion King, Incredibles
  scifi: [[2571, 5], [79132, 5], [109487, 5], [260, 4.5], [541, 4.5]],  // Matrix, Inception, Interstellar, Star Wars, Blade Runner
  crime: [[858, 5], [296, 5], [318, 5], [1213, 4.5], [50, 4.5]],        // Godfather, Pulp Fiction, Shawshank, Goodfellas, Usual Suspects
  horror: [[1258, 5], [593, 5], [1214, 4.5], [1997, 4.5], [1387, 4]],   // The Shining, Silence of the Lambs, Alien, Exorcist, Jaws
};
function applyTastePreset(key) {
  const list = TASTE_PRESETS[key];
  if (!list) return;
  S.demo = null; S.ratings.clear();
  for (const [mid, r] of list) if (byId.has(mid)) S.ratings.set(byId.get(mid), r);
  store.set('ratings', [...S.ratings].map(([j, r]) => [MV.id[j], r]));
  renderRec();
  toast('Đã áp dụng bộ phim mẫu! Bạn có thể thêm hoặc sửa số sao.');
}
// which audience group the ratings look like, and the most like-minded of the 610 viewers
let SHARES = null;
function whoAmI(rated) {
  if (!RAT.done || rated.size < 3) return null;
  const G = META.genres.length, U = USERS.length, imax = META.genres.indexOf('IMAX');
  if (!SHARES) {
    const sh = new Float64Array(U * G), mu = new Float64Array(G), sd = new Float64Array(G);
    for (let k = 0; k < RAT.n; k++) for (let g = 0; g < G; g++) if ((MV.mask[RAT.i[k]] >> g) & 1) sh[RAT.u[k] * G + g]++;
    for (let u = 0; u < U; u++) for (let g = 0; g < G; g++) { sh[u * G + g] /= USERS[u][1]; mu[g] += sh[u * G + g] / U; }
    for (let u = 0; u < U; u++) for (let g = 0; g < G; g++) sd[g] += (sh[u * G + g] - mu[g]) ** 2 / U;
    const cen = META.personas.map(() => new Float64Array(G));
    for (let u = 0; u < U; u++) for (let g = 0; g < G; g++) cen[USERS[u][3]][g] += (sh[u * G + g] - mu[g]) / Math.sqrt(sd[g]) / META.personas[USERS[u][3]].size;
    SHARES = { mu, sd, cen };
  }
  const mine = new Float64Array(G);
  let like = 0;
  for (const [i, r] of rated) if (r >= 3) { like++; for (let g = 0; g < G; g++) if ((MV.mask[i] >> g) & 1) mine[g]++; }
  const z = [...mine].map((v, g) => ((v + 4 * SHARES.mu[g]) / (like + 4) - SHARES.mu[g]) / Math.sqrt(SHARES.sd[g]));
  const persona = SHARES.cen.map((c, k) => [k, c.reduce((s, v, g) => (g === imax ? s : s + (v - z[g]) ** 2), 0)]).sort((a, b) => a[1] - b[1])[0][0];
  const co = new Int32Array(U), gap = new Float64Array(U);
  for (const [i, r] of rated) for (let k = RAT.ms[i]; k < RAT.ms[i + 1]; k++) { const j = RAT.ml[k]; co[RAT.u[j]]++; gap[RAT.u[j]] += Math.abs(RAT.r[j] - r); }
  let twin = -1, best = -Infinity;
  for (let u = 0; u < U; u++) if (co[u] >= Math.min(3, rated.size)) { const s = co[u] - gap[u] * 1.1 - Math.log10(USERS[u][1]) * 0.35; if (s > best) { best = s; twin = u; } }
  return { persona, twin, co: twin < 0 ? 0 : co[twin], gap: twin < 0 ? 0 : gap[twin] / co[twin] };
}
function quickRatePicks(rated) {
  const seed = S.quickSeed;
  if (S.quickDeck === 'gems') {
    const pool = CAND.filter((i) => MV.n[i] >= 10 && MV.n[i] <= 55 && MV.mean[i] >= 3.85 && !rated.has(i));
    pool.sort((a, b) => rnd(a, seed * 7 + 3) - rnd(b, seed * 7 + 3));
    return pool.slice(0, 8);
  }
  if (S.quickDeck === 'mix') {
    const byG = new Map();
    for (const i of CAND) {
      if (MV.n[i] < 12 || MV.n[i] > 180 || rated.has(i)) continue;
      const g = MV.prim[i];
      if (!byG.has(g)) byG.set(g, []);
      byG.get(g).push(i);
    }
    const gs = [...byG.keys()].sort((a, b) => rnd(a + 3, seed * 11) - rnd(b + 3, seed * 11));
    const picks = [];
    for (const g of gs) {
      const arr = byG.get(g);
      picks.push(arr[Math.floor(rnd(g + 17, seed * 13 + 5) * arr.length)]);
      if (picks.length >= 8) break;
    }
    return picks;
  }
  const pop = CAND.slice().sort((a, b) => MV.n[b] - MV.n[a]).filter((i) => !rated.has(i));
  const off = ((seed - 1) * 8) % Math.max(8, Math.min(80, pop.length));
  return pop.slice(off, off + 8);
}
function renderRec() {
  const rated = activeRatings();
  RECS = recommend(rated, 12, S.recEra);
  $$('#quickDeck [data-qd]').forEach((b) => { if (b.dataset.qd !== 'shuf') b.setAttribute('aria-pressed', String(b.dataset.qd === S.quickDeck)); });
  const top = quickRatePicks(rated);
  $('#quick').innerHTML = top.map((i) => `<div style="display:flex;align-items:center;gap:8px;padding:2px 8px"><button data-focus="${i}" style="flex:1;border:0;background:none;text-align:left;padding:4px 0;min-height:30px;font-size:13.5px">${esc(MV.name[i])} <span class="mut">${MV.year[i] || ''}</span></button>${starsHtml(i)}</div>`).join('');
  $('#ratedHead').textContent = S.demo ? `Ví dụ minh họa (${rated.size} phim, không lưu)` : `Bạn đã chấm (${rated.size} phim)`;
  $('#rated').innerHTML = rated.size ? [...rated].map(([i]) => `<div style="display:flex;align-items:center;gap:8px;padding:2px 8px"><button data-focus="${i}" style="flex:1;border:0;background:none;text-align:left;padding:4px 0;min-height:32px;font-size:13.5px">${esc(MV.name[i])}</button>${starsHtml(i)}</div>`).join('') : '<p class="note" style="padding:0 8px">Chưa chấm phim nào. Chọn một gu mẫu ở trên, bấm sao hoặc tìm phim.</p>';
  $('#recs').innerHTML = RECS.map((r, k) => `<button data-focus="${r.j}"><span class="rk">${k + 1}</span><span style="flex:1">${esc(MV.name[r.j])} <span class="mut">${MV.year[r.j] || ''}</span><br><span class="mut" style="font-size:12px">${r.content ? 'cùng thể loại, điểm WR cao' : r.why >= 0 ? 'vì bạn chấm ' + esc(MV.name[r.why]) + ' ' + fmt(rated.get(r.why), rated.get(r.why) % 1 ? 1 : 0) + '★' : ''}</span></span><small>${fmt(r.pred, 1)}★</small></button>`).join('');
  $('#recNote').textContent = RECS.length ? 'Xếp theo mức hợp gu (đã hiệu chỉnh độ rộng tay của bạn và điểm trung bình từng phim). Số sao là điểm dự đoán; bấm một phim để bay tới nó trong thiên hà.' : rated.size ? 'Chưa có phim phù hợp với bộ lọc năm hoặc phim bạn chấm có quá ít lượt.' : '';
  const w = whoAmI(rated);
  let gHtml = '';
  if (rated.size >= 2) {
    const gc = new Float64Array(META.genres.length);
    for (const [i, r] of rated) if (r >= 3.5) for (const g of genresOf(i)) if (META.genres[g] !== 'IMAX') gc[g] += r - 2.5;
    const topG = [...gc].map((v, g) => [v, g]).filter(([v]) => v > 0).sort((a, b) => b[0] - a[0]).slice(0, 4);
    const mx = topG.length ? topG[0][0] : 1;
    if (topG.length) gHtml = `<div class="sub"><span>Hồ sơ thể loại bạn thích</span></div><div class="bars">${topG.map(([v, g]) => `<div class="bar" style="grid-template-columns:6.8em 1fr 2.4em"><span>${esc(gName(g))}</span><i style="width:${(v / mx) * 100}%;background:${GENRE_COLORS[g]}"></i><span>${fmt((v / topG.reduce((s, x) => s + x[0], 0)) * 100, 0)}%</span></div>`).join('')}</div>`;
  }
  $('#meWho').innerHTML = (!w ? (rated.size && rated.size < 3 ? '<p class="note" style="padding:0 8px">Chấm từ 3 phim để biết bạn thuộc nhóm khán giả nào.</p>' : '') :
    `<div class="sub"><span>Bạn giống ai nhất?</span></div><div class="stats t2"><div><b style="font-size:15px;line-height:1.3;color:${PERSONA_COLORS[w.persona]}">${esc(META.personas[w.persona].label)}</b><span>nhóm khán giả gần nhất</span></div><div><b>${w.twin < 0 ? '–' : '#' + esc(USERS[w.twin][0])}</b><span>${w.twin < 0 ? 'chưa tìm được người giống' : `cùng xem ${w.co}/${rated.size} phim, lệch ${fmt(w.gap, 1)} sao`}</span></div></div>${w.twin < 0 ? '' : `<button class="wide" data-sky="${w.twin}">Xem chòm sao của người xem #${esc(USERS[w.twin][0])}</button>`}`) + gHtml;
  refreshFocus(); frameMine();
}

const KEYS = [['1–7', 'Đổi bố cục dữ liệu'], ['T', 'Bắt đầu thuyết trình'], ['← →', 'Chương trước, chương sau'], ['N', 'Ghi chú thuyết trình'], ['F', 'Toàn màn hình'], ['L', 'Tua lại lịch sử'], ['M', 'Huấn luyện mô hình'], ['P', 'Nối hai phim'], ['C', 'So sánh hai phim'], ['K', 'Khám phá Tag'], ['B', 'Danh mục 9.742 phim'], ['G', 'Gu của bạn'], ['Y', 'Đố vui'], ['A', 'Trợ lý dữ liệu'], ['X', 'Bay tới phim lạ ngẫu nhiên'], ['V', 'Bật/tắt Du hành tự do'], ['I / ?', 'Về mô hình & phím tắt'], ['W A S D', 'Bay tự do (Q, E: xuống, lên)'], ['H', 'Ẩn, hiện giao diện'], ['R', 'Về góc nhìn đầu'], ['Ctrl K', 'Tìm phim, tag, #userId'], ['Esc', 'Đóng bảng, bỏ chọn']];
// ============================================================ about panel: data and the evaluation of the models
function renderAbout() {
  const c = META.counts, ev = META.evaluation, ms = ev.models;
  $('#abData').textContent = `${fmt(c.ratings)} lượt chấm của ${fmt(c.users)} người xem cho ${fmt(c.rated_movies)} phim (danh mục ${fmt(c.movies)} phim, ${fmt(c.tags)} tag), từ năm ${c.first_year} đến ${c.last_year}.`;
  $('#abSvd').textContent = `Phân rã SVD ma trận người xem × phim (đã trừ điểm trung bình từng người), giữ ${META.svd.k} nhân tố ẩn cho ${fmt(META.svd.movies)} phim có từ ${META.thresholds.emb_min} lượt.`;
  $('#abGraph').textContent = `Nối ${fmt(META.graph.movies)} phim tương tự thành đồ thị ${fmt(META.graph.edges)} cạnh, tìm đường ngắn nhất bằng thuật toán Dijkstra: hai phim bất kỳ cách nhau trung bình ${fmt(META.graph.mean_hops, 1)} bước, xa nhất ${META.graph.max_hops} bước.`;
  $('#abKeys').innerHTML = KEYS.map(([k, t]) => `<b>${k}</b><span>${t}</span>`).join('');
  const base = ms[0].rmse, best = ms.reduce((a, b) => (b.rmse < a.rmse ? b : a));
  $('#abEval').textContent = `Giấu 20% lượt chấm của mỗi người (${fmt(ev.test)} lượt) làm tập kiểm tra, học trên ${fmt(ev.train)} lượt còn lại; tham số chọn trên một tập kiểm định riêng. Thấp hơn là tốt hơn: ${best.name} giảm RMSE ${fmt((1 - best.rmse / base) * 100, 0)}% so với đoán bằng trung bình chung.`;
  const lo = 0.7, hi = Math.max(...ms.map((m) => m.rmse));
  $('#abBars').innerHTML = ms.map((m) => `<div class="bar" style="grid-template-columns:10.5em 1fr 3.2em"><span>${esc(m.name)}</span><i style="width:${((m.rmse - lo) / (hi - lo)) * 100}%;background:${m === best ? 'var(--acc2)' : 'rgba(255,255,255,.35)'}"></i><span>${fmt(m.rmse, 3)}</span></div>`).join('');
  $('#abTable tbody').innerHTML = ms.map((m) => `<tr><td>${esc(m.name)}<br><span class="mut" style="font-size:12px">${esc(m.desc)}</span></td><td>${fmt(m.rmse, 3)}</td><td>${fmt(m.mae, 3)}</td></tr>`).join('');
}

// ============================================================ pointer and keyboard
const DRAG = { on: false, mode: 0, x: 0, y: 0, moved: 0, pts: new Map(), pinch: 0 };
let hoverReq = null;
function pick(px, py) {
  let best = null, bd = Infinity;
  const m = VP, cssScale = SCALE / PR;
  const test = (set, n, type) => {
    for (let i = 0; i < n; i++) {
      if (set.alpha[i] < 0.12) continue;
      const x = set.pos[i * 3], y = set.pos[i * 3 + 1], z = set.pos[i * 3 + 2];
      const w = m[3] * x + m[7] * y + m[11] * z + m[15];
      if (w < 0.5) continue;
      const sx = ((m[0] * x + m[4] * y + m[8] * z + m[12]) / w * 0.5 + 0.5) * W, sy = (1 - ((m[1] * x + m[5] * y + m[9] * z + m[13]) / w * 0.5 + 0.5)) * H;
      const dx = sx - px, dy = sy - py, d2 = dx * dx + dy * dy, r = Math.max(7, (set.size[i] * cssScale) / w / 2 + 3);
      if (d2 < r * r && d2 + w * 0.02 < bd) { bd = d2 + w * 0.02; best = type === 'movie' ? { type, i } : { type, k: i }; }
    }
  };
  if (S.view !== 'distribution') test(MOV, N, 'movie');
  if (S.view === 'audience' || S.view === 'matrix') test(USR, USERS.length, 'user');
  return best;
}
function showTip(h, x, y) {
  const tip = $('#tip');
  if (!h) { tip.hidden = true; return; }
  if (h.type === 'movie') {
    const i = h.i, secret = S.duel && typeof QZ !== 'undefined' && QZ.picked < 0 && S.duel.includes(i);
    const b = !secret && typeof movieBadge === 'function' ? movieBadge(i) : null;
    const hist = !secret && MV.hist[i];
    const hmax = hist ? Math.max(...hist, 1) : 1;
    const histBar = hist ? `<div class="tip-hist">${hist.map((v, l) => `<i style="height:${Math.max(8, (v / hmax) * 100)}%;background:rgb(${LEVEL_COL[l].map((c) => Math.round(c * 255)).join(',')})"></i>`).join('')}</div>` : '';
    const extra = !secret && (b || MV.tags[i].length) ? `<div class="tip-row">${b ? `<span class="badge ${b.cls}" style="font-size:10.5px;padding:1px 6px">${esc(b.label)}</span>` : ''}${MV.tags[i].length ? `<span class="mut">#${esc(MV.tags[i][0])}</span>` : ''}</div>` : '';
    tip.innerHTML = `<b>${esc(MV.name[i])}</b><span class="mut">${esc(yearTxt(i))} · ${genresOf(i).slice(0, 3).map((g) => esc(gName(g))).join(', ') || 'không rõ thể loại'}</span><br><span>${MV.n[i] ? `${fmt(MV.n[i])} lượt${secret ? '' : ` · <b>${fmt(MV.mean[i], 2)}★</b>${!Number.isNaN(MV.std[i]) ? ` · σ ${fmt(MV.std[i], 2)}` : ''}`}` : 'chưa có lượt chấm'}</span>${histBar}${extra}`;
  } else {
    const u = USERS[h.k], p = META.personas[u[3]];
    tip.innerHTML = `<b>Người xem #${esc(u[0])}</b><span style="color:${PERSONA_COLORS[u[3]]};font-weight:600">${esc(p.label)}</span><br><span class="mut">${fmt(u[1])} lượt · điểm TB ${fmt(u[2], 2)}★</span><br><span class="mut" style="font-size:11.5px">Hay xem: ${u[7].slice(0, 3).map(gName).join(', ')}</span>`;
  }
  tip.hidden = false;
  const r = tip.getBoundingClientRect();
  tip.style.left = Math.min(W - r.width - 8, x + 14) + 'px'; tip.style.top = Math.min(H - r.height - 8, y + 14) + 'px';
}
function bindPointer() {
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    DRAG.pts.set(e.pointerId, [e.clientX, e.clientY]);
    DRAG.on = true; DRAG.mode = e.button === 2 || e.shiftKey ? 1 : 0; DRAG.x = e.clientX; DRAG.y = e.clientY; DRAG.moved = 0;
    if (DRAG.pts.size === 2) { const [a, b] = [...DRAG.pts.values()]; DRAG.pinch = Math.hypot(a[0] - b[0], a[1] - b[1]); }
    CAM.fly = null; CAM.ride = null; CAM.idle = 0; canvas.classList.add('drag');
  });
  canvas.addEventListener('pointermove', (e) => {
    if (DRAG.on && DRAG.pts.has(e.pointerId)) {
      const prev = DRAG.pts.get(e.pointerId);
      DRAG.pts.set(e.pointerId, [e.clientX, e.clientY]);
      const dx = e.clientX - prev[0], dy = e.clientY - prev[1];
      DRAG.moved += Math.abs(dx) + Math.abs(dy); CAM.idle = 0;
      if (DRAG.pts.size === 2) {
        const [a, b] = [...DRAG.pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (DRAG.pinch) CAM.dist = clamp(CAM.dist * (DRAG.pinch / d), 8, 420);
        DRAG.pinch = d; pan(dx / 2, dy / 2);
      } else if (DRAG.mode === 1) pan(dx, dy);
      else { CAM.vy = -dx * 0.0042; CAM.vp = dy * 0.0035; }
      $('#tip').hidden = true;
      return;
    }
    if (hoverReq) return;
    hoverReq = requestAnimationFrame(() => {
      hoverReq = null;
      const h = document.body.classList.contains('hero') ? null : pick(e.clientX, e.clientY);
      if (h && (!S.hover || h.i !== S.hover.i || h.k !== S.hover.k)) chime(h.type === 'movie' ? MV.mean[h.i] : USERS[h.k][2], 0.25);
      S.hover = h; canvas.classList.toggle('hot', !!h); showTip(h, e.clientX, e.clientY);
    });
  });
  const end = (e) => {
    DRAG.pts.delete(e.pointerId);
    if (DRAG.pts.size) return;
    DRAG.on = false; canvas.classList.remove('drag');
    if (DRAG.moved < 6 && e.type === 'pointerup' && !document.body.classList.contains('hero')) {
      const h = pick(e.clientX, e.clientY);
      if (!h) { if (S.sel || S.focus >= 0) clearSel(); }
      else if (h.type === 'movie') {
        if (S.view === 'train' && typeof trainWatchMovie === 'function') trainWatchMovie(h.i);
        else if (S.view === 'history') { S.focus = h.i; refreshLinks(); toast(`${MV.name[h.i]} (${yearTxt(h.i)}): ${fmt(HI.cnt ? HI.cnt[h.i] : 0)} lượt tính đến ${$('#hDate').textContent}.`); }
        else selectMovie(h.i, { fly: false });
      } else selectUser(h.k);
    }
  };
  canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end);
  canvas.addEventListener('pointerleave', () => { if (!DRAG.on) { S.hover = null; $('#tip').hidden = true; } });
  canvas.addEventListener('dblclick', (e) => { const h = pick(e.clientX, e.clientY); if (h && h.type === 'movie') selectMovie(h.i, { fly: true }); });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault(); CAM.fly = null; CAM.ride = null; CAM.idle = 0;
    CAM.dist = clamp(CAM.dist * Math.exp(e.deltaY * (e.deltaMode ? 0.05 : 0.0012)), 8, 420);
  }, { passive: false });
}
function pan(dx, dy) {
  const k = CAM.dist * 0.0016, cy = Math.cos(CAM.yaw), sy = Math.sin(CAM.yaw);
  CAM.t[0] -= cy * dx * k; CAM.t[2] += sy * dx * k; CAM.t[1] += dy * k;
}
function bindKeys() {
  const FLY = 'wasdqe';
  addEventListener('keyup', (e) => CAM.keys.delete(e.key.toLowerCase()));
  addEventListener('blur', () => CAM.keys.clear());
  addEventListener('keydown', (e) => {
    const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '') && document.activeElement.type !== 'range';
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); if (!TOUR.on) { leaveHero(); $('#q').focus(); } return; }
    if (typing || e.ctrlKey || e.metaKey || e.altKey || !document.body.classList.contains('ready')) return;
    const k = e.key.toLowerCase();
    if (TOUR.on) {
      if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') { e.preventDefault(); tourStep(1); }
      else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); tourStep(-1); }
      else if (e.key === 'Escape') tourEnd();
      else if (k === 'n') toggleNotes();
      else if (k === 'f') fullscreen();
      else if (k === 'o') tool('sound');
      return;
    }
    if (document.body.classList.contains('hero')) { if (e.key === 'Enter' && document.activeElement === document.body) leaveHero(); else if (k === 't') tourStart(0); else if (k === 'f') fullscreen(); return; }
    if (FLY.includes(k) && k.length === 1) { CAM.keys.add(k); return; }
    if (/^[1-7]$/.test(e.key)) applyView(TABS[+e.key - 1]);
    else if (k === 't') tourStart(0);
    else if (k === 'f') fullscreen();
    else if (k === 'r') flyTo(viewCam(S.view), 1.4);
    else if (k === 'h') { document.body.classList.toggle('bare'); toast(document.body.classList.contains('bare') ? 'Đã ẩn giao diện. Bấm H để hiện lại.' : 'Đã hiện giao diện.'); }
    else if (e.key === '?' || k === 'i') tool('about');
    else if (k === 'x' && typeof discoverRandom === 'function') discoverRandom(false);
    else if (k === 'v' && typeof toggleCruise === 'function') toggleCruise();
    else if ({ l: 1, m: 1, p: 1, c: 1, k: 1, b: 1, g: 1, y: 1, a: 1, o: 1 }[k]) tool({ l: 'hist', m: 'train', p: 'path', c: 'cmp', k: 'tags', b: 'cat', g: 'rec', y: 'quiz', a: 'ai', o: 'sound' }[k]);
    else if (e.key === 'Escape') { if (typeof stopCruise === 'function') stopCruise(true); if (S.panel && S.panel !== 'right') closePanel(); else clearSel(); }
  });
}
function tool(id) { const b = $('#t-' + id); if (b && !b.hidden) TOOLS.find((x) => x[0] === id)[3](); }
function fullscreen() {
  try {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen().catch(() => toast('Trình duyệt không cho phép toàn màn hình ở đây. Hãy dùng phím F11.'));
  } catch { toast('Trình duyệt không cho phép toàn màn hình ở đây. Hãy dùng phím F11.'); }
}

// ============================================================ clicks inside panels
function bindPanels() {
  document.addEventListener('click', (e) => {
    const t = e.target.closest('button, a, .lab.near');
    if (!t) return;
    const d = t.dataset;
    if (d.close) { if (d.close === 'right') clearSel(); else closePanel(); return; }
    if (d.rate) { rate(+d.rate, +d.v); return; }
    if (d.movie) { selectMovie(+d.movie); return; }
    if (d.focus) { focusMovie(+d.focus); return; }
    if (d.sim) { S.simMode = d.sim; if (S.sel) { renderMovie(S.sel.i); refreshLinks(); } return; }
    if (d.nsim) { S.nicheSim = d.nsim; if (S.sel && S.sel.type === 'movie') { renderMovie(S.sel.i); refreshLinks(); } return; }
    if (d.vtab && typeof MV_DEEP !== 'undefined') { MV_DEEP.tab = d.vtab; if (S.sel && S.sel.type === 'movie') renderMovieDeep(S.sel.i); return; }
    if (d.uf && typeof USR_HIST !== 'undefined') { USR_HIST.filter = d.uf; USR_HIST.limit = 25; if (S.sel && S.sel.type === 'user') renderUserDeep(S.sel.k); return; }
    if (d.yearcat && typeof openCatalog === 'function') { openCatalog({ preset: 'all', q: d.yearcat, useFilter: false, sort: 'wr' }); return; }
    if (d.gencat && typeof openCatalog === 'function') { const g = +d.gencat; S.filters.genres.clear(); S.filters.genres.add(g); syncFilters(); openCatalog({ preset: 'all', q: '', useFilter: true }); return; }
    if (d.qd) { if (d.qd === 'shuf') S.quickSeed++; else S.quickDeck = d.qd; renderRec(); return; }
    if (d.sky) { showSky(+d.sky); return; }
    if (d.act === 'fly' && S.sel) { flyTo({ t: tgtPos(S.sel.i), dist: 30 }, 1.3); return; }
    if (d.act === 'path' && S.sel) { toolPath(S.sel.i); return; }
    if (d.act === 'cmp' && S.sel && typeof toolCompare === 'function') { toolCompare(S.sel.i); return; }
    if (d.act === 'audience') { const k = S.sky && S.sky.k; S.sky = null; S.sel = null; applyView('audience', { cam: false }); if (k != null) selectUser(k); return; }
    if (d.act === 'anyone') { selectUser(Math.floor(Math.random() * USERS.length)); return; }
    if (d.act === 'finduser') { const id = +($('#uFind')?.value || 0); const k = USERS.findIndex((u) => u[0] === id); if (k >= 0) selectUser(k); else toast('Nhập userId từ 1 đến 610.'); return; }
    if (d.const) { const c = META.constellations[+d.const]; flyTo({ t: c.pos, dist: 44 }, 1.6); return; }
    if (d.genre) { toggleGenre(+d.genre); return; }
    if (d.gs) { S.genreSort = d.gs; renderViewInfo(); return; }
    if (d.hcell) {
      const [g, dec] = d.hcell.split(':').map(Number), f = S.filters;
      if (f.genres.size === 1 && f.genres.has(g) && f.y0 === dec && f.y1 === dec + 9) resetFilters();
      else { f.genres.clear(); f.genres.add(g); f.y0 = dec; f.y1 = dec + 9; syncFilters(); }
      return;
    }
    if (d.mval) { S.wrM = +d.mval; $('#mSl').value = S.wrM; $('#mOut').textContent = fmt(S.wrM); relayout(0.9); renderViewInfo(); return; }
    if (d.ptab) { S.popTab = d.ptab; renderViewInfo(); return; }
    if (d.tag && typeof openTag === 'function') { openTag(d.tag); return; }
    if (d.cleartag) { S.filters.tag = ''; syncFilters(); return; }
    if (d.taste) { applyTastePreset(d.taste); return; }
    if (d.persona) { const p = +d.persona; S.persona = S.persona === p ? -1 : p; refreshLook(); renderViewInfo(); if (S.persona >= 0) flyTo({ t: META.personas[p].pos, dist: 56 }, 1.4); return; }
    if (d.wr) { S.wrOn = d.wr === '1'; relayout(1.6); renderViewInfo(); return; }
  });
  document.addEventListener('input', (e) => {
    if (e.target.id === 'mSl') { S.wrM = +e.target.value; $('#mOut').textContent = fmt(S.wrM); relayout(0.6); renderWrList(); }
  });
  document.addEventListener('change', (e) => {
    if (e.target.id === 'wrG') { S.wrGenre = e.target.value; renderWrList(); }
    if (e.target.id === 'recEra') { S.recEra = +e.target.value; renderRec(); }
  });
  $('#views').addEventListener('click', (e) => { const b = e.target.closest('[data-v]'); if (b) applyView(b.dataset.v); });
  $('#rClear').onclick = () => { activeRatings().clear(); if (!S.demo) store.set('ratings', []); renderRec(); saveHot(); };
  $('#recCsv').onclick = () => {
    if (!RECS.length) { toast('Chưa có phim gợi ý để xuất.'); return; }
    const rated = activeRatings();
    exportCSV('MovieLens_Universe_recommendations.csv',
      ['Hang', 'movieId', 'TenPhim', 'Nam', 'DiemDuDoan', 'DiemTB', 'SoLuot', 'LyDo'],
      RECS.map((r, k) => [k + 1, MV.id[r.j], MV.name[r.j], MV.year[r.j] || '', r.pred.toFixed(2), MV.mean[r.j].toFixed(2), MV.n[r.j],
        r.content ? 'Cùng thể loại' : r.why >= 0 ? `Vì bạn chấm ${MV.name[r.why]} ${rated.get(r.why)}★` : '']));
  };
  $('#meName').addEventListener('input', () => { S.name = $('#meName').value.trim(); store.set('name', S.name); refreshRecLinks(); });
  $('#bHome').onclick = goHero;
  $('#hGo').onclick = () => leaveHero();
  $('#hTour').onclick = () => tourStart(0);
  $('#hMe').onclick = () => { leaveHero(); togglePanel('rec', () => { S.demo = null; renderRec(); }); };
  // panels sit under the header, whose height changes when it wraps on narrow screens
  const hdr = new ResizeObserver(() => document.documentElement.style.setProperty('--hdr', $('#top').getBoundingClientRect().height + 'px'));
  hdr.observe($('#top'));
  $('#bFind').onclick = () => { if (document.body.classList.toggle('finding')) $('#q').focus(); };
  if (W <= 860) { $('#left').classList.add('min'); $('#lToggle').textContent = 'Mở'; }
  $('#lToggle').onclick = () => { const l = $('#left'); l.classList.toggle('min'); $('#lToggle').textContent = l.classList.contains('min') ? 'Mở' : 'Thu gọn'; };
  bindSearch($('#q'), $('#qs'), (i) => { document.body.classList.remove('finding'); selectMovie(i); }, null, true);
  bindSearch($('#rq'), $('#rqs'), (i) => { if (!activeRatings().has(i)) { rate(i, 4); toast(`Đã thêm ${MV.name[i]} với 4★. Bấm sao để sửa.`); } focusMovie(i); });
}

// ============================================================ picture for the report: the scene redrawn larger, with its labels
let SAVE = null;                     // the downloads capability, where the page runs inside Claude
const LABEL_FONT = { const: [600, 13], 'const dot': [600, 13], sel: [700, 14], nb: [400, 12], you: [600, 12], rec: [600, 12], step: [600, 13], big: [700, 15], tick: [400, 11.5], axis: [700, 14] };
async function photo() {
  if (TOUR.on) return;
  const keepShift = CAM.off, keepLift = CAM.lift, k = clamp(3000 / W, 1, 3), fam = getComputedStyle(document.body).fontFamily;
  CAM.photo = true;
  resize(k); setView(0); placeLabels(); render(performance.now());
  const out = document.createElement('canvas'), x = out.getContext('2d');
  out.width = canvas.width; out.height = canvas.height;
  x.drawImage(canvas, 0, 0);
  const marks = PLACED.slice();
  CAM.photo = false; resize(); CAM.off = keepShift; CAM.lift = keepLift;
  x.scale(k, k); x.textBaseline = 'middle';
  for (const { l, x: lx, y: ly, w, h, o } of marks) {
    const c = l.c || '', big = c === 'huge' ? [800, clamp(W * 0.04, 26, 52)] : c === 'sky' ? [800, clamp(W * 0.024, 20, 34)] : LABEL_FONT[c] || [400, 12];
    x.globalAlpha = o; x.shadowBlur = 0;
    if (/const|sel|nb|you|rec|step|axis/.test(c)) { x.fillStyle = 'rgba(3,17,21,.7)'; x.beginPath(); x.roundRect(lx, ly, w, h, 9); x.fill(); }
    let tx = lx + (/const|sel|nb|you|rec|step|axis/.test(c) ? 9 : 0);
    if (l.dot) { x.fillStyle = `rgb(${l.dot.map((v) => Math.round(v * 255)).join(',')})`; x.beginPath(); x.arc(lx + 13, ly + 12, 4, 0, 7); x.fill(); tx = lx + 22; }
    if (l.no) { x.fillStyle = '#ffe08a'; x.beginPath(); x.arc(tx + 9, ly + h / 2, 9, 0, 7); x.fill(); x.fillStyle = '#231a00'; x.font = `800 11px ${fam}`; x.textAlign = 'center'; x.fillText(l.no, tx + 9, ly + h / 2 + 0.5); x.textAlign = 'left'; tx += 25; }
    x.fillStyle = l.col || (c === 'you' || c === 'sky' ? '#ffe08a' : c === 'rec' ? '#5be3d1' : c === 'tick' ? '#93b6b2' : '#fff');
    x.font = `${big[0]} ${big[1]}px ${fam}`;
    if (/film|sky|huge/.test(c)) { x.shadowColor = 'rgba(2,14,18,.95)'; x.shadowBlur = 6 * k; }
    x.fillText(l.t, tx, l.s ? ly + h * 0.34 : ly + h / 2); x.shadowBlur = 0;
    if (l.s) { x.fillStyle = '#93b6b2'; x.font = `400 11px ${fam}`; x.fillText(l.s, tx, ly + h * 0.74); }
  }
  x.globalAlpha = 1; x.fillStyle = '#eaf5f2'; x.font = `800 17px ${fam}`; x.fillText('MovieLens Universe · ' + VIEW_TITLE[S.view], 22, H - 42);
  x.fillStyle = '#93b6b2'; x.font = `400 12.5px ${fam}`; x.fillText('Nguyễn Quang An (A52225) · Dữ liệu: MovieLens latest-small, GroupLens Research', 22, H - 21);
  const blob = await new Promise((r) => out.toBlob(r, 'image/png')), name = `MovieLens_Universe_${S.view}.png`;
  try {
    if (SAVE) await SAVE.save({ filename: name, data: blob });
    else if (window.claude) { toast('Chỗ này không cho lưu tệp. Hãy mở bản offline để lưu ảnh.', 5000); return; }
    else { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 9000); }
    toast(`Đã tạo ảnh ${fmt(out.width)} × ${fmt(out.height)}.`);
  } catch { toast('Ảnh chưa được lưu.'); }
}

// ============================================================ address bar: #galaxy, #movie-296, #user-414, #compare-1-318 ...
function updateHash() {
  if (TOUR.on || document.body.classList.contains('hero')) return;
  const h = S.sel && S.sel.type === 'movie' ? 'movie-' + MV.id[S.sel.i]
    : S.sel && S.sel.type === 'user' ? 'user-' + USERS[S.sel.k][0]
      : S.cmp ? `compare-${MV.id[S.cmp.a]}-${MV.id[S.cmp.b]}`
        : S.path ? `path-${MV.id[S.path.nodes[0]]}-${MV.id[S.path.nodes[S.path.nodes.length - 1]]}`
          : S.view;
  if (location.hash.slice(1) !== h) try { history.replaceState(null, '', '#' + h); } catch { /* sandboxed */ }
}
function routeHash() {
  const h = decodeURIComponent(location.hash.slice(1));
  if (!h) return false;
  if (h === 'tour') { tourStart(0); return true; }
  const m = /^movie-(\d+)$/.exec(h);
  if (m && byId.has(+m[1])) { applyView('galaxy', { cam: false }); selectMovie(byId.get(+m[1])); return true; }
  const u = /^user-(\d+)$/.exec(h);
  if (u) { const k = USERS.findIndex((x) => x[0] === +u[1]); if (k >= 0) { leaveHero(false); applyView('audience', { cam: false }); selectUser(k); return true; } }
  const cp = /^compare-(\d+)-(\d+)$/.exec(h);
  if (cp && byId.has(+cp[1]) && byId.has(+cp[2]) && typeof toolCompare === 'function') { leaveHero(false); toolCompare(byId.get(+cp[1]), byId.get(+cp[2])); return true; }
  const pt = /^path-(\d+)-(\d+)$/.exec(h);
  if (pt && byId.has(+pt[1]) && byId.has(+pt[2])) { leaveHero(false); PA.a = byId.get(+pt[1]); PA.b = byId.get(+pt[2]); toolPath(); return true; }
  if (h === 'history' || h === 'train') { leaveHero(false); tool(h === 'history' ? 'hist' : 'train'); return true; }
  if (['quiz', 'rec', 'ai', 'tags', 'cmp', 'cat'].includes(h)) { leaveHero(false); tool(h); return true; }
  if (VIEWS.includes(h)) { leaveHero(false); applyView(h); return true; }
  return false;
}
