#!/usr/bin/env python3
"""Saves a site's own icon as icons/<name>.png (square, at most 256 px and 64 KB):
the largest icon its home page declares (apple-touch-icon, icon links, manifest), or /favicon.ico.
tool/site_icon.py https://site.example name"""
import json, pathlib, re, subprocess, sys, tempfile, urllib.parse

UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36'
root = pathlib.Path(__file__).resolve().parent.parent

def fetch(url, out):
    r = subprocess.run(['curl', '-sL', '--compressed', '--max-time', '20', '-A', UA, '-o', out, '-w', '%{http_code} %{url_effective}', url], capture_output=True, text=True)
    code, _, final = r.stdout.partition(' ')
    return code == '200', final

def main(site, name):
    tmp = pathlib.Path(tempfile.mkdtemp())
    ok, final = fetch(site, str(tmp / 'home.html'))
    html = (tmp / 'home.html').read_text(errors='replace') if ok else ''
    cands = []
    for tag in re.findall(r'<link\b[^>]*>', html, re.I):
        rel = (re.search(r'rel=["\']([^"\']+)', tag, re.I) or [None, ''])[1].lower()
        href = (re.search(r'href=["\']([^"\']+)', tag, re.I) or [None, ''])[1]
        if not href or 'icon' not in rel or 'mask' in rel:
            continue
        size = max([int(a) for a in re.findall(r'(\d+)x\d+', (re.search(r'sizes=["\']([^"\']+)', tag, re.I) or [None, ''])[1])] or [180 if 'apple' in rel else 32])
        cands.append((size, urllib.parse.urljoin(final, href.replace('&amp;', '&'))))
    m = re.search(r'<link[^>]*rel=["\']manifest["\'][^>]*href=["\']([^"\']+)', html, re.I)
    if m and fetch(urllib.parse.urljoin(final, m[1]), str(tmp / 'm.json'))[0]:
        try:
            for i in json.loads((tmp / 'm.json').read_text()).get('icons', []):
                size = max([int(a) for a in re.findall(r'(\d+)x\d+', i.get('sizes', ''))] or [0])
                cands.append((size, urllib.parse.urljoin(final, i['src'])))
        except Exception:
            pass
    cands.sort(key=lambda c: (c[0] if c[0] <= 512 else 512 - c[0] / 1000), reverse=True)
    cands.append((16, urllib.parse.urljoin(final, '/favicon.ico')))
    for size, url in cands:
        raw = tmp / 'icon.download'
        if not fetch(url, str(raw))[0] or raw.stat().st_size < 100:
            continue
        out = root / 'icons' / f'{name}.png'
        # The largest frame of an .ico; SVGs rendered at 256.
        src = f'svg:{raw}' if url.lower().split('?')[0].endswith('.svg') else str(raw)
        sizes = subprocess.run(['identify', '-format', '%w\n', src], capture_output=True, text=True).stdout.split()
        if not sizes:
            continue
        frame = max(range(len(sizes)), key=lambda i: int(sizes[i]))
        r = subprocess.run(['magick', '-density', '384', '-background', 'none', f'{src}[{frame}]', '-resize', '256x256>',
                            '-gravity', 'center', '-extent', '%[fx:max(w,h)]x%[fx:max(w,h)]', '-strip', f'png:{out}'], capture_output=True)
        if r.returncode == 0 and out.exists():
            if out.stat().st_size > 64000:
                subprocess.run(['magick', str(out), '-resize', '128x128', '-colors', '255', f'png8:{out}'])
            w = subprocess.run(['identify', '-format', '%wx%h', str(out)], capture_output=True, text=True).stdout
            print(f'{name}: {w} {out.stat().st_size} B from {url}')
            return 0
    print(f'{name}: no icon found', file=sys.stderr)
    return 1

sys.exit(main(sys.argv[1], sys.argv[2]))
