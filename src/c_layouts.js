// ============================================================ layouts: where every movie (and viewer) sits in each view
const RING = ['Animation', 'Children', 'Fantasy', 'Adventure', 'Action', 'Sci-Fi', 'Thriller', 'Crime', 'Film-Noir', 'Mystery',
  'Horror', 'War', 'Western', 'Documentary', 'Drama', 'Romance', 'Musical', 'Comedy'];
const rnd = (i, k) => { const x = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return x - Math.floor(x); };
const Y = (r) => (r - 3.5) * 9;                 // rating -> height, shared by every view so heights compare
const YEAR0 = 1902, YEAR1 = 2018;
const xYear = (y) => ((y - YEAR0) / (YEAR1 - YEAR0)) * 100 - 50;
const LOGMAX = Math.log10(330);
const xPop = (n) => (Math.log10(Math.max(1, n)) / LOGMAX) * 90 - 45;
const HOT = new Set();               // films lit up by the current selection or path
let ringOf, primCount, genreCenter, genreRadius, distLevel, distAssign, popRank, userRank, CAND, ARC, ARC_R;

function prepareLayouts() {
  const G = META.genres;
  ringOf = new Int8Array(G.length + 1).fill(-1);
  RING.forEach((g, k) => (ringOf[G.indexOf(g)] = k));
  primCount = new Int32Array(G.length + 1);
  for (let i = 0; i < N; i++) primCount[MV.prim[i]]++;
  genreCenter = []; genreRadius = [];
  for (let g = 0; g <= G.length; g++) genreRadius[g] = 0.5 + 0.125 * Math.sqrt(primCount[g]);
  const meanOf = (g) => META.genre_stats.find((x) => x.g === g).mean;
  ARC = RING.map((n) => G.indexOf(n)).sort((a, b) => meanOf(b) - meanOf(a));
  // a shallow half-ellipse facing the camera, walked by arc length so every column gets room for its width
  const A = 60, B = 24, samples = [];
  let L = 0, prev = null;
  for (let k = 0; k <= 400; k++) {
    const th = Math.PI - (k / 400) * Math.PI, p = [Math.cos(th) * A, -Math.sin(th) * B + B * 0.45];
    if (prev) L += Math.hypot(p[0] - prev[0], p[1] - prev[1]);
    samples.push([L, p]); prev = p;
  }
  const need = ARC.reduce((s, g) => s + genreRadius[g] * 2, 0), gap = Math.max(0.4, (L - need) / (ARC.length - 1));
  let acc = 0;
  for (const g of ARC) {
    const s = acc + genreRadius[g], q = samples.find((x) => x[0] >= s) || samples[samples.length - 1];
    genreCenter[g] = [q[1][0], 0, q[1][1]];
    acc += genreRadius[g] * 2 + gap;
  }
  ARC_R = A;
  for (let g = 0; g <= G.length; g++) if (!genreCenter[g]) genreCenter[g] = [0, -34, 30];
  // distribution: each rated movie stands for ~10 ratings; movies sorted by their mean fill the columns in order
  const rated = [];
  for (let i = 0; i < N; i++) if (MV.n[i]) rated.push(i);
  rated.sort((a, b) => MV.mean[a] - MV.mean[b] || MV.n[a] - MV.n[b]);
  const dist = META.distribution, tot = dist.reduce((a, b) => a + b, 0);
  distLevel = new Int8Array(N).fill(-1); distAssign = new Int32Array(N).fill(-1);
  let cum = 0, lvl = 0, slot = 0;
  rated.forEach((i, k) => {
    while (lvl < 9 && (k + 0.5) / rated.length > (cum + dist[lvl]) / tot) { cum += dist[lvl]; lvl++; slot = 0; }
    distLevel[i] = lvl; distAssign[i] = slot++;
  });
  popRank = new Int32Array(N).fill(-1);
  rated.slice().sort((a, b) => MV.n[b] - MV.n[a] || MV.id[a] - MV.id[b]).forEach((i, k) => (popRank[i] = k));
  userRank = USERS.map((u, k) => [u[1], k]).sort((a, b) => b[0] - a[0]).reduce((acc, [, k], r) => ((acc[k] = r), acc), new Int32Array(USERS.length));
  CAND = rated;
}

