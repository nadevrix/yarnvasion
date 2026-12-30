"""Packs the pictures made by interface.py for the page: python3 art/pieces.py <folder with the renders> <bungee.ttf>. Missing ones get an empty stand-in, so the game always opens."""
import sys, os, math
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
src, out = sys.argv[1], os.path.join(os.path.dirname(__file__), '..', 'src', 'pieces'); os.makedirs(out, exist_ok=True)
for name in 'red blue green slate key swatch arrow knob hoop jump page card tag label logo'.split():
    f = os.path.join(src, name + '.png'); to = os.path.join(out, name + '.webp')
    if os.path.exists(f): Image.open(f).convert('RGBA').save(to, quality=80, alpha_quality=88, method=6)
    elif not os.path.exists(to): Image.new('RGBA', (200, 200), (0, 0, 0, 0)).save(to)
# The laboratory's rubber stamp: a scientist with button eyes, and ink that did not take everywhere.
def stamp(n=1200, small=300):
    font = ImageFont.truetype(sys.argv[2], 106); im = Image.new('L', (n, n), 0); d = ImageDraw.Draw(im); c, cy = n / 2, n / 2 + 62
    for r, w in ((532, 26), (490, 9), (330, 11)): d.ellipse((c - r, cy - r, c + r, cy + r), outline=255, width=w)
    def around(text, mid, r, flip):
        wide = [d.textlength(ch, font) + 11 for ch in text]; a = -sum(wide) / 2
        for ch, w in zip(text, wide):
            g = Image.new('L', (300, 300), 0); ImageDraw.Draw(g).text((150, 150), ch, 255, font, anchor='mm'); t = (a + w / 2) / r; a += w; ang = mid + (-t if flip else t)
            g = g.rotate(-math.degrees(ang) + (180 if flip else 0), Image.BICUBIC); x, y = c + r * math.sin(ang), cy - r * math.cos(ang); im.paste(255, (int(x - 150), int(y - 150)), g)
    around('XENOYARN LABS', math.pi, 408, True); font = font.font_variant(size=60); around('TESTED ON', math.radians(-62), 408, False); around('HUMYARNS', math.radians(62), 408, False)
    # The head does not fit in its own circle: it comes out at the top, antennas first, with a clean gap all around.
    def head(ink, fat):
        for a in (-1, 1): x, y = c + a * 196, cy - 560; d.line((c + a * 108, cy - 210, x, y + 20), ink, 34 + 2 * fat); d.ellipse((x - 54 - fat, y - 54 - fat, x + 54 + fat, y + 54 + fat), fill=ink)
        d.rounded_rectangle((c - 268 - fat, cy - 292 - fat, c + 268 + fat, cy + 182 + fat), 165 + fat, fill=ink)
    head(0, 26); head(255, 0)
    for a in (-1, 1):
        x, y = c + a * 122, cy - 84; d.ellipse((x - 100, y - 100, x + 100, y + 100), fill=0); d.ellipse((x - 75, y - 75, x + 75, y + 75), outline=255, width=12)
        for b in (-1, 1): d.line((x - 37, y - 37 * b, x + 37, y + 37 * b), 255, 23)
    for k in range(-2, 3): d.line((c + k * 40, cy + 68, c + k * 40, cy + 114), 0, 15)
    d.line((c - 108, cy + 91, c + 108, cy + 91), 0, 13)
    r = np.random.default_rng(5); y, x = np.mgrid[0:n, 0:n] / n - .5
    def noise(k): return np.asarray(Image.fromarray((r.random((k, k)) * 255).astype('uint8')).resize((n, n), Image.BICUBIC), float) / 255
    shape = np.asarray(im.filter(ImageFilter.GaussianBlur(5)), float) / 255 + (noise(170) - .5) * .28; shape = np.clip((shape - .42) * 5, 0, 1)
    press = np.clip(1.15 - .8 * np.hypot(x + .16, y - .10) * noise(5) * 2, .5, 1); grain = np.clip((noise(230) * .5 + noise(40) * .7 - .20) * 4, .30, 1)
    a = np.clip(shape * press * grain, 0, 1) * 225; ink = np.dstack([np.full((n, n), v) for v in (36, 104, 52)] + [a]).astype('uint8')
    Image.fromarray(ink).rotate(-11, Image.BICUBIC).resize((small, small), Image.LANCZOS).save(os.path.join(out, 'stamp.webp'), quality=70, alpha_quality=80, method=6)
stamp()
total = 0
for f in sorted(os.listdir(out)): k = os.path.getsize(os.path.join(out, f)); total += k; print(f'{f} {k / 1024:.0f} KB')
print(f'total {total / 1024:.0f} KB')
