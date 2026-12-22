"""MovieLens Universe — data pipeline.

Reads the four MovieLens "latest-small" CSV files and writes everything the web app needs into web/data/:

  movies.json     one record per movie (stats, 3D galaxy position, links, tags, rating histogram)
  neighbors.json  similar-movie lists (cosine and user-mean-centred cosine, as in the report, plus the
                  recommender's wider list)
  users.json      one record per viewer (taste persona, 3D position, favourite and recommended movies)
  ratings.json    every rating, packed one line per viewer (movie, stars, month, held-out flag), for the parts of
                  the app that run on the raw data: the 1996-2018 replay, live training, viewers' constellations
  meta.json       overall statistics, genre/decade tables, model evaluation, personas, constellations
  matrix.png      the 610 x 9,724 user-by-movie matrix as an image (lit pixel = rated)

Run:  python3 build_data.py --data path/to/ml-latest-small --out ../web/data
Needs numpy, pandas, scipy, scikit-learn and Pillow. Every random step uses a fixed seed, so runs repeat.
"""
import argparse
import json
import math
import os
import re
import time

import numpy as np
import pandas as pd
from PIL import Image
from scipy import sparse
from scipy.sparse.csgraph import shortest_path
from scipy.sparse.linalg import svds
from sklearn.cluster import KMeans
from sklearn.manifold import TSNE

GENRES = ['Action', 'Adventure', 'Animation', 'Children', 'Comedy', 'Crime', 'Documentary', 'Drama', 'Fantasy',
          'Film-Noir', 'Horror', 'IMAX', 'Musical', 'Mystery', 'Romance', 'Sci-Fi', 'Thriller', 'War', 'Western']
GENRE_VI = {'Action': 'Hành động', 'Adventure': 'Phiêu lưu', 'Animation': 'Hoạt hình', 'Children': 'Thiếu nhi',
            'Comedy': 'Hài', 'Crime': 'Tội phạm', 'Documentary': 'Tài liệu', 'Drama': 'Chính kịch',
            'Fantasy': 'Kỳ ảo', 'Film-Noir': 'Phim đen', 'Horror': 'Kinh dị', 'IMAX': 'IMAX', 'Musical': 'Nhạc kịch',
            'Mystery': 'Bí ẩn', 'Romance': 'Lãng mạn', 'Sci-Fi': 'Viễn tưởng', 'Thriller': 'Giật gân',
            'War': 'Chiến tranh', 'Western': 'Viễn Tây'}
NONE_GENRE = len(GENRES)          # index used for "(no genres listed)"

EMB_MIN = 5                       # movies with at least this many ratings get a learned galaxy position
POP_MIN = 50                      # the report's recommender works on movies with at least 50 ratings
REC_MIN = 10                      # the app's personal recommender works on movies with at least 10 ratings
REC_K = 20                        # neighbours kept per movie for the personal recommender
SEED = 42


def nice(title):
    """Display name, as the earlier interactive model wrote it: no year, no alt titles, 'The X' not 'X, The'."""
    s = re.sub(r'\s*\(\d{4}\)\s*$', '', title.strip())
    while re.search(r'\s\([^()]*\)$', s):
        s = re.sub(r'\s\([^()]*\)$', '', s)
    m = re.match(r'^(.*), (The|A|An)$', s)
    return f'{m.group(2)} {m.group(1)}' if m else s


def log(*a):
    print(time.strftime('%H:%M:%S'), *a, flush=True)


