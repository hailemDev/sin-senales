#!/usr/bin/env python3
"""
SIN SEÑALES — generador de superficies PBR v2.

Salida en assets/surf/:
  <id>.jpg     albedo   (sRGB, res seleccionada)
  <id>_n.jpg   normal   (tangente, relieve real)
  <id>_r.jpg   rugosidad (solo algunas)

Mejoras v2: coordinadas locales de celda (lechada y bisel correctos),
vetas de mármol por crestas, fisuras de hormigón, cáusticas suaves,
normales escaladas a la resolución y ruido de grano fino.
"""
import os
import numpy as np
from PIL import Image, ImageFilter, ImageDraw

OUT = os.path.join(os.path.dirname(__file__), '..', 'assets', 'surf')
os.makedirs(OUT, exist_ok=True)


# ---------------------------------------------------------------------------
#  RUIDO
# ---------------------------------------------------------------------------
def _value_noise(res, fy, fx, seed):
    r = np.random.default_rng(seed)
    g = r.random((fy, fx)).astype(np.float32)
    ys = np.arange(res, dtype=np.float32) * fy / res
    xs = np.arange(res, dtype=np.float32) * fx / res
    y0 = np.floor(ys).astype(int); x0 = np.floor(xs).astype(int)
    y1 = (y0 + 1) % fy; x1 = (x0 + 1) % fx
    sy = ys - y0; sx = xs - x0
    sy = sy * sy * (3 - 2 * sy); sx = sx * sx * (3 - 2 * sx)
    a = g[np.ix_(y0, x0)]; b = g[np.ix_(y0, x1)]
    c = g[np.ix_(y1, x0)]; d = g[np.ix_(y1, x1)]
    top = a + (b - a) * sx[None, :]
    bot = c + (d - c) * sx[None, :]
    return (top + (bot - top) * sy[:, None]).astype(np.float32)


def fbm(res, base=4, octaves=5, gain=0.5, seed=0, aniso=1.0):
    out = np.zeros((res, res), np.float32)
    amp, f = 1.0, base
    for o in range(octaves):
        out += amp * _value_noise(res, max(1, int(f * aniso)), max(1, int(f)), seed + o * 977)
        amp *= gain
        f *= 2
    out -= out.min()
    out /= max(1e-6, out.max())
    return out


def ridged(res, base=3, octaves=5, seed=0, sharp=2.0):
    """Crestas (para vetas y fisuras)."""
    v = fbm(res, base, octaves, 0.5, seed)
    v = 1.0 - np.abs(v * 2.0 - 1.0)
    return np.power(v, sharp).astype(np.float32)


def smoothstep(a, b, x):
    # soporta b < a (rampa descendente) correctamente
    den = (b - a)
    if abs(den) < 1e-9:
        return (x >= a).astype(np.float32)
    t = np.clip((x - a) / den, 0, 1)
    return (t * t * (3 - 2 * t)).astype(np.float32)


# ---------------------------------------------------------------------------
#  SALIDA
# ---------------------------------------------------------------------------
def height_to_normal(h, strength=6.0):
    gx = np.gradient(h, axis=1) * strength
    gy = np.gradient(h, axis=0) * strength
    n = np.dstack([-gx, -gy, np.ones_like(h)])
    n /= np.maximum(np.linalg.norm(n, axis=2, keepdims=True), 1e-6)
    return ((n * 0.5 + 0.5) * 255).astype(np.uint8)


def resize_norm(arr, res):
    if arr.shape[0] == res:
        return arr
    im = Image.fromarray((np.clip(arr, 0, 1) * 255).astype(np.uint8))
    return np.array(im.resize((res, res), Image.LANCZOS)).astype(np.float32) / 255.0


