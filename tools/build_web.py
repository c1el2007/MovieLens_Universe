"""Ghép các file trong src/ thành web/index.html (giao diện trước, sau đó là một khối mã duy nhất).

Chạy:  python tools/build_web.py
"""
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC, WEB = os.path.join(ROOT, 'src'), os.path.join(ROOT, 'web')
# Thứ tự ghép. File .js mới trong src/ được tự chèn vào trước e_tour.js, vì e_tour.js khởi động ứng dụng nên phải đứng cuối.
FIRST, LAST = ['a_core.js', 'b_gl.js', 'c_layouts.js', 'd_ui.js', 'f_live.js'], 'e_tour.js'


def scripts():
    return FIRST + sorted(f for f in os.listdir(SRC) if f.endswith('.js') and f not in FIRST and f != LAST) + [LAST]


def read(name):
    with open(os.path.join(SRC, name), encoding='utf-8') as f:
        return f.read()


def head():
    size = sum(os.path.getsize(os.path.join(WEB, 'data', f + '.json')) for f in ['meta', 'movies', 'neighbors', 'users'])
    return read('head.html').replace('<html lang="vi">', f'<html lang="vi" data-bytes="{size}">', 1)


def build():
    html = head() + '\n<script type="module">\n' + '\n'.join(read(f) for f in scripts()) + '\n</script>\n</body>\n</html>\n'
    with open(os.path.join(WEB, 'index.html'), 'w', encoding='utf-8', newline='\n') as f:
        f.write(html)
    return len(html.encode())


if __name__ == '__main__':
    print('web/index.html', build(), 'bytes')
