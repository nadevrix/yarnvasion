"""Renders the pieces of the interface as real objects: notebook, plates, sewing buttons, wool, card. All of them lie on a table under the same lamp.
Usage: blender --background --factory-startup --python art/interface.py -- <photos> <output> [piece ...]
"""
import bpy, sys, os, math, random, json
import numpy as np
from mathutils import Vector
args = sys.argv[sys.argv.index('--') + 1:]; SRC, OUT, ONLY = args[0], args[1], args[2:]
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); os.makedirs(OUT, exist_ok=True)
random.seed(7); rnd = np.random.default_rng(7)
D = bpy.data


# ---- Materials
def photo(name, raw=False):
    p = next(os.path.join(SRC, name + e) for e in ('.jpg', '.png') if os.path.exists(os.path.join(SRC, name + e))); im = D.images.load(p, check_existing=True)
    if raw: im.colorspace_settings.name = 'Non-Color'
    return im


def srgb(hexa): c = [int(hexa[i:i + 2], 16) / 255 for i in (1, 3, 5)]; return [((v + 0.055) / 1.055) ** 2.4 if v > 0.04045 else v / 12.92 for v in c] + [1]


class Mat:
    """A principled material with a photo projected from the box around the object."""
    def __init__(self, name, color, rough=0.5, metal=0.0, coat=0.0, sheen=0.0):
        self.m = D.materials.new(name); self.m.use_nodes = True; self.t = self.m.node_tree; self.b = self.t.nodes['Principled BSDF']
        self.set('Base Color', srgb(color)); self.set('Roughness', rough); self.set('Metallic', metal); self.set('Coat Weight', coat); self.set('Coat Roughness', 0.12); self.set('Sheen Weight', sheen); self.color = srgb(color); self.co = None
    def set(self, key, v): self.b.inputs[key].default_value = v
    def new(self, kind, **k):
        n = self.t.nodes.new(kind)
        for a, v in k.items(): setattr(n, a, v)
        return n
    def link(self, a, b): self.t.links.new(a, b)
    def tex(self, image, scale, offset=(0, 0, 0)):
        c = self.new('ShaderNodeTexCoord'); mp = self.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (scale,) * 3; mp.inputs['Location'].default_value = offset
        n = self.new('ShaderNodeTexImage', image=image, projection='BOX', projection_blend=0.2); self.link(c.outputs['Object'], mp.inputs[0]); self.link(mp.outputs[0], n.inputs[0]); return n
    def dyed(self, image, scale, contrast=1.0, offset=(0, 0, 0), bump=0.0, dist=0.02):
        """The photo in grey, levelled, times the colour."""
        n = self.tex(image, scale, offset); g = self.new('ShaderNodeRGBToBW'); self.link(n.outputs[0], g.inputs[0])
        px = np.empty(len(image.pixels), np.float32); image.pixels.foreach_get(px); px = px.reshape(-1, 4)[::97, :3]; px = np.where(px > 0.04045, ((px + 0.055) / 1.055) ** 2.4, px / 12.92); mean = float((px @ (0.2126, 0.7152, 0.0722)).mean())
        r = self.new('ShaderNodeMath', operation='MULTIPLY_ADD'); r.inputs[1].default_value = contrast / mean; r.inputs[2].default_value = 1 - contrast; self.link(g.outputs[0], r.inputs[0])
        x = self.new('ShaderNodeVectorMath', operation='SCALE'); x.inputs[0].default_value = self.color[:3]; self.link(r.outputs[0], x.inputs['Scale']); self.link(x.outputs[0], self.b.inputs['Base Color'])
        if bump: self.relief(g.outputs[0], bump, dist)
        return x
    def relief(self, out, strength, dist=0.02): b = self.new('ShaderNodeBump'); b.inputs['Strength'].default_value = strength; b.inputs['Distance'].default_value = dist; self.link(out, b.inputs['Height']); self.link(b.outputs[0], self.b.inputs['Normal'])


