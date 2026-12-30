#!/usr/bin/env python3
"""Writes one extension into site/ for each line of src/themes/<theme>.sites.json:
src/themes/common.js, then src/themes/<theme>.js, then `var extension = <theme>(<line>);`.
src/themes/opens.js comes after common.js in the themes that call it.
An "icon" of "name.png" is icons/name.png built in as a small WebP data: link.

Themes in SHARED are also written as Hon themes, site/themes/<theme>.js (common.js, the theme,
then `var theme = {manifest, extension}`) with site/themes/<theme>.sites.json, so Hon keeps the
code once and users can add sites of their own on them. `extension_engine:repo build` then lists
them and writes each site's file again from the theme, the way Hon puts it together."""
import base64, json, pathlib, re, subprocess, sys

# Themes made for many sites, by their name for "Add a site" and the fields a user's own site
# may set besides address, name and languages.
SHARED = {
    'madara': ('Madara', [
        {'key': 'path', 'type': 'text', 'label': 'Series folder', 'default': 'manga'},
        {'key': 'dateOrder', 'type': 'select', 'label': 'Dates like 05/12/2026', 'default': '', 'options': [
            {'value': '', 'label': 'By language'}, {'value': 'mdy', 'label': 'Month first'}, {'value': 'dmy', 'label': 'Day first'}]},
    ]),
    'mangathemesia': ('MangaThemesia', []),
    'iken': ('Iken', []),
    'keyoapp': ('Keyoapp', []),
    'keyoappv2': ('Keyoapp (new)', []),
    'mangahub': ('MangaHub', [{'key': 'source', 'type': 'text', 'label': 'Catalogue code', 'default': 'm01'}]),
    'yiimadara': ('YiiMadara', []),
    'zeistmanga': ('ZeistManga', []),
    'heancms': ('HeanCMS', []),
    'guya': ('Guya', []),
    'ezmanhwa': ('EZManhwa', []),
    'mangabox': ('MangaBox', []),
    'mangak': ('MangaK', []),
}

root = pathlib.Path(__file__).resolve().parent.parent
common = (root / 'src/themes/common.js').read_text()
opens = (root / 'src/themes/opens.js').read_text()
names = set()
(root / 'site/themes').mkdir(parents=True, exist_ok=True)
for old in (root / 'site/themes').glob('*'):
    old.unlink()
for sites in sorted((root / 'src/themes').glob('*.sites.json')):
    theme = sites.name.removesuffix('.sites.json')
    code = (root / 'src/themes' / f'{theme}.js').read_text()
    if 'opensOne(' in code:
        code = f'{opens}\n{code}'
    m = re.search(r'^const \w+_REVISION = (\d+);', code, re.M)
    if not m:
        sys.exit(f'src/themes/{theme}.js: no <NAME>_REVISION constant')
    revision = int(m[1])
    configs = []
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
        # As the theme works it out, so Hon can check the site it puts together.
        c['version'] = f"1.{revision}.{c.get('rev', 0)}"
        configs.append(c)
        out = f"{common}\n{code}\nvar extension = {theme}({json.dumps(c, ensure_ascii=False)});\n"
        (root / 'site' / f"{c['file']}.js").write_text(out)
    if theme in SHARED:
        name, fields = SHARED[theme]
        manifest = {'id': theme, 'name': name, 'version': f'1.{revision}.0', 'fields': fields}
        (root / 'site/themes' / f'{theme}.js').write_text(
            f"{common}\n{code}\nvar theme = {{ manifest: {json.dumps(manifest, ensure_ascii=False)}, extension: {theme} }};\n")
        (root / 'site/themes' / f'{theme}.sites.json').write_text(json.dumps(configs, ensure_ascii=False, indent=1) + '\n')
print(len(names), 'themed extensions')
