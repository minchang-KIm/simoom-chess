"""Render the app icons from icon.svg.  python3 assets-src/icon/make.py  (needs Playwright's Chromium)"""
import pathlib
from playwright.sync_api import sync_playwright

root = pathlib.Path(__file__).resolve().parents[2]
svg = (root / 'assets-src/icon/icon.svg').read_text()
inner = svg[svg.index('>', svg.index('<svg')) + 1: svg.rindex('</svg>')]

def page_html(size, mode):
    # full: square art edge to edge (maskable, desktop, store). round: circular launcher. fore: adaptive foreground, art scaled into the safe zone on transparency.
    if mode == 'fore':
        body = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="{size}" height="{size}"><g transform="translate(96 96) scale(.625)"><clipPath id="c"><rect width="512" height="512" rx="0"/></clipPath><g clip-path="url(#c)">{inner}</g></g></svg>'
    elif mode == 'round':
        body = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="{size}" height="{size}"><clipPath id="c"><circle cx="256" cy="256" r="256"/></clipPath><g clip-path="url(#c)">{inner}</g></svg>'
    elif mode == 'soft':
        body = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="{size}" height="{size}"><clipPath id="c"><rect width="512" height="512" rx="96"/></clipPath><g clip-path="url(#c)">{inner}</g></svg>'
    else:
        body = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="{size}" height="{size}">{inner}</svg>'
    return f'<!doctype html><html><body style="margin:0;background:transparent">{body}</body></html>'

OUT = [
    ('public/icon-192.png', 192, 'full'), ('public/icon-512.png', 512, 'full'),
    ('desktop/build/icon.png', 1024, 'soft'),
]
for dpi, s in (('mdpi', 48), ('hdpi', 72), ('xhdpi', 96), ('xxhdpi', 144), ('xxxhdpi', 192)):
    OUT += [(f'android/app/src/main/res/mipmap-{dpi}/ic_launcher.png', s, 'soft'), (f'android/app/src/main/res/mipmap-{dpi}/ic_launcher_round.png', s, 'round'), (f'android/app/src/main/res/mipmap-{dpi}/ic_launcher_foreground.png', round(s * 108 / 48), 'fore')]

with sync_playwright() as p:
    b = p.chromium.launch()
    for rel, size, mode in OUT:
        pg = b.new_page(viewport=dict(width=size, height=size))
        pg.set_content(page_html(size, mode))
        out = root / rel
        out.parent.mkdir(parents=True, exist_ok=True)
        pg.screenshot(path=str(out), omit_background=True, clip=dict(x=0, y=0, width=size, height=size))
        pg.close()
    b.close()
(root / 'public/icon.svg').write_text(svg.replace('<rect width="512" height="512" fill="#12151c"/>', '<rect width="512" height="512" rx="96" fill="#12151c"/>'))
print('wrote', len(OUT), 'icons')