def paint(color, offset=(0.1, 0.2, 0), half=0.8):
    """Enamel on steel, worn down to the metal along the edges and barely scratched in the middle, where the words go."""
    m = Mat('paint', color, 0.34, 0, 0.35); mask = m.tex(photo('PaintedMetal004_1K-JPG_Metalness', True), 0.42, offset); deep = m.tex(photo('PaintedMetal004_1K-JPG_Displacement', True), 0.42, offset)
    noise = m.new('ShaderNodeTexNoise'); noise.inputs['Scale'].default_value = 1.6; noise.inputs['Detail'].default_value = 5; tone = m.new('ShaderNodeMapRange'); tone.inputs[1].default_value = 0.3; tone.inputs[2].default_value = 0.75; tone.inputs[3].default_value = 0.74; tone.inputs[4].default_value = 1.12; m.link(noise.outputs[0], tone.inputs[0])
    dye = m.new('ShaderNodeVectorMath', operation='SCALE'); dye.inputs[0].default_value = m.color[:3]; m.link(tone.outputs[0], dye.inputs['Scale'])
    c = m.new('ShaderNodeTexCoord'); xyz = m.new('ShaderNodeSeparateXYZ'); m.link(c.outputs['Object'], xyz.inputs[0]); up = m.new('ShaderNodeMath', operation='ABSOLUTE'); m.link(xyz.outputs[1], up.inputs[0])
    rim = m.new('ShaderNodeMapRange'); rim.inputs[1].default_value = half * 0.62; rim.inputs[2].default_value = half; rim.inputs[3].default_value = 0.13; rim.inputs[4].default_value = 0.85; m.link(up.outputs[0], rim.inputs[0])
    soft = m.new('ShaderNodeMath', operation='MULTIPLY'); m.link(mask.outputs[0], soft.inputs[0]); m.link(rim.outputs[0], soft.inputs[1])
    mix = m.new('ShaderNodeMix', data_type='RGBA'); m.link(soft.outputs[0], mix.inputs[0]); m.link(dye.outputs[0], mix.inputs[6]); mix.inputs[7].default_value = (0.42, 0.42, 0.42, 1); m.link(mix.outputs[2], m.b.inputs['Base Color']); m.link(soft.outputs[0], m.b.inputs['Metallic'])
    m.relief(deep.outputs[0], 0.35, 0.02); return m.m


def steel(color='#aab2b5', rough=0.28): m = Mat('steel', color, rough, 1.0); n = m.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = 40; m.relief(n.outputs[0], 0.06); return m.m
def horn(color='#2a1f1d'): m = Mat('horn', color, 0.22, 0, 0.8); m.dyed(photo('Onyx001'), 0.55, 1.3); return m.m
def stitches():
    """The very same knit the dolls are made of: its square of the game's own texture."""
    here = os.path.dirname(os.path.abspath(__file__)); names = json.load(open(os.path.join(here, '..', 'src', 'materials.json'))); names = names if isinstance(names, list) else names.get('names', list(names))
    all_ = D.images.load(os.path.join(here, '..', 'public', 'art', 'materials.webp')); w, h = all_.size; px = np.empty(w * h * 4, np.float32); all_.pixels.foreach_get(px); px = px.reshape(h, w, 4)[::-1]
    i = names.index('wool'); one = px[i * w + 4:(i + 1) * w - 4, 4:-4][::-1].copy(); out = D.images.new('stitches', w - 8, w - 8); out.pixels.foreach_set(one.ravel()); out.update(); return out
def wool(color, scale=0.72, fuzz=0.35): m = Mat('wool', color, 0.95, 0, 0, fuzz); m.dyed(stitches(), scale, 1.25, (0.2, 0.1, 0), 1.0, 0.06); return m.m
def yarn(color):
    """Twisted thread: slanted grooves along the strand (the curve gives U along it)."""
    m = Mat('yarn', color, 0.9, 0, 0, 0.7); c = m.new('ShaderNodeTexCoord'); mp = m.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (9, 2, 1); mp.inputs['Rotation'].default_value = (0, 0, 0.6); w = m.new('ShaderNodeTexWave'); w.inputs['Scale'].default_value = 1.1; w.inputs['Distortion'].default_value = 1.2
    m.link(c.outputs['UV'], mp.inputs[0]); m.link(mp.outputs[0], w.inputs[0]); r = m.new('ShaderNodeMapRange'); r.inputs[3].default_value = 0.5; r.inputs[4].default_value = 1.15; m.link(w.outputs[1], r.inputs[0]); x = m.new('ShaderNodeVectorMath', operation='SCALE'); x.inputs[0].default_value = m.color[:3]; m.link(r.outputs[0], x.inputs['Scale']); m.link(x.outputs[0], m.b.inputs['Base Color']); m.relief(w.outputs[1], 0.8, 0.02); return m.m
