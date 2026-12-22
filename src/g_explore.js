// ============================================================ movie posters (procedural SVG offline + optional TMDB API)
const TMDB_CACHE = new Map();
function posterSvg(i) {
  const col = GENRE_COLORS[MV.prim[i]] || '#5be3d1';
  const yr = MV.year[i] ? String(MV.year[i]) : '—';
  const sc = MV.n[i] ? fmt(MV.mean[i], 1) : '–';
  const words = MV.name[i].replace(/[^A-Za-z0-9\s]/g, '').split(/\s+/).filter(Boolean);
  const init = (words.length >= 2 ? words[0][0] + words[1][0] : (words[0] || 'ML').slice(0, 2)).toUpperCase();
  const stars = [...Array(7)].map((_, k) => {
    const x = Math.round(12 + rnd(i + 11, k * 3 + 1) * 128), y = Math.round(14 + rnd(i + 11, k * 3 + 2) * 110);
    const r = (0.9 + rnd(i + 11, k * 3 + 3) * 1.8).toFixed(1);
    return `<circle cx="${x}" cy="${y}" r="${r}" fill="#fff" fill-opacity="0.55"/>`;
  }).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 152 224">
    <defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${col}" stop-opacity="0.34"/><stop offset="100%" stop-color="#04161b"/></linearGradient></defs>
    <rect width="152" height="224" fill="#062129"/><rect width="152" height="224" fill="url(#bg)"/>
    ${stars}
    <circle cx="76" cy="96" r="40" fill="none" stroke="${col}" stroke-opacity="0.5" stroke-width="1.5"/>
    <text x="76" y="108" text-anchor="middle" fill="#eaf5f2" font-family="system-ui,sans-serif" font-size="34" font-weight="800" letter-spacing="1">${init}</text>
    <text x="14" y="186" fill="#93b6b2" font-family="system-ui,sans-serif" font-size="15" font-weight="600">${yr}</text>
    <text x="138" y="186" text-anchor="end" fill="#ffe08a" font-family="system-ui,sans-serif" font-size="16" font-weight="700">★ ${sc}</text>
    <rect x="14" y="198" width="124" height="4" rx="2" fill="${col}" fill-opacity="0.8"/>
  </svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}
async function fetchTmdb(tmdbId) {
  const key = String(store.get('tmdbKey', '') || '').trim();
  if (!key || !tmdbId) return null;
  if (TMDB_CACHE.has(tmdbId)) return TMDB_CACHE.get(tmdbId);
  const bearer = key.length > 48;
  const base = `https://api.themoviedb.org/3/movie/${tmdbId}`;
  const opts = bearer ? { headers: { Authorization: 'Bearer ' + key, Accept: 'application/json' } } : {};
  const qs = (lang) => (bearer ? `?language=${lang}` : `?api_key=${encodeURIComponent(key)}&language=${lang}`);
  try {
    let res = await fetch(base + qs('vi-VN'), opts);
    if (!res.ok) return null;
    const data = await res.json();
    if (!data.overview) {
      const en = await fetch(base + qs('en-US'), opts);
      if (en.ok) { const d2 = await en.json(); data.overview = d2.overview || ''; data.poster_path = data.poster_path || d2.poster_path; }
    }
    const info = { poster: data.poster_path ? `https://image.tmdb.org/t/p/w300${data.poster_path}` : null, overview: data.overview || '', runtime: data.runtime || 0 };
    TMDB_CACHE.set(tmdbId, info);
    return info;
  } catch { return null; }
}
function loadTmdbInto(i, imgSel, ovSel) {
  const tid = MV.tmdb[i];
  if (!tid || !store.get('tmdbKey', '')) return;
  fetchTmdb(tid).then((info) => {
    if (!info) return;
    if (S.sel && S.sel.type === 'movie' && S.sel.i !== i && imgSel === '#mvPoster') return;
    const img = $(imgSel);
    if (img && info.poster) img.src = info.poster;
    const ov = ovSel && $(ovSel);
    if (ov && info.overview) { ov.textContent = info.overview + (info.runtime ? ` (${info.runtime} phút)` : ''); ov.hidden = false; }
  });
}

// ============================================================ live co-watched neighbors for rare/niche movies (< 10 ratings)
const COWATCH_CACHE = new Map();
function liveCoWatchSimilar(i, limit = 10) {
  if (!RAT.done || !MV.n[i]) return null;
  if (COWATCH_CACHE.has(i)) return COWATCH_CACHE.get(i);
  const scores = new Map(), co = new Map();
  let voters = 0;
  for (let k = RAT.ms[i]; k < RAT.ms[i + 1]; k++) {
    const j = RAT.ml[k], u = RAT.u[j], rA = RAT.r[j];
    voters++;
    const uMean = USERS[u][2], uWeight = 1 / Math.sqrt(Math.max(12, USERS[u][1]));
    const affA = Math.max(0.25, rA - 2.2);
    for (let x = RAT.us[u]; x < RAT.us[u + 1]; x++) {
      const m = RAT.i[x];
      if (m === i) continue;
      const rB = RAT.r[x];
      if (rB < 3.5) continue;
      const devB = Math.max(0.15, rB - uMean + 0.5);
      const idf = 1 / Math.log2(4 + MV.n[m]);
      scores.set(m, (scores.get(m) || 0) + affA * devB * uWeight * idf);
      co.set(m, (co.get(m) || 0) + 1);
    }
  }
  const minCo = voters >= 3 ? 2 : 1;
  let arr = [...scores].filter(([m]) => (co.get(m) || 0) >= minCo).map(([m, sc]) => [m, sc, co.get(m)]);
  if (arr.length < 5) arr = [...scores].map(([m, sc]) => [m, sc, co.get(m)]);
  arr.sort((a, b) => b[1] - a[1] || b[2] - a[2]);
  const top = arr.slice(0, limit);
  const mx = top.length ? top[0][1] : 1;
  const res = { list: top.map(([m, sc, c]) => [m, sc / Math.max(mx, 1e-6), c]), voters };
  COWATCH_CACHE.set(i, res);
  return res;
}