def save(name, alb, normal=None, rough=None, res_n=None):
    a = np.clip(alb, 0, 1)
    rgb = (a * 255).astype(np.uint8)
    if rgb.ndim == 2:
        rgb = np.dstack([rgb] * 3)
    Image.fromarray(rgb).save(os.path.join(OUT, name + '.jpg'), quality=88, optimize=True, progressive=True)
    if normal is not None:
        Image.fromarray(normal).save(os.path.join(OUT, name + '_n.jpg'), quality=90, optimize=True, progressive=True)
    if rough is not None:
        rg = (np.clip(rough, 0, 1) * 255).astype(np.uint8)
        Image.fromarray(np.dstack([rg] * 3)).save(os.path.join(OUT, name + '_r.jpg'), quality=85, optimize=True)
    sz = rgb.shape[1]
    print(f'  {name:16s} {sz:4d}px ' + ('n' if normal is not None else '-') + (' r' if rough is not None else ' -'))


def tint(g, col):
    return np.dstack([g] * 3) * np.asarray(col, np.float32)[None, None, :]


# ---------------------------------------------------------------------------
#  AZULEJO CERÁMICO (túnel cian, piscina)
# ---------------------------------------------------------------------------
def tile(name, res=1024, cols=8, rows=8, grout=0.028, col=(0.62, 0.93, 0.86),
         dirt=0.5, seed=1, band=None, gloss=1.0, cell_var=0.09, bevel_amt=0.16):
    """Azulejo con lechada hundida, bisel, esmalte y desgaste.
    grout y bisel en fracción de celda."""
    r = np.random.default_rng(seed)
    ids = r.random((rows, cols)).astype(np.float32)
    # variación de tono por azulejo (algunos más claros / verdosos)
    hue = r.random((rows, cols)).astype(np.float32)

    v = (np.arange(res) + 0.5) / res * rows
    u = (np.arange(res) + 0.5) / res * cols
    iy = np.floor(v).astype(int); ix = np.floor(u).astype(int)
    fv = (v - iy); fu = (u - ix)
    FV = fv[:, None]; FU = fu[None, :]
    IY = iy[:, None] % rows; IX = ix[None, :] % cols

    # distancia al borde de la celda en unidades de celda
    dv = np.minimum(FV, 1 - FV)
    du = np.minimum(FU, 1 - FU)
    d = np.minimum(dv, du)
    gmask = smoothstep(grout, grout * 0.45, d)      # 1 en lechada
    bevel = smoothstep(grout * 0.9, grout + 0.075, d)  # 0 borde -> 1 centro

    glaze = fbm(res, 3, 4, 0.55, seed + 3)
    streak = fbm(res, 3, 4, 0.55, seed + 5, aniso=9.0)   # escurridos verticales
    speck = (fbm(res, 700, 2, 0.5, seed + 7) > 0.86).astype(np.float32)
    stain = smoothstep(0.55, 0.95, fbm(res, 5, 5, 0.6, seed + 9)) * dirt

    base = tint(0.94 + glaze * 0.12, col)
    # tono por azulejo ±5 %
    tid = ids[IY, IX]
    base *= (1.0 - cell_var * 0.5 + tid[..., None] * cell_var)
    base[..., 1] += (hue[IY, IX] - 0.5) * 0.03 * gloss
    # bisel: borde oscurecido por sombra del esmalte
    base *= (1.0 - bevel_amt + bevel[..., None] * bevel_amt)
    # esmalte: micro-ondulación de luz
    base *= (0.99 + glaze[..., None] * 0.03)
    # escurridos de agua (muy suaves)
    base *= (1 - streak[..., None] * 0.035 * dirt)
    # suciedad acumulada cerca de la lechada + manchas
    base *= (1 - gmask[..., None] * 0.06)
    base *= (1 - stain[..., None] * 0.07)
    base -= speck[..., None] * 0.03
    # franja decorativa
    if band:
        vv = np.arange(res) / res
        bm = ((vv > band[0]) & (vv < band[1])).astype(np.float32)[:, None, None]
        bm = np.repeat(bm, res, axis=1)
        # banda de azulejo oscuro (como en la foto del túnel)
        band_col = np.array([0.09, 0.27, 0.26], np.float32)
        base = base * (1 - bm * 0.92) + band_col * (bm * 0.92)
    # lechada (gris cemento)
    grout_col = np.array([0.47, 0.48, 0.45], np.float32)
    base = base * (1 - gmask[..., None] * 0.95) + grout_col * (gmask[..., None] * 0.95)

    h = bevel * 0.85 + glaze * 0.02 + streak * 0.01 - gmask * 0.85 + speck * 0.02
    normal = height_to_normal(h, 5.0)
    rough = 0.09 + gmask * 0.78 + stain * 0.18 + speck * 1.8 + (1 - bevel) * 0.15
    save(name, base, normal, rough if gloss > 0.5 else None)


