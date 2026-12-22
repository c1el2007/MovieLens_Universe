"""Make one self-contained HTML file (data inlined) that opens by double-click, with no server and no internet."""
import base64
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WEB = os.path.join(ROOT, 'web')
html = open(os.path.join(WEB, 'index.html'), encoding='utf-8').read()
blocks = []
for name in ['meta', 'movies', 'neighbors', 'users', 'ratings']:
    txt = open(os.path.join(WEB, 'data', name + '.json'), encoding='utf-8').read().replace('<', '\\u003c')
    blocks.append(f'<script type="application/json" id="data-{name}">{txt}</script>')
png = base64.b64encode(open(os.path.join(WEB, 'data', 'matrix.png'), 'rb').read()).decode()
blocks.append(f'<script type="text/plain" id="data-matrix">data:image/png;base64,{png}</script>')
fonts = set(re.findall(r'url\((fonts/[\w-]+\.woff2)\)', html))
for f in sorted(fonts):
    html = html.replace(f'url({f})', 'url(data:font/woff2;base64,' + base64.b64encode(open(os.path.join(WEB, f), 'rb').read()).decode() + ')')
marker = '<script type="module">'
assert html.count(marker) == 1
out = html.replace(marker, '\n'.join(blocks) + '\n' + marker)
dst = os.path.join(ROOT, 'MovieLens_Universe_offline.html')
os.makedirs(os.path.dirname(dst), exist_ok=True)
with open(dst, 'w', encoding='utf-8', newline='\n') as f:
    f.write(out)
print(os.path.basename(dst), os.path.getsize(dst), 'bytes')