// ============================================================ forensic movie analytics (timeline, personas, live viewer log)
const MV_DEEP = { i: -1, tab: 'all' };
function movieForensics(i) {
  if (!RAT.done || !MV.n[i]) return null;
  const byYr = new Map(), per = META.personas.map((p, k) => ({ k, label: p.label, n: 0, sum: 0 })), viewers = [];
  let minM = Infinity, maxM = -1;
  for (let k = RAT.ms[i]; k < RAT.ms[i + 1]; k++) {
    const j = RAT.ml[k], u = RAT.u[j], r = RAT.r[j], mo = RAT.m[j];
    const yr = 1996 + Math.floor(mo / 12);
    let e = byYr.get(yr);
    if (!e) { e = { yr, n: 0, sum: 0 }; byYr.set(yr, e); }
    e.n++; e.sum += r;
    const pk = USERS[u][3];
    per[pk].n++; per[pk].sum += r;
    if (mo < minM) minM = mo;
    if (mo > maxM) maxM = mo;
    viewers.push({ u, r, m: mo, pk });
  }
  const timeline = [...byYr.values()].sort((a, b) => a.yr - b.yr);
  viewers.sort((a, b) => b.r - a.r || b.m - a.m);
  return { timeline, personas: per, viewers, minM, maxM, total: viewers.length };
}
function renderMovieTimelineSvg(tl) {
  if (!tl.length) return '';
  const w = 310, h = 72, padL = 22, padR = 6, padT = 8, padB = 16;
  const y0 = tl[0].yr, y1 = tl[tl.length - 1].yr, span = Math.max(1, y1 - y0);
  const maxN = Math.max(...tl.map((d) => d.n), 1);
  const bx = (yr) => (tl.length === 1 ? padL + (w - padL - padR) / 2 : padL + ((yr - y0) / span) * (w - padL - padR));
  const bw = clamp((w - padL - padR) / Math.max(tl.length, span + 1) - 1.5, 3, 18);
  const byMean = (m) => padT + (1 - clamp((m - 0.5) / 4.5, 0, 1)) * (h - padT - padB);
  const bars = tl.map((d) => {
    const bh = Math.max(2, (d.n / maxN) * (h - padT - padB - 4));
    const x = bx(d.yr) - bw / 2, y = h - padB - bh;
    return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" rx="2" fill="rgba(91,227,209,.28)"><title>Năm ${d.yr}: ${d.n} lượt · TB ${fmt(d.sum / d.n, 2)}★</title></rect>`;
  }).join('');
  const pts = tl.map((d) => `${bx(d.yr).toFixed(1)},${byMean(d.sum / d.n).toFixed(1)}`).join(' ');
  const dots = tl.map((d) => `<circle cx="${bx(d.yr).toFixed(1)}" cy="${byMean(d.sum / d.n).toFixed(1)}" r="2.6" fill="#ffe08a"><title>Năm ${d.yr}: TB ${fmt(d.sum / d.n, 2)}★ (${d.n} lượt)</title></circle>`).join('');
  return `<svg class="spark-svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="Lịch sử chấm điểm theo năm">
    <line x1="${padL}" y1="${byMean(3.5).toFixed(1)}" x2="${w - padR}" y2="${byMean(3.5).toFixed(1)}" stroke="rgba(255,255,255,.12)" stroke-dasharray="3 3"/>
    <text x="0" y="${padT + 4}">5★</text><text x="0" y="${h - padB}">1★</text>
    ${bars}
    ${tl.length > 1 ? `<polyline fill="none" stroke="#ffe08a" stroke-width="1.8" points="${pts}"/>` : ''}
    ${dots}
    <text x="${padL}" y="${h - 2}">${y0}</text>
    ${y1 !== y0 ? `<text x="${w - padR}" y="${h - 2}" text-anchor="end">${y1}</text>` : ''}
  </svg>`;
}
function renderMovieDeep(i) {
  const box = $('#mvDeep');
  if (!box) return;
  if (!MV.n[i]) { box.innerHTML = '<p class="note">Phim này nằm trong danh mục MovieLens nhưng chưa có lượt chấm nào trong tập 610 người xem.</p>'; return; }
  if (!RAT.done) { box.innerHTML = '<p class="note">Đang tải 100.836 lượt chấm để phân tích lịch sử & khán giả của phim…</p>'; return; }
  if (MV_DEEP.i !== i) { MV_DEEP.i = i; MV_DEEP.tab = 'all'; }
  const info = movieForensics(i);
  if (!info) return;
  const activePer = info.personas.filter((p) => p.n > 0).sort((a, b) => b.n - a.n);
  const maxP = Math.max(...activePer.map((p) => p.n), 1);
  const tab = MV_DEEP.tab;
  const shownV = info.viewers.filter((v) => (tab === 'hi' ? v.r >= 4 : tab === 'lo' ? v.r <= 2.5 : true));
  const hiCnt = info.viewers.filter((v) => v.r >= 4).length;
  const loCnt = info.viewers.filter((v) => v.r <= 2.5).length;
  box.innerHTML = `
    <div class="sub"><span>Lịch sử chấm điểm (${monthLabel(info.minM)} → ${monthLabel(info.maxM)})</span></div>
    <div class="spark-box">
      ${renderMovieTimelineSvg(info.timeline)}
      <p class="note" style="margin-top:2px;font-size:11.5px">Cột xanh: số lượt mỗi năm · Đường vàng: điểm TB từng năm (${info.timeline.length} năm có lượt chấm).</p>
    </div>
    <div class="sub"><span>Nhóm khán giả đã xem (${fmt(info.total)} người)</span></div>
    <div class="bars">${activePer.map((p) => `<div class="bar" style="grid-template-columns:8.8em 1fr 4.8em"><span>${esc(p.label)}</span><i style="width:${(p.n / maxP) * 100}%;background:${PERSONA_COLORS[p.k]}"></i><span>${fmt((p.n / info.total) * 100, 0)}% · ${fmt(p.sum / p.n, 1)}★</span></div>`).join('')}</div>
    <div class="sub"><span>Khán giả thật đã chấm</span><span class="mini" style="width:auto;gap:3px">
      <button data-vtab="all" aria-pressed="${tab === 'all'}" style="min-height:24px;padding:1px 7px;font-size:11px">Tất cả (${info.total})</button>
      <button data-vtab="hi" aria-pressed="${tab === 'hi'}" style="min-height:24px;padding:1px 7px;font-size:11px">≥4★ (${hiCnt})</button>
      <button data-vtab="lo" aria-pressed="${tab === 'lo'}" style="min-height:24px;padding:1px 7px;font-size:11px">≤2,5★ (${loCnt})</button>
    </span></div>
    <div class="vlog">${shownV.slice(0, 35).map((v) => `<button class="vrow" data-sky="${v.u}" title="Bấm để mở chòm sao phim của người xem #${USERS[v.u][0]}">
      <i style="width:8px;height:8px;border-radius:50%;background:${PERSONA_COLORS[v.pk]};flex:none"></i>
      <span style="flex:1"><b>#${esc(USERS[v.u][0])}</b> <span class="mut">· ${esc(META.personas[v.pk].label)}</span></span>
      <span class="mut" style="font-size:11px">${monthLabel(v.m)}</span>
      <span class="vstar" style="color:${v.r >= 4 ? 'var(--acc2)' : v.r <= 2.5 ? 'var(--acc)' : 'var(--you)'}">${fmt(v.r, v.r % 1 ? 1 : 0)}★</span>
    </button>`).join('') || '<p class="note">Không có khán giả nào trong mức này.</p>'}${shownV.length > 35 ? `<p class="note" style="padding:4px 8px">Hiển thị 35 / ${fmt(shownV.length)} khán giả.</p>` : ''}</div>`;
}

