"""Packs the photo materials into one strip, public/art/materials.webp. Usage: python art/materials.py <folder with the source photos>

Every photo is levelled so its average is the same mid grey; the game multiplies it by the colour it wants.
'grey' drops the colour of the photo first (things players can recolour). Sources and licences: art/CREDITS.md
"""
import sys, os, json
import numpy as np
from PIL import Image, ImageFilter
Image.MAX_IMAGE_PIXELS = None
src, here = sys.argv[1], os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
S = 512
rnd = np.random.default_rng(4)


def hair():
    """Strands: noise stretched along one axis and combed into waves."""
    n = rnd.random((S, S)); f = np.fft.fft2(n); ky, kx = np.meshgrid(np.fft.fftfreq(S), np.fft.fftfreq(S), indexing='ij')
    out = sum(a * (lambda g: (g - g.mean()) / g.std())(np.real(np.fft.ifft2(f * np.exp(-(ky / 0.004) ** 2 - (kx / w) ** 2)))) for a, w in ((1, 0.45), (0.8, 0.20), (0.45, 0.05)))
    y, x = np.mgrid[0:S, 0:S]; x2 = (x + 10 * np.sin(y / S * 2 * np.pi) + 4 * np.sin(y / S * 6 * np.pi)).astype(int) % S
    g = out[y, x2]; g = np.clip(0.42 + g * 0.11, 0.05, 1); return np.repeat(g[..., None], 3, 2)