# ---------------------------------------------------------------------------
#  TERRAZO DAMERO (restaurante rosa)
# ---------------------------------------------------------------------------
def terrazzo(name, res=1024, cols=2, rows=2, dark=(0.74, 0.55, 0.57),
             light=(0.95, 0.79, 0.80), seed=11):
    r = np.random.default_rng(seed)
    n = res
    ids = r.random((rows, cols))
    v = (np.arange(n) + .5) / n * rows
    u = (np.arange(n) + .5) / n * cols
    IY = np.floor(v).astype(int)[:, None] % rows
    IX = np.floor(u).astype(int)[None, :] % cols
    FM = ((IY + IX) % 2 == 0).astype(np.float32)

    alb = np.where(FM[..., None] > 0.5,
                   np.array(light, np.float32)[None, None, :],
                   np.array(dark, np.float32)[None, None, :]).astype(np.float32)

    # motas: tres escalas, colores variados
    # motas de terrazo dibujadas como piedras irregulares (con envolvente)
    chip_l = Image.new('L', (n, n), 0)
    dr = ImageDraw.Draw(chip_l)
    for fam_id in range(2):
        for _ in range(430 if fam_id == 0 else 120):
            cx = r.uniform(0, n); cy = r.uniform(0, n)
            rr = r.uniform(1.4, 5.2) * (1.0 if fam_id == 0 else 1.5)
            sx = rr * r.uniform(0.55, 1.6); sy = rr * r.uniform(0.55, 1.6)
            for ox in (-n, 0, n):
                for oy in (-n, 0, n):
                    dr.ellipse([cx + ox - sx, cy + oy - sy, cx + ox + sx, cy + oy + sy], fill=255)
    chips = np.array(chip_l).astype(np.float32) / 255.0
    chips = np.array(Image.fromarray((chips * 255).astype(np.uint8)).filter(
        ImageFilter.GaussianBlur(0.7))).astype(np.float32) / 255.0

    cmask = smoothstep(0.20, 0.45, chips)
    # motas del propio material: claras (cuarzo) y oscuras (basalto), nunca azules
    ccol = r.uniform(1.02, 1.16)
    ccol2 = r.uniform(0.62, 0.80)
    # dos familias de motas: claras y oscuras
    fam = (fbm(n, 12, 2, 0.5, seed + 30) > 0.5).astype(np.float32)
    shade = (0.86 + fam * 0.30) if False else (ccol2 + fam * (ccol - ccol2))
    colmap = alb * shade[..., None] * np.array([1.0, 0.97, 0.94], np.float32)
    alb = alb * (1 - cmask[..., None] * 0.5) + colmap * (cmask[..., None] * 0.5)

    # grano de piedra muy fino
    fine = (fbm(n, 900, 2, 0.5, seed + 33) - 0.5) * 0.06
    alb += fine[..., None]
    # juntas entre placas grandes
    dv = np.minimum(v - np.floor(v), 1 - (v - np.floor(v)))[:, None]
    du = np.minimum(u - np.floor(u), 1 - (u - np.floor(u)))[None, :]
    d = np.minimum(dv, du)
    joint = smoothstep(0.004, 0.001, d)
    alb *= (1 - joint[..., None] * 0.45)
    # pulido
    polish = fbm(n, 2, 4, 0.55, seed + 41)
    alb *= (0.94 + polish[..., None] * 0.10)

    h = cmask * 0.012 - joint * 0.5 + fine * 2
    normal = height_to_normal(h, 4.0)
    rough = 0.16 + joint * 0.5 + cmask * 0.10 + (1 - polish) * 0.06
    save(name, alb, normal, rough)


