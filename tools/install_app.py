"""Tạo biểu tượng (.ico) và cài đặt MovieLens Universe thành ứng dụng desktop trên Windows.

Chạy:
    python tools/install_app.py              # Tạo icon + cài shortcut ra Desktop & Start Menu
    python tools/install_app.py --uninstall  # Gỡ shortcut khỏi Desktop & Start Menu
    python tools/install_app.py --icon-only  # Chỉ tạo lại file app/MovieLens_Universe.ico
"""
import argparse
import ctypes
import math
import os
import shutil
import struct
import subprocess
import sys
import zlib
from pathlib import Path

try:
    import winreg
except ImportError:
    winreg = None

ROOT = Path(__file__).resolve().parent.parent
APP_DIR = ROOT / 'app'
ICO_PATH = APP_DIR / 'MovieLens_Universe.ico'
PNG_PATH = APP_DIR / 'icon_256.png'
OFFLINE_HTML = ROOT / 'MovieLens_Universe_offline.html'
APP_NAME = 'MovieLens Universe'
APP_VERSION = '2.0.0'
APP_AUMID = 'MovieLens.Universe.DesktopApp'
UNINSTALL_SUBKEY = r'Software\Microsoft\Windows\CurrentVersion\Uninstall\MovieLensUniverse'


def _png_chunk(tag: bytes, data: bytes) -> bytes:
    crc = zlib.crc32(tag + data) & 0xFFFFFFFF
    return struct.pack('>I', len(data)) + tag + data + struct.pack('>I', crc)


def _encode_png(w: int, h: int, rgba: bytearray) -> bytes:
    raw = bytearray()
    stride = w * 4
    for y in range(h):
        raw.append(0)
        raw.extend(rgba[y * stride:(y + 1) * stride])
    ihdr = struct.pack('>IIBBBBB', w, h, 8, 6, 0, 0, 0)
    return (
        b'\x89PNG\r\n\x1a\n'
        + _png_chunk(b'IHDR', ihdr)
        + _png_chunk(b'IDAT', zlib.compress(bytes(raw), 9))
        + _png_chunk(b'IEND', b'')
    )


