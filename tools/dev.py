"""Chạy thử ứng dụng trong lúc sửa mã.

- Mở http://localhost:8000 trong trình duyệt.
- Mỗi lần lưu một file trong src/ (hoặc web/data/), web/index.html được ghép lại và trang tự tải lại.
- Lỗi JavaScript hiện ngay trên trang, kèm tên file và số dòng trong src/.

Chỉ dùng thư viện có sẵn của Python 3.8 trở lên.  Chạy:  python tools/dev.py [--port 8000] [--no-open]
"""
import argparse
import http.server
import json
import os
import sys
import threading
import time
import webbrowser

import build_web as bw

CHANGED = threading.Condition()
VERSION = 0


# ---------------------------------------------------------------- trang dùng khi chạy thử
def vlq(n):
    """Một số trong định dạng source map (base64 VLQ)."""
    n, out = (-n << 1) | 1 if n < 0 else n << 1, ''
    while True:
        d, n = n & 31, n >> 5
        out += 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'[d | (32 if n else 0)]
        if not n:
            return out


def bundle():
    """Mã đã ghép, source map trỏ về từng file, và dòng bắt đầu của mỗi file."""
    names = bw.scripts()
    texts = [bw.read(f) for f in names]
    starts, lines, src, row, at = [], [], 0, 0, 1
    for k, t in enumerate(texts):
        starts.append([names[k], at])
        for j in range(t.count('\n') + 1):
            lines.append('A' + vlq(k - src) + vlq(j - row) + 'A')
            src, row, at = k, j, at + 1
    smap = {'version': 3, 'file': 'app.js', 'sources': ['/src/' + f for f in names], 'sourcesContent': texts, 'names': [], 'mappings': ';'.join(lines)}
    return '\n'.join(texts) + '\n//# sourceMappingURL=/__dev/app.js.map\n', json.dumps(smap), starts


HELPER = """<script>
(() => {
  const files = %s;
  new EventSource('/__dev/events').onmessage = (e) => { if (+e.data !== %d) location.reload(); };
  const show = (text) => {
    let box = document.getElementById('dev-error');
    if (!box) { box = document.createElement('pre'); box.id = 'dev-error'; box.title = 'Bấm để ẩn'; box.onclick = () => box.remove(); document.body.append(box);
      box.style.cssText = 'position:fixed;left:16px;right:16px;bottom:16px;z-index:99999;margin:0;padding:14px 16px;max-height:45vh;overflow:auto;white-space:pre-wrap;background:#3b0d12;color:#ffe3e3;border:1px solid #ff6b6b;border-radius:8px;font:14px/1.5 Consolas,monospace;cursor:pointer'; }
    box.textContent += (box.textContent ? '\\n' : '') + text;
  };
  const where = (line) => { let f = files[0]; for (const x of files) if (x[1] <= line) f = x; return f[0] + ', dòng ' + (line - f[1] + 1); };
  // thiếu dấu đóng ngoặc: trình duyệt chỉ báo ở cuối mã, nên thử từng file để tìm đúng chỗ
  const unclosed = async () => {
    const map = await (await fetch('/__dev/app.js.map')).json();
    const bad = files.filter((f, k) => { try { new Function(map.sourcesContent[k]); return false; } catch { return true; } });
    show('Thiếu dấu đóng } ) ] hoặc ` trong file ' + (bad.length ? bad.map((f) => f[0]).join(', ') : 'nào đó ở src/'));
  };
  addEventListener('error', (e) => { if (/Unexpected end of input|Unterminated template/.test(e.message)) unclosed(); else if (e.message) show((e.filename || '').includes('/__dev/app.js') ? where(e.lineno) + ': ' + e.message : e.message); });
  addEventListener('unhandledrejection', (e) => {
    const m = /__dev\\/app\\.js:(\\d+)/.exec((e.reason && e.reason.stack) || '');
    show((m ? where(+m[1]) + ': ' : '') + ((e.reason && e.reason.message) || e.reason));
  });
})();
</script>
"""