def weave(m, step):
    """Twill: threads across, stepping sideways one by one, a little uneven."""
    c = m.new('ShaderNodeTexCoord'); out = []
    for angle, size, amount in ((.62, step, .30), (0, step * .5, .16)):
        mp = m.new('ShaderNodeMapping'); mp.inputs['Rotation'].default_value = (0, 0, angle); w = m.new('ShaderNodeTexWave', bands_direction='Y'); w.inputs['Scale'].default_value = .314 / size; w.inputs['Distortion'].default_value = .5; w.inputs['Detail Scale'].default_value = 3
        m.link(c.outputs['Object'], mp.inputs[0]); m.link(mp.outputs[0], w.inputs[0]); k = m.new('ShaderNodeMath', operation='MULTIPLY'); k.inputs[1].default_value = amount * 2; m.link(w.outputs[1], k.inputs[0]); out.append(k)
    add = m.new('ShaderNodeMath', operation='ADD'); m.link(out[0].outputs[0], add.inputs[0]); m.link(out[1].outputs[0], add.inputs[1]); lift = m.new('ShaderNodeMath', operation='ADD'); lift.inputs[1].default_value = .56; m.link(add.outputs[0], lift.inputs[0])
    x = m.new('ShaderNodeVectorMath', operation='SCALE'); x.inputs[0].default_value = m.color[:3]; m.link(lift.outputs[0], x.inputs['Scale']); m.link(x.outputs[0], m.b.inputs['Base Color']); m.relief(add.outputs[0], .7, .02)
def kraft(color='#d3a267', scale=0.32): m = Mat('kraft', color, 0.85); m.dyed(photo('Cardboard004'), scale, 1.0, (0.3, 0.1, 0), 0.5, 0.02); return m.m
def wood(color='#c89358'): m = Mat('wood', color, 0.45, 0, 0.25); m.dyed(photo('wood_floor_deck'), 0.45, 1.0, (0, 0, 0), 0.4); return m.m
def paper(color='#efe5cd'):
    m = Mat('paper', color, 0.9); n = m.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = 0.9; n.inputs['Detail'].default_value = 7; r = m.new('ShaderNodeMapRange'); r.inputs[1].default_value = 0.35; r.inputs[2].default_value = 0.7; r.inputs[3].default_value = 0.93; r.inputs[4].default_value = 1.03; m.link(n.outputs[0], r.inputs[0])
    x = m.new('ShaderNodeVectorMath', operation='SCALE'); x.inputs[0].default_value = m.color[:3]; m.link(r.outputs[0], x.inputs['Scale']); m.link(x.outputs[0], m.b.inputs['Base Color']); m.relief(m.tex(photo('Paper001_1K-JPG_Displacement', True), 0.5).outputs[0], 0.35, 0.02); return m.m


# ---- Shapes
def keep(o, mat, smooth=True):
    o.data.materials.clear(); o.data.materials.append(mat)
    if smooth and o.type == 'MESH':
        for f in o.data.polygons: f.use_smooth = True
    return o


def link(name, data): o = D.objects.new(name, data); bpy.context.collection.objects.link(o); return o


def slab(w, h, z0, thick, radius, mat, holes=(), bevel=0.02, at=(0, 0), rot=0.0):
    """A sheet with round corners (and round holes): a filled curve with some thickness."""
    c = D.curves.new('slab', 'CURVE'); c.dimensions = '2D'; c.fill_mode = 'BOTH'; c.extrude = max(0.001, thick / 2 - bevel); c.bevel_depth = bevel; c.bevel_resolution = 3; c.offset = -bevel
    pts = [(sx * (w / 2 - radius) + radius * math.cos(a), sy * (h / 2 - radius) + radius * math.sin(a)) for sx, sy, a0 in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)) for a in np.radians(np.linspace(a0, a0 + 90, 9))]
    for ring in [pts] + [[(x + r * math.cos(a), y + r * math.sin(a)) for a in np.linspace(0, math.tau, 20, endpoint=False)] for x, y, r in holes]:
        s = c.splines.new('POLY'); s.points.add(len(ring) - 1); s.use_cyclic_u = True
        for p, q in zip(s.points, ring): p.co = (*q, 0, 1)
    o = link('slab', c); o.location = (*at, z0 + thick / 2); o.rotation_euler.z = rot; o.data.materials.append(mat); return o


