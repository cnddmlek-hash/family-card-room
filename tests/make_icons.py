"""icons/*.svg → PNG(192/512/maskable) 생성 (Playwright Chromium 래스터화)"""
import os
from playwright.sync_api import sync_playwright

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')

jobs = [
    ('icons/icon.svg', 'icons/icon-192.png', 192),
    ('icons/icon.svg', 'icons/icon-512.png', 512),
    ('icons/icon-maskable.svg', 'icons/icon-maskable-512.png', 512),
]
with sync_playwright() as p:
    b = p.chromium.launch()
    for src, dst, size in jobs:
        svg = open(os.path.join(ROOT, src), encoding='utf-8').read()
        pg = b.new_page(viewport={'width': size, 'height': size}, device_scale_factor=1)
        pg.set_content(f"<html><body style='margin:0;background:transparent'>{svg.replace('<svg ', f'<svg width=\"{size}\" height=\"{size}\" ', 1)}</body></html>")
        pg.screenshot(path=os.path.join(ROOT, dst), clip={'x': 0, 'y': 0, 'width': size, 'height': size})
        pg.close()
        print('saved', dst)
    b.close()