def top_k(sim_row, k, exclude):
    sim_row = sim_row.copy()
    sim_row[exclude] = -np.inf
    idx = np.argsort(-sim_row, kind='stable')[:k]
    return idx, sim_row[idx]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--data', required=True)
    ap.add_argument('--out', required=True)
    ap.add_argument('--fast', action='store_true', help='skip the slow model-tuning grid')
    args = ap.parse_args()
    os.makedirs(args.out, exist_ok=True)
    rng = np.random.default_rng(SEED)

    movies = pd.read_csv(os.path.join(args.data, 'movies.csv'))
    ratings = pd.read_csv(os.path.join(args.data, 'ratings.csv'))
    links = pd.read_csv(os.path.join(args.data, 'links.csv'))
    tags = pd.read_csv(os.path.join(args.data, 'tags.csv'))
    ratings = ratings.drop_duplicates(['userId', 'movieId'], keep='last')
    log('loaded', len(movies), 'movies,', len(ratings), 'ratings')

    # ---------------------------------------------------------------- movies
    movies = movies.sort_values('movieId').reset_index(drop=True)
    M = len(movies)
    mid_to_i = {mid: i for i, mid in enumerate(movies.movieId)}
    movies['name'] = movies.title.map(nice)
    movies['year'] = movies.title.str.strip().str.extract(r'\((\d{4})\)\s*$')[0].astype('float')
    glist = [[] if g == '(no genres listed)' else g.split('|') for g in movies.genres]
    gcount = {g: sum(g in gl for gl in glist) for g in GENRES}
    mask = np.array([sum(1 << GENRES.index(g) for g in gl) for gl in glist], dtype=np.int64)

    def primary(gl):  # the movie's most specific genre (the rarest one it has); IMAX is a format, not a genre
        cands = [g for g in gl if g != 'IMAX'] or gl
        return GENRES.index(min(cands, key=lambda g: gcount[g])) if cands else NONE_GENRE
    prim = np.array([primary(gl) for gl in glist])

    ratings['i'] = ratings.movieId.map(mid_to_i)
    users = np.sort(ratings.userId.unique())
    uid_to_u = {u: k for k, u in enumerate(users)}
    ratings['u'] = ratings.userId.map(uid_to_u)
    U = len(users)
    ui = ratings.u.to_numpy()
    ii = ratings.i.to_numpy()
    rv = ratings.rating.to_numpy(dtype=float)

    n = np.bincount(ii, minlength=M)
    s = np.bincount(ii, weights=rv, minlength=M)
    mean = np.where(n > 0, s / np.maximum(n, 1), np.nan)
    C = rv.mean()
    m_wr = float(np.percentile(n, 90))          # linear interpolation, like pandas quantile(0.90)
    wr = np.where(n > 0, n / (n + m_wr) * mean + m_wr / (n + m_wr) * C, np.nan)
    log(f'C={C:.4f}  m(p90)={m_wr}')

    # rating histogram per movie (10 levels 0.5..5), kept for movies with >= REC_MIN ratings
    lvl = np.round(rv * 2).astype(int) - 1
    hist = np.zeros((M, 10), dtype=int)
    np.add.at(hist, (ii, lvl), 1)

    # tags: up to 5 most used per movie
    tags['tag'] = tags.tag.astype(str).str.strip().str.lower()
    tags = tags[tags.tag != ''].drop_duplicates()
    tag_top = (tags.groupby(['movieId', 'tag']).size().reset_index(name='c')
               .sort_values(['movieId', 'c', 'tag'], ascending=[True, False, True]))
    tag_map = {mid: g.tag.head(5).tolist() for mid, g in tag_top.groupby('movieId')}

    links = links.set_index('movieId')

    # ---------------------------------------------------------------- matrices
    Rraw = sparse.csr_matrix((rv, (ui, ii)), shape=(U, M))
    un = np.bincount(ui, minlength=U)
    umean = np.bincount(ui, weights=rv, minlength=U) / un
    cent = rv - umean[ui]
    Rcent = sparse.csr_matrix((cent, (ui, ii)), shape=(U, M))

    # ---------------------------------------------------------------- similar movies, as in the report (n >= 50)
    pop = np.where(n >= POP_MIN)[0]
    plain_nb, cent_nb = {}, {}
    for name, Rm, out in (('cosine', Rraw, plain_nb), ('centered', Rcent, cent_nb)):
        X = Rm[:, pop].toarray()
        dot = X.T @ X
        sq = np.sqrt(np.diag(dot).copy())
        sim = dot / np.where(np.outer(sq, sq) == 0, 1, np.outer(sq, sq))
        for a, i in enumerate(pop):
            idx, val = top_k(sim[a], 10, a)
            out[int(i)] = [(int(pop[j]), round(float(v), 3)) for j, v in zip(idx, val)]
    log('report neighbours for', len(pop), 'movies')

    # ---------------------------------------------------------------- recommender neighbours (n >= 10)
    recp = np.where(n >= REC_MIN)[0]
    Xc = Rcent[:, recp].toarray()
    Xb = (Rraw[:, recp].toarray() != 0).astype(float)
    dot = Xc.T @ Xc
    sq = np.sqrt(np.diag(dot).copy())
    co = Xb.T @ Xb
    sim = dot / np.where(np.outer(sq, sq) == 0, 1, np.outer(sq, sq))
    sim = sim * co / (co + 10.0)                  # shrink pairs seen together by few viewers
    sim[co < 3] = 0
    rec_nb = {}
    for a, i in enumerate(recp):
        idx, val = top_k(sim[a], REC_K, a)
        keep = val > 0
        rec_nb[int(i)] = [(int(recp[j]), round(float(v), 3)) for j, v in zip(idx[keep], val[keep])]
    del dot, co, sim, Xb
    log('recommender neighbours for', len(recp), 'movies')

    # the similarity graph behind "connect two movies": films are joined when either lists the other as a neighbour
    pos_of = {int(i): a for a, i in enumerate(recp)}
    gr, gc = [], []
    for i, lst in rec_nb.items():
        for j, _ in lst:
            gr += [pos_of[i], pos_of[j]]
            gc += [pos_of[j], pos_of[i]]
    G = sparse.csr_matrix((np.ones(len(gr)), (gr, gc)), shape=(len(recp), len(recp)))
    G.data[:] = 1
    hops = shortest_path(G, method='D', unweighted=True, directed=False)
    off = ~np.eye(len(recp), dtype=bool)
    fin = np.isfinite(hops) & off
    graph = {'movies': int(len(recp)), 'edges': int(G.nnz // 2), 'reach_pct': round(float(fin.sum() / off.sum() * 100), 1),
             'mean_hops': round(float(hops[fin].mean()), 2), 'max_hops': int(hops[fin].max())}
    log('graph:', graph)

    # ---------------------------------------------------------------- latent factors (SVD) and the taste galaxy
    emb = np.where(n >= EMB_MIN)[0]
    A = Rcent[:, emb].astype(float)
    Uf, S, Vt = svds(A, k=48, random_state=SEED)
    order = np.argsort(-S)
    S, Uf, Vt = S[order], Uf[:, order], Vt[order]
    item_f = (Vt.T * S)
    item_n = item_f / np.maximum(np.linalg.norm(item_f, axis=1, keepdims=True), 1e-9)
    explained = float((S ** 2).sum() / (A.multiply(A)).sum())
    log(f'SVD k=48 on {A.shape}, energy kept {explained:.3f}')
    t0 = time.time()
    P = TSNE(n_components=3, perplexity=35, init='pca', learning_rate='auto', metric='cosine',
             random_state=SEED, max_iter=1000).fit_transform(item_n)
    log(f't-SNE 3D on {len(emb)} movies in {time.time() - t0:.0f}s')
    P = P - np.median(P, axis=0)
    r98 = np.percentile(np.linalg.norm(P, axis=1), 98)
    P = P / r98 * 38.0
    P[:, 1] *= 0.62                                # a flatter, disc-like galaxy is easier to read and fly through
    pos = np.zeros((M, 3))
    pos[emb] = P
    is_emb = np.zeros(M, bool)
    is_emb[emb] = True

    # movies with too few ratings: placed beside a learned movie of the same genres (content-based, cold start)
    by_set = {}
    for i in emb:
        by_set.setdefault(mask[i], []).append(i)
    emb_masks = np.array(list(by_set.keys()))
    for i in np.where(~is_emb)[0]:
        pool = by_set.get(mask[i])
        if not pool:
            if mask[i] == 0:
                pool = list(emb)
            else:
                inter = np.array([bin(mask[i] & em).count('1') for em in emb_masks])
                union = np.array([bin(mask[i] | em).count('1') for em in emb_masks])
                jac = inter / union
                best = emb_masks[jac >= jac.max() - 1e-9]
                pool = [j for em in best for j in by_set[em]]
        j = pool[rng.integers(len(pool))]
        pos[i] = pos[j] + rng.normal(0, [2.4, 1.6, 2.4])

    # constellations: clusters of well-known movies, named by the genres they over-represent
    known = np.where(n >= 20)[0]
    km = KMeans(n_clusters=9, n_init=10, random_state=SEED).fit(pos[known])
    gm = np.array([[(mask[i] >> g) & 1 for g in range(len(GENRES))] for i in known], float)
    base = gm.mean(axis=0)
    consts = []
    for c in range(km.n_clusters):
        mem = known[km.labels_ == c]
        share = gm[km.labels_ == c].mean(axis=0)
        lift = share / np.maximum(base, 1e-9)
        cand = [g for g in np.argsort(-lift) if share[g] >= 0.22 and lift[g] >= 1.25 and GENRES[g] != 'IMAX'][:2]
        if not cand:
            cand = [int(np.argmax(share))]
        famous = mem[np.argsort(-n[mem], kind='stable')[:3]]
        # named after its best-known movie: these groups are audiences' shared tastes more than genres
        consts.append({'label': movies.name[famous[0]],
                       'genres': [int(g) for g in cand],
                       'examples': [int(i) for i in famous],
                       'size': int(len(mem)),
                       'pos': [round(float(v), 1) for v in pos[mem].mean(axis=0)]})
    log('constellations:', [c['label'] for c in consts])

    # ---------------------------------------------------------------- viewers: personas from what they watch
    G18 = [g for g in range(len(GENRES)) if GENRES[g] != 'IMAX']
    share = np.zeros((U, len(GENRES)))
    for g in range(len(GENRES)):
        has = ((mask[ii] >> g) & 1).astype(float)
        share[:, g] = np.bincount(ui, weights=has, minlength=U) / un
    Xs = share[:, G18]
    Xz = (Xs - Xs.mean(axis=0)) / Xs.std(axis=0)
    km_u = KMeans(n_clusters=5, n_init=20, random_state=SEED).fit(Xz)
    ulab = km_u.labels_
    gshare = share.mean(axis=0)
    personas = []
    NAMES = [({'Children', 'Animation', 'Fantasy'}, 'Gia đình & hoạt hình'),
             ({'Action', 'Adventure', 'Sci-Fi'}, 'Bom tấn hành động & viễn tưởng'),
             ({'Romance'}, 'Tình cảm & lãng mạn'),
             ({'Drama', 'Crime', 'Thriller', 'Mystery'}, 'Tâm lý & tội phạm')]
    for c in range(5):
        mem = np.where(ulab == c)[0]
        diff = share[mem].mean(axis=0) - gshare          # how much more of each genre this group watches
        diff[GENRES.index('IMAX')] = -1
        top = [int(g) for g in np.argsort(-diff)[:3]]
        low = [int(g) for g in np.argsort(diff)[:2] if GENRES[g] != 'IMAX']
        top2 = {GENRES[g] for g in top[:2]}
        if diff[top[0]] < 0.06:
            label = 'Xem đủ thể loại'
        else:
            label = next((nm for keys, nm in NAMES if top2 <= keys or (len(keys) == 1 and keys <= top2)),
                         'Thích ' + ' & '.join(GENRE_VI[GENRES[g]].lower() for g in top[:2]))
        personas.append({'label': label, 'top': top, 'diff': [round(float(diff[g]) * 100, 1) for g in top],
                         'low': low, 'low_diff': [round(float(diff[g]) * 100, 1) for g in low],
                         'size': int(len(mem)), 'n_median': int(np.median(un[mem])),
                         'mean': round(float(umean[mem].mean()), 2)})
    Pu = TSNE(n_components=3, perplexity=30, init='pca', learning_rate='auto', random_state=SEED,
              max_iter=1000).fit_transform(Xz)
    Pu = Pu - np.median(Pu, axis=0)
    Pu = Pu / np.percentile(np.linalg.norm(Pu, axis=1), 98) * 30.0
    Pu[:, 1] *= 0.7
    for c, p in enumerate(personas):
        p['pos'] = [round(float(v), 1) for v in Pu[ulab == c].mean(axis=0)]
    log('personas:', [(p['label'], p['size']) for p in personas])

    # ---------------------------------------------------------------- recommendations for each viewer (same rule as the app)
    shrunk = np.where(n > 0, (n * np.nan_to_num(mean) + 10 * C) / (n + 10), C)

    def recommend(rated):
        """rated: {movie index: rating}. Item-based k-NN with user+item bias, ranked by positive taste affinity."""
        if not rated:
            return []
        bu = sum(r - shrunk[i] for i, r in rated.items()) / (len(rated) + 5.0)
        num_p, num_a, den, why = {}, {}, {}, {}
        for i, r in rated.items():
            res = r - (shrunk[i] + bu)
            aff = (r - 3.0) + 0.35 * res
            for j, s_ in rec_nb.get(i, []):
                if j in rated:
                    continue
                num_p[j] = num_p.get(j, 0) + s_ * res
                num_a[j] = num_a.get(j, 0) + s_ * aff
                den[j] = den.get(j, 0) + abs(s_)
                if s_ * aff > why.get(j, (0, -1))[0]:
                    why[j] = (s_ * aff, i)
        out = []
        for j in num_a:
            if den[j] < 0.15:
                continue
            pred = float(np.clip(shrunk[j] + bu + num_p[j] / (den[j] + 0.5), 0.5, 5.0))
            out.append((pred, den[j], j, why.get(j, (0, -1))[1], num_a[j]))
        # top-N: rank by positive taste affinity; predicted rating uses user+item bias + residual
        out.sort(key=lambda t: (-t[4], -t[0]))
        return out

    by_user = ratings.groupby('u')
    user_rows = []
    for u in range(U):
        g = by_user.get_group(u)
        rated = dict(zip(g.i.astype(int), g.rating.astype(float)))
        fav = g.assign(n=n[g.i]).sort_values(['rating', 'n'], ascending=[False, False]).i.head(5).astype(int).tolist()
        recs = [(int(j), round(float(p), 2), int(w)) for p, d, j, w, _ in recommend(rated)[:5]]
        lift = share[u] / np.maximum(gshare, 1e-9)
        lift[GENRES.index('IMAX')] = 0
        user_rows.append([int(users[u]), int(un[u]), round(float(umean[u]), 2), int(ulab[u]),
                          *[round(float(v), 1) for v in Pu[u]],
                          [int(x) for x in np.argsort(-lift)[:3]], fav, recs])
    log('viewer recommendations done')

    # ---------------------------------------------------------------- model evaluation (RMSE / MAE on held-out ratings)
    evaluation, held_out = evaluate(ratings[['u', 'i', 'rating']].to_numpy(), U, M, fast=args.fast)
    log('evaluation:', evaluation['models'])

    # ---------------------------------------------------------------- overall statistics
    v = rv
    dist = [int(((lvl == k)).sum()) for k in range(10)]
    yr = movies.year.to_numpy()
    gstats = []
    for g in range(len(GENRES)):
        has = ((mask[ii] >> g) & 1).astype(bool)
        x = v[has]
        gstats.append({'g': g, 'n_ratings': int(has.sum()), 'n_movies': int(len(np.unique(ii[has]))),
                       'mean': round(float(x.mean()), 4), 'std': round(float(x.std(ddof=1)), 4),
                       'catalog': int(gcount[GENRES[g]])})
    decades = list(range(1950, 2020, 10))
    heat = []
    dec_of = np.where(np.isnan(yr), -1, (np.nan_to_num(yr) // 10 * 10)).astype(int)
    for g in range(len(GENRES)):
        row = []
        for d in decades:
            sel = (((mask[ii] >> g) & 1).astype(bool)) & (dec_of[ii] == d)
            row.append([round(float(v[sel].mean()), 2), int(sel.sum())] if sel.any() else None)
        heat.append(row)
    years = []
    for y in range(int(np.nanmin(yr)), int(np.nanmax(yr)) + 1):
        sel = yr == y
        rated = sel & (n > 0)
        if sel.any():
            years.append([y, int(sel.sum()), round(float(mean[rated].mean()), 3) if rated.any() else None])
    m5 = n >= 5
    corr = float(np.corrcoef(np.log(n[m5]), mean[m5])[0, 1])
    pop_sub = np.isin(ii, pop)
    users_pop = len(np.unique(ui[pop_sub]))
    q1, q2 = np.quantile(un, [1 / 3, 2 / 3])
    act = []
    for name_, f in (('Ít', un <= q1), ('Vừa', (un > q1) & (un <= q2)), ('Nhiều', un > q2)):
        act.append({'group': name_, 'users': int(f.sum()), 'min_n': int(un[f].min()), 'max_n': int(un[f].max()),
                    'median_mean': round(float(np.median(umean[f])), 2)})
    first = pd.to_datetime(ratings.timestamp, unit='s')

    meta = {
        'title': 'MovieLens Universe',
        'source': 'MovieLens latest-small, GroupLens Research (grouplens.org/datasets/movielens)',
        'genres': GENRES, 'genres_vi': [GENRE_VI[g] for g in GENRES] + ['Không rõ thể loại'],
        'counts': {'ratings': int(len(v)), 'users': int(U), 'movies': int(M), 'rated_movies': int((n > 0).sum()),
                   'tags': int(len(tags)), 'first_year': int(first.dt.year.min()), 'last_year': int(first.dt.year.max()),
                   'embedded': int(is_emb.sum()), 'pop_movies': int(len(pop)), 'rec_movies': int(len(recp))},
        'stats': {'mean': round(float(v.mean()), 4), 'median': float(np.median(v)), 'std': round(float(v.std(ddof=1)), 3),
                  'high_pct': round(float((v >= 4).mean() * 100), 1),
                  'whole_pct': round(float((v == np.floor(v)).mean() * 100), 1),
                  'low_pct': round(float((v <= 1).mean() * 100), 1),
                  'per_user_mean': round(float(un.mean()), 1), 'per_user_median': float(np.median(un)),
                  'per_user_min': int(un.min()), 'per_user_max': int(un.max()),
                  'corr_log_n_mean': round(corr, 3), 'corr_movies': int(m5.sum()),
                  'sparsity_pct': round(float((1 - len(v) / (U * (n > 0).sum())) * 100), 1),
                  'pop_sparsity_pct': round(float((1 - pop_sub.sum() / (users_pop * len(pop))) * 100), 1)},
        'wr': {'C': round(float(C), 4), 'm': m_wr},
        'distribution': dist,
        'genre_stats': gstats,
        'heat': {'decades': decades, 'cells': heat},
        'years': years,
        'activity': act,
        'svd': {'k': 48, 'energy': round(explained, 3), 'movies': int(len(emb))},
        'graph': graph,
        'constellations': consts,
        'personas': personas,
        'evaluation': evaluation,
        'thresholds': {'emb_min': EMB_MIN, 'pop_min': POP_MIN, 'rec_min': REC_MIN, 'rec_k': REC_K},
        'movie_fields': ['i', 'movieId', 'name', 'year', 'genre_mask', 'primary_genre', 'n', 'mean', 'wr',
                         'x', 'y', 'z', 'learned_position', 'imdb', 'tmdb', 'tags', 'hist'],
        'neighbor_fields': ['i', 'cosine_top10', 'centered_top10', 'recommender_top20'],
        'user_fields': ['userId', 'n', 'mean', 'persona', 'x', 'y', 'z', 'top_genres', 'favorites', 'recs[i,pred,because]'],
        'rating_fields': ['userId', 'movie index: 3 base-36 digits each', 'stars: 0-9 = 0.5-5 (a-j: the same, held out for testing)',
                          'months since 1996-01: 2 base-36 digits each'],
    }

    # ---------------------------------------------------------------- write files
    def jline(rec):
        return json.dumps(rec, ensure_ascii=False, separators=(',', ':'))

    with open(os.path.join(args.out, 'movies.json'), 'w', encoding='utf-8', newline='\n') as f:
        rows = []
        for i in range(M):
            mid = int(movies.movieId[i])
            imdb = links.imdbId.get(mid)
            tmdb = links.tmdbId.get(mid)
            rows.append(jline([
                i, mid, movies.name[i], None if np.isnan(yr[i]) else int(yr[i]), int(mask[i]), int(prim[i]),
                int(n[i]), None if n[i] == 0 else round(float(mean[i]), 3), None if n[i] == 0 else round(float(wr[i]), 3),
                round(float(pos[i, 0]), 2), round(float(pos[i, 1]), 2), round(float(pos[i, 2]), 2), int(is_emb[i]),
                None if pd.isna(imdb) else f'tt{int(imdb):07d}', None if pd.isna(tmdb) else int(tmdb),
                tag_map.get(mid, []), hist[i].tolist() if n[i] >= REC_MIN else None]))
        f.write('[\n' + ',\n'.join(rows) + '\n]\n')

    with open(os.path.join(args.out, 'neighbors.json'), 'w', encoding='utf-8', newline='\n') as f:
        rows = []
        for i in recp:
            i = int(i)
            pack = lambda lst: None if lst is None else [[j, int(round(s_ * 1000))] for j, s_ in lst]
            rows.append(jline([i, pack(plain_nb.get(i)), pack(cent_nb.get(i)), pack(rec_nb.get(i))]))
        f.write('[\n' + ',\n'.join(rows) + '\n]\n')

    with open(os.path.join(args.out, 'users.json'), 'w', encoding='utf-8', newline='\n') as f:
        f.write('[\n' + ',\n'.join(jline(r) for r in user_rows) + '\n]\n')

    # every rating, packed: one line per viewer, oldest rating first
    B36 = '0123456789abcdefghijklmnopqrstuvwxyz'
    b36 = lambda v, w: ''.join(B36[(v // 36 ** p) % 36] for p in range(w - 1, -1, -1))
    dt = pd.to_datetime(ratings.timestamp, unit='s')
    month = ((dt.dt.year - 1996) * 12 + dt.dt.month - 1).to_numpy()
    ts = ratings.timestamp.to_numpy()
    with open(os.path.join(args.out, 'ratings.json'), 'w', encoding='utf-8', newline='\n') as f:
        rows = []
        for u in range(U):
            sel = np.where(ui == u)[0]
            sel = sel[np.lexsort((ii[sel], ts[sel]))]
            stars = ''.join('abcdefghij'[lvl[k]] if held_out[k] else '0123456789'[lvl[k]] for k in sel)
            rows.append(jline([int(users[u]), ''.join(b36(int(ii[k]), 3) for k in sel), stars,
                               ''.join(b36(int(month[k]), 2) for k in sel)]))
        f.write('[\n' + ',\n'.join(rows) + '\n]\n')

    with open(os.path.join(args.out, 'meta.json'), 'w', encoding='utf-8', newline='\n') as f:
        json.dump(meta, f, ensure_ascii=False, indent=1)

    # the user-by-movie matrix: viewers by activity (rows), movies by popularity (columns), 8 movies a pixel
    urank = np.argsort(np.argsort(-un, kind='stable'), kind='stable')
    rated_cols = np.where(n > 0)[0]
    mrank_sorted = rated_cols[np.argsort(-n[rated_cols], kind='stable')]
    col_of = np.full(M, -1)
    col_of[mrank_sorted] = np.arange(len(mrank_sorted))
    W = math.ceil(len(mrank_sorted) / 8)
    img = np.zeros((U, W))
    np.add.at(img, (urank[ui], col_of[ii] // 8), 1)
    img = np.sqrt(img / 8.0)
    Image.fromarray((np.clip(img, 0, 1) * 255).astype(np.uint8), 'L').save(os.path.join(args.out, 'matrix.png'))
    log('wrote data to', args.out)


def evaluate(R, U, M, fast=False):
    """Hold out 20% of each viewer's ratings; tune on a validation split of the rest; report RMSE and MAE."""
    rng = np.random.default_rng(SEED)
    u_all, i_all, r_all = R[:, 0].astype(int), R[:, 1].astype(int), R[:, 2].astype(float)

    def split(idx, frac):
        test = np.zeros(len(idx), bool)
        for u in np.unique(u_all[idx]):
            pos = np.where(u_all[idx] == u)[0]
            k = max(1, int(round(len(pos) * frac)))
            test[rng.choice(pos, k, replace=False)] = True
        return idx[~test], idx[test]

    train, test = split(np.arange(len(R)), 0.2)
    sub, val = split(train, 0.125)

    def fit_bias(tr, lam_i=10, lam_u=15, it=15):
        mu = r_all[tr].mean()
        bu, bi = np.zeros(U), np.zeros(M)
        u, i, r = u_all[tr], i_all[tr], r_all[tr]
        ni, nu = np.bincount(i, minlength=M), np.bincount(u, minlength=U)
        for _ in range(it):
            bi = np.bincount(i, weights=r - mu - bu[u], minlength=M) / (lam_i + ni)
            bu = np.bincount(u, weights=r - mu - bi[i], minlength=U) / (lam_u + nu)
        return mu, bu, bi

    def scores(pred, te):
        e = pred - r_all[te]
        return round(float(np.sqrt((e ** 2).mean())), 4), round(float(np.abs(e).mean()), 4)

    def knn_predict(tr, te, k, shrink):
        mu, bu, bi = fit_bias(tr)
        u, i = u_all[tr], i_all[tr]
        res = r_all[tr] - (mu + bu[u] + bi[i])
        ni = np.bincount(i, minlength=M)
        items = np.where(ni >= 5)[0]
        col = np.full(M, -1)
        col[items] = np.arange(len(items))
        keep = col[i] >= 0
        X = sparse.csr_matrix((res[keep], (u[keep], col[i[keep]])), shape=(U, len(items)))
        B = sparse.csr_matrix((np.ones(keep.sum()), (u[keep], col[i[keep]])), shape=(U, len(items)))
        dot = (X.T @ X).toarray()
        co = (B.T @ B).toarray()
        sq = np.sqrt(np.diag(dot).copy())
        sim = dot / np.where(np.outer(sq, sq) == 0, 1, np.outer(sq, sq)) * co / (co + shrink)
        np.fill_diagonal(sim, 0)
        # each viewer's training ratings, as residuals
        by_u = {}
        for uu, cc, rr in zip(u[keep], col[i[keep]], res[keep]):
            by_u.setdefault(uu, ([], []))
            by_u[uu][0].append(cc)
            by_u[uu][1].append(rr)
        by_u = {uu: (np.array(a), np.array(b)) for uu, (a, b) in by_u.items()}
        pred = mu + bu[u_all[te]] + bi[i_all[te]]
        for t, (uu, it) in enumerate(zip(u_all[te], i_all[te])):
            c = col[it]
            if c < 0 or uu not in by_u:
                continue
            cols, rs = by_u[uu]
            sv = sim[c, cols]
            if len(sv) > k:
                top = np.argpartition(-sv, k)[:k]
                sv, rr = sv[top], rs[top]
            else:
                rr = rs
            pos_ = sv > 0
            if pos_.sum() == 0:
                continue
            pred[t] += (sv[pos_] * rr[pos_]).sum() / sv[pos_].sum()
        return np.clip(pred, 0.5, 5)

    def mf_predict(tr, te, k, lam, it=12):
        mu, bu, bi = fit_bias(tr)
        u, i = u_all[tr], i_all[tr]
        res = r_all[tr] - (mu + bu[u] + bi[i])
        rs = np.random.default_rng(SEED)
        Pm = rs.normal(0, 0.1, (U, k))
        Q = rs.normal(0, 0.1, (M, k))
        Ru = sparse.csr_matrix((res, (u, i)), shape=(U, M))
        Ri = Ru.T.tocsr()
        I = np.eye(k)
        for _ in range(it):
            for uu in range(U):
                a, b = Ru.indptr[uu], Ru.indptr[uu + 1]
                if a == b:
                    continue
                Qs = Q[Ru.indices[a:b]]
                Pm[uu] = np.linalg.solve(Qs.T @ Qs + lam * I, Qs.T @ Ru.data[a:b])
            for j in range(M):
                a, b = Ri.indptr[j], Ri.indptr[j + 1]
                if a == b:
                    Q[j] = 0
                    continue
                Ps = Pm[Ri.indices[a:b]]
                Q[j] = np.linalg.solve(Ps.T @ Ps + lam * I, Ps.T @ Ri.data[a:b])
        pred = mu + bu[u_all[te]] + bi[i_all[te]] + (Pm[u_all[te]] * Q[i_all[te]]).sum(axis=1)
        return np.clip(pred, 0.5, 5)

    # tune on the validation split (never on the test split)
    knn_grid = [(20, 50)] if fast else [(20, 50), (40, 50), (40, 100)]
    best_knn = min(knn_grid, key=lambda p: scores(knn_predict(sub, val, *p), val)[0])
    mf_grid = [(20, 15)] if fast else [(10, 10), (20, 15), (40, 25), (20, 30)]
    best_mf = min(mf_grid, key=lambda p: scores(mf_predict(sub, val, *p), val)[0])

    mu = r_all[train].mean()
    ni = np.bincount(i_all[train], minlength=M)
    imean = np.bincount(i_all[train], weights=r_all[train], minlength=M) / np.maximum(ni, 1)
    item_pred = np.where(ni[i_all[test]] > 0, imean[i_all[test]], mu)
    mu_b, bu, bi = fit_bias(train)
    models = [
        {'key': 'global', 'name': 'Trung bình chung', 'desc': 'Đoán mọi lượt chấm bằng điểm trung bình của tập huấn luyện.',
         'rmse_mae': scores(np.full(len(test), mu), test)},
        {'key': 'item', 'name': 'Trung bình của phim', 'desc': 'Đoán bằng điểm trung bình thô của phim đó.',
         'rmse_mae': scores(item_pred, test)},
        {'key': 'bias', 'name': 'Độ lệch người xem + phim', 'desc': 'μ + b(người xem) + b(phim), có hiệu chỉnh cho phim, người ít lượt.',
         'rmse_mae': scores(np.clip(mu_b + bu[u_all[test]] + bi[i_all[test]], 0.5, 5), test)},
        {'key': 'knn', 'name': 'k-NN theo phim (cosine)', 'desc': f'Độ lệch + {best_knn[0]} phim giống nhất mà người đó đã chấm.',
         'rmse_mae': scores(knn_predict(train, test, *best_knn), test), 'params': {'k': best_knn[0], 'shrink': best_knn[1]}},
        {'key': 'mf', 'name': 'Phân rã ma trận (SVD/ALS)', 'desc': f'Độ lệch + {best_mf[0]} nhân tố ẩn học bằng ALS.',
         'rmse_mae': scores(mf_predict(train, test, *best_mf), test), 'params': {'k': best_mf[0], 'lambda': best_mf[1]}},
    ]
    for mdl in models:
        mdl['rmse'], mdl['mae'] = mdl.pop('rmse_mae')
    held_out = np.zeros(len(R), bool)
    held_out[test] = True
    return {'train': int(len(train)), 'test': int(len(test)), 'split': '80/20 theo từng người xem, seed 42', 'models': models}, held_out


if __name__ == '__main__':
    main()
