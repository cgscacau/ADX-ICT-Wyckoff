#!/usr/bin/env python3
"""Pinta (por programa) os mapas de cima das fases: relevo com luz, vegetação, estrada de pedra, musgo, névoa.
Uso: npx tsx scripts/dump-levels.ts > levels.json && python3 scripts/gen_maps.py levels.json public/models
Requer numpy e Pillow. Saída: map1.jpg.. + manifest.json (hidePath: true — a estrada já está pintada)."""
import json, sys, math, os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

COLS, ROWS, PX = 18, 9, 160
W, H = COLS * PX, ROWS * PX

def fbm(seed, base=6, octs=6, gain=0.55):
    r = np.random.default_rng(seed); acc = np.zeros((H, W), np.float32); amp = 1.0; tot = 0
    for o in range(octs):
        gw, gh = base * 2 ** o + 2, int(base * 2 ** o / 2) + 2
        g = r.standard_normal((gh, gw)).astype(np.float32)
        acc += amp * np.asarray(Image.fromarray(g, 'F').resize((W, H), Image.BICUBIC)); tot += amp; amp *= gain
    acc /= tot; return (acc - acc.min()) / (acc.max() - acc.min() + 1e-6)

def blur(a, r): return np.asarray(Image.fromarray((a * 255).clip(0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r)), np.float32) / 255
def lerp(a, b, t): return a + (b - a) * t[..., None]
def col(h): return np.array([(h >> 16) & 255, (h >> 8) & 255, h & 255], np.float32) / 255

STYLE = {
  1: dict(lo=(0.07, 0.20, 0.15), hi=(0.30, 0.52, 0.30), patch=(0.12, 0.30, 0.22), rock=(0.42, 0.48, 0.46), road=(0.66, 0.58, 0.42), flower=[(1, .85, .9), (1, .95, .6)], mist=(0.85, 0.95, 1.0), mistk=0.14, sun=1.0),
  2: dict(lo=(0.08, 0.09, 0.22), hi=(0.30, 0.30, 0.56), patch=(0.16, 0.14, 0.34), rock=(0.40, 0.42, 0.58), road=(0.52, 0.56, 0.70), flower=[(1, .7, .9), (.8, .7, 1)], mist=(0.7, 0.75, 1.0), mistk=0.2, sun=0.85),
  3: dict(lo=(0.16, 0.09, 0.08), hi=(0.46, 0.30, 0.22), patch=(0.24, 0.13, 0.11), rock=(0.50, 0.42, 0.38), road=(0.66, 0.54, 0.40), flower=[(1, .8, .3), (1, .5, .2)], mist=(1.0, 0.75, 0.6), mistk=0.12, sun=1.05),
}