# ---------------------------------------------------------------------------
#  MÁRMOL PULIDO (galería)
# ---------------------------------------------------------------------------
def marble(name, res=1024, base=(0.925, 0.905, 0.875), vein=(0.34, 0.33, 0.34),
           tile=512, seed=5):
    n = res
    # deformación de dominio para vetas orgánicas
    warp = fbm(n, 2, 5, 0.55, seed + 1) * 2.2 + fbm(n, 6, 4, 0.5, seed + 2) * 0.4
    x = np.linspace(0, 1, n)[None, :]
    y = np.linspace(0, 1, n)[:, None]
    # 4 familias de vetas a distintos ángulos y densidades
    veins = np.zeros((n, n), np.float32)
    veins2 = np.zeros((n, n), np.float32)
    fams = [
        (2.3, 1.15, 1.4, 0.55, 1.0),   # principal
        (1.1, 2.6, 1.0, 0.34, 0.8),    # secundaria
        (4.4, 0.6, 0.7, 0.20, 1.2),    # fina
        (0.5, 4.8, 0.5, 0.12, 0.9),    # tracer
    ]
    for fa, fb, dens, amp, wid in fams:
        f = np.sin((x * fa + y * fb + warp * dens) * 6.2831)
        gx = np.gradient(f, axis=1); gy = np.gradient(f, axis=0)
        gmag = np.sqrt(gx * gx + gy * gy) + 1e-4
        dist_px = np.abs(f) / gmag
        veins += np.exp(-(dist_px / (1.3 * wid)) ** 2) * amp
        veins2 += np.exp(-(dist_px / (7.0 * wid)) ** 2) * amp * 0.10
    veins = np.clip(veins, 0, 0.9); veins2 = np.clip(veins2, 0, 0.12)
    cloud = fbm(n, 3, 6, 0.6, seed + 4)
    fine = (fbm(n, 800, 2, 0.5, seed + 6) - 0.5) * 0.03

    alb = np.array(base, np.float32)[None, None, :] * (0.92 + cloud[..., None] * 0.14)
    alb = alb * (1 - veins[..., None] * 0.75) + np.array(vein, np.float32) * (veins[..., None] * 0.75)
    alb = alb * (1 - veins2[..., None] * 0.30) + np.array(vein, np.float32) * (veins2[..., None] * 0.30)
    alb += fine[..., None]

    # juntas de placa 1,2 m (dos placas por textura)
    t = np.arange(n) / n * (n / tile)
    fv = (t % 1.0)[:, None]; fu = (t % 1.0)[None, :]
    d = np.minimum(np.minimum(fv, 1 - fv), np.minimum(fu, 1 - fu))
    joint = smoothstep(0.006, 0.0015, d)
    alb *= (1 - joint[..., None] * 0.55)
    alb = alb * (1 - joint[..., None] * 0.4) + np.array([0.30, 0.30, 0.29], np.float32) * (joint[..., None] * 0.4)

    h = veins * 0.006 + cloud * 0.006 - joint * 0.35
    normal = height_to_normal(h, 3.0)
    rough = 0.045 + cloud * 0.055 + joint * 0.45 + veins2 * 0.04
    save(name, alb, normal, rough)