def _render_icon_rgba(size: int) -> bytearray:
    """Vẽ biểu tượng thiên hà MovieLens Universe sắc nét có bo góc và hiệu ứng phát sáng."""
    buf = bytearray(size * size * 4)
    cx = cy = (size - 1) * 0.5
    half = size * 0.5
    rad_corner = size * 0.23
    inner_half = half - rad_corner

    # Precompute deterministic spiral galaxy stars matching the app palette
    palette = [
        (255, 90, 95),   # coral accent
        (91, 227, 209),  # teal accent
        (255, 224, 138), # warm gold
        (218, 119, 242), # violet
        (88, 191, 255),  # sky blue
        (157, 240, 160), # mint
    ]
    stars = []
    for k in range(96):
        t = (k + 0.5) / 96.0
        arm = k % 2
        angle = t * math.pi * 3.4 + arm * math.pi + math.sin(k * 7.3) * 0.22
        dist = (0.14 + t * 0.29) * size
        sx = cx + math.cos(angle) * dist
        sy = cy + math.sin(angle) * dist * 0.72
        sr = max(0.7, size * (0.009 + (1.0 - t) * 0.011) * (0.75 + 0.4 * ((k * 37) % 10) / 10.0))
        col = palette[k % len(palette)]
        stars.append((sx, sy, sr, col, 0.42 + 0.35 * (1.0 - t)))

    # 4 bright feature stars like the SVG favicon
    for fx, fy, sr_k, col in [
        (-0.24, -0.15, 0.026, (255, 90, 95)),
        (0.24, -0.17, 0.024, (255, 224, 138)),
        (0.22, 0.19, 0.026, (91, 227, 209)),
        (-0.21, 0.17, 0.022, (218, 119, 242)),
    ]:
        stars.append((cx + fx * size, cy + fy * size, max(1.0, size * sr_k), col, 0.95))

    # Background + rounded-square alpha mask + orbital ring
    ring_r = size * 0.31
    ring_w = max(0.9, size * 0.018)
    for y in range(size):
        dy = y - cy
        ay = max(0.0, abs(dy) - inner_half)
        for x in range(size):
            dx = x - cx
            ax = max(0.0, abs(dx) - inner_half)
            sdf = math.hypot(ax, ay) - rad_corner
            if sdf >= 0.75:
                continue
            alpha = 1.0 if sdf <= -0.75 else (0.75 - sdf) / 1.5

            # Radial nebula gradient
            rn = min(1.0, math.hypot(dx, dy) / (size * 0.52))
            g = (1.0 - rn) ** 1.35
            r = 4.0 + 17.0 * g
            gr = 22.0 + 62.0 * g
            b = 27.0 + 68.0 * g

            # Subtle coral & teal cosmic glow lobes
            g1 = math.exp(-((dx + size * 0.16) ** 2 + (dy + size * 0.10) ** 2) / (2 * (size * 0.24) ** 2))
            g2 = math.exp(-((dx - size * 0.16) ** 2 + (dy - size * 0.12) ** 2) / (2 * (size * 0.26) ** 2))
            r += 34.0 * g1 + 10.0 * g2
            gr += 12.0 * g1 + 42.0 * g2
            b += 22.0 * g1 + 40.0 * g2

            # Delicate outer border highlight
            if -max(1.2, size * 0.022) < sdf < 0.0:
                rim = 0.28 * (1.0 - abs(sdf + size * 0.01) / max(1.0, size * 0.018))
                if rim > 0:
                    r += 91.0 * rim
                    gr += 227.0 * rim
                    b += 209.0 * rim

            # Faint orbital reticle ring
            rd = abs(math.hypot(dx, dy) - ring_r)
            if rd < ring_w:
                rv = (1.0 - rd / ring_w) * 0.32
                r += 91.0 * rv
                gr += 227.0 * rv
                b += 209.0 * rv

            # Central bright star + soft 4-point flare
            cd = math.hypot(dx, dy)
            core = math.exp(-((cd / (size * 0.055)) ** 2))
            halo = math.exp(-((cd / (size * 0.14)) ** 2)) * 0.42
            flare_h = math.exp(-abs(dy) / max(0.6, size * 0.008)) * math.exp(-abs(dx) / (size * 0.24)) * 0.45
            flare_v = math.exp(-abs(dx) / max(0.6, size * 0.008)) * math.exp(-abs(dy) / (size * 0.24)) * 0.45
            glow = halo + flare_h + flare_v
            r += 255.0 * core + 135.0 * glow
            gr += 255.0 * core + 245.0 * glow
            b += 255.0 * core + 236.0 * glow

            o = (y * size + x) * 4
            buf[o] = int(min(255, max(0, r)))
            buf[o + 1] = int(min(255, max(0, gr)))
            buf[o + 2] = int(min(255, max(0, b)))
            buf[o + 3] = int(min(255, max(0, alpha * 255)))

    # Additive-blend spiral stars inside the rounded mask
    for sx, sy, sr, (cr, cg, cb), intensity in stars:
        reach = int(math.ceil(sr * 2.8))
        x0 = max(0, int(sx - reach))
        x1 = min(size - 1, int(sx + reach))
        y0 = max(0, int(sy - reach))
        y1 = min(size - 1, int(sy + reach))
        inv2 = 1.0 / (2.0 * (sr * 0.72) ** 2)
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1):
                o = (y * size + x) * 4
                if buf[o + 3] == 0:
                    continue
                d2 = (x - sx) ** 2 + (y - sy) ** 2
                w = math.exp(-d2 * inv2) * intensity
                if w < 0.01:
                    continue
                white = w * w * 0.55
                buf[o] = min(255, int(buf[o] + cr * w + 255 * white))
                buf[o + 1] = min(255, int(buf[o + 1] + cg * w + 255 * white))
                buf[o + 2] = min(255, int(buf[o + 2] + cb * w + 255 * white))

    return buf


