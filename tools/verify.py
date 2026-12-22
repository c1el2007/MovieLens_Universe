"""Kiểm tra tính toàn vẹn của dự án MovieLens Universe (cú pháp, DOM, dữ liệu, gói web & offline).

Chạy:  python tools/verify.py
"""
import csv
import json
import math
import os
import py_compile
import re
import shutil
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'src')
WEB = os.path.join(ROOT, 'web')
RAW = os.path.join(ROOT, 'ml-latest-small')
OFFLINE = os.path.join(ROOT, 'MovieLens_Universe_offline.html')

errors = []
warnings = []


def ok(msg):
    print(f'[OK]   {msg}')


def fail(msg):
    errors.append(msg)
    print(f'[FAIL] {msg}')


def warn(msg):
    warnings.append(msg)
    print(f'[WARN] {msg}')


def check_python_syntax():
    py_files = [
        os.path.join(ROOT, 'pipeline', 'build_data.py'),
        os.path.join(ROOT, 'tools', 'build_web.py'),
        os.path.join(ROOT, 'tools', 'build_offline.py'),
        os.path.join(ROOT, 'tools', 'dev.py'),
        os.path.join(ROOT, 'tools', 'install_app.py'),
        os.path.join(ROOT, 'tools', 'verify.py'),
    ]
    bad = 0
    for p in py_files:
        if not os.path.exists(p):
            fail(f'Thiếu tệp Python: {os.path.relpath(p, ROOT)}')
            bad += 1
            continue
        try:
            py_compile.compile(p, doraise=True)
        except py_compile.PyCompileError as e:
            fail(f'Lỗi cú pháp Python ở {os.path.relpath(p, ROOT)}: {e}')
            bad += 1
    if bad == 0:
        ok(f'Cú pháp Python hợp lệ ({len(py_files)} tệp)')


def check_web_bundle():
    index_path = os.path.join(WEB, 'index.html')
    if not os.path.exists(index_path):
        fail('Thiếu web/index.html (chạy python tools/build_web.py)')
        return None
    html = open(index_path, encoding='utf-8').read()
    m = re.search(r'<script type="module">\n(.*?)\n</script>', html, re.S)
    if not m:
        fail('Không tìm thấy khối <script type="module"> trong web/index.html')
        return None
    js = m.group(1)
    # Check freshness against src/
    sys.path.insert(0, os.path.join(ROOT, 'tools'))
    import build_web
    expected = build_web.head() + '\n<script type="module">\n' + '\n'.join(build_web.read(f) for f in build_web.scripts()) + '\n</script>\n</body>\n</html>\n'
    if html != expected:
        fail('web/index.html chưa khớp với src/ — cần chạy python tools/build_web.py')
    else:
        ok(f'web/index.html khớp 100% với {len(build_web.scripts())} tệp nguồn trong src/ ({len(html.encode()):,} bytes)')

    # Check JS syntax & duplicate top-level identifiers with Node.js if available
    node = shutil.which('node')
    if node:
        with tempfile.NamedTemporaryFile('w', suffix='.mjs', delete=False, encoding='utf-8') as tf:
            tf.write(js)
            tmp_path = tf.name
        try:
            res = subprocess.run([node, '--check', tmp_path], capture_output=True, text=True)
            if res.returncode != 0:
                fail('Lỗi cú pháp JavaScript trong gói web/index.html:\n' + (res.stderr or res.stdout).strip())
            else:
                ok('Kiểm tra cú pháp JavaScript (node --check) đạt, không trùng khai báo toàn cục')
        finally:
            try:
                os.unlink(tmp_path)
            except OSError:
                pass
    else:
        warn('Không tìm thấy Node.js để chạy node --check')

    # Check no external CDN script/style links
    ext = re.findall(r'<(?:script|link)\b[^>]*(?:src|href)=["\']https?://[^"\']+["\']', html, re.I)
    if ext:
        fail(f'Phát hiện tài nguyên ngoài (CDN) trong web/index.html: {ext[:3]}')
    else:
        ok('Không phụ thuộc CDN ngoài (zero external runtime deps)')
    return html