// ============================================================ forensic viewer history (all ratings of any of the 610 users)
const USR_HIST = { k: -1, q: '', filter: 'all', sort: 'high', limit: 25 };
function renderUserDeep(k) {
  const box = $('#usrDeep');
  if (!box) return;
  if (!RAT.done) { box.innerHTML = '<p class="note">Đang tải toàn bộ lịch sử chấm phim…</p>'; return; }
  if (USR_HIST.k !== k) Object.assign(USR_HIST, { k, q: '', filter: 'all', sort: 'high', limit: 25 });
  const hist = new Int32Array(10), items = [];
  let minM = Infinity, maxM = -1, rareCnt = 0, s2 = 0;
  const uMean = USERS[k][2];
  for (let j = RAT.us[k]; j < RAT.us[k + 1]; j++) {
    const i = RAT.i[j], r = RAT.r[j], mo = RAT.m[j];
    const bin = clamp(Math.round(r * 2) - 1, 0, 9);
    hist[bin]++;
    s2 += (r - uMean) ** 2;
    if (mo < minM) minM = mo;
    if (mo > maxM) maxM = mo;
    if (MV.n[i] < 15) rareCnt++;
    items.push({ i, r, m: mo });
  }
  const sd = items.length > 1 ? Math.sqrt(s2 / (items.length - 1)) : 0;
  const diff = uMean - META.stats.mean;
  const hmax = Math.max(...hist, 1);
  const fq = fold(USR_HIST.q.trim());
  let filtered = items.filter((it) => {
    if (USR_HIST.filter === 'hi' && it.r < 4) return false;
    if (USR_HIST.filter === 'lo' && it.r > 2.5) return false;
    if (USR_HIST.filter === 'rare' && MV.n[it.i] >= 15) return false;
    if (fq && !MV.fold[it.i].includes(fq) && String(MV.year[it.i]) !== fq) return false;
    return true;
  });
  const srt = USR_HIST.sort;
  if (srt === 'low') filtered.sort((a, b) => a.r - b.r || b.m - a.m);
  else if (srt === 'new') filtered.sort((a, b) => b.m - a.m || b.r - a.r);
  else if (srt === 'old') filtered.sort((a, b) => a.m - b.m || b.r - a.r);
  else if (srt === 'rare') filtered.sort((a, b) => MV.n[a.i] - MV.n[b.i] || b.r - a.r);
  else filtered.sort((a, b) => b.r - a.r || MV.n[b.i] - MV.n[a.i]);

  box.innerHTML = `
    <div class="sub"><span>Phân bố điểm của #${esc(USERS[k][0])} (${monthLabel(minM)} → ${monthLabel(maxM)})</span></div>
    <div class="hist">${[...hist].map((v, l) => `<i title="${fmt((l + 1) / 2, 1)}★: ${fmt(v)} phim" style="height:${Math.max(3, (v / hmax) * 100)}%;background:rgb(${LEVEL_COL[l].map((x) => Math.round(x * 255)).join(',')})"></i>`).join('')}</div>
    <div class="histx">${[...hist].map((_, l) => `<span>${l % 2 ? fmt((l + 1) / 2) : ''}</span>`).join('')}</div>
    <p class="note">${diff >= 0.1 ? `Chấm rộng tay hơn mức chung +${fmt(diff, 2)}★` : diff <= -0.1 ? `Chấm chặt tay hơn mức chung ${fmt(diff, 2)}★` : 'Gần sát mức trung bình chung'} · σ = ${fmt(sd, 2)} · Đã khám phá <b>${fmt(rareCnt)} phim hiếm</b> (&lt;15 lượt).</p>
    <div class="sub"><span>Toàn bộ phim đã chấm (${fmt(filtered.length)}/${fmt(items.length)})</span><button id="uhCsv" style="min-height:26px;padding:2px 8px;font-size:11.5px;font-weight:400">CSV</button></div>
    <div class="pre-chips">
      <button data-uf="all" aria-pressed="${USR_HIST.filter === 'all'}">Tất cả</button>
      <button data-uf="hi" aria-pressed="${USR_HIST.filter === 'hi'}">≥ 4★</button>
      <button data-uf="lo" aria-pressed="${USR_HIST.filter === 'lo'}">≤ 2,5★</button>
      <button data-uf="rare" aria-pressed="${USR_HIST.filter === 'rare'}">Phim hiếm (${fmt(rareCnt)})</button>
    </div>
    <div class="uh-bar">
      <input id="uhQ" type="search" value="${esc(USR_HIST.q)}" placeholder="Lọc trong lịch sử chấm…" aria-label="Lọc lịch sử người xem" autocomplete="off">
      <select id="uhSort" aria-label="Sắp xếp lịch sử">
        <option value="high" ${srt === 'high' ? 'selected' : ''}>Điểm cao → thấp</option>
        <option value="low" ${srt === 'low' ? 'selected' : ''}>Điểm thấp → cao</option>
        <option value="new" ${srt === 'new' ? 'selected' : ''}>Mới chấm nhất</option>
        <option value="old" ${srt === 'old' ? 'selected' : ''}>Cũ nhất</option>
        <option value="rare" ${srt === 'rare' ? 'selected' : ''}>Phim hiếm nhất</option>
      </select>
    </div>
    <div class="mlist">${filtered.slice(0, USR_HIST.limit).map((it) => `<button data-movie="${it.i}"><span style="flex:1">${esc(MV.name[it.i])} <span class="mut">${MV.year[it.i] || ''} · ${monthLabel(it.m)}</span></span><small style="color:${it.r >= 4 ? 'var(--acc2)' : it.r <= 2.5 ? 'var(--acc)' : 'var(--you)'};font-weight:700">${fmt(it.r, it.r % 1 ? 1 : 0)}★</small></button>`).join('') || '<p class="note">Không có phim khớp bộ lọc.</p>'}</div>
    ${filtered.length > USR_HIST.limit ? `<button id="uhMore" class="wide">Xem thêm (${fmt(filtered.length - USR_HIST.limit)} phim còn lại)</button>` : ''}`;
  const iq = $('#uhQ');
  if (iq) iq.oninput = () => { const pos = iq.selectionStart; USR_HIST.q = iq.value; USR_HIST.limit = 25; renderUserDeep(k); const nq = $('#uhQ'); if (nq) { nq.focus(); if (pos != null) nq.setSelectionRange(pos, pos); } };
  const is = $('#uhSort');
  if (is) is.onchange = () => { USR_HIST.sort = is.value; USR_HIST.limit = 25; renderUserDeep(k); };
  const more = $('#uhMore');
  if (more) more.onclick = () => { USR_HIST.limit += 35; renderUserDeep(k); };
  const csv = $('#uhCsv');
  if (csv) csv.onclick = () => exportCSV(`MovieLens_user_${USERS[k][0]}.csv`,
    ['movieId', 'TenPhim', 'Nam', 'DiemNguoiXem', 'ThangCham', 'DiemTBPhim', 'SoLuotPhim'],
    filtered.map((it) => [MV.id[it.i], MV.name[it.i], MV.year[it.i] || '', it.r, monthLabel(it.m), MV.mean[it.i].toFixed(2), MV.n[it.i]]));
}

