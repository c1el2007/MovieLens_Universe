// ============================================================ helpers
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const fmt = (x, d = 0) => (x == null || Number.isNaN(x) ? '–' : Number(x).toLocaleString('vi-VN', { minimumFractionDigits: d, maximumFractionDigits: d }));
const fold = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
const hexRGB = (h) => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
const store = {
  get(k, d) { try { const v = localStorage.getItem('mlu.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('mlu.' + k, JSON.stringify(v)); } catch { /* storage may be off */ } },
};
function toast(msg, ms = 2600) {
  const t = $('#toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(toast.h); toast.h = setTimeout(() => (t.hidden = true), ms);
}

// Vietnamese number words, so the narration voice reads 100.836 and 3,50 the way a person would
const DIG = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín'];
function read3(n, full) {
  const h = Math.floor(n / 100), t = Math.floor(n / 10) % 10, u = n % 10, out = [];
  if (h || full) out.push(DIG[h] + ' trăm');
  if (t === 0) { if (u && (h || full)) out.push('lẻ ' + DIG[u]); else if (u) out.push(DIG[u]); }
  else if (t === 1) out.push('mười' + (u === 5 ? ' lăm' : u ? ' ' + DIG[u] : ''));
  else out.push(DIG[t] + ' mươi' + (u === 1 ? ' mốt' : u === 4 ? ' tư' : u === 5 ? ' lăm' : u ? ' ' + DIG[u] : ''));
  return out.join(' ');
}
function vnInt(n) {
  if (n === 0) return 'không';
  const g = [];
  while (n > 0) { g.push(n % 1000); n = Math.floor(n / 1000); }
  const unit = ['', ' nghìn', ' triệu', ' tỷ'], out = [];
  for (let k = g.length - 1; k >= 0; k--) if (g[k]) out.push(read3(g[k], k < g.length - 1) + unit[k]);
  return out.join(' ');
}
function vnSpeak(text) {
  return text
    .replace(/(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d+))?(\s?%)?/g, (m, int, dec, pct) => {
      let s = vnInt(parseInt(int.replace(/\./g, ''), 10));
      if (dec) s += ' phẩy ' + (dec[0] !== '0' && dec.length <= 2 ? vnInt(parseInt(dec, 10)) : [...dec].map((d) => DIG[d]).join(' '));
      return s + (pct ? ' phần trăm' : '');
    })
    .replace(/→/g, ', rồi ').replace(/·/g, ', ').replace(/\s+/g, ' ');
}

// ============================================================ data
const GENRE_COLORS = ['#ff6b6b', '#ffc078', '#ffe066', '#c0eb75', '#69db7c', '#5c7cfa', '#f1f3f5', '#66d9e8', '#da77f2',
  '#adb5bd', '#f06595', '#868e96', '#fcc2d7', '#9775fa', '#ff8fab', '#38d9a9', '#ff922b', '#b8a77a', '#c97b4a', '#5f6f73'];
const GC = GENRE_COLORS.map(hexRGB);
const PERSONA_COLORS = ['#ff922b', '#5c7cfa', '#ff8fab', '#ffe066', '#66d9e8'];
const TABS = ['galaxy', 'genres', 'timeline', 'popularity', 'distribution', 'matrix', 'audience'];
const VIEWS = [...TABS, 'history', 'train'];

let META, N = 0;
const MV = {};               // per-movie columns
const NB = new Map();        // movie index -> {cos, cen, rec}
let USERS = [];              // viewer records
const byId = new Map();      // movieId -> index
const YEAR_IDX = new Map();  // year -> movie indices sorted by wr(10), mean, n
const GENRE_IDX = [];        // primary genre -> rated movie indices sorted by wr(10)

async function fetchJSON(name, onBytes) {
  const inline = document.getElementById('data-' + name);
  if (inline) { onBytes(inline.textContent.length); return JSON.parse(inline.textContent); }
  const res = await fetch('data/' + name + '.json');
  if (!res.ok) throw new Error(name + '.json: HTTP ' + res.status);
  if (!res.body || !res.body.getReader) { const t = await res.text(); onBytes(t.length); return JSON.parse(t); }
  const reader = res.body.getReader(), parts = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value); got += value.length; onBytes(value.length);
  }
  const buf = new Uint8Array(got);
  let o = 0;
  for (const p of parts) { buf.set(p, o); o += p.length; }
  return JSON.parse(new TextDecoder().decode(buf));
}

async function loadAll() {
  let got = 0;
  const total = Number(document.documentElement.dataset.bytes) || 1.9e6;
  const tick = (k) => {
    got += k;
    $('#lbar').style.width = Math.min(100, (got / total) * 100).toFixed(1) + '%';
    $('#lmsg').textContent = `Đang tải dữ liệu… ${fmt(got / 1048576, 1)} MB`;
  };
  const [meta, movies, nbs, users] = await Promise.all(['meta', 'movies', 'neighbors', 'users'].map((n) => fetchJSON(n, tick)));
  META = meta; N = movies.length; USERS = users;
  const cols = {
    id: new Int32Array(N), year: new Int16Array(N), mask: new Int32Array(N), prim: new Uint8Array(N), n: new Int32Array(N),
    mean: new Float32Array(N), wr: new Float32Array(N), std: new Float32Array(N), highPct: new Float32Array(N),
    gal: new Float32Array(N * 3), learned: new Uint8Array(N),
  };
  Object.assign(MV, cols, { name: [], fold: [], imdb: [], tmdb: [], tags: [], tagFold: [], hist: [] });
  for (const r of movies) {
    const i = r[0];
    MV.id[i] = r[1]; MV.name[i] = r[2]; MV.fold[i] = fold(r[2]); MV.year[i] = r[3] || 0; MV.mask[i] = r[4]; MV.prim[i] = r[5];
    MV.n[i] = r[6]; MV.mean[i] = r[7] ?? NaN; MV.wr[i] = r[8] ?? NaN;
    MV.gal[i * 3] = r[9]; MV.gal[i * 3 + 1] = r[10]; MV.gal[i * 3 + 2] = r[11]; MV.learned[i] = r[12];
    MV.imdb[i] = r[13]; MV.tmdb[i] = r[14]; MV.tags[i] = r[15]; MV.tagFold[i] = r[15].map(fold); MV.hist[i] = r[16];
    const h = r[16];
    if (h) {
      let tot = 0, s1 = 0, hi = 0;
      for (let l = 0; l < 10; l++) { const c = h[l], v = (l + 1) * 0.5; tot += c; s1 += c * v; if (v >= 4) hi += c; }
      const mu = tot ? s1 / tot : NaN;
      let s2 = 0;
      for (let l = 0; l < 10; l++) s2 += h[l] * ((l + 1) * 0.5 - mu) ** 2;
      MV.std[i] = tot > 1 ? Math.sqrt(s2 / (tot - 1)) : NaN;
      MV.highPct[i] = tot ? (hi / tot) * 100 : NaN;
    } else { MV.std[i] = NaN; MV.highPct[i] = NaN; }
    byId.set(r[1], i);
  }
  const unpack = (l) => (l ? l.map(([j, s]) => [j, s / 1000]) : null);
  for (const [i, cos, cen, rec] of nbs) NB.set(i, { cos: unpack(cos), cen: unpack(cen), rec: unpack(rec) });
  // pre-index movies by release year and primary genre for fast contextual ranking of all 9,742 films
  YEAR_IDX.clear(); GENRE_IDX.length = 0;
  for (let g = 0; g <= META.genres.length; g++) GENRE_IDX.push([]);
  for (let i = 0; i < N; i++) {
    if (MV.year[i]) {
      let arr = YEAR_IDX.get(MV.year[i]);
      if (!arr) { arr = []; YEAR_IDX.set(MV.year[i], arr); }
      arr.push(i);
    }
    if (MV.n[i]) GENRE_IDX[MV.prim[i]].push(i);
  }
  const byScore = (a, b) => (MV.n[b] ? wrAt(b, 10) : -1) - (MV.n[a] ? wrAt(a, 10) : -1) || MV.n[b] - MV.n[a];
  for (const arr of YEAR_IDX.values()) arr.sort(byScore);
  for (const arr of GENRE_IDX) arr.sort(byScore);
}

// every rating as flat arrays, loaded after the first picture: viewer, movie, stars, month since January 1996, held-out flag
const RAT = { n: 0, u: null, i: null, r: null, m: null, t: null, us: null, ms: null, ml: null, ord: null, mo: null, months: 0, done: false, ready: null };
function loadRatings() {
  RAT.ready = fetchJSON('ratings', () => {}).then((rows) => {
    const U = rows.length, n = rows.reduce((s, r) => s + r[2].length, 0);
    Object.assign(RAT, { n, u: new Uint16Array(n), i: new Uint16Array(n), r: new Float32Array(n), m: new Uint16Array(n), t: new Uint8Array(n),
      us: new Int32Array(U + 1), ms: new Int32Array(N + 1), ml: new Int32Array(n), ord: new Int32Array(n) });
    let k = 0;
    rows.forEach((row, u) => {
      RAT.us[u] = k;
      for (let j = 0; j < row[2].length; j++, k++) {
        const c = row[2].charCodeAt(j), held = c >= 97;
        RAT.u[k] = u; RAT.i[k] = parseInt(row[1].substr(j * 3, 3), 36); RAT.t[k] = held ? 1 : 0;
        RAT.r[k] = ((held ? c - 97 : c - 48) + 1) / 2; RAT.m[k] = parseInt(row[3].substr(j * 2, 2), 36);
      }
    });
    RAT.us[U] = n;
    // two indexes: ratings by movie, and ratings by month
    for (let j = 0; j < n; j++) RAT.ms[RAT.i[j] + 1]++;
    for (let i = 0; i < N; i++) RAT.ms[i + 1] += RAT.ms[i];
    const at = RAT.ms.slice();
    for (let j = 0; j < n; j++) RAT.ml[at[RAT.i[j]]++] = j;
    RAT.months = RAT.m.reduce((a, b) => Math.max(a, b), 0) + 1;
    RAT.mo = new Int32Array(RAT.months + 1);
    for (let j = 0; j < n; j++) RAT.mo[RAT.m[j] + 1]++;
    for (let q = 0; q < RAT.months; q++) RAT.mo[q + 1] += RAT.mo[q];
    const am = RAT.mo.slice();
    for (let j = 0; j < n; j++) RAT.ord[am[RAT.m[j]]++] = j;
    RAT.done = true;
  });
  RAT.ready.catch(() => {});
  return RAT.ready;
}
// viewers who rated both films
function sharedViewers(a, b) {
  if (!RAT.done) return 0;
  const seen = new Set();
  for (let k = RAT.ms[a]; k < RAT.ms[a + 1]; k++) seen.add(RAT.u[RAT.ml[k]]);
  let c = 0;
  for (let k = RAT.ms[b]; k < RAT.ms[b + 1]; k++) if (seen.has(RAT.u[RAT.ml[k]])) c++;
  return c;
}

const genresOf = (i) => META.genres.map((g, k) => ((MV.mask[i] >> k) & 1 ? k : -1)).filter((k) => k >= 0);
const gName = (k) => META.genres_vi[k];
const yearTxt = (i) => (MV.year[i] ? String(MV.year[i]) : 'không rõ năm');
const monthLabel = (m) => `${String((m % 12) + 1).padStart(2, '0')}/${1996 + Math.floor(m / 12)}`;
const C_ALL = () => META.wr.C;
const wrAt = (i, m) => (MV.n[i] ? (MV.n[i] / (MV.n[i] + m)) * MV.mean[i] + (m / (MV.n[i] + m)) * META.wr.C : NaN);
function movieBadge(i) {
  const n = MV.n[i], mean = MV.mean[i], std = MV.std[i], wr = MV.wr[i];
  if (!n) return { label: 'Chưa có lượt chấm', cls: 'b-mut' };
  if (n >= META.wr.m && wr >= 4.0) return { label: 'Kinh điển', cls: 'b-gold' };
  if (n >= 10 && n <= 45 && mean >= 3.9) return { label: 'Viên ngọc ẩn mình', cls: 'b-teal' };
  if (n >= 20 && !Number.isNaN(std) && std >= 1.15) return { label: 'Gây tranh cãi', cls: 'b-red' };
  if (n >= 20 && !Number.isNaN(std) && std <= 0.78) return { label: 'Đồng thuận cao', cls: 'b-teal' };
  if (n < 10) return { label: `Phim hiếm (${n} lượt)`, cls: 'b-purp' };
  return null;
}
function yearStatsOf(i) {
  const y = MV.year[i];
  if (!y || !YEAR_IDX.has(y)) return null;
  const arr = YEAR_IDX.get(y);
  return { year: y, rank: arr.indexOf(i) + 1, total: arr.length, list: arr };
}
function genrePctOf(i) {
  const arr = GENRE_IDX[MV.prim[i]];
  if (!arr || !arr.length || !MV.n[i]) return null;
  const r = arr.indexOf(i) + 1;
  return { g: MV.prim[i], rank: r, total: arr.length, pct: Math.max(1, Math.round((r / arr.length) * 100)) };
}
const movieByName = (q) => {
  if (q == null) return -1;
  const raw = String(q).trim();
  if (!raw) return -1;
  if (typeof q === 'number' || /^\d+$/.test(raw)) { const i = byId.get(Number(raw)); if (i != null) return i; }
  const ym = raw.match(/\((\d{4})\)\s*$/);
  const wantYear = ym ? +ym[1] : 0;
  const f = fold(raw.replace(/\s*\(\d{4}\)\s*$/, '').trim());
  if (!f) return -1;
  let best = -1, bs = -1;
  for (let i = 0; i < N; i++) {
    const t = MV.fold[i];
    let s = t === f ? 1e6 : t.startsWith(f) ? 1e5 : t.includes(f) ? 1e4 : -1;
    if (s < 0) continue;
    if (wantYear && MV.year[i] === wantYear) s += 5e5;
    s += MV.n[i];
    if (s > bs) { bs = s; best = i; }
  }
  return best;
};
function searchMovies(q, limit = 8, only = null) {
  const f = fold(String(q || '').trim());
  if (!f) return [];
  const toks = f.split(/\s+/).filter(Boolean);
  const yrTok = toks.find((t) => /^(19\d\d|20[0-2]\d)$/.test(t));
  const wordToks = toks.filter((t) => t !== yrTok);
  const gIdx = META ? META.genres.findIndex((g, k) => fold(g) === f || fold(META.genres_vi[k]) === f) : -1;
  const out = [];
  for (let i = 0; i < N; i++) {
    if (only && !only(i)) continue;
    const t = MV.fold[i], k = t.indexOf(f);
    let score = -1;
    if (k >= 0) score = (t === f ? 1e6 : 0) + (k === 0 ? 2e5 : 0) + 1e5 - t.length;
    else if (yrTok && MV.year[i] === +yrTok && (!wordToks.length || wordToks.every((w) => t.includes(w)))) score = 8e4 - t.length;
    else if (wordToks.length > 1 && wordToks.every((w) => t.includes(w))) score = 6e4 - t.length;
    else if (MV.tagFold[i] && MV.tagFold[i].some((tg) => tg.includes(f))) score = 4e4;
    else if (gIdx >= 0 && ((MV.mask[i] >> gIdx) & 1)) score = 2e4;
    if (score < 0) continue;
    out.push([score + MV.n[i] * 12 + (Number.isNaN(MV.wr[i]) ? 0 : MV.wr[i] * 50), i]);
  }
  return out.sort((a, b) => b[0] - a[0]).slice(0, limit).map((x) => x[1]);
}
function exportCSV(filename, headers, rows) {
  const cell = (v) => { const s = String(v ?? ''); return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const csv = '\uFEFF' + [headers, ...rows].map((r) => r.map(cell).join(',')).join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 9000);
  toast(`Đã xuất ${fmt(rows.length)} dòng ra ${filename}.`);
}

// ============================================================ 3D math (column-major 4x4)
const M4 = {
  persp(fovy, asp, near, far) {
    const f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far);
    return new Float32Array([f / asp, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0]);
  },
  look(e, t, u) {
    let zx = e[0] - t[0], zy = e[1] - t[1], zz = e[2] - t[2];
    let l = Math.hypot(zx, zy, zz) || 1; zx /= l; zy /= l; zz /= l;
    let xx = u[1] * zz - u[2] * zy, xy = u[2] * zx - u[0] * zz, xz = u[0] * zy - u[1] * zx;
    l = Math.hypot(xx, xy, xz) || 1; xx /= l; xy /= l; xz /= l;
    const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
    return new Float32Array([xx, yx, zx, 0, xy, yy, zy, 0, xz, yz, zz, 0,
      -(xx * e[0] + xy * e[1] + xz * e[2]), -(yx * e[0] + yy * e[1] + yz * e[2]), -(zx * e[0] + zy * e[1] + zz * e[2]), 1]);
  },
  mul(a, b) {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    }
    return o;
  },
};