// each star's colour in the galaxy: a smooth blend of the colours of the constellations around it
const REGION_PAL = ['#ff7a6b', '#ffab5e', '#ffdd70', '#9df0a0', '#45dfc8', '#58bfff', '#8596ff', '#c683ff', '#ff83c6'];
let REGION = null, REGION_ID = null;
const REGION_COL = [];
function prepareRegions() {
  const cs = META.constellations;
  cs.map((c, k) => [Math.atan2(c.pos[2], c.pos[0]), k]).sort((a, b) => a[0] - b[0]).forEach(([, k], r) => (REGION_COL[k] = hexRGB(REGION_PAL[r % REGION_PAL.length])));
  REGION = new Float32Array(N * 3);
  REGION_ID = new Int8Array(N).fill(-1);
  for (let i = 0; i < N; i++) {
    const p = [MV.gal[i * 3], MV.gal[i * 3 + 1], MV.gal[i * 3 + 2]], c = [0, 0, 0];
    let sum = 1e-9, bestK = -1, bestD = Infinity;
    cs.forEach((q, k) => {
      const d2 = (p[0] - q.pos[0]) ** 2 + (p[1] - q.pos[1]) ** 2 + (p[2] - q.pos[2]) ** 2, w = Math.exp(-d2 / 150) + 1e-7 / (1 + d2);
      if (d2 < bestD) { bestD = d2; bestK = k; }
      sum += w; for (let j = 0; j < 3; j++) c[j] += REGION_COL[k][j] * w;
    });
    REGION_ID[i] = bestK;
    const l = (c[0] + c[1] + c[2]) / 3 / sum, v = 0.86 + 0.28 * rnd(i, 31);
    for (let j = 0; j < 3; j++) REGION[i * 3 + j] = clamp((l + (c[j] / sum - l) * 1.4) * v, 0.03, 1);
  }
  initNebula(cs.map((c, k) => ({ p: c.pos, c: REGION_COL[k] })));
}
// shortest set of lines that joins the given films (a minimum spanning tree), drawn like a constellation figure
function starLines(ids) {
  const P = ids.map(tgtPos), n = P.length, used = new Uint8Array(n), best = new Float64Array(n).fill(Infinity), par = new Int32Array(n).fill(-1), out = [];
  if (n) best[0] = 0;
  for (let k = 0; k < n; k++) {
    let a = -1;
    for (let j = 0; j < n; j++) if (!used[j] && (a < 0 || best[j] < best[a])) a = j;
    used[a] = 1;
    if (par[a] >= 0) out.push([ids[par[a]], ids[a]]);
    for (let j = 0; j < n; j++) { const d = Math.hypot(P[a][0] - P[j][0], P[a][1] - P[j][1], P[a][2] - P[j][2]); if (!used[j] && d < best[j]) { best[j] = d; par[j] = a; } }
  }
  return out;
}

function layoutMovies(view) {
  const out = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    const o = i * 3, rated = MV.n[i] > 0, m = MV.mean[i];
    let x = 0, y = 0, z = 0;
    switch (view) {
      case 'train': if (TR.xyz) { x = TR.xyz[o]; y = TR.xyz[o + 1]; z = TR.xyz[o + 2]; } break;
      case 'galaxy': case 'history': x = MV.gal[o]; y = MV.gal[o + 1]; z = MV.gal[o + 2]; break;
      case 'audience': x = MV.gal[o] * 1.9; y = MV.gal[o + 1] * 1.9 - 4; z = MV.gal[o + 2] * 1.9; break;
      case 'genres': {
        const g = MV.prim[i], c = genreCenter[g], r = genreRadius[g] * Math.sqrt(rnd(i, 1)), a = rnd(i, 2) * Math.PI * 2;
        x = c[0] + Math.cos(a) * r; z = c[2] + Math.sin(a) * r; y = rated ? Y(m) + (rnd(i, 3) - 0.5) * 0.5 : -31;
        break;
      }
      case 'timeline': {
        const k = Math.max(0, ringOf[MV.prim[i]]);
        x = MV.year[i] ? xYear(MV.year[i]) + (rnd(i, 4) - 0.5) * 0.6 : 56; y = rated ? Y(m) : -30;
        z = (k - 8.5) * 1.9 + (rnd(i, 5) - 0.5) * 1.3;
        break;
      }
      case 'popularity': {
        const k = Math.max(0, ringOf[MV.prim[i]]);
        x = rated ? xPop(MV.n[i]) + (rnd(i, 6) - 0.5) * 0.5 : -50;
        y = rated ? Y(S.wrOn ? wrAt(i, S.wrM) : m) : -30;
        z = (k - 8.5) * 0.28 + (rnd(i, 7) - 0.5) * 0.8;
        break;
      }
      case 'distribution': {
        const l = distLevel[i], s = distAssign[i];
        if (l < 0) { x = 0; y = -40; z = 0; break; }
        x = (l - 4.5) * 7.2 + ((s % 6) - 2.5) * 0.86; z = ((Math.floor(s / 6) % 6) - 2.5) * 0.86; y = -22 + Math.floor(s / 36) * 0.56;
        break;
      }
      case 'matrix': {
        const r = popRank[i];
        x = r < 0 ? 0 : -48 + ((r + 0.5) / CAND.length) * 96; y = 23.0 + rnd(i, 8) * 1.2; z = 0;
        break;
      }
    }
    out[o] = x; out[o + 1] = y; out[o + 2] = z;
  }
  return out;
}