def page():
    helper = HELPER % (json.dumps(bundle()[2]), VERSION)
    return bw.head() + '\n' + helper + '<script type="module" src="/__dev/app.js"></script>\n</body>\n</html>\n'


# ---------------------------------------------------------------- máy chủ
class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.woff2': 'font/woff2'}

    def __init__(self, *a, **k):
        super().__init__(*a, directory=bw.WEB, **k)

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    def text(self, body, kind):
        body = body.encode('utf-8')
        self.send_response(200)
        self.send_header('Content-Type', kind + '; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        path = self.path.split('?')[0]
        if path in ('/', '/index.html'):
            self.text(page(), 'text/html')
        elif path == '/__dev/app.js':
            self.text(bundle()[0], 'text/javascript')
        elif path == '/__dev/app.js.map':
            self.text(bundle()[1], 'application/json')
        elif path == '/__dev/events':
            self.events()
        else:
            super().do_GET()

    def events(self):
        """Giữ kết nối mở, báo cho trang mỗi khi có thay đổi."""
        self.send_response(200)
        self.send_header('Content-Type', 'text/event-stream')
        self.end_headers()
        try:
            while True:
                self.wfile.write(f'data: {VERSION}\n\n'.encode())
                self.wfile.flush()
                with CHANGED:
                    CHANGED.wait(timeout=10)
        except OSError:
            pass                                     # trang đã đóng

    def log_message(self, *a):
        pass


class Server(http.server.ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = os.name != 'nt'            # trên Windows, bật cờ này thì hai máy chủ có thể dùng chung một cổng

    def handle_error(self, request, client_address):
        if not isinstance(sys.exc_info()[1], OSError):
            super().handle_error(request, client_address)


# ---------------------------------------------------------------- theo dõi thay đổi
def stamp():
    out = {}
    for folder in (bw.SRC, os.path.join(bw.WEB, 'data')):
        for name in os.listdir(folder):
            try:
                out[name] = os.stat(os.path.join(folder, name)).st_mtime_ns
            except OSError:
                pass                                 # file đang được trình soạn thảo ghi lại
    return out


def watch():
    global VERSION
    old = stamp()
    while True:
        time.sleep(0.4)
        new = stamp()
        if new == old:
            continue
        names = sorted(k for k in set(old) | set(new) if old.get(k) != new.get(k))
        old = new
        try:
            bw.build()
        except (OSError, UnicodeError) as e:
            print(time.strftime('%H:%M:%S'), 'chưa ghép được:', e, flush=True)
            continue
        with CHANGED:
            VERSION += 1
            CHANGED.notify_all()
        print(time.strftime('%H:%M:%S'), 'đã cập nhật:', ', '.join(names), flush=True)


def main():
    for s in (sys.stdout, sys.stderr):
        s.reconfigure(encoding='utf-8', errors='replace')
    ap = argparse.ArgumentParser(description='Chạy thử MovieLens Universe')
    ap.add_argument('--port', type=int, default=8000)
    ap.add_argument('--no-open', action='store_true', help='không tự mở trình duyệt')
    args = ap.parse_args()
    bw.build()
    server = None
    for port in range(args.port, args.port + 20):
        try:
            server = Server(('127.0.0.1', port), Handler)
            break
        except OSError:
            continue
    if server is None:
        sys.exit(f'Các cổng {args.port} đến {args.port + 19} đều đang bận.')
    url = f'http://localhost:{port}'
    threading.Thread(target=watch, daemon=True).start()
    print(f'MovieLens Universe đang chạy tại {url}\nSửa file trong src/ rồi lưu, trang sẽ tự tải lại. Nhấn Ctrl+C để dừng.', flush=True)
    if not args.no_open:
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print('Đã dừng.')


if __name__ == '__main__':
    main()
