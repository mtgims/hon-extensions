#!/usr/bin/env python3
"""Writes one extension into site/ for each line of src/themes/<theme>.sites.json:
src/themes/common.js, then src/themes/<theme>.js, then `var extension = <theme>(<line>);`.
An "icon" of "name.png" is icons/name.png built in as a small WebP data: link."""
import base64, json, pathlib, subprocess, sys

root = pathlib.Path(__file__).resolve().parent.parent
common = (root / 'src/themes/common.js').read_text()
names = set()
for sites in sorted((root / 'src/themes').glob('*.sites.json')):
    theme = sites.name.removesuffix('.sites.json')
    code = (root / 'src/themes' / f'{theme}.js').read_text()
    for c in json.loads(sites.read_text()):
        if c['file'] in names or (root / 'src' / f"{c['file']}.js").exists():
            sys.exit(f"{sites.name}: {c['file']} is already an extension")
        names.add(c['file'])
        if c.get('icon'):
            png = root / 'icons' / c['icon']
            if not png.exists():
                sys.exit(f"{sites.name}: {c['file']}: no icons/{c['icon']}")
            # Small, as in tool/build.sh: the repo index carries every icon.
            webp = subprocess.run(['magick', str(png), '-resize', '96x96>', '-strip', '-quality', '85', 'webp:-'], capture_output=True, check=True).stdout
            c['icon'] = 'data:image/webp;base64,' + base64.b64encode(webp).decode()
        out = f"{common}\n{code}\nvar extension = {theme}({json.dumps(c, ensure_ascii=False)});\n"
        (root / 'site' / f"{c['file']}.js").write_text(out)
print(len(names), 'themed extensions')
