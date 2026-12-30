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


def load(name, crop=None):
    p = next(os.path.join(src, name + e) for e in ('.jpg', '.png') if os.path.exists(os.path.join(src, name + e)))
    im = Image.open(p).convert('RGB')
    if crop: w, h = im.size; im = im.crop([int(k * (w if i % 2 == 0 else h)) for i, k in enumerate(crop)])
    return (np.asarray(im.resize((S, S), Image.LANCZOS), np.float32) / 255) ** 2.2

# name, photo, grey?, contrast, crop
LIST = [('plain', None, 1, 0, None), ('skin', 'skin', .45, 1.15, None), ('cotton', 'jersey_melange', 1, .6, (0, 0, .22, .22)), ('denim', 'denim_fabric_04', 1, 1.2, (0, 0, .17, .17)),
        ('leather', 'leather_white', 1, 2.4, (0, 0, .24, .24)), ('hair', 'HAIR', 1, 1, None), ('croc', 'Leather008', 1, -.42, (0, 0, .6, .6)), ('knit', 'knitted_fleece', 1, 1.5, (0, 0, .2, .2)),
        ('rock', 'volcanic_rock_tiles', .4, 1, None), ('lava', 'Lava004', 0, 1, None), ('steel', 'metal_plate', .85, 1, (0, 0, .5, .5)), ('ice', 'Ice003', .2, .8, None),
        ('pizza', 'Pizza001', 0, 1, (.10, .09, .90, .91)), ('candy', 'Candy001', 0, 1, None), ('cliff', 'marble_cliff_01', .1, .85, None), ('mud', 'mud_cracked_dry_03', .1, 1.1, None),
        ('wood', 'weathered_brown_planks', .1, 1, None), ('card', 'Cardboard004', .75, 1.6, None), ('water', 'Ice002', .6, .9, None), ('brick', 'castle_brick_02_red', .1, .9, None),
        ('tiles', 'long_white_tiles', .3, 1.1, None), ('sheet', 'blue_metal_plate', .6, 1.3, None), ('snow', 'snow_03', .5, .7, None), ('bark', 'bark_brown_02', .2, 1.05, None), ('wool', 'knitted_fleece', 1, 1.05, (0, 0, .11, .11)), ('horn', 'Onyx001', .85, 1.1, (.1, .1, .6, .6))]
strip = np.zeros((S * len(LIST), S, 3), np.float32)
for i, (name, photo, grey, contrast, crop) in enumerate(LIST):
    a = np.full((S, S, 3), 1.0, np.float32) if photo is None else hair().astype(np.float32) if photo == 'HAIR' else load(photo, crop)
    lum = (a @ np.array((.2126, .7152, .0722), np.float32))[..., None]
    a = a * (1 - grey) + lum * grey
    mean = lum.mean(); a = np.clip(1 + (a / mean - 1) * contrast, 0.02, 2.5)
    a /= (a @ np.array((.2126, .7152, .0722), np.float32)).mean()
    strip[i * S:(i + 1) * S] = np.clip(a * 0.4, 0, 1) ** (1 / 2.2)
out = os.path.join(here, 'public', 'art', 'materials.webp')
Image.fromarray((strip * 255 + .5).astype(np.uint8)).save(out, quality=74, method=6)
open(os.path.join(here, 'src', 'materials.json'), 'w').write(json.dumps([k[0] for k in LIST]) + '\n')
sky = next((os.path.join(src, f) for f in os.listdir(src) if 'puresky' in f), None)
if sky:
    im = Image.open(sky).convert('L'); w, h = im.size; im = im.crop((int(w * .30), int(h * .20), int(w * .62), int(h * .49))).resize((768, 512), Image.LANCZOS)
    im.save(os.path.join(here, 'public', 'art', 'clouds.webp'), quality=72, method=6)
print(len(LIST), 'materials', os.path.getsize(out) // 1024, 'KB')