def check_dom_ids():
    head = open(os.path.join(SRC, 'head.html'), encoding='utf-8').read()
    defined = set(re.findall(r'\bid="([^"]+)"', head))
    js_all = '\n'.join(
        open(os.path.join(SRC, f), encoding='utf-8').read()
        for f in sorted(os.listdir(SRC)) if f.endswith('.js')
    )
    # Also allow IDs dynamically emitted inside JS HTML templates (id="..." or id="t-${id}")
    defined |= set(re.findall(r'\bid="([A-Za-z_][\w-]*)"', js_all))
    # Dock tool buttons are generated as id="t-${id}"
    for m in re.findall(r"\['([a-z]+)',\s*'[^']+',\s*'[^']+',", js_all):
        defined.add('t-' + m)

    used = set(re.findall(r"\$\('#([A-Za-z_][\w-]*)'\)", js_all))
    missing = sorted(used - defined)
    if missing:
        fail(f'Phát hiện ID được gọi bằng $("#...") nhưng không có trong HTML/template: {missing}')
    else:
        ok(f'Toàn bộ {len(used)} phần tử DOM $("#...") đều tồn tại trong HTML hoặc template')


def check_data_and_precision():
    required = ['meta.json', 'movies.json', 'neighbors.json', 'users.json', 'ratings.json', 'matrix.png']
    for name in required:
        p = os.path.join(WEB, 'data', name)
        if not os.path.exists(p):
            fail(f'Thiếu tệp dữ liệu: web/data/{name}')
    meta = json.load(open(os.path.join(WEB, 'data', 'meta.json'), encoding='utf-8'))
    movies_csv = os.path.join(RAW, 'movies.csv')
    ratings_csv = os.path.join(RAW, 'ratings.csv')
    if os.path.exists(movies_csv) and os.path.exists(ratings_csv):
        m_gen = {}
        with open(movies_csv, encoding='utf-8') as f:
            for r in csv.DictReader(f):
                gs = r['genres'].split('|')
                m_gen[int(r['movieId'])] = [] if gs == ['(no genres listed)'] else gs
        sums, sum2, cnt = {}, {}, {}
        with open(ratings_csv, encoding='utf-8') as f:
            for r in csv.DictReader(f):
                mid, val = int(r['movieId']), float(r['rating'])
                for g in m_gen.get(mid, []):
                    sums[g] = sums.get(g, 0.0) + val
                    sum2[g] = sum2.get(g, 0.0) + val * val
                    cnt[g] = cnt.get(g, 0) + 1
        mismatch = []
        for entry in meta['genre_stats']:
            gname = meta['genres'][entry['g']]
            n = cnt[gname]
            exact_mean = sums[gname] / n
            exact_std = math.sqrt((sum2[gname] - n * exact_mean * exact_mean) / (n - 1))
            if entry['n_ratings'] != n or abs(entry['mean'] - exact_mean) > 1e-4 or abs(entry['std'] - exact_std) > 1e-4:
                mismatch.append((gname, entry['mean'], round(exact_mean, 4)))
        if mismatch:
            fail(f'Sai lệch thống kê thể loại trong meta.json: {mismatch[:5]}')
        else:
            comedy = next(e for e in meta['genre_stats'] if meta['genres'][e['g']] == 'Comedy')
            ok(f'Thống kê 19 thể loại trong meta.json khớp 100% dữ liệu gốc (Comedy = {comedy["mean"]:.4f} -> 3,38)')
    else:
        warn('Không có thư mục ml-latest-small/ để đối chiếu số liệu gốc')


def check_offline_bundle():
    if not os.path.exists(OFFLINE):
        fail('Thiếu MovieLens_Universe_offline.html (chạy python tools/build_offline.py)')
        return
    txt = open(OFFLINE, encoding='utf-8').read()
    needed = [f'id="data-{n}"' for n in ['meta', 'movies', 'neighbors', 'users', 'ratings', 'matrix']]
    miss = [x for x in needed if x not in txt]
    if miss:
        fail(f'MovieLens_Universe_offline.html thiếu khối dữ liệu nhúng: {miss}')
    elif re.search(r'url\(fonts/', txt):
        fail('MovieLens_Universe_offline.html vẫn còn đường dẫn font chưa nhúng base64')
    else:
        ok(f'MovieLens_Universe_offline.html hoàn chỉnh, tự chứa toàn bộ dữ liệu & font ({os.path.getsize(OFFLINE):,} bytes)')


def main():
    print('=== Kiểm tra dự án MovieLens Universe ===')
    check_python_syntax()
    check_web_bundle()
    check_dom_ids()
    check_data_and_precision()
    check_offline_bundle()
    print('-----------------------------------------')
    if errors:
        print(f'THẤT BẠI: {len(errors)} lỗi, {len(warnings)} cảnh báo.')
        sys.exit(1)
    print(f'TẤT CẢ ĐẠT ({len(warnings)} cảnh báo).')


if __name__ == '__main__':
    main()