# ---------------------------------------------------------------------------
#  HORMIGÓN (brutalista, callejón)
# ---------------------------------------------------------------------------
def concrete(name, res=1024, base=(0.62, 0.61, 0.58), seed=7, stains=0.6,
             cracks=True, formwork=False, rough0=0.66, soot=0.0):
    n = res
    big = fbm(n, 3, 6, 0.55, seed)
    mid = fbm(n, 14, 5, 0.5, seed + 3)
    grain = fbm(n, 400, 3, 0.5, seed + 5)
    pore = smoothstep(0.82, 0.97, fbm(n, 600, 2, 0.5, seed + 6))

    alb = np.array(base, np.float32)[None, None, :] * (
        0.88 + big[..., None] * 0.14 + (mid - 0.5)[..., None] * 0.12 + (grain - 0.5)[..., None] * 0.13)
    # humedad
    wet = smoothstep(0.62, 0.92, fbm(n, 2, 5, 0.6, seed + 8))
    alb *= (1 - wet[..., None] * stains * 0.30)
    # eflorescencia
    ef = smoothstep(0.78, 0.96, fbm(n, 4, 5, 0.6, seed + 9))
    alb = alb * (1 - ef[..., None] * 0.18) + 0.24 * ef[..., None]
    alb -= pore[..., None] * 0.10
    agg = (fbm(n, 520, 2, 0.5, seed + 14) > 0.62).astype(np.float32)
    alb += (agg - 0.5)[..., None] * 0.05
    h = big * 0.06 + (mid - .5) * 0.07 - pore * 0.22 + grain * 0.06 + agg * 0.02

    if cracks:
        crf = ridged(n, 7, 6, seed + 12, sharp=1.0)
        cgx = np.gradient(crf, axis=1); cgy = np.gradient(crf, axis=0)
        cgm = np.sqrt(cgx * cgx + cgy * cgy) + 1e-5
        cdist = (1.0 - crf) / cgm
        crack = np.exp(-(cdist / 1.1) ** 2) * smoothstep(0.55, 0.8, fbm(n, 2, 3, 0.5, seed + 15))
        alb *= (1 - crack[..., None] * 0.30)
        h -= crack * 0.35

    if formwork:
        v = np.arange(n)[:, None] / n
        seam = smoothstep(0.006, 0.0, np.abs(((v * 3) % 1.0) - 0.5) - 0.5)
        seam = np.repeat(seam, n, axis=1)[..., None]
        tie = np.zeros((n, n), np.float32)
        for yy in range(1, 6, 2):
            for xx in range(1, 6, 2):
                cy, cx = int(yy * n / 6), int(xx * n / 6)
                tie[cy - 4:cy + 4, cx - 4:cx + 4] = 1
        tie = np.array(Image.fromarray((tie * 255).astype(np.uint8)).filter(
            ImageFilter.GaussianBlur(1.2))).astype(np.float32) / 255.0
        alb *= (1 - seam * 0.22 - tie[..., None] * 0.12)
        h -= seam[..., 0] * 0.3 + tie * 0.25

    if soot > 0:
        s = smoothstep(0.5, 0.95, fbm(n, 2, 4, 0.6, seed + 20))
        alb *= (1 - s[..., None] * soot)

    normal = height_to_normal(h, 4.0)
    rough = rough0 + (mid - .5) * 0.1 + wet * 0.1 + grain * 0.05
    save(name, alb, normal, rough)


# ---------------------------------------------------------------------------
#  YESO / PINTURA
# ---------------------------------------------------------------------------
def painted(name, res=1024, base=(0.88, 0.84, 0.77), seed=31, rough0=0.52,
            seams=0, bumpy=0.0, lower=None, skirt=None):
    n = res
    orange = fbm(n, 120, 3, 0.5, seed)
    big = fbm(n, 4, 5, 0.55, seed + 1)
    fine = (fbm(n, 700, 2, 0.5, seed + 2) - .5) * 0.02
    alb = np.array(base, np.float32)[None, None, :] * (0.95 + (orange - .5)[..., None] * 0.07 +
                                                       (big - .5)[..., None] * 0.09)
    alb += fine[..., None]
    h = (orange - .5) * 0.008 + (big - .5) * 0.012 + fine * 3

    if bumpy > 0:
        b = ridged(n, 90, 3, seed + 5, sharp=2.0)
        alb = alb * (1 - b[..., None] * bumpy * 0.10) + 0.03 * b[..., None] * bumpy
        h += b * bumpy * 0.12

    if seams:
        v = np.arange(n)[:, None] / n
        s = smoothstep(0.004, 0.0, np.abs(((v * seams) % 1.0)) * 1.0)
        s = np.repeat(s, n, axis=1)[..., None]
        alb *= (1 - s * 0.10)
        h -= s[..., 0] * 0.10

    if lower is not None:
        # zócalo / boiserie pintada en la parte baja de la textura
        cutoff, lcol = lower
        v = np.arange(n)[:, None] / n
        m = smoothstep(1.0 - cutoff - 0.003, 1.0 - cutoff + 0.003, v)  # 1 en la parte baja
        m = np.repeat(m, n, axis=1)[..., None]
        alb = alb * (1 - m) + np.array(lcol, np.float32)[None, None, :] * m * (0.96 + big[..., None] * 0.08)
        h -= m[..., 0] * 0.02
        # moldura
        mold = smoothstep(0.0015, 0.010, np.abs(v - (1.0 - cutoff)))
        mold = np.repeat(mold, n, axis=1)[..., None]
        alb = alb * (1 - mold * 0.5) + 0.55 * mold
        h += mold[..., 0] * 0.5

    if skirt is not None:
        cutoff, scol = skirt
        v = np.arange(n)[:, None] / n
        m = smoothstep(1.0 - cutoff - 0.002, 1.0 - cutoff + 0.002, v)
        m = np.repeat(m, n, axis=1)[..., None]
        alb = alb * (1 - m) + np.array(scol, np.float32) * m
        h += m[..., 0] * 0.05

    normal = height_to_normal(h, 3.0)
    rough = rough0 + (orange - .5) * 0.06 + (big - .5) * 0.04
    save(name, alb, normal, rough)