def generate_icons() -> None:
    APP_DIR.mkdir(parents=True, exist_ok=True)
    sizes = [256, 64, 48, 32, 16]
    pngs = []
    for sz in sizes:
        rgba = _render_icon_rgba(sz)
        png = _encode_png(sz, sz, rgba)
        pngs.append((sz, png))
        if sz == 256:
            PNG_PATH.write_bytes(png)

    # Assemble multi-resolution ICO container (PNG entries)
    header = struct.pack('<HHH', 0, 1, len(pngs))
    offset = 6 + 16 * len(pngs)
    entries = bytearray()
    payload = bytearray()
    for sz, png in pngs:
        dim = 0 if sz >= 256 else sz
        entries.extend(struct.pack('<BBBBHHII', dim, dim, 0, 0, 1, 32, len(png), offset))
        payload.extend(png)
        offset += len(png)
    ICO_PATH.write_bytes(header + bytes(entries) + bytes(payload))


def find_browser() -> tuple[str, str]:
    """Ưu tiên Microsoft Edge (có sẵn giọng đọc tiếng Việt tự nhiên + WebGL 2), dự phòng Chrome."""
    pf = os.environ.get('ProgramFiles', r'C:\Program Files')
    pf86 = os.environ.get('ProgramFiles(x86)', r'C:\Program Files (x86)')
    local = os.environ.get('LOCALAPPDATA', '')
    candidates = [
        ('Microsoft Edge', Path(pf86) / 'Microsoft/Edge/Application/msedge.exe'),
        ('Microsoft Edge', Path(pf) / 'Microsoft/Edge/Application/msedge.exe'),
        ('Google Chrome', Path(pf) / 'Google/Chrome/Application/chrome.exe'),
        ('Google Chrome', Path(pf86) / 'Google/Chrome/Application/chrome.exe'),
        ('Google Chrome', Path(local) / 'Google/Chrome/Application/chrome.exe'),
    ]
    for name, path in candidates:
        if path.is_file():
            return name, str(path)
    for exe, name in [('msedge', 'Microsoft Edge'), ('chrome', 'Google Chrome')]:
        found = shutil.which(exe)
        if found:
            return name, found
    raise FileNotFoundError('Không tìm thấy Microsoft Edge hoặc Google Chrome trên máy.')


def windows_folders() -> tuple[Path, Path]:
    ps = (
        "Write-Output ([Environment]::GetFolderPath('Desktop'));"
        "Write-Output ([Environment]::GetFolderPath('Programs'))"
    )
    out = subprocess.check_output(
        ['powershell', '-NoProfile', '-Command', ps], text=True, encoding='utf-8'
    ).strip().splitlines()
    return Path(out[0].strip()), Path(out[1].strip())