def lathe(profile, mat, at=(0, 0, 0), n=72, scale=(1, 1, 1)):
    v = [(r * math.cos(a), r * math.sin(a), z) for r, z in profile for a in np.linspace(0, math.tau, n, endpoint=False)]; k = len(profile)
    f = [(i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j) for i in range(k - 1) for j in range(n)] + [tuple(range(n))[::-1], tuple((k - 1) * n + j for j in range(n))]
    m = D.meshes.new('lathe'); m.from_pydata(v, [], f); m.update(); o = link('lathe', m); o.location = at; o.scale = scale; keep(o, mat); e = o.modifiers.new('e', 'EDGE_SPLIT'); e.split_angle = math.radians(50); return o


def strand(points, r, mat, closed=False):
    c = D.curves.new('strand', 'CURVE'); c.dimensions = '3D'; c.bevel_depth = r; c.bevel_resolution = 4; c.resolution_u = 10; c.use_fill_caps = True; s = c.splines.new('NURBS'); s.points.add(len(points) - 1); s.use_cyclic_u = closed; s.order_u = 3; s.use_endpoint_u = not closed
    for p, q in zip(s.points, points): p.co = (*q, 1)
    o = link('strand', c); o.data.materials.append(mat); return o


def stitch(x0, y0, x1, y1, z, r, mat, high=0.05): d = Vector((x1 - x0, y1 - y0, 0)); return strand([(x0, y0, z - r), (x0 + d.x * .15, y0 + d.y * .15, z + high * .8), (x0 + d.x * .5, y0 + d.y * .5, z + high), (x0 + d.x * .85, y0 + d.y * .85, z + high * .8), (x1, y1, z - r)], r, mat)


def drill(o, spots, r):
    for x, y in spots:
        bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=2, location=(x, y, 0.1), vertices=28); c = bpy.context.object; c.hide_render = True; b = o.modifiers.new('b', 'BOOLEAN'); b.object = c; b.operation = 'DIFFERENCE'; b.solver = 'EXACT'


def screw(x, y, z, r=0.105):
    o = lathe([(r, 0), (r, 0.025), (r * 0.82, 0.055), (r * 0.4, 0.066), (0.001, 0.068)], METAL, (x, y, z), 40); a = random.random() * 3
    for k in (0, math.pi / 2): bpy.ops.mesh.primitive_cube_add(size=1, location=(x, y, z + 0.068), rotation=(0, 0, a + k)); c = bpy.context.object; c.scale = (r * 1.25, r * 0.26, 0.05); keep(c, SLOT, False)
    lathe([(r * 1.35, 0), (r * 1.35, 0.008), (r * 1.3, 0.010), (0.001, 0.010)], DIRT, (x, y, z - 0.004), 32)


def plate(w, h, color, radius=0.16, screws=True, thick=0.16, offset=(0.1, 0.2, 0), inset=0.21):
    slab(w, h, 0, thick, radius, paint(color, offset, h / 2), bevel=0.045)
    if screws:
        for sx in (1, -1):
            for sy in (1, -1): screw(sx * (w / 2 - inset), sy * (h / 2 - inset), thick, 0.095)


def sewn_button(r, spots, threads, color='#2a1f1d', thread='#efe4c8', at=(0, 0), z=0.0):
    prof = [(r * .86, 0), (r * .97, r * .06), (r, r * .14), (r * .97, r * .22), (r * .90, r * .255), (r * .82, r * .235), (r * .74, r * .18), (r * .5, r * .155), (0.001, r * .15)]
    o = lathe(prof, horn(color), (*at, z), 96); e = o.modifiers['e']; o.modifiers.remove(e); drill(o, [(at[0] + x * r, at[1] + y * r) for x, y in spots], r * 0.085)
    y = yarn(thread)
    for a, b in threads: stitch(at[0] + a[0] * r, at[1] + a[1] * r, at[0] + b[0] * r, at[1] + b[1] * r, z + r * .17, r * 0.072, y, r * 0.09)