function layoutUsers(view) {
  const U = USERS.length, out = new Float32Array(U * 3);
  for (let k = 0; k < U; k++) {
    const u = USERS[k];
    if (view === 'matrix') { out[k * 3] = -49.6; out[k * 3 + 1] = 22.1 - ((userRank[k] + 0.5) / U) * 48.2; out[k * 3 + 2] = 0; }
    else { out[k * 3] = u[4]; out[k * 3 + 1] = u[5]; out[k * 3 + 2] = u[6]; }
  }
  return out;
}

// how big, bright and which colour each star is in a view (before filters)
const LEVEL_COL = [...Array(10)].map((_, l) => {
  const t = l / 9, a = hexRGB('#ff6b6b'), b = hexRGB('#f3ecd6'), c = hexRGB('#38d9a9');
  return t < 0.6 ? a.map((v, j) => lerp(v, b[j], t / 0.6)) : b.map((v, j) => lerp(v, c[j], (t - 0.6) / 0.4));
});
function ratingColor(m) {
  if (Number.isNaN(m)) return [0.38, 0.45, 0.46];
  const t = clamp((m - 1.5) / 3.2, 0, 1), a = hexRGB('#ff5a5f'), b = hexRGB('#f3ecd6'), c = hexRGB('#2fd5c3');
  return t < 0.62 ? a.map((v, j) => lerp(v, b[j], t / 0.62)) : b.map((v, j) => lerp(v, c[j], (t - 0.62) / 0.38));
}
function passes(i) {
  const f = S.filters;
  if (f.genres.size) {
    const ok = f.genreMode === 'all'
      ? [...f.genres].every((g) => (MV.mask[i] >> g) & 1)
      : [...f.genres].some((g) => (MV.mask[i] >> g) & 1);
    if (!ok) return false;
  }
  if (f.tag && !MV.tags[i].includes(f.tag)) return false;
  if ((f.y0 > YEAR0 || f.y1 < YEAR1) && (!MV.year[i] || MV.year[i] < f.y0 || MV.year[i] > f.y1)) return false;
  if (f.rmin > 0 && (!MV.n[i] || MV.mean[i] < f.rmin)) return false;
  return MV.n[i] >= f.nmin;
}
function filtersActive() { const f = S.filters; return f.genres.size > 0 || !!f.tag || f.y0 > YEAR0 || f.y1 < YEAR1 || f.rmin > 0 || f.nmin > 0; }
const AREA = new Set(['galaxy', 'history', 'train']);      // views laid out by taste: here a star may take its constellation's colour
function starColor(view, i) {
  if (S.colorMode === 'rating') return ratingColor(MV.mean[i]);
  if (S.colorMode === 'cluster' && AREA.has(view)) return [REGION[i * 3], REGION[i * 3 + 1], REGION[i * 3 + 2]];
  return GC[MV.prim[i]];
}
function movieLook(view, i, out) {
  const n = MV.n[i], rated = n > 0, f = Math.min(1, Math.log10(n + 1) / 2.52), sz = 0.3 + 0.62 * f;
  let a = 0, s = sz, c = starColor(view, i);
  switch (view) {
    case 'galaxy': a = MV.learned[i] ? 0.95 : rated ? 0.4 : 0.26; s = MV.learned[i] ? sizeOf(n) : 0.26; break;
    case 'genres': a = rated ? 0.85 : 0.2; s = sz * 0.8; break;
    case 'timeline': a = rated && MV.year[i] ? 0.6 : 0; break;
    case 'popularity': a = rated ? 0.62 : 0; break;
    case 'distribution': a = distLevel[i] >= 0 ? 0.62 : 0; s = 0.5; c = LEVEL_COL[Math.max(0, distLevel[i])]; break;
    case 'matrix': a = rated ? 0.6 : 0; s = 0.22; c = [0.72, 0.93, 0.9]; break;
    case 'audience': a = 0.05; s = 0.22; c = [0.5, 0.7, 0.7]; break;
    case 'train': [a, s, c] = trainLook(i, f, sz, c); break;
  }
  if (a && view !== 'distribution' && view !== 'matrix' && view !== 'train' && filtersActive() && !passes(i)) a *= 0.06;
  // one viewer's films, a path between two films, or a chosen film and its neighbours stand out from the rest
  if (view === 'galaxy' && S.sky) {
    const r = S.sky.map.get(i);
    if (r === undefined) a *= 0.09; else { const fav = S.sky.top.includes(i), few = clamp(140 / S.sky.map.size, 0.1, 1); a = fav ? 1 : 0.12 + 0.88 * few; s = fav ? 0.8 + 0.55 * f : (0.45 + 0.8 * few) * (0.6 + 0.4 * f); c = ratingColor(1.5 + ((r - 1) / 4) * 3.2); }
  } else if (HOT.size && a) { if (HOT.has(i)) { a = 1; s = Math.max(s, 0.95); } else a *= S.sel ? 0.34 : 0.08; }
  out[0] = a; out[1] = s; out[2] = c[0]; out[3] = c[1]; out[4] = c[2];
}
function userLook(view, k, out) {
  const u = USERS[k], c = hexRGB(PERSONA_COLORS[u[3]]);
  let a = 0, s = 0.7 + 1.1 * (Math.log10(u[1]) / Math.log10(2700));
  if (view === 'audience') a = S.persona < 0 || S.persona === u[3] ? 0.95 : 0.12;
  else if (view === 'matrix') { a = 0.85; s = 0.34; }
  out[0] = a; out[1] = s; out[2] = c[0]; out[3] = c[1]; out[4] = c[2];
}