def create_shortcut(lnk_path: Path, target: str, args: str, workdir: Path, icon: Path, desc: str, aumid: str = APP_AUMID) -> None:
    def esc_ps(s: str) -> str:
        return s.replace("'", "''")

    script = (
        "$ws = New-Object -ComObject WScript.Shell;"
        f"$s = $ws.CreateShortcut('{esc_ps(str(lnk_path))}');"
        f"$s.TargetPath = '{esc_ps(target)}';"
        f"$s.Arguments = '{esc_ps(args)}';"
        f"$s.WorkingDirectory = '{esc_ps(str(workdir))}';"
        f"$s.IconLocation = '{esc_ps(str(icon))},0';"
        f"$s.Description = '{esc_ps(desc)}';"
        "$s.Save();"
        + """
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.ComTypes;

public static class LnkAumid {
    [ComImport, Guid("00021401-0000-0000-C000-000000000046")]
    class CShellLink {}

    [StructLayout(LayoutKind.Sequential, Pack = 4)]
    struct PropertyKey {
        public Guid fmtid;
        public uint pid;
    }

    [StructLayout(LayoutKind.Sequential)]
    struct PropVariant {
        public ushort vt;
        public ushort r1;
        public ushort r2;
        public ushort r3;
        public IntPtr ptr;
        public IntPtr pad;
    }

    [ComImport, Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IPropertyStore {
        int GetCount(out uint cProps);
        int GetAt(uint iProp, out PropertyKey pkey);
        int GetValue(ref PropertyKey key, out PropVariant pv);
        int SetValue(ref PropertyKey key, ref PropVariant pv);
        int Commit();
    }

    public static void Set(string path, string aumid) {
        object obj = new CShellLink();
        IPersistFile pf = (IPersistFile)obj;
        pf.Load(path, 2);
        IPropertyStore ps = (IPropertyStore)obj;
        PropertyKey key = new PropertyKey {
            fmtid = new Guid("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3"),
            pid = 5
        };
        PropVariant pv = new PropVariant {
            vt = 31,
            ptr = Marshal.StringToCoTaskMemUni(aumid)
        };
        try {
            Marshal.ThrowExceptionForHR(ps.SetValue(ref key, ref pv));
            Marshal.ThrowExceptionForHR(ps.Commit());
            pf.Save(path, true);
        } finally {
            Marshal.FreeCoTaskMem(pv.ptr);
            Marshal.ReleaseComObject(obj);
        }
    }
}
'@
"""
        + f"[LnkAumid]::Set('{esc_ps(str(lnk_path))}', '{esc_ps(aumid)}');"
    )
    subprocess.run(['powershell', '-NoProfile', '-Command', script], check=True)


def _notify_shell_change() -> None:
    """Thông báo Windows Shell làm mới biểu tượng trên Desktop và Start Menu."""
    try:
        shell32 = ctypes.windll.shell32
        shell32.SHChangeNotify(0x08000000, 0x0000, None, None)
    except Exception:
        pass


def _is_offline_stale() -> bool:
    if not OFFLINE_HTML.is_file():
        return True
    bundle_mtime = OFFLINE_HTML.stat().st_mtime
    for folder in (ROOT / 'src', ROOT / 'web' / 'data'):
        if folder.is_dir():
            for p in folder.iterdir():
                if p.is_file() and p.stat().st_mtime > bundle_mtime + 1.0:
                    return True
    return False


def ensure_offline_bundle() -> None:
    if not _is_offline_stale():
        return
    print('Đang tự động đóng gói phiên bản mới nhất của MovieLens_Universe_offline.html...')
    subprocess.run([sys.executable, str(ROOT / 'tools' / 'build_web.py')], check=True)
    subprocess.run([sys.executable, str(ROOT / 'tools' / 'build_offline.py')], check=True)