# ---- Table, lamp and camera
def scene(w, h, px, shadow=0.55):
    bpy.ops.wm.read_factory_settings(use_empty=True); s = bpy.context.scene; s.render.engine = 'CYCLES'; s.cycles.device = 'CPU'; s.cycles.samples = int(os.environ.get('SAMPLES', 72)); s.cycles.use_denoising = True; s.cycles.max_bounces = 5
    s.render.film_transparent = True; s.view_settings.view_transform = 'Standard'; s.render.resolution_x = round(w * px); s.render.resolution_y = round(h * px); s.render.image_settings.file_format = 'PNG'; s.render.image_settings.color_mode = 'RGBA'; s.render.threads_mode = 'FIXED'; s.render.threads = 6
    cam = D.cameras.new('c'); cam.type = 'ORTHO'; cam.ortho_scale = max(w, h); o = link('c', cam); o.location = (0, 0, 8); s.camera = o
    W = D.worlds.new('w'); s.world = W; W.use_nodes = True; bg = W.node_tree.nodes['Background']; bg.inputs[0].default_value = (0.80, 0.88, 0.95, 1); bg.inputs[1].default_value = 0.42
    for loc, size, power, color in (((-3.4, 4.2, 5.0), 1.6, 330, (1, 0.95, 0.86)), ((4.5, -2.5, 4.5), 4.0, 55, (0.75, 0.87, 1))):
        l = D.lights.new('l', 'AREA'); l.size = size; l.energy = power; l.color = color; o = link('l', l); o.location = loc; o.rotation_euler = (-Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    if shadow: bpy.ops.mesh.primitive_plane_add(size=30); bpy.context.object.is_shadow_catcher = True
    global METAL, SLOT, DIRT; METAL, SLOT, DIRT = steel(), Mat('slot', '#14181a', 0.8).m, Mat('dirt', '#0c0f10', 0.9).m


def shoot(name): s = bpy.context.scene; s.render.filepath = os.path.join(OUT, name + '.png'); bpy.ops.render.render(write_still=True); print('piece', name, flush=True)


PIECES = {}
def piece(f): PIECES[f.__name__] = f; return f


def button_plate(name, color, w, h, px, offset): scene(w + .3, h + .3, px); plate(w, h, color, offset=offset); shoot(name)
@piece
def red(): button_plate('red', '#c91f29', 4.3, 1.6, 120, (0.1, 0.2, 0))
@piece
def blue(): button_plate('blue', '#1f62bd', 4.3, 1.6, 120, (0.75, 0.55, 0))
@piece
def green(): button_plate('green', '#1f7f58', 8.6, 1.15, 116, (0.4, 0.8, 0))
@piece
def slate(): button_plate('slate', '#36444c', 4.0, 1.1, 120, (0.2, 0.9, 0))
@piece
def key(): scene(1.5, 1.5, 120); plate(1.24, 1.24, '#36444c', 0.22, False, offset=(0.6, 0.1, 0)); shoot('key')


@piece
def swatch():
    """A square of stocking stitch, white: the game dyes it."""
    scene(2.0, 2.0, 88, 0); m = Mat('white', '#ffffff', 0.95, 0, 0, 0.5); n = m.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = 26; m.relief(n.outputs[0], 0.5, 0.03); cols, rows, w, h = 7, 9, 1.86 / 7, 1.80 / 9
    bpy.ops.mesh.primitive_plane_add(size=1, location=(0, 0, -0.02)); b = bpy.context.object; b.scale = (1.80, 1.80, 1); keep(b, Mat('back', '#6a6a6a', 1).m)
    for i in range(cols):
        for j in range(rows):
            x, y = -0.93 + w * (i + .5), -0.90 + h * (j + .5)
            for s in (1, -1): bpy.ops.mesh.primitive_uv_sphere_add(segments=20, ring_count=10, location=(x + s * w * .235, y, 0.02 + 0.012 * random.random()), rotation=(0.10, 0, s * -0.50 + random.uniform(-.05, .05))); o = bpy.context.object; o.scale = (w * .27, h * .86, 0.075); keep(o, m.m)
    shoot('swatch')


@piece
def arrow(): scene(1.24, 1.24, 128); sewn_button(0.55, [(.26, .36), (-.26, 0), (.26, -.36)], [((.26, .36), (-.26, 0)), ((-.26, 0), (.26, -.36))], '#4a3026'); shoot('arrow')
@piece
def knob(): scene(1.24, 1.24, 150); c = .24; sewn_button(0.55, [(c, c), (-c, c), (c, -c), (-c, -c)], [((c, c), (-c, -c)), ((-c, c), (c, -c))], '#e9dcc0', '#c62832'); shoot('knob')


@piece
def hoop():
    """An embroidery hoop: two wooden rings and a brass screw."""
    scene(2.5, 2.5, 120); w = wood(); prof = lambda r: [(r - .065, 0), (r - .07, .12), (r - .055, .15), (r + .055, .15), (r + .07, .12), (r + .065, 0)]
    for r in (1.03, 0.89):
        o = lathe(prof(r), w, (0, 0, 0), 128); me = o.data; bad = [f for f in me.polygons if len(f.vertices) > 4]; import bmesh; b = bmesh.new(); b.from_mesh(me); bmesh.ops.delete(b, geom=[f for f in b.faces if len(f.verts) > 4], context='FACES'); b.to_mesh(me); b.free()
    brass = steel('#c99a3e', 0.3); bpy.ops.mesh.primitive_cylinder_add(radius=.055, depth=.44, location=(0, 1.12, .12), rotation=(0, math.pi / 2, 0)); keep(bpy.context.object, brass)
    for x in (-.10, .10): bpy.ops.mesh.primitive_cube_add(size=1, location=(x, 1.09, .10)); c = bpy.context.object; c.scale = (.05, .20, .20); keep(c, brass, False)
    shoot('hoop')


@piece
def jump():
    """An industrial push button."""
    scene(3.3, 3.3, 128); lathe([(1.50, 0), (1.52, .06), (1.46, .16), (1.30, .20), (1.24, .16), (1.22, .02)], steel('#9aa4a8', 0.32), n=128); lathe([(1.23, 0), (1.23, .05), (.001, .05)], DIRT, n=96)
    m = Mat('plastic', '#c3131f', 0.30, 0, 0.5); n = m.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = 60; m.relief(n.outputs[0], 0.10, 0.01); s = m.tex(photo('PaintedMetal004_1K-JPG_Displacement', True), 0.33); r = m.new('ShaderNodeMapRange'); r.inputs[3].default_value = 0.42; r.inputs[4].default_value = 0.26; m.link(s.outputs[0], r.inputs[0]); m.link(r.outputs[0], m.b.inputs['Roughness'])
    lathe([(1.12, .02), (1.14, .30), (1.11, .40), (1.02, .47), (.80, .53), (.55, .565), (.28, .58), (.001, .585)], m.m, n=128).modifiers.clear(); shoot('jump')


@piece
def page():
    """Their notebook: a cardboard back, a few sheets not quite in line, and a wire through the holes."""
    w, h = 7.2, 7.2; scene(w + .5, h + .9, 96); top = h / 2; n = 21; xs = [(-w / 2 + .36) + i * (w - .72) / (n - 1) for i in range(n)]; holes = [(x, top - .24, .068) for x in xs]
    slab(w + .06, h + .04, 0, .05, .16, kraft('#a9783f'), holes, .012, (0, -.02))
    for i, (dx, dy, a) in enumerate(((.03, -.045, -.003), (-.025, -.03, .0025), (.015, -.015, -.0012), (0, 0, 0))): slab(w, h, .055 + i * .022, .016, .13, paper('#e6dbc0' if i < 3 else '#f1e8d2'), holes, .003, (dx, dy), a)
    wire = steel('#8f999d', 0.22)
    for x in xs:
        for k in (-.035, .035): strand([(x + k + .012 * math.sin(a), top - .02 + .225 * math.cos(a), .10 + .20 * math.sin(a)) for a in np.linspace(-.3, math.tau - .3, 15, endpoint=False)], .024, wire, True)
    shoot('page')


@piece
def card():
    """Sample card for the wardrobe: thick cardboard with a running stitch along the edge."""
    w, h = 7.2, 3.35; scene(w + .4, h + .4, 104); slab(w, h, 0, .10, .16, kraft(), bevel=.02); y = yarn('#b8232d'); m = .15; X, Y = w / 2 - m, h / 2 - m; gap = .30
    for sy in (1, -1):
        k = int(2 * X / gap)
        for i in range(k): x = -X + (i + .5) * 2 * X / k; stitch(x - .095, sy * Y + random.uniform(-.01, .01), x + .095, sy * Y + random.uniform(-.01, .01), .10, .026, y, .035)
    for sx in (1, -1):
        k = int(2 * Y / gap)
        for i in range(1, k - 1): v = -Y + (i + .5) * 2 * Y / k; stitch(sx * X + random.uniform(-.01, .01), v - .095, sx * X + random.uniform(-.01, .01), v + .095, .10, .026, y, .035)
    shoot('card')


@piece
def tag():
    """A paper label held by two stitches."""
    w, h = 6.0, 1.15; scene(w + .3, h + .3, 104); slab(w, h, 0, .035, .10, kraft('#e2b87e', .4), bevel=.008); y = yarn('#b8232d')
    for s in (1, -1):
        for a in (1, -1): stitch(s * (w / 2 - .16) - .075, -a * .085, s * (w / 2 - .16) + .075, a * .085, .035, .026, y, .035)
    shoot('tag')


@piece
def label():
    """The woven label from inside a sweater: twill tape with a selvedge, tucked under at both ends and sewn on."""
    w, h = 6.0, 0.95; scene(w + .3, h + .3, 104); red = Mat('tape', '#cf2431', .8, 0, 0, .35); weave(red, .075)
    slab(w, h, 0, .045, .035, red.m, bevel=.016); edge = yarn('#8f1520'); y = yarn('#f3e6c8')
    for s in (1, -1): stitch(-w / 2 + .03, s * (h / 2 - .035), w / 2 - .03, s * (h / 2 - .035), .045, .020, edge, .004)
    for s in (1, -1):
        slab(.30, h, .045, .035, .03, red.m, bevel=.014, at=(s * (w / 2 - .15), 0))
        for i in range(6): v = -h / 2 + .13 + i * (h - .26) / 5; stitch(s * (w / 2 - .235), v - .045, s * (w / 2 - .235), v + .045, .08, .022, y, .03)
    shoot('label')


@piece
def logo():
    """YARN + VASION in knitted letters on a plate. The O is a button. The strip on top stays free: the page puts the slogan and two small plates there."""
    w, h, tall = 8.8, 2.30, 1.10; scene(w + .3, h + .3, 124); plate(w, h, '#2b373d', .18, offset=(.3, .4, 0), inset=.17); font = D.fonts.load(FONT); x = 0; objs = []
    c = D.curves.new('t', 'FONT'); c.body = 'N'; c.font = font; c.size = 1; o = link('t', c); bpy.context.view_layer.update(); size = tall / (max(v[1] for v in o.bound_box) - min(v[1] for v in o.bound_box)); D.objects.remove(o)   # the size that makes the capitals exactly this tall
    cream, green = wool('#fbeed2'), wool('#6cc02f')
    for i, ch in enumerate('YARNVASION'):
        if ch == 'O': objs.append((None, x, tall * 1.02)); x += tall * 1.02 + .05; continue
        c = D.curves.new('t', 'FONT'); c.body = ch; c.font = font; c.size = size; c.extrude = .035; c.bevel_depth = .055; c.bevel_resolution = 5; c.offset = -.028; o = link('t', c); o.data.materials.append(cream if i < 4 else green); bpy.context.view_layer.update()
        x0, x1 = min(v[0] for v in o.bound_box), max(v[0] for v in o.bound_box); objs.append((o, x - x0, x1 - x0)); x += x1 - x0 + .045
    total = x - .045; k = min(1, (w - .50) / total); tall_k = min(1, k * 1.16); base = -h / 2 + .24; mid = base + tall * tall_k / 2; print('letters', round(total, 2), round(k, 2), flush=True)
    for o, at, wide in objs:
        if o is None: c = .24; sewn_button(tall * .525 * k, [(c, c), (-c, c), (c, -c), (-c, -c)], [((c, c), (-c, -c)), ((-c, c), (c, -c))], '#3a2620', '#b9e88a', ((at + wide / 2 - total / 2) * k, mid), .16); continue
        o.location = ((at - total / 2) * k, base, .16 + .09); o.scale = (k, tall_k, 1); o.rotation_euler.z = random.uniform(-.018, .018)
    # Loose fibres
    bpy.ops.object.select_all(action='DESELECT')
    for o, _, _ in objs:
        if o is None: continue
        o.select_set(True); bpy.context.view_layer.objects.active = o
    bpy.ops.object.convert(target='MESH')
    for o in [q for q in bpy.context.selected_objects]:
        p = o.modifiers.new('fuzz', 'PARTICLE_SYSTEM').particle_system.settings; p.type = 'HAIR'; p.count = 2600; p.hair_length = .022; p.brownian_factor = .02; p.root_radius = .10; p.tip_radius = .02; p.radius_scale = .03
    shoot('logo')


FONT = next((os.path.join(r, f) for r, _, fs in os.walk(os.path.join(SRC, 'fuentes')) for f in fs if f.lower().startswith('bungee')), '')
for name, f in PIECES.items():
    if not ONLY or name in ONLY: f()