# ---------------------------------------------------------------------------
#  TECHO ACÚSTICO
# ---------------------------------------------------------------------------
def ceiling(name, res=1024, base=(0.84, 0.83, 0.80), seed=61, panels=4):
    n = res
    v = np.arange(n) + .5
    fv = (v / n * panels); fu = (v / n * panels)
    FV = fv[:, None] % 1.0; FU = fu[None, :] % 1.0
    d = np.minimum(np.minimum(FV, 1 - FV), np.minimum(FU, 1 - FU))
    rail = smoothstep(0.020, 0.006, d)          # perfilería T
    plate = 1 - rail

    pores = smoothstep(0.70, 0.92, fbm(n, 260, 2, 0.5, seed + 2))
    fine = fbm(n, 500, 2, 0.5, seed + 3)
    fib = fbm(n, 40, 3, 0.5, seed + 4, aniso=8.0)

    alb = np.array(base, np.float32)[None, None, :] * (0.93 + (fine - .5)[..., None] * 0.08 +
                                                      (fib - .5)[..., None] * 0.05)
    alb -= pores[..., None] * 0.045 * plate[..., None]
    alb = alb * (1 - rail[..., None] * 0.92) + np.array([0.66, 0.66, 0.63], np.float32) * (rail[..., None] * 0.92)
    # sombra de junta
    gap = smoothstep(0.030, 0.016, d)
    alb *= (1 - gap[..., None] * 0.18)

    h = plate * 0.10 - rail * 0.55 + pores * 0.03
    normal = height_to_normal(h, 4.0)
    rough = 0.9 + (fine - .5) * 0.05
    save(name, alb, normal, rough)


# ---------------------------------------------------------------------------
#  AGUA
# ---------------------------------------------------------------------------
def water(name, res=512, deep=(0.06, 0.36, 0.42), seed=71):
    n = res
    w1 = fbm(n, 3, 5, 0.55, seed)
    w2 = fbm(n, 7, 4, 0.55, seed + 2)
    ripple = np.sin(w1 * 5.0 + w2 * 3.2) * 0.5 + 0.5
    ripple = np.array(Image.fromarray((ripple * 255).astype(np.uint8)).filter(
        ImageFilter.GaussianBlur(3.0))).astype(np.float32) / 255.0
    ripple = np.array(Image.fromarray((ripple * 255).astype(np.uint8)).filter(
        ImageFilter.GaussianBlur(1.2))).astype(np.float32) / 255.0
    alb = np.array(deep, np.float32)[None, None, :] * (0.92 + ripple[..., None] * 0.22)
    c = smoothstep(0.80, 0.99, ripple)
    alb += 0.025 * c[..., None]
    h = w1 * 0.7 + ripple * 0.3
    normal = height_to_normal(h, 2.5)
    rough = 0.03 + (1 - ripple) * 0.04
    save(name, alb, normal, rough)