def register_windows_app() -> None:
    """Đăng ký MovieLens Universe vào Windows Settings -> Apps -> Installed apps."""
    if winreg is None:
        return
    size_kb = max(1, OFFLINE_HTML.stat().st_size // 1024)
    uninstall_cmd = f'"{sys.executable}" "{Path(__file__).resolve()}" --uninstall'
    with winreg.CreateKey(winreg.HKEY_CURRENT_USER, UNINSTALL_SUBKEY) as key:
        winreg.SetValueEx(key, 'DisplayName', 0, winreg.REG_SZ, APP_NAME)
        winreg.SetValueEx(key, 'DisplayVersion', 0, winreg.REG_SZ, APP_VERSION)
        winreg.SetValueEx(key, 'Publisher', 0, winreg.REG_SZ, 'Nguyễn Quang An')
        winreg.SetValueEx(key, 'DisplayIcon', 0, winreg.REG_SZ, f'{ICO_PATH},0')
        winreg.SetValueEx(key, 'InstallLocation', 0, winreg.REG_SZ, str(ROOT))
        winreg.SetValueEx(key, 'UninstallString', 0, winreg.REG_SZ, uninstall_cmd)
        winreg.SetValueEx(key, 'QuietUninstallString', 0, winreg.REG_SZ, uninstall_cmd)
        winreg.SetValueEx(key, 'URLInfoAbout', 0, winreg.REG_SZ, 'https://github.com/c1el2007/MovieLens_Universe')
        winreg.SetValueEx(key, 'EstimatedSize', 0, winreg.REG_DWORD, int(size_kb))
        winreg.SetValueEx(key, 'NoModify', 0, winreg.REG_DWORD, 1)
        winreg.SetValueEx(key, 'NoRepair', 0, winreg.REG_DWORD, 1)
    print(f'[OK] Đã đăng ký vào Windows Installed Apps ({APP_NAME} v{APP_VERSION})')


def unregister_windows_app() -> bool:
    if winreg is None:
        return False
    try:
        winreg.DeleteKey(winreg.HKEY_CURRENT_USER, UNINSTALL_SUBKEY)
        print(f'[OK] Đã gỡ đăng ký khỏi Windows Installed Apps ({APP_NAME})')
        return True
    except FileNotFoundError:
        return False


def install_app() -> None:
    ensure_offline_bundle()
    generate_icons()
    browser_name, browser_exe = find_browser()
    desktop, start_menu = windows_folders()
    app_url = OFFLINE_HTML.resolve().as_uri()
    args = f'--app="{app_url}" --window-size=1400,880'
    desc = 'MovieLens Universe — Thiên hà 3D của 9.742 bộ phim và 100.836 lượt chấm điểm'

    targets = [
        ('Desktop', desktop / f'{APP_NAME}.lnk'),
        ('Start Menu', start_menu / f'{APP_NAME}.lnk'),
        ('Thư mục dự án', ROOT / f'{APP_NAME}.lnk'),
    ]
    for label, lnk in targets:
        lnk.parent.mkdir(parents=True, exist_ok=True)
        create_shortcut(lnk, browser_exe, args, ROOT, ICO_PATH, desc)
        print(f'[OK] Đã tạo biểu tượng ứng dụng ({label}): {lnk}')

    register_windows_app()
    _notify_shell_change()
    print(f'[OK] Biểu tượng HD đã lưu: {ICO_PATH} ({ICO_PATH.stat().st_size:,} bytes)')
    print(f'[OK] Trình chạy ứng dụng: {browser_name} (chế độ cửa sổ ứng dụng độc lập, không thanh địa chỉ)')


def uninstall_app() -> None:
    desktop, start_menu = windows_folders()
    removed = 0
    for lnk in [desktop / f'{APP_NAME}.lnk', start_menu / f'{APP_NAME}.lnk', ROOT / f'{APP_NAME}.lnk']:
        if lnk.exists():
            lnk.unlink()
            print(f'[OK] Đã gỡ: {lnk}')
            removed += 1
    if unregister_windows_app():
        removed += 1
    if removed:
        _notify_shell_change()
    else:
        print('Không tìm thấy biểu tượng ứng dụng nào để gỡ.')


def main() -> None:
    ap = argparse.ArgumentParser(description='Cài đặt MovieLens Universe thành ứng dụng desktop Windows')
    ap.add_argument('--uninstall', action='store_true', help='Gỡ shortcut khỏi Desktop & Start Menu')
    ap.add_argument('--icon-only', action='store_true', help='Chỉ tạo lại file biểu tượng .ico và .png')
    ns = ap.parse_args()
    if ns.icon_only:
        generate_icons()
        print(f'[OK] Đã tạo {ICO_PATH} và {PNG_PATH}')
    elif ns.uninstall:
        uninstall_app()
    else:
        install_app()


if __name__ == '__main__':
    main()