def looped(im, side, near=0.06, fade=0.10):
    """A piece of a photo that repeats without a seam: as long and wide as makes its pattern meet, and its last part melts into what comes before the first."""
    k = min(1, S / side); im = im.crop((0, 0, min(im.width, int(side * 1.55)), min(im.height, int(side * 1.55)))); im = im.resize((int(im.width * k), int(im.height * k)), Image.LANCZOS); side = int(side * k)
    g = np.asarray(im.convert('L'), np.float32); m = int(side * fade); look = int(side * near)
    g = g - np.asarray(im.convert('L').resize((max(2, im.width * 3 // side), max(2, im.height * 3 // side)), Image.BOX).resize(im.size, Image.BICUBIC), np.float32)   # only the pattern counts, not the light
    best = None
    for y0 in range(m, m * 4, max(1, m // 4)):
        for x0 in range(m, m * 4, max(1, m // 4)):
            wide, tall = (range(side - look, min(side + look, im.width - x0)), range(side - look, min(side + look, im.height - y0)))
            across = min(wide, key=lambda w: np.abs(g[y0:y0 + side, x0 + w - m:x0 + w] - g[y0:y0 + side, x0 - m:x0]).mean())
            down = min(tall, key=lambda h: np.abs(g[y0 + h - m:y0 + h, x0:x0 + across] - g[y0 - m:y0, x0:x0 + across]).mean())
            off = np.abs(g[y0:y0 + down, x0 + across - m:x0 + across] - g[y0:y0 + down, x0 - m:x0]).mean() + np.abs(g[y0 + down - m:y0 + down, x0:x0 + across] - g[y0 - m:y0, x0:x0 + across]).mean()
            if best is None or off < best[0]: best = (off, x0, y0, across, down)
    _, x0, y0, w, h = best; a = np.asarray(im, np.float32); k = np.linspace(0, 1, m, dtype=np.float32); k = k * k * (3 - 2 * k)
    t = a[y0 - m:y0 + h, x0 - m:x0 + w].copy(); t[:, -m:] = t[:, -m:] * (1 - k[None, :, None]) + t[:, :m] * k[None, :, None]; t = t[:, m:]
    t[-m:] = t[-m:] * (1 - k[:, None, None]) + t[:m] * k[:, None, None]; t = np.tile(np.clip(t[m:], 0, 255).astype(np.uint8), (3, 3, 1))
    return Image.fromarray(t).resize((S * 3, S * 3), Image.LANCZOS).crop((S, S, S * 2, S * 2))   # enlarged with its neighbours around, or the edges would show


def load(name, crop=None):
    p = next(os.path.join(src, name + e) for e in ('.jpg', '.png') if os.path.exists(os.path.join(src, name + e)))
    im = Image.open(p).convert('RGB')
    if isinstance(crop, float): im = looped(im, im.width * crop); crop = None
    if crop: w, h = im.size; im = im.crop([int(k * (w if i % 2 == 0 else h)) for i, k in enumerate(crop)])
    return (np.asarray(im.resize((S, S), Image.LANCZOS), np.float32) / 255) ** 2.2

# name, photo, grey?, contrast, crop: a box, or how much of its width to take and loop
LIST = [('plain', None, 1, 0, None), ('skin', 'skin', .45, 1.15, None), ('cotton', 'jersey_melange', 1, .6, .22), ('denim', 'denim_fabric_04', 1, 1.2, .17),
        ('leather', 'leather_white', 1, 2.4, .24), ('hair', 'HAIR', 1, 1, None), ('croc', 'Leather008', 1, -.42, .6), ('wool', 'knitted_fleece', 1, 1.05, .11), ('knit', 'knitted_fleece', 1, 1.5, .2),
        ('rock', 'volcanic_rock_tiles', .4, 1, None), ('lava', 'Lava004', 0, 1, None), ('steel', 'metal_plate', .85, 1, .5), ('ice', 'Ice003', .2, .8, None),
        ('pizza', 'Pizza001', 0, 1, (.10, .09, .90, .91)), ('candy', 'Candy001', 0, 1, None), ('cliff', 'marble_cliff_01', .1, .85, None), ('mud', 'mud_cracked_dry_03', .1, 1.1, None),
        ('wood', 'weathered_brown_planks', .1, 1, None), ('card', 'Cardboard004', .75, 1.6, None), ('water', 'Ice002', .6, .9, None), ('brick', 'castle_brick_02_red', .1, .9, None),
        ('tiles', 'long_white_tiles', .3, 1.1, None), ('sheet', 'blue_metal_plate', .6, 1.3, None), ('snow', 'snow_03', .5, .7, None), ('bark', 'bark_brown_02', .2, 1.05, None), ('horn', 'Onyx001', .85, 1.1, .5)]
G = 16   # every photo carries its own other side around it: packed picture formats smear a little across edges
strip = np.zeros(((S + 2 * G) * len(LIST), S + 2 * G, 3), np.float32)
for i, (name, photo, grey, contrast, crop) in enumerate(LIST):
    a = np.full((S, S, 3), 1.0, np.float32) if photo is None else hair().astype(np.float32) if photo == 'HAIR' else load(photo, crop)
    lum = (a @ np.array((.2126, .7152, .0722), np.float32))[..., None]
    a = a * (1 - grey) + lum * grey
    mean = lum.mean(); a = np.clip(1 + (a / mean - 1) * contrast, 0.02, 2.5)
    a /= (a @ np.array((.2126, .7152, .0722), np.float32)).mean()
    strip[i * (S + 2 * G):(i + 1) * (S + 2 * G)] = np.pad(np.clip(a * 0.4, 0, 1) ** (1 / 2.2), ((G, G), (G, G), (0, 0)), 'wrap')
out = os.path.join(here, 'public', 'art', 'materials.webp')
Image.fromarray((strip * 255 + .5).astype(np.uint8)).save(out, quality=74, method=6)
open(os.path.join(here, 'src', 'materials.json'), 'w').write(json.dumps([k[0] for k in LIST]) + '\n')
sky = next((os.path.join(src, f) for f in os.listdir(src) if 'puresky' in f), None)
if sky:
    im = Image.open(sky).convert('L'); w, h = im.size; im = im.crop((int(w * .30), int(h * .20), int(w * .62), int(h * .49))).resize((768, 512), Image.LANCZOS)
    im.save(os.path.join(here, 'public', 'art', 'clouds.webp'), quality=72, method=6)
print(len(LIST), 'materials', os.path.getsize(out) // 1024, 'KB')