// ============================================================ compare two movies side by side
const CMP = { a: -1, b: -1, idx: 0 };
const CLASSIC_PAIRS = [
  [58559, 79132], // The Dark Knight vs Inception
  [1, 4306],      // Toy Story vs Shrek
  [858, 296],     // The Godfather vs Pulp Fiction
  [2571, 109487], // The Matrix vs Interstellar
  [318, 356],     // The Shawshank Redemption vs Forrest Gump
  [1258, 593],    // The Shining vs The Silence of the Lambs
  [260, 4993],    // Star Wars IV vs LOTR Fellowship
];
function sharedAudienceStats(a, b) {
  if (!RAT.done) return null;
  const rA = new Map();
  for (let k = RAT.ms[a]; k < RAT.ms[a + 1]; k++) { const j = RAT.ml[k]; rA.set(RAT.u[j], RAT.r[j]); }
  let both = 0, sA = 0, sB = 0, winA = 0, tie = 0, winB = 0;
  const xs = [], ys = [];
  for (let k = RAT.ms[b]; k < RAT.ms[b + 1]; k++) {
    const j = RAT.ml[k], u = RAT.u[j], va = rA.get(u);
    if (va === undefined) continue;
    const vb = RAT.r[j];
    both++; sA += va; sB += vb; xs.push(va); ys.push(vb);
    if (va > vb) winA++; else if (vb > va) winB++; else tie++;
  }
  let corr = NaN;
  if (both >= 5) {
    const ma = sA / both, mb = sB / both;
    let num = 0, da = 0, db = 0;
    for (let k = 0; k < both; k++) { const x = xs[k] - ma, y = ys[k] - mb; num += x * y; da += x * x; db += y * y; }
    if (da > 0 && db > 0) corr = num / Math.sqrt(da * db);
  }
  return { both, meanA: both ? sA / both : NaN, meanB: both ? sB / both : NaN, winA, tie, winB, corr };
}
function toolCompare(a, b) {
  leaveHero();
  stopCruise();
  if (S.panel === 'cmp' && a == null && b == null) { closePanel(); return; }
  if (S.view === 'history' || S.view === 'train') applyView('galaxy', { cam: false });
  if (a != null) {
    CMP.a = a;
    if (b != null) CMP.b = b;
    else if (CMP.b < 0 || CMP.b === a) {
      const nb = simList(a).list;
      CMP.b = nb.length ? nb[0][0] : movieByName(a === movieByName('Inception') ? 'The Dark Knight' : 'Inception');
    }
  } else if (CMP.a < 0 || CMP.b < 0) {
    const [ma, mb] = CLASSIC_PAIRS[0];
    CMP.a = byId.get(ma) ?? movieByName('The Dark Knight');
    CMP.b = byId.get(mb) ?? movieByName('Inception');
  }
  S.sel = null; S.sky = null; S.path = null; S.duel = null; S.focus = -1;
  openPanel('cmp');
  setCompare();
}
function setCompare(frame = true) {
  $('#ca').value = CMP.a >= 0 ? MV.name[CMP.a] : '';
  $('#cb').value = CMP.b >= 0 ? MV.name[CMP.b] : '';
  S.cmp = CMP.a >= 0 && CMP.b >= 0 && CMP.a !== CMP.b ? { a: CMP.a, b: CMP.b } : null;
  if (!SPATIAL.has(S.view)) { const keep = S.cmp; applyView('galaxy', { cam: false }); S.cmp = keep; openPanel('cmp'); }
  refreshFocus();
  renderCompare();
  updateHash();
  if (S.cmp && frame) {
    const P = [tgtPos(S.cmp.a), tgtPos(S.cmp.b)], c = middle(P);
    freeAt = -9;
    flyTo({ t: c, dist: fitDist(P, c, 36) }, 1.5);
    spawnBurst(tgtPos(S.cmp.a), [1, 0.88, 0.54]);
    spawnBurst(tgtPos(S.cmp.b), [0.36, 0.89, 0.82]);
  }
}
function renderCompare() {
  const box = $('#cmpBody');
  if (!box) return;
  if (!S.cmp) {
    box.innerHTML = `<p class="note">${CMP.a === CMP.b ? 'Hãy chọn hai bộ phim khác nhau.' : 'Hãy chọn hai bộ phim để đối chiếu.'}</p>`;
    $('#cmPath').disabled = true;
    return;
  }
  const { a, b } = S.cmp;
  const rA = wrRank(a), rB = wrRank(b);
  const canPath = inGraph(a) && inGraph(b);
  $('#cmPath').disabled = !canPath;
  const path = canPath ? shortestPath(a, b) : null;
  const sh = sharedAudienceStats(a, b);
  const hA = MV.hist[a], hB = MV.hist[b];
  let histHtml = '';
  if (hA && hB) {
    const pA = hA.map((v) => v / Math.max(1, MV.n[a])), pB = hB.map((v) => v / Math.max(1, MV.n[b]));
    const mx = Math.max(...pA, ...pB, 0.01);
    histHtml = `<div class="sub"><span>Phân bố điểm (% mỗi mức)</span></div>
      <div class="key" style="margin-top:0"><span><i style="background:var(--you)"></i>${esc(MV.name[a])}</span><span><i style="background:var(--acc2)"></i>${esc(MV.name[b])}</span></div>
      <div class="dual-hist">${pA.map((va, l) => `<div class="bin" title="${fmt((l + 1) / 2, 1)}★: A ${fmt(va * 100, 1)}% (${hA[l]}) · B ${fmt(pB[l] * 100, 1)}% (${hB[l]})"><i style="height:${Math.max(3, (va / mx) * 100)}%;background:var(--you)"></i><i style="height:${Math.max(3, (pB[l] / mx) * 100)}%;background:var(--acc2)"></i></div>`).join('')}</div>
      <div class="histx">${pA.map((_, l) => `<span>${l % 2 ? fmt((l + 1) / 2) : ''}</span>`).join('')}</div>`;
  }
  const row = (label, va, vb, txtA, txtB, lowerBetter = false) => {
    const ok = !Number.isNaN(va) && !Number.isNaN(vb) && va !== vb;
    const aWin = ok && (lowerBetter ? va < vb : va > vb);
    const bWin = ok && !aWin;
    return `<tr><td>${label}</td><td class="${aWin ? 'winA' : ''}">${txtA}</td><td class="${bWin ? 'win' : ''}">${txtB}</td></tr>`;
  };
  const sharedG = genresOf(a).filter((g) => META.genres[g] !== 'IMAX' && ((MV.mask[b] >> g) & 1));
  let audHtml = '';
  if (!RAT.done) audHtml = '<p class="note">Đang tải lượt chấm để phân tích khán giả chung…</p>';
  else if (sh.both === 0) audHtml = '<p class="note">Không có người xem nào trong 610 người chấm cả hai phim này.</p>';
  else {
    const p1 = (sh.winA / sh.both) * 100, p2 = (sh.tie / sh.both) * 100, p3 = (sh.winB / sh.both) * 100;
    audHtml = `<div class="sub"><span>Khán giả đã xem cả hai (${fmt(sh.both)} người)</span></div>
      <div class="stats t2" style="margin:6px 0"><div><b style="color:var(--you)">${fmt(sh.meanA, 2)}★</b><span>họ chấm phim A</span></div><div><b style="color:var(--acc2)">${fmt(sh.meanB, 2)}★</b><span>họ chấm phim B</span></div></div>
      <div class="split-bar" title="Chấm A cao hơn ${fmt(p1, 0)}% · Bằng nhau ${fmt(p2, 0)}% · Chấm B cao hơn ${fmt(p3, 0)}%"><i style="width:${p1}%;background:var(--you)"></i><i style="width:${p2}%;background:rgba(255,255,255,.35)"></i><i style="width:${p3}%;background:var(--acc2)"></i></div>
      <p class="note" style="margin-top:4px">A cao hơn: <b>${fmt(sh.winA)}</b> (${fmt(p1, 0)}%) · Bằng nhau: <b>${fmt(sh.tie)}</b> · B cao hơn: <b>${fmt(sh.winB)}</b> (${fmt(p3, 0)}%)${!Number.isNaN(sh.corr) ? `<br>Tương quan gu giữa 2 phim: <b>r = ${fmt(sh.corr, 2)}</b>` : ''}</p>`;
  }
  box.innerHTML = `<div class="cmp-grid">
      <div class="cmp-card a"><img id="cmpPA" class="mv-poster" style="width:52px;height:76px;float:right;margin:0 0 4px 6px" src="${posterSvg(a)}" alt=""><small style="color:var(--you)">Phim A · ${esc(yearTxt(a))}</small><b>${esc(MV.name[a])}</b><button data-movie="${a}" style="min-height:26px;padding:2px 8px;font-size:11.5px;margin-top:6px">Chi tiết</button></div>
      <div class="cmp-card b"><img id="cmpPB" class="mv-poster" style="width:52px;height:76px;float:right;margin:0 0 4px 6px" src="${posterSvg(b)}" alt=""><small style="color:var(--acc2)">Phim B · ${esc(yearTxt(b))}</small><b>${esc(MV.name[b])}</b><button data-movie="${b}" style="min-height:26px;padding:2px 8px;font-size:11.5px;margin-top:6px">Chi tiết</button></div>
    </div>
    <table class="cmp-tbl">
      <thead><tr><th>Chỉ số</th><th style="color:var(--you)">Phim A</th><th style="color:var(--acc2)">Phim B</th></tr></thead>
      <tbody>
        ${row('Lượt chấm', MV.n[a], MV.n[b], fmt(MV.n[a]), fmt(MV.n[b]))}
        ${row('Điểm TB', MV.mean[a], MV.mean[b], fmt(MV.mean[a], 2), fmt(MV.mean[b], 2))}
        ${row('Điểm WR', MV.wr[a], MV.wr[b], fmt(MV.wr[a], 2), fmt(MV.wr[b], 2))}
        ${row('Hạng WR', rA || NaN, rB || NaN, rA ? '#' + fmt(rA) : '–', rB ? '#' + fmt(rB) : '–', true)}
        ${row('Độ lệch σ', MV.std[a], MV.std[b], fmt(MV.std[a], 2), fmt(MV.std[b], 2), true)}
        ${row('Tỷ lệ ≥ 4★', MV.highPct[a], MV.highPct[b], Number.isNaN(MV.highPct[a]) ? '–' : fmt(MV.highPct[a], 0) + '%', Number.isNaN(MV.highPct[b]) ? '–' : fmt(MV.highPct[b], 0) + '%')}
      </tbody>
    </table>
    ${histHtml}
    ${audHtml}
    <p class="note">${sharedG.length ? `Cùng thể loại: ${sharedG.map((g) => esc(gName(g))).join(', ')}. ` : 'Không chung thể loại nào. '}${path ? `Khoảng cách trên đồ thị tương tự: <b>${path.nodes.length - 1} bước</b>.` : ''}</p>`;
  loadTmdbInto(a, '#cmpPA');
  loadTmdbInto(b, '#cmpPB');
}