# ---------------------------------------------------------------------------
#  HIERBA
# ---------------------------------------------------------------------------
def grass(name, res=512, seed=79):
    n = res
    blades = fbm(n, 160, 3, 0.5, seed, aniso=2.6)
    blades2 = fbm(n, 380, 2, 0.5, seed + 1, aniso=3.4)
    clump = fbm(n, 6, 4, 0.55, seed + 2)
    g = 0.26 + blades * 0.42 + clump * 0.22
    rb = g * (0.48 + blades2 * 0.22)
    bb = g * (0.30 + clump * 0.1)
    alb = np.dstack([rb, g, bb]).astype(np.float32)
    alb *= (0.85 + clump[..., None] * 0.3)
    h = blades * 0.55 + blades2 * 0.35 + clump * 0.1
    normal = height_to_normal(h, 5.0)
    rough = 0.85 + blades * 0.1
    save(name, alb, normal, rough)


# ---------------------------------------------------------------------------
#  ASFALTO
# ---------------------------------------------------------------------------
def asphalt(name, res=512, seed=83):
    n = res
    agg = fbm(n, 300, 3, 0.5, seed)
    agg2 = fbm(n, 620, 2, 0.5, seed + 1)
    patch = fbm(n, 3, 4, 0.55, seed + 2)
    wet = smoothstep(0.55, 0.9, fbm(n, 2, 4, 0.6, seed + 3))
    alb = np.array([0.115, 0.115, 0.12], np.float32)[None, None, :] * (
        0.65 + agg[..., None] * 0.7 + agg2[..., None] * 0.25 + patch[..., None] * 0.3)
    grain = smoothstep(0.72, 0.95, agg2)
    alb += grain[..., None] * 0.06
    alb *= (1 - wet[..., None] * 0.4)
    h = agg * 0.4 + agg2 * 0.3 - wet * 0.04
    normal = height_to_normal(h, 4.0)
    rough = 0.52 + agg * 0.25 - wet * 0.32
    save(name, alb, normal, rough)


# ---------------------------------------------------------------------------
def main():
    print('superficies PBR ->', os.path.normpath(OUT))
    tile('tile_cyan', 1024, cols=8, rows=8, col=(0.57, 0.92, 0.85), dirt=0.6, seed=101, band=(0.46, 0.52))
    tile('tile_pool', 1024, cols=8, rows=8, col=(0.78, 0.94, 0.90), dirt=0.35, seed=107)
    terrazzo('floor_pink', 1024, seed=109)
    marble('floor_marble', 1024, seed=113)
    concrete('floor_conc', 512, base=(0.52, 0.51, 0.49), seed=127, stains=0.4, cracks=True, rough0=0.38)
    asphalt('floor_asphalt', 512)
    painted('floor_rose', 512, base=(0.86, 0.60, 0.60), seed=131, rough0=0.32)
    painted('floor_beige', 512, base=(0.82, 0.75, 0.60), seed=137, rough0=0.4)
    tile('floor_pavers', 1024, cols=4, rows=6, col=(0.63, 0.61, 0.575), dirt=0.85, seed=139, grout=0.022, cell_var=0.20, bevel_amt=0.26)

    painted('wall_rest', 1024, base=(0.82, 0.79, 0.72), seed=149, rough0=0.5,
            lower=(0.30, (0.52, 0.42, 0.36)))
    painted('wall_mall', 1024, base=(0.80, 0.79, 0.76), seed=151, rough0=0.42, seams=3)
    painted('wall_ribbed', 1024, base=(0.90, 0.67, 0.67), seed=157, rough0=0.4, bumpy=0.7)
    painted('wall_beige', 512, base=(0.85, 0.79, 0.66), seed=163, seams=2)
    painted('wall_win', 1024, base=(0.86, 0.86, 0.84), seed=167, rough0=0.38, seams=2)
    concrete('wall_conc', 1024, base=(0.66, 0.64, 0.60), seed=173, stains=0.4, cracks=True, formwork=True, rough0=0.6)
    concrete('wall_hk', 1024, base=(0.50, 0.48, 0.45), seed=179, stains=0.9, cracks=True, rough0=0.75, soot=0.5)

    ceiling('ceil_panel', 512, seed=181)
    ceiling('ceil_fiber', 512, base=(0.74, 0.73, 0.70), seed=191)
    water('tex_water', 512)
    grass('tex_grass', 512)
    print('ok')


if __name__ == '__main__':
    main()
