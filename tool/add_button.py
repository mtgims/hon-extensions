#!/usr/bin/env python3
"""Draws the "Add to Hon" button the README shows, and Hon's icon for the install page.

    python3 tool/add_button.py

Needs rsvg-convert and Noto Sans Bold. Writes docs/add-to-hon-button.png (twice the size it is
shown at) and docs/hon-icon.svg. Hon's mark comes from Hon's tool/icons.py.
"""
import subprocess
import tempfile

PINK, LIGHT, DARK = '#E0436B', '#F28AA5', '#1C1D21'
BOOK = ('<path d="M248,145 C206,115 146,105 84,117 L84,349 C146,337 206,347 248,377 Z" fill="#E0436B"/>'
        '<path d="M264,145 C306,115 366,105 428,117 L428,349 C366,337 306,347 264,377 Z" fill="#F28AA5"/>'
        '<path d="M356,111 L390,111 L390,401 L373,383 L356,401 Z" fill="#E0436B"/>')


def icon(size, x=0, y=0):
    """Hon's app icon: the book on a rounded dark tile, centred."""
    s = size / 512
    return (f'<g transform="translate({x},{y}) scale({s:g})"><rect width="512" height="512" rx="115" fill="{DARK}"/>'
            f'<g transform="translate(0,2)">{BOOK}</g></g>')


def button():
    w, h = 258, 72
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}">'
            '<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1">'
            '<stop offset="0" stop-color="#E8577D"/><stop offset="1" stop-color="#C9345C"/></linearGradient></defs>'
            f'<rect width="{w}" height="{h}" rx="{h / 2}" fill="url(#g)"/>'
            f'<rect x="1" y="1" width="{w - 2}" height="{h - 2}" rx="{h / 2 - 1}" fill="none" stroke="#fff" stroke-opacity=".18" stroke-width="2"/>'
            + icon(48, 12, 12) +
            '<text x="76" y="30" font-family="Noto Sans" font-size="13" font-weight="700" fill="#fff" fill-opacity=".82" letter-spacing=".6">ONE CLICK</text>'
            '<text x="75" y="51" font-family="Noto Sans" font-size="23" font-weight="700" fill="#fff">Add to Hon</text>'
            '</svg>')


def main():
    with tempfile.NamedTemporaryFile('w', suffix='.svg', encoding='utf-8') as t:
        t.write(button())
        t.flush()
        subprocess.run(['rsvg-convert', '-z', '2', '-o', 'docs/add-to-hon-button.png', t.name], check=True)
    with open('docs/hon-icon.svg', 'w', encoding='utf-8') as f:
        f.write(f'<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">{icon(512)}</svg>\n')
    print('wrote docs/add-to-hon-button.png, docs/hon-icon.svg')


if __name__ == '__main__':
    main()