def paint(lv, outdir):
    S = STYLE[lv['id']]; seed = lv['seed'] * 31 + lv['id']; rng = np.random.default_rng(seed)
    # relevo
    rid = 1 - np.abs(fbm(seed + 9, 6, 5) * 2 - 1)
    hgt = fbm(seed, 4, 7) * 0.5 + rid ** 2 * 0.3 + fbm(seed + 1, 24, 4) * 0.2
    pts = [((c + 0.5) * PX, (r + 0.5) * PX) for c, r in lv['waypoints']]
    # extende além da borda
    def ext(p, q): dx, dy = p[0] - q[0], p[1] - q[1]; n = math.hypot(dx, dy) or 1; return (p[0] + dx / n * PX, p[1] + dy / n * PX)
    pts = [ext(pts[0], pts[1])] + pts + [ext(pts[-1], pts[-2])]
    road = Image.new('L', (W, H), 0); d = ImageDraw.Draw(road); wd = int(PX * 0.84)
    d.line(pts, fill=255, width=wd, joint='curve')
    for p in pts: d.ellipse([p[0] - wd / 2, p[1] - wd / 2, p[0] + wd / 2, p[1] + wd / 2], fill=255)
    rm = np.asarray(road, np.float32) / 255; rsoft = blur(rm, 3)
    broad = blur(rm, PX * 0.7)
    hgt = hgt * (1 - broad * 0.85) + broad * 0.35 * 0.85  # terreno achata perto da estrada
    # luz (vem da esquerda/baixo)
    gy, gx = np.gradient(blur(hgt, 2)); sh = 0.62 + 110.0 * (gx * 0.55 - gy * 0.55)
    sh = np.clip(sh, 0.35, 1.55)
    # cor base
    lo, hi = np.array(S['lo'], np.float32), np.array(S['hi'], np.float32)
    base = lerp(lo, hi, np.clip((hgt - 0.2) * 1.6, 0, 1))
    patch = fbm(seed + 2, 9, 5)
    base = lerp(base, np.array(S['patch'], np.float32) * 1.3, np.clip((patch - 0.55) * 3, 0, 1) * 0.7)
    rockm = np.clip((fbm(seed + 3, 7, 5) - 0.66) * 4, 0, 1) * (1 - broad)
    rn = fbm(seed + 4, 60, 3); base = lerp(base, np.array(S['rock'], np.float32) * (0.7 + rn[..., None] * 0.6)[..., 0:1].repeat(3, -1)[..., 0][..., None].repeat(3, -1), rockm * 0.85)
    # textura de grama: traços curtos
    grass = Image.new('L', (W, H), 128); gd = ImageDraw.Draw(grass)
    for _ in range(260000):
        x, y = rng.integers(0, W), rng.integers(0, H); l = rng.integers(5, 16); a = rng.uniform(-2.3, -0.8)
        gd.line([x, y, x + math.cos(a) * l * .5, y + math.sin(a) * l], fill=int(rng.choice([70, 90, 170, 200, 220])), width=1)
    gr = (np.asarray(grass, np.float32) - 128) / 128; base = base * (1 + gr[..., None] * 0.22 * (1 - rockm[..., None]))
    # flores / pétalas
    fl = Image.new('RGBA', (W, H), (0, 0, 0, 0)); fd = ImageDraw.Draw(fl)
    for _ in range(70):
        cx, cy = rng.uniform(0, W), rng.uniform(0, H); c = S['flower'][rng.integers(0, 2)]
        for _ in range(rng.integers(14, 34)):
            x, y = cx + rng.normal(0, 28), cy + rng.normal(0, 22); r = rng.uniform(2, 4)
            fd.ellipse([x - r, y - r, x + r, y + r], fill=(int(c[0] * 255), int(c[1] * 255), int(c[2] * 255), 215))
    fla = np.asarray(fl, np.float32) / 255; base = base * (1 - fla[..., 3:4] * (1 - rm[..., None]) * 0.8) + fla[..., :3] * fla[..., 3:4] * (1 - rm[..., None]) * 0.8
    img = base * sh[..., None] * S['sun']
    bo = Image.new('RGBA', (W, H), (0, 0, 0, 0)); bd = ImageDraw.Draw(bo); sh_l = Image.new('L', (W, H), 0); sld = ImageDraw.Draw(sh_l)
    for _ in range(260):
        x, y = rng.uniform(0, W), rng.uniform(0, H); r = rng.uniform(7, 24)
        if rm[int(y), int(x)] > 0.02 or blur(rm[max(0,int(y)-60):int(y)+60, max(0,int(x)-60):int(x)+60], 1).max() > 0.5: continue
        sld.ellipse([x - r * 0.9 + r * 0.5, y - r * 0.8 - r * 0.45, x + r * 1.2 + r * 0.5, y + r * 0.9 - r * 0.45], fill=200)
        rc0 = np.array(S['rock'], np.float32) * rng.uniform(0.7, 1.1)
        bd.ellipse([x - r, y - r * 0.85, x + r, y + r * 0.85], fill=tuple(int(v * 255) for v in rc0) + (255,))
        bd.ellipse([x - r * 0.85, y - r * 0.8, x + r * 0.3, y], fill=tuple(int(min(1, v * 1.3) * 255) for v in rc0) + (255,))
        bd.arc([x - r, y - r * 0.85, x + r, y + r * 0.85], 20, 200, fill=(20, 20, 24, 255), width=2)
    shd = np.asarray(sh_l.filter(ImageFilter.GaussianBlur(4)), np.float32) / 255; boa = np.asarray(bo, np.float32) / 255
    img = img * (1 - shd[..., None] * 0.5); img = img * (1 - boa[..., 3:4]) + boa[..., :3] * boa[..., 3:4] * sh[..., None].clip(0.7, 1.2)
    # estrada: pedras
    st = Image.new('L', (W, H), 70); sd = ImageDraw.Draw(st)
    for _ in range(2600):
        x, y = rng.integers(0, W), rng.integers(0, H); w, h = rng.uniform(34, 70), rng.uniform(26, 50)
        v = int(rng.integers(120, 225)); sd.rounded_rectangle([x, y, x + w, y + h], radius=9, fill=v, outline=45, width=2)
        sd.line([x + 5, y + 4, x + w - 6, y + 4], fill=min(255, v + 35), width=2); sd.line([x + 4, y + 5, x + 4, y + h - 6], fill=min(255, v + 30), width=2)
    stn = np.asarray(st.filter(ImageFilter.GaussianBlur(0.7)), np.float32) / 255
    rc = np.array(S['road'], np.float32); rimg = rc * (0.5 + stn[..., None] * 0.85) * (0.88 + fbm(seed + 5, 30, 3)[..., None] * 0.3)
    inner = blur(rm, 14); curb = np.clip(rsoft - inner, 0, 1) ** 0.7   # meio-fio nas bordas
    rimg = rimg * (1 - curb[..., None] * 0.5) + rc * 0.45 * curb[..., None] * (0.7 + stn[..., None] * 0.5)
    worn = np.clip(1 - np.abs(blur(rm, PX * 0.3) - 0.9) * 6, 0, 1) * 0.0
    # sombra projetada da estrada (luz de baixo-esquerda -> sombra sobe/direita)
    sh_m = np.roll(np.roll(rm, -7, 0), 7, 1); shadow = blur(sh_m, 5) * (1 - rsoft)
    img = img * (1 - shadow[..., None] * 0.55)
    # musgo/relva invadindo a estrada
    inv = np.clip((fbm(seed + 6, 40, 3) - 0.5) * 3, 0, 1) * (1 - np.clip(blur(rm, 10) * 1.6, 0, 1)) * 0.0 + np.clip((fbm(seed + 6, 40, 3) - 0.55) * 3, 0, 1) * 0.5
    img = img * (1 - rsoft[..., None]) + (rimg * (1 - inv[..., None]) + np.array(S['patch'], np.float32) * 1.2 * inv[..., None]) * rsoft[..., None]
    # fase 3: rachaduras de lava
    if lv['id'] == 3:
        lav = Image.new('L', (W, H), 0); ld = ImageDraw.Draw(lav)
        for _ in range(26):
            x, y = rng.uniform(0, W), rng.uniform(0, H); a = rng.uniform(0, 6.28); seg = []
            for _ in range(rng.integers(12, 30)):
                seg.append((x, y)); a += rng.normal(0, 0.45); x += math.cos(a) * 18; y += math.sin(a) * 18
            ld.line(seg, fill=255, width=int(rng.integers(2, 5)))
        lm = np.asarray(lav, np.float32) / 255 * (1 - np.clip(blur(rm, 12) * 2, 0, 1))
        glow = blur(lm, 10) * 1.2 + lm; img += np.array([1.0, 0.42, 0.1], np.float32) * glow[..., None] * 0.8
    # fase 2: lanternas/orbes de luz suaves
    if lv['id'] == 2:
        gl = np.zeros((H, W), np.float32)
        for _ in range(40):
            x, y = int(rng.integers(0, W)), int(rng.integers(0, H)); gl[max(0, y - 2):y + 3, max(0, x - 2):x + 3] = 1
        img += np.array([0.5, 0.6, 1.0], np.float32) * blur(gl, 22)[..., None] * 3.0 * (1 - rsoft[..., None])
    # névoa nas áreas baixas
    mist = np.clip((fbm(seed + 7, 5, 4) - 0.45) * 2.2, 0, 1) * (1 - hgt * 0.5)
    img = img * (1 - mist[..., None] * S['mistk']) + np.array(S['mist'], np.float32) * mist[..., None] * S['mistk']
    # vinheta leve e grão
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32); v = ((xx / W - .5) ** 2 + (yy / H - .5) ** 2) ** 0.5
    img *= (1.08 - v[..., None] * 0.55); img += rng.normal(0, 0.012, (H, W, 1)).astype(np.float32)
    img = np.clip(img, 0, 1) ** 0.95
    out = os.path.join(outdir, f"map{lv['id']}.jpg"); Image.fromarray((img * 255).astype(np.uint8)).save(out, quality=88, optimize=True); return out

if __name__ == '__main__':
    lv = json.load(open(sys.argv[1])); od = sys.argv[2]; os.makedirs(od, exist_ok=True); man = {}
    for l in lv: print(paint(l, od)); man[str(l['id'])] = {'url': f"map{l['id']}.jpg", 'hidePath': True}
    mp = os.path.join(od, 'manifest.json'); cur = json.load(open(mp)) if os.path.exists(mp) else {}; cur['maps'] = man; json.dump(cur, open(mp, 'w'), indent=1)