// ============================================================ tag explorer (1,199 unique audience tags across 1,572 movies)
let TAG_LIST = [], TAG_MAP = new Map(), TAG_SORT = 'pop';
function buildTagIndex() {
  TAG_MAP.clear();
  for (let i = 0; i < N; i++) {
    for (const tg of MV.tags[i]) {
      let e = TAG_MAP.get(tg);
      if (!e) { e = { tag: tg, fold: fold(tg), movies: [], sum: 0, rated: 0 }; TAG_MAP.set(tg, e); }
      e.movies.push(i);
      if (MV.n[i]) { e.sum += MV.mean[i]; e.rated++; }
    }
  }
  TAG_LIST = [...TAG_MAP.values()].map((e) => ({ ...e, count: e.movies.length, mean: e.rated ? e.sum / e.rated : NaN }));
}
function searchTags(q, limit = 8) {
  const f = fold(String(q || '').trim().replace(/^#+/, ''));
  if (!f) return [];
  return TAG_LIST.filter((t) => t.fold.includes(f)).sort((a, b) => (b.fold.startsWith(f) ? 1 : 0) - (a.fold.startsWith(f) ? 1 : 0) || b.count - a.count).slice(0, limit);
}
function toolTags() {
  stopCruise();
  togglePanel('tags', () => renderTagExplorer());
}
function openTag(tag) {
  leaveHero();
  stopCruise();
  if (!TAG_MAP.has(tag)) { toast('Không tìm thấy tag #' + tag); return; }
  S.filters.tag = S.filters.tag === tag && S.panel === 'tags' ? '' : tag;
  if (!SPATIAL.has(S.view)) applyView('galaxy', { cam: false });
  if (S.panel !== 'tags') {
    S.sel = null; S.sky = null; S.path = null; S.duel = null; S.cmp = null; S.focus = -1;
    openPanel('tags');
  }
  syncFilters();
  renderTagExplorer();
  if (S.filters.tag) {
    const P = TAG_MAP.get(tag).movies.filter((i) => MV.learned[i] || S.view !== 'galaxy').slice(0, 40).map(tgtPos);
    if (P.length >= 2) { freeAt = -9; const c = middle(P); flyTo({ t: c, dist: fitDist(P, c, 36, 115) }, 1.5); }
    else if (P.length === 1) flyTo({ t: P[0], dist: 38 }, 1.4);
  }
}
function renderTagExplorer() {
  if (!TAG_LIST.length) buildTagIndex();
  const q = ($('#tagQ')?.value || '').trim(), active = S.filters.tag;
  $('#tagIntro').textContent = `${fmt(TAG_LIST.length)} tag khác nhau do khán giả MovieLens gắn cho ${fmt(MV.tags.filter((x) => x.length).length)} bộ phim. Bấm một tag để thắp sáng cụm phim đó trong thiên hà 3D.`;
  $$('#tagSort button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.ts === TAG_SORT)));
  let list = q ? searchTags(q, 80) : TAG_LIST.slice();
  if (TAG_SORT === 'high') list = list.filter((t) => t.count >= 4 && !Number.isNaN(t.mean)).sort((a, b) => b.mean - a.mean || b.count - a.count);
  else list.sort((a, b) => b.count - a.count || (b.mean || 0) - (a.mean || 0));
  $('#tagCloud').innerHTML = list.slice(0, 50).map((t) => `<button class="tag-chip" data-tag="${esc(t.tag)}" aria-pressed="${active === t.tag}">#${esc(t.tag)} <small>${TAG_SORT === 'high' ? fmt(t.mean, 2) + '★' : t.count}</small></button>`).join('') || '<p class="note">Không tìm thấy tag phù hợp.</p>';
  const det = $('#tagDetail');
  if (!active || !TAG_MAP.has(active)) {
    det.innerHTML = '<p class="note">Chọn một tag ở trên để lọc thiên hà 3D và xem danh sách phim mang tag đó.</p>';
    return;
  }
  const info = TAG_MAP.get(active);
  const mvs = info.movies.slice().sort((a, b) => (MV.n[b] ? wrAt(b, 10) : -1) - (MV.n[a] ? wrAt(a, 10) : -1) || MV.n[b] - MV.n[a]);
  det.innerHTML = `<div class="sub"><span>#${esc(active)} (${fmt(mvs.length)} phim · TB ${fmt(info.rated ? info.sum / info.rated : NaN, 2)}★)</span><button data-cleartag="1" style="min-height:28px;padding:2px 8px;font-size:12px">Bỏ lọc</button></div>
    <div class="mlist">${mvs.slice(0, 25).map((i, k) => `<button data-movie="${i}"><span class="rk">${k + 1}</span><span style="flex:1">${esc(MV.name[i])} <span class="mut">${MV.year[i] || ''}</span></span><small>${MV.n[i] ? fmt(MV.mean[i], 2) + '★ · ' + fmt(MV.n[i]) : '0 lượt'}</small></button>`).join('')}</div>
    ${mvs.length > 25 ? `<p class="note">Hiển thị 25/${fmt(mvs.length)} phim dẫn đầu.</p>` : ''}
    <button class="wide" id="tagCsv">Xuất ${fmt(mvs.length)} phim mang tag #${esc(active)} ra CSV</button>`;
  const btn = $('#tagCsv');
  if (btn) btn.onclick = () => exportCSV(`MovieLens_tag_${active.replace(/[^a-z0-9]+/gi, '_')}.csv`,
    ['movieId', 'TenPhim', 'Nam', 'TheLoai', 'SoLuot', 'DiemTB', 'DiemWR'],
    mvs.map((i) => [MV.id[i], MV.name[i], MV.year[i] || '', genresOf(i).map(gName).join(' | '), MV.n[i], Number.isNaN(MV.mean[i]) ? '' : MV.mean[i].toFixed(3), Number.isNaN(MV.wr[i]) ? '' : MV.wr[i].toFixed(3)]));
}

// ============================================================ full 9,742-movie deep catalog browser
const CAT = { preset: 'all', sort: 'wr', useFilter: true, limit: 40, list: [] };
function toolCatalog() {
  stopCruise();
  togglePanel('cat', () => renderCatalog());
}
function openCatalog({ preset, sort, q, useFilter } = {}) {
  leaveHero();
  stopCruise();
  if (preset != null) CAT.preset = preset;
  if (sort != null) { CAT.sort = sort; if ($('#catSort')) $('#catSort').value = sort; }
  if (q != null && $('#catQ')) $('#catQ').value = q;
  if (useFilter != null) CAT.useFilter = useFilter;
  CAT.limit = 40;
  openPanel('cat');
  renderCatalog();
}
function renderCatalog() {
  const listEl = $('#catList');
  if (!listEl) return;
  const raw = ($('#catQ')?.value || '').trim(), f = fold(raw);
  const toks = f ? f.split(/\s+/).filter(Boolean) : [];
  const gIdx = f ? META.genres.findIndex((g, k) => fold(g) === f || fold(META.genres_vi[k]) === f) : -1;
  $$('#catPre [data-cp]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.cp === CAT.preset)));
  $('#catUseF').setAttribute('aria-pressed', String(CAT.useFilter));
  $('#catUseF').textContent = CAT.useFilter ? (filtersActive() ? 'Theo bộ lọc (bật)' : 'Theo bộ lọc') : 'Bỏ qua lọc trái';
  const out = [];
  const syncF = CAT.useFilter && filtersActive();
  for (let i = 0; i < N; i++) {
    if (syncF && !passes(i)) continue;
    const n = MV.n[i];
    if (CAT.preset === 'rare' && (n < 1 || n > 10)) continue;
    if (CAT.preset === 'gems' && (n < 10 || n > 45 || MV.mean[i] < 3.9)) continue;
    if (CAT.preset === 'polar' && (n < 20 || Number.isNaN(MV.std[i]) || MV.std[i] < 1.15)) continue;
    if (CAT.preset === 'old' && (!MV.year[i] || MV.year[i] >= 1970)) continue;
    if (CAT.preset === 'tagged' && !MV.tags[i].length) continue;
    if (CAT.preset === 'zero' && n !== 0) continue;
    if (toks.length) {
      const hay = MV.fold[i] + ' ' + (MV.year[i] || '') + ' ' + (MV.tagFold[i] ? MV.tagFold[i].join(' ') : '');
      const hitTok = toks.every((t) => hay.includes(t));
      const hitGen = gIdx >= 0 && ((MV.mask[i] >> gIdx) & 1);
      if (!hitTok && !hitGen) continue;
    }
    out.push(i);
  }
  const s = CAT.sort;
  if (s === 'mean') out.sort((a, b) => (MV.n[b] ? MV.mean[b] : -1) - (MV.n[a] ? MV.mean[a] : -1) || MV.n[b] - MV.n[a]);
  else if (s === 'least') out.sort((a, b) => MV.n[a] - MV.n[b] || (MV.mean[b] || 0) - (MV.mean[a] || 0));
  else if (s === 'most') out.sort((a, b) => MV.n[b] - MV.n[a] || (MV.mean[b] || 0) - (MV.mean[a] || 0));
  else if (s === 'polar') out.sort((a, b) => (Number.isNaN(MV.std[b]) ? -1 : MV.std[b]) - (Number.isNaN(MV.std[a]) ? -1 : MV.std[a]) || MV.n[b] - MV.n[a]);
  else if (s === 'new') out.sort((a, b) => MV.year[b] - MV.year[a] || MV.n[b] - MV.n[a]);
  else if (s === 'old') out.sort((a, b) => (MV.year[a] || 9999) - (MV.year[b] || 9999) || MV.n[b] - MV.n[a]);
  else if (s === 'az') out.sort((a, b) => MV.name[a].localeCompare(MV.name[b]));
  else out.sort((a, b) => (MV.n[b] ? wrAt(b, S.wrM) : -1) - (MV.n[a] ? wrAt(a, S.wrM) : -1) || MV.n[b] - MV.n[a]);

  CAT.list = out;
  const shown = out.slice(0, CAT.limit);
  $('#catInfo').textContent = `Hiển thị ${fmt(shown.length)} / ${fmt(out.length)} phim`;
  listEl.innerHTML = shown.map((i) => {
    const g = genresOf(i).slice(0, 2).map(gName).join(', ');
    const tg = MV.tags[i].length ? ` · #${MV.tags[i][0]}` : '';
    const sub = `${MV.year[i] || '–'} · ${g || 'Chưa rõ'}${tg}`;
    const right = MV.n[i] ? `<b>${fmt(MV.mean[i], 2)}★</b><br><span class="mut">${fmt(MV.n[i])} lượt${!Number.isNaN(MV.std[i]) && s === 'polar' ? ' · σ ' + fmt(MV.std[i], 2) : ''}</span>` : '<span class="mut">0 lượt</span>';
    return `<button class="cat-item" data-movie="${i}">
      <i class="ci-dot" style="background:${GENRE_COLORS[MV.prim[i]]}"></i>
      <span class="ci-main"><span class="ci-t">${esc(MV.name[i])}</span><span class="ci-s">${esc(sub)}</span></span>
      <span class="ci-r">${right}</span>
    </button>`;
  }).join('') || '<p class="note">Không có bộ phim nào khớp bộ lọc hiện tại.</p>';
  const more = $('#catMore');
  more.hidden = shown.length >= out.length;
  if (!more.hidden) more.textContent = `Xem thêm (${fmt(out.length - shown.length)} phim còn lại)`;
}

// ============================================================ living cosmic cruise, random diverse discovery & HUD
const CRUISE = { on: false, timer: 0, i: -1, bucket: 0, seen: new Set(), hudT: 0 };
function pickDiverseMovie() {
  const buckets = [
    () => CAND.filter((i) => MV.n[i] >= 10 && MV.n[i] <= 45 && MV.mean[i] >= 3.9),       // hidden gems
    () => CAND.filter((i) => MV.n[i] >= 3 && MV.n[i] <= 12 && MV.mean[i] >= 3.8),        // rare indie gems
    () => CAND.filter((i) => MV.n[i] >= 25 && !Number.isNaN(MV.std[i]) && MV.std[i] >= 1.15), // polarizing
    () => CAND.filter((i) => MV.year[i] && MV.year[i] < 1975 && MV.n[i] >= 8),           // vintage classics
    () => CAND.filter((i) => MV.tags[i].length >= 2 && MV.n[i] >= 5),                    // tagged discoveries
    () => CAND.filter((i) => MV.n[i] >= 15 && MV.n[i] <= 80),                            // mid-tier sleeper films
  ];
  const labels = ['Viên ngọc ẩn mình', 'Phim hiếm đáng chú ý', 'Tác phẩm gây tranh cãi', 'Điện ảnh kinh điển xưa', 'Phim giàu tag khán giả', 'Góc khuất trong thiên hà'];
  const bIdx = CRUISE.bucket++ % buckets.length;
  let pool = buckets[bIdx]().filter((i) => !CRUISE.seen.has(i) && (!filtersActive() || passes(i)));
  if (!pool.length) pool = CAND.filter((i) => !CRUISE.seen.has(i));
  if (!pool.length) { CRUISE.seen.clear(); pool = CAND; }
  const i = pool[Math.floor(Math.random() * pool.length)];
  CRUISE.seen.add(i);
  if (CRUISE.seen.size > 120) CRUISE.seen.clear();
  return { i, kicker: labels[bIdx] };
}
function describeMovieInsight(i) {
  const ys = yearStatsOf(i), gp = genrePctOf(i), b = movieBadge(i);
  const parts = [];
  if (MV.n[i] >= 10 && MV.n[i] <= 45 && MV.mean[i] >= 3.9) parts.push(`Chỉ ${fmt(MV.n[i])} lượt chấm nhưng đạt ${fmt(MV.mean[i], 2)}★ (${fmt(MV.highPct[i], 0)}% từ 4★ trở lên).`);
  else if (!Number.isNaN(MV.std[i]) && MV.std[i] >= 1.15 && MV.n[i] >= 20) parts.push(`Gây chia rẽ mạnh giữa khán giả (σ = ${fmt(MV.std[i], 2)}, điểm TB ${fmt(MV.mean[i], 2)}★ qua ${fmt(MV.n[i])} lượt).`);
  else if (MV.n[i] > 0 && MV.n[i] < 10) parts.push(`Phim hiếm trong bộ dữ liệu: mới có ${fmt(MV.n[i])} khán giả chấm (TB ${fmt(MV.mean[i], 2)}★).`);
  else if (MV.n[i] > 0) parts.push(`${fmt(MV.n[i])} lượt chấm · TB ${fmt(MV.mean[i], 2)}★${!Number.isNaN(MV.highPct[i]) ? ` (${fmt(MV.highPct[i], 0)}% ≥ 4★)` : ''}.`);
  if (ys && ys.total >= 5) parts.push(`Hạng #${fmt(ys.rank)}/${fmt(ys.total)} phim năm ${ys.year}.`);
  else if (gp) parts.push(`Top ${gp.pct}% thể loại ${gName(gp.g)}.`);
  if (MV.tags[i].length) parts.push(`Tag: ${MV.tags[i].slice(0, 3).map((t) => '#' + t).join(' ')}.`);
  return parts.join(' ');
}
function showCruiseCard(i, kicker) {
  const card = $('#cruiseCard');
  if (!card) return;
  CRUISE.i = i;
  const b = movieBadge(i);
  card.hidden = false;
  card.innerHTML = `
    <div class="cc-top">
      <img id="ccPoster" class="mv-poster" style="width:54px;height:78px" src="${posterSvg(i)}" alt="">
      <div style="flex:1;min-width:0">
        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
          <span class="mut" style="font-size:11.5px;font-weight:600;color:var(--acc2)">${esc(kicker || (b ? b.label : 'Khám phá'))}</span>
          ${b ? `<span class="badge ${b.cls}" style="font-size:10.5px;padding:1px 6px">${esc(b.label)}</span>` : ''}
        </div>
        <div class="cc-title">${esc(MV.name[i])} <span class="mut" style="font-weight:500;font-size:13px">(${esc(yearTxt(i))})</span></div>
        <div class="mut" style="font-size:12px;margin-top:2px">${genresOf(i).slice(0, 3).map(gName).join(' · ') || 'Chưa rõ thể loại'}</div>
      </div>
    </div>
    <p class="cc-ins">${esc(describeMovieInsight(i))}</p>
    <div class="mini" style="margin-top:9px">
      <button class="pri" data-movie="${i}" style="min-height:32px;padding:4px 8px;font-size:12.5px">Xem chi tiết</button>
      <button id="ccNext" style="min-height:32px;padding:4px 8px;font-size:12.5px">Tiếp theo →</button>
      <button id="ccClose" style="min-height:32px;padding:4px 8px;font-size:12.5px;flex:.55">Đóng</button>
    </div>`;
  loadTmdbInto(i, '#ccPoster');
  $('#ccNext').onclick = () => discoverRandom(CRUISE.on);
  $('#ccClose').onclick = () => { stopCruise(); card.hidden = true; };
}
function discoverRandom(keepCruise = false) {
  leaveHero();
  if (!keepCruise) stopCruise(false);
  if (!SPATIAL.has(S.view)) applyView('galaxy', { cam: false });
  const { i, kicker } = pickDiverseMovie();
  S.focus = i;
  refreshLinks();
  const p = tgtPos(i);
  flyTo({ t: p, dist: 28, yaw: CAM.yaw + 0.35, pitch: clamp(CAM.pitch, 0.12, 0.55) }, 1.8);
  spawnBurst(p, GC[MV.prim[i]] || [0.36, 0.89, 0.82]);
  chime(MV.mean[i] || 3.5, 0.45);
  showCruiseCard(i, kicker);
  CRUISE.timer = 6.8;
}
function stopCruise(hideCard = false) {
  if (CRUISE.on) {
    CRUISE.on = false;
    $('#hudCruise')?.setAttribute('aria-pressed', 'false');
    updateHud(true);
  }
  if (hideCard && $('#cruiseCard')) $('#cruiseCard').hidden = true;
}
function toggleCruise() {
  leaveHero();
  if (CRUISE.on) { stopCruise(true); toast('Đã dừng chế độ Du hành tự do.'); return; }
  if (S.panel) hidePanels();
  S.sel = null; S.sky = null; S.path = null; S.cmp = null; S.duel = null;
  CRUISE.on = true;
  $('#hudCruise')?.setAttribute('aria-pressed', 'true');
  discoverRandom(true);
  updateHud(true);
}
function stepCruise(dt) {
  if (!CRUISE.on) return;
  if (DRAG.on || TOUR.on || document.body.classList.contains('hero')) { stopCruise(false); return; }
  CRUISE.timer -= dt;
  if (CRUISE.timer <= 0) discoverRandom(true);
}
function updateHud(force = false) {
  CRUISE.hudT += 0.016;
  if (!force && CRUISE.hudT < 0.25) return;
  CRUISE.hudT = 0;
  const txt = $('#hudTxt'), dot = $('#hudDot');
  if (!txt) return;
  if (CRUISE.on) {
    txt.textContent = 'Đang du hành tự do…';
    if (dot) dot.style.background = 'var(--acc)';
    return;
  }
  const near = SPATIAL.has(S.view) && CAM.dist < 62;
  if (dot) dot.style.background = near ? 'var(--you)' : 'var(--acc2)';
  if (near) txt.textContent = `Cận cảnh · Hiện nhãn phim quanh bạn`;
  else {
    const cnt = filtersActive() ? countPassing() : N;
    txt.textContent = `${VIEW_TITLE[S.view] || 'Thiên hà'} · ${fmt(cnt)} phim`;
  }
}

// ============================================================ hero live insight ticker
let HERO_FACTS = [], HERO_IDX = 0, HERO_TIMER = 0;
function initHeroFacts() {
  const el = $('#heroFact'), txt = $('#heroFactTxt');
  if (!el || !txt) return;
  const oldest = CAND.filter((i) => MV.year[i] > 0).sort((a, b) => MV.year[a] - MV.year[b] || MV.n[b] - MV.n[a])[0];
  const gem = hiddenGems('', 1)[0];
  const polar = mostPolarizing('', 1)[0];
  const rareCnt = CAND.filter((i) => MV.n[i] <= 5).length;
  const zeroCnt = N - CAND.length;
  HERO_FACTS = [
    oldest != null && { text: `Phim cổ nhất: ${MV.name[oldest]} (${MV.year[oldest]}) — bấm để bay tới`, act: () => selectMovie(oldest) },
    gem != null && { text: `Viên ngọc ẩn mình: ${MV.name[gem]} (${MV.year[gem]}) · ${fmt(MV.mean[gem], 2)}★ từ ${MV.n[gem]} lượt`, act: () => selectMovie(gem) },
    polar != null && { text: `Gây tranh cãi nhất: ${MV.name[polar]} (${MV.year[polar]}) · độ lệch σ = ${fmt(MV.std[polar], 2)}`, act: () => selectMovie(polar) },
    { text: `${fmt(rareCnt)} phim hiếm (≤ 5 lượt) & ${fmt(zeroCnt)} phim chưa chấm đang chờ khám phá`, act: () => openCatalog({ preset: 'rare', sort: 'mean', useFilter: false }) },
    { text: `1.199 tag khán giả gắn — phóng to vào bất kỳ vùng sao nào để xem tên từng phim`, act: () => toolTags() },
  ].filter(Boolean);
  const show = () => {
    const f = HERO_FACTS[HERO_IDX % HERO_FACTS.length];
    txt.textContent = f.text;
    el.hidden = false;
  };
  show();
  el.onclick = () => { const f = HERO_FACTS[HERO_IDX % HERO_FACTS.length]; leaveHero(); f && f.act(); };
  el.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); el.onclick(); } };
  clearInterval(HERO_TIMER);
  HERO_TIMER = setInterval(() => {
    if (!document.body.classList.contains('hero')) return;
    HERO_IDX = (HERO_IDX + 1) % HERO_FACTS.length;
    show();
  }, 4800);
}

function bindExplore() {
  buildTagIndex();
  initHeroFacts();
  bindSearch($('#ca'), $('#cas'), (i) => { CMP.a = i; setCompare(); return MV.name[i]; });
  bindSearch($('#cb'), $('#cbs'), (i) => { CMP.b = i; setCompare(); return MV.name[i]; });
  for (const id of ['ca', 'cb']) $('#' + id).addEventListener('focus', (e) => e.target.select());
  $('#cmSwap').onclick = () => { [CMP.a, CMP.b] = [CMP.b, CMP.a]; setCompare(); };
  $('#cmRand').onclick = () => {
    CMP.idx = (CMP.idx + 1) % CLASSIC_PAIRS.length;
    const [ma, mb] = CLASSIC_PAIRS[CMP.idx];
    CMP.a = byId.get(ma); CMP.b = byId.get(mb);
    setCompare();
  };
  $('#cmPath').onclick = () => { if (S.cmp) { PA.a = S.cmp.a; PA.b = S.cmp.b; toolPath(); } };
  $('#tagQ').addEventListener('input', renderTagExplorer);
  $('#tagSort').onclick = (e) => { const b = e.target.closest('[data-ts]'); if (b) { TAG_SORT = b.dataset.ts; renderTagExplorer(); } };
  // Catalog controls
  $('#catQ').addEventListener('input', () => { CAT.limit = 40; renderCatalog(); });
  $('#catPre').onclick = (e) => {
    const b = e.target.closest('[data-cp]');
    if (!b) return;
    CAT.preset = b.dataset.cp; CAT.limit = 40;
    if (CAT.preset === 'rare' && CAT.sort === 'wr') { CAT.sort = 'mean'; $('#catSort').value = 'mean'; }
    else if (CAT.preset === 'polar') { CAT.sort = 'polar'; $('#catSort').value = 'polar'; }
    else if (CAT.preset === 'old') { CAT.sort = 'old'; $('#catSort').value = 'old'; }
    else if (CAT.preset === 'zero') { CAT.sort = 'az'; $('#catSort').value = 'az'; }
    renderCatalog();
  };
  $('#catSort').onchange = () => { CAT.sort = $('#catSort').value; CAT.limit = 40; renderCatalog(); };
  $('#catUseF').onclick = () => { CAT.useFilter = !CAT.useFilter; CAT.limit = 40; renderCatalog(); };
  $('#catMore').onclick = () => { CAT.limit += 40; renderCatalog(); };
  $('#catRand').onclick = () => {
    const pool = CAT.list.length ? CAT.list : CAND;
    const i = pool[Math.floor(Math.random() * pool.length)];
    selectMovie(i);
  };
  $('#catCsv').onclick = () => {
    if (!CAT.list.length) { toast('Không có phim để xuất.'); return; }
    exportCSV('MovieLens_Universe_catalog.csv',
      ['movieId', 'TenPhim', 'Nam', 'TheLoai', 'SoLuot', 'DiemTB', 'DiemWR', 'DoLechChuan', 'Tag'],
      CAT.list.map((i) => [MV.id[i], MV.name[i], MV.year[i] || '', genresOf(i).map(gName).join(' | '), MV.n[i],
        Number.isNaN(MV.mean[i]) ? '' : MV.mean[i].toFixed(3), Number.isNaN(MV.wr[i]) ? '' : wrAt(i, S.wrM).toFixed(3),
        Number.isNaN(MV.std[i]) ? '' : MV.std[i].toFixed(3), MV.tags[i].join('; ')]));
  };
  $('#fOpenCat').onclick = () => openCatalog({ preset: 'all', useFilter: true, q: '' });
  $('#hudRand').onclick = () => discoverRandom(false);
  $('#hudCruise').onclick = toggleCruise;
  updateHud(true);
}