// ============================================================ decorations: axes, guide lines and labels of each view
const rgba = (h, a) => [...hexRGB(h), a];
function circle(c, r, col, w = 1.4, seg = 64, y = 0) {
  const out = [];
  for (let k = 0; k < seg; k++) {
    const a0 = (k / seg) * Math.PI * 2, a1 = ((k + 1) / seg) * Math.PI * 2;
    out.push({ a: [c[0] + Math.cos(a0) * r, y, c[2] + Math.sin(a0) * r], b: [c[0] + Math.cos(a1) * r, y, c[2] + Math.sin(a1) * r], c: col, w });
  }
  return out;
}
function decorFor(view) {
  const L = [], T = [], dim = rgba('#9fd8d1', 0.22), axis = rgba('#9fd8d1', 0.4);
  const G = META.genres, gs = META.genre_stats;
  if (view === 'history' || view === 'galaxy') {
    for (const r of [24, 40, 56]) L.push(...circle([0, 0, 0], r, rgba('#9fd8d1', 0.1), 1, 96));
    if (view === 'galaxy' && !S.sky && !S.path && !S.duel && !S.sel && !S.cmp && !mine()) {
      META.constellations.forEach((c, k) => T.push({ p: [c.pos[0], c.pos[1] + 5, c.pos[2]], t: c.label, c: 'const dot', dot: REGION_COL[k], pri: 6 }));
      CAND.slice().sort((a, b) => MV.n[b] - MV.n[a]).slice(0, 14).forEach((i) => T.push({ i, t: MV.name[i], c: 'film', pri: 2 }));
    }
  } else if (view === 'train') {
    for (let k = 0; k < 3; k++) { const a = [0, 0, 0], b = [0, 0, 0], l = k === 1 ? 40 : 46; a[k] = -l; b[k] = l; L.push({ a, b, c: rgba('#9fd8d1', 0.26), w: 1.2 }); }
    T.push(...trainLabels());
  } else if (view === 'genres') {
    for (let g = 0; g < G.length; g++) {
      if (ringOf[g] < 0) continue;
      const st = gs.find((x) => x.g === g), c = genreCenter[g];
      L.push(...circle(c, genreRadius[g] + 0.8, rgba(GENRE_COLORS[g], 0.75), 2.2, 48, Y(st.mean)));
      T.push({ p: [c[0], Y(5) + 3.5 + (ARC.indexOf(g) % 2) * 4.2, c[2]], t: gName(g), s: `${fmt(primCount[g])} phim · ĐTB ${fmt(st.mean, 2)}`, c: 'const', pri: 5 });
    }
    // the overall mean C as a faint baseline through every column
    const pts = ARC.map((g) => [genreCenter[g][0], 0, genreCenter[g][2]]);
    for (let k = 1; k < pts.length; k++) L.push({ a: pts[k - 1], b: pts[k], c: rgba('#ffffff', 0.18), w: 1.2 });
    T.push({ p: [pts[pts.length - 1][0] + 6, 0, pts[pts.length - 1][2]], t: `C = ${fmt(META.wr.C, 2)}`, c: 'tick', pri: 4 });
    T.push({ p: [pts[0][0] - 2, Y(5) + 9, pts[0][2]], t: 'điểm cao hơn ←', c: 'tick', pri: 3 });
    T.push({ p: [pts[pts.length - 1][0] + 2, Y(5) + 9, pts[pts.length - 1][2]], t: '→ điểm thấp hơn', c: 'tick', pri: 3 });
  } else if (view === 'timeline') {
    const zf = 18.5, yb = -24;
    L.push({ a: [-50, yb, zf], b: [50, yb, zf], c: axis, w: 1.4 });
    for (let d = 1910; d <= 2010; d += 10) {
      L.push({ a: [xYear(d), yb, zf], b: [xYear(d), yb + 1.2, zf], c: axis, w: 1.4 });
      T.push({ p: [xYear(d), yb - 2.2, zf], t: String(d), c: 'tick', pri: 4 });
    }
    yAxis(L, T, -52, zf, axis);
    L.push({ a: [-50, 0, zf], b: [50, 0, zf], c: rgba('#ffffff', 0.12), w: 1 });
    T.push({ p: [50, 1.4, zf], t: `C = ${fmt(META.wr.C, 2)}`, c: 'tick', pri: 3 });
    // average of movie means per release year, 3-year smoothing, years with >= 5 rated movies
    const ys = META.years.filter((y) => y[2] != null && y[1] >= 5);
    const pts = ys.map((y, k) => { const w = ys.slice(Math.max(0, k - 1), k + 2); return [xYear(y[0]), Y(w.reduce((a, b) => a + b[2], 0) / w.length), 0]; });
    for (let k = 1; k < pts.length; k++) L.push({ a: [pts[k - 1][0], pts[k - 1][1], 19], b: [pts[k][0], pts[k][1], 19], c: rgba('#ff6b6b', 1), w: 4.5, f: 1 });
    const at = pts.find((p) => p[0] >= xYear(1948)) || pts[0];
    T.push({ p: [at[0], at[1] + 3.2, 19], t: 'Điểm trung bình theo năm', c: 'big', pri: 7 });
    T.push({ p: [0, yb - 5.5, zf], t: 'Năm phát hành', c: 'tick', pri: 3 });
    CAND.filter((i) => MV.year[i] && MV.year[i] < 1965).sort((a, b) => MV.n[b] - MV.n[a]).slice(0, 6).forEach((i) => T.push({ i, t: `${MV.name[i]} (${MV.year[i]})`, c: 'nb', pri: 2 }));
  } else if (view === 'popularity') {
    const zf = 9, yb = -24, x0 = xPop(1), x1 = xPop(330);
    L.push({ a: [x0, yb, zf], b: [x1, yb, zf], c: axis, w: 1.4 });
    for (const n of [1, 2, 5, 10, 20, 50, 100, 200, 300]) {
      L.push({ a: [xPop(n), yb, zf], b: [xPop(n), yb + 1.2, zf], c: axis, w: 1.4 });
      T.push({ p: [xPop(n), yb - 2.2, zf], t: fmt(n), c: 'tick', pri: 4 });
    }
    T.push({ p: [0, yb - 5.5, zf], t: 'Số lượt chấm (thang log)', c: 'tick', pri: 3 });
    yAxis(L, T, x0 - 2.5, zf, axis, S.wrOn ? 'Điểm có trọng số (WR)' : 'Điểm trung bình');
    L.push({ a: [x0, 0, zf], b: [x1, 0, zf], c: rgba('#ffffff', 0.18), w: 1.2 });
    T.push({ p: [x1 + 1, 0.6, zf], t: `C = ${fmt(META.wr.C, 2)}`, c: 'tick', pri: 4 });
    const xm = xPop(S.wrM);
    L.push({ a: [xm, yb, zf], b: [xm, 22, zf], c: rgba('#ff5a5f', S.wrOn ? 0.85 : 0.35), w: 2 });
    T.push({ p: [xm, 23.5, zf], t: `m = ${fmt(S.wrM)}`, c: 'big', pri: 7 });
    wrTop('', 6).forEach((i) => T.push({ i, t: MV.name[i], c: 'nb', pri: 3 }));
  } else if (view === 'distribution') {
    L.push({ a: [-37, -22.6, 3], b: [37, -22.6, 3], c: axis, w: 1.4 });
    META.distribution.forEach((cnt, l) => {
      const x = (l - 4.5) * 7.2, top = -22 + Math.floor((CAND.filter((i) => distLevel[i] === l).length - 1) / 36) * 0.56;
      T.push({ p: [x, -25, 3], t: fmt((l + 1) / 2, l % 2 ? 0 : 1), c: 'big', pri: 6 });
      T.push({ p: [x, top + 2.4, 0], t: fmt(cnt), c: 'tick', pri: 5 });
    });
    T.push({ p: [0, 26, 0], t: 'Mỗi hạt ≈ 10 lượt chấm', c: 'big', pri: 8 });
  } else if (view === 'matrix') {
    const c = QUAD.c, w = QUAD.s[0] / 2, h = QUAD.s[1] / 2, fr = rgba('#9fd8d1', 0.35);
    const P = [[c[0] - w, c[1] - h, 0], [c[0] + w, c[1] - h, 0], [c[0] + w, c[1] + h, 0], [c[0] - w, c[1] + h, 0]];
    for (let k = 0; k < 4; k++) L.push({ a: P[k], b: P[(k + 1) % 4], c: fr, w: 1.2 });
    T.push({ p: [-30, 27.5, 0], t: `${fmt(META.counts.rated_movies)} phim →`, s: 'xếp từ nhiều đến ít người xem', c: 'const', pri: 6 });
    T.push({ p: [-34, -29, 0], t: `↑ ${fmt(META.counts.users)} người xem`, s: 'mỗi hàng một người, từ nhiều lượt đến ít lượt', c: 'const', pri: 6 });
    T.push({ p: [12, -6, 0], t: `${fmt(META.stats.sparsity_pct, 1)}% ô trống`, c: 'huge', pri: 9 });
  } else if (view === 'audience') {
    META.personas.forEach((p, k) => T.push({ p: [p.pos[0], p.pos[1] + 5, p.pos[2]], t: p.label, s: `${fmt(p.size)} người · ${p.top.map(gName).join(', ')}`, c: 'const', pri: 6, col: PERSONA_COLORS[k] }));
  }
  return { lines: L, labels: T };
}
function yAxis(L, T, x, z, col, title = 'Điểm trung bình') {
  L.push({ a: [x, Y(0.5), z], b: [x, Y(5), z], c: col, w: 1.4 });
  for (let r = 1; r <= 5; r++) {
    L.push({ a: [x, Y(r), z], b: [x + 1.2, Y(r), z], c: col, w: 1.4 });
    T.push({ p: [x - 2, Y(r), z], t: fmt(r), c: 'tick', pri: 4 });
  }
  T.push({ p: [x, Y(5) + 3, z], t: title, c: 'tick', pri: 3 });
}
// top movies by weighted rating (with the current m), optionally in one genre
function wrTop(genre, k = 10, m = S.wrM) {
  const g = genre === '' ? -1 : META.genres.indexOf(genre);
  return CAND.filter((i) => MV.n[i] >= m && (g < 0 || (MV.mask[i] >> g) & 1)).sort((a, b) => wrAt(b, m) - wrAt(a, m) || MV.n[b] - MV.n[a]).slice(0, k);
}
// hidden gems: high rating with modest vote count (10..45 ratings)
function hiddenGems(genre, k = 10) {
  const g = genre === '' ? -1 : META.genres.indexOf(genre);
  return CAND.filter((i) => MV.n[i] >= 10 && MV.n[i] <= 45 && MV.mean[i] >= 3.9 && (g < 0 || (MV.mask[i] >> g) & 1))
    .sort((a, b) => wrAt(b, 10) - wrAt(a, 10) || MV.mean[b] - MV.mean[a]).slice(0, k);
}
// most polarizing movies: highest rating standard deviation among films with >= 30 ratings
function mostPolarizing(genre, k = 10) {
  const g = genre === '' ? -1 : META.genres.indexOf(genre);
  return CAND.filter((i) => MV.n[i] >= 30 && !Number.isNaN(MV.std[i]) && (g < 0 || (MV.mask[i] >> g) & 1))
    .sort((a, b) => MV.std[b] - MV.std[a] || MV.n[b] - MV.n[a]).slice(0, k);
}
