"""Bilgi Yarışı görselleri: simge (512x512), kapak (1200x630) ve varsayılan profil resmi (256x256).
Çalıştırma: python tools/make-art.py   (Pillow gerekir; yazı tipi olarak Inter Display ya da DejaVu Sans aranır)
Görseller tamamen kodla çizilir; dışarıdan resim kullanılmaz."""
import math, os, random
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'assets')
BG, NAVY, NAVY2 = (10, 13, 20), (17, 24, 39), (31, 42, 64)
ORANGE, ORANGE2, RED, GOLD = (234, 88, 12), (251, 146, 60), (220, 38, 38), (250, 204, 21)
CATS = [(56, 189, 248), (245, 158, 11), (59, 130, 246), (16, 185, 129), (232, 121, 249), (167, 139, 250), (239, 68, 68), (250, 204, 21)]


def font(size, weight='ExtraBold'):
    for p in ['/usr/share/fonts/opentype/inter/InterDisplay-%s.otf' % weight, '/usr/share/fonts/opentype/inter/Inter-%s.otf' % weight,
              '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 'C:/Windows/Fonts/segoeuib.ttf', 'C:/Windows/Fonts/arialbd.ttf']:
        if os.path.exists(p):
            return ImageFont.truetype(p, size)
    return ImageFont.load_default()


def lerp(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(len(a)))


def vgradient(w, h, top, bottom):
    g = Image.new('RGB', (1, 256))
    for y in range(256):
        g.putpixel((0, y), lerp(top, bottom, y / 255))
    return g.resize((w, h), Image.BICUBIC)


def glow(img, xy, radius, color, alpha):
    """Yumuşak ışık kümesi. img RGB; yerinde değişir."""
    layer = Image.new('RGBA', img.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    x, y = xy
    d.ellipse([x - radius, y - radius, x + radius, y + radius], fill=color + (alpha,))
    layer = layer.filter(ImageFilter.GaussianBlur(radius * 0.45))
    base = img.convert('RGBA'); base.alpha_composite(layer); img.paste(base.convert('RGB'))


def stroke(d, pts, width, fill):
    """Yuvarlak uçlu, pürüzsüz kalın çizgi: noktalar boyunca daire basar."""
    r = width / 2
    for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
        n = max(1, int(math.hypot(x1 - x0, y1 - y0)))
        for i in range(n + 1):
            x, y = x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n
            d.ellipse([x - r, y - r, x + r, y + r], fill=fill)


def question_mark(d, cx, cy, s, width, fill):
    """Logo: kalın, yuvarlak uçlu bir soru işareti (index.html'deki SVG ile aynı biçim)."""
    k = s / 48.0
    pts = []
    # yay: merkez (24.2, 18.5) civarında, üstten sağa ve aşağıya
    for i in range(0, 61):
        a = math.radians(200 + i * (215 / 60))
        pts.append((cx + (24.3 - 24 + 6.7 * math.cos(a)) * k, cy + (18.3 - 24 + 6.3 * math.sin(a)) * k))
    pts += [(cx + (27.5 - 24) * k, cy + (23.6 - 24) * k), (cx + (25.2 - 24) * k, cy + (26.2 - 24) * k), (cx + (25.0 - 24) * k, cy + (28.3 - 24) * k)]
    stroke(d, pts, width * k, fill)
    dot = (cx + (25 - 24) * k, cy + (35 - 24) * k)
    R = 2.9 * k
    d.ellipse([dot[0] - R, dot[1] - R, dot[0] + R, dot[1] + R], fill=fill)


def rounded(d, box, r, **kw):
    d.rounded_rectangle(box, radius=r, **kw)


def icon(size=512):
    S = size * 2
    img = vgradient(S, S, (28, 37, 58), (11, 15, 25))
    mask = Image.new('L', (S, S), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, S - 1, S - 1], radius=int(S * 0.23), fill=255)
    glow(img, (int(S * 0.5), int(S * 0.55)), int(S * 0.34), ORANGE, 120)
    d = ImageDraw.Draw(img, 'RGBA')
    # zamanlayıcı halkası
    m = int(S * 0.14)
    d.arc([m, m, S - m, S - m], 0, 360, fill=(255, 255, 255, 28), width=int(S * 0.035))
    d.arc([m, m, S - m, S - m], -90, 200, fill=ORANGE2 + (255,), width=int(S * 0.035))
    question_mark(d, S * 0.5, S * 0.5, S * 0.86, 4.4, (255, 255, 255, 255))
    # küçük kıvılcımlar
    for ang, col in [(-30, GOLD), (25, ORANGE2), (205, (56, 189, 248))]:
        a = math.radians(ang)
        x, y = S / 2 + math.cos(a) * S * 0.39, S / 2 + math.sin(a) * S * 0.39
        r = S * 0.03
        d.ellipse([x - r, y - r, x + r, y + r], fill=col + (255,))
    d.rounded_rectangle([1, 1, S - 2, S - 2], radius=int(S * 0.23), outline=(255, 255, 255, 30), width=3)
    out = img.convert('RGBA'); out.putalpha(mask)
    return out.resize((size, size), Image.LANCZOS)


def avatar(size=256):
    S = size * 2
    mask = Image.new('L', (S, S), 0)
    ImageDraw.Draw(mask).ellipse([0, 0, S - 1, S - 1], fill=255)
    img = vgradient(S, S, (51, 65, 92), (23, 32, 51))
    d = ImageDraw.Draw(img, 'RGBA')
    # baş ve omuzlar
    d.ellipse([S * .34, S * .2, S * .66, S * .52], fill=(148, 163, 184, 255))
    body = Image.new('L', (S, S), 0)
    ImageDraw.Draw(body).ellipse([S * .16, S * .58, S * .84, S * 1.2], fill=255)
    img.paste((148, 163, 184), (0, 0), body)
    # turuncu soru rozeti
    r = S * .14
    cx, cy = S * .74, S * .26
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=ORANGE + (255,), outline=(17, 24, 39, 255), width=int(S * .025))
    question_mark(d, cx, cy + S * .005, r * 1.9, 5.5, (255, 255, 255, 255))
    out = img.convert('RGBA'); out.putalpha(mask)
    return out.resize((size, size), Image.LANCZOS)


def cover(w=1200, h=630):
    W, H = w * 2, h * 2
    img = vgradient(W, H, (16, 22, 36), BG)
    glow(img, (int(W * .12), int(H * .05)), int(H * .7), ORANGE, 90)
    glow(img, (int(W * .95), int(H * .9)), int(H * .6), (59, 130, 246), 55)
    glow(img, (int(W * .78), int(H * .45)), int(H * .42), RED, 60)
    # arka plandaki silik soru işaretleri
    rnd = random.Random(7)
    f_bg = font(int(H * .16), 'Black')
    for i in range(26):
        x, y = rnd.random() * W, rnd.random() * H
        layer = Image.new('RGBA', (W, H), (0, 0, 0, 0))
        ImageDraw.Draw(layer).text((x, y), rnd.choice('??!?ABCD'), font=f_bg, fill=(255, 255, 255, rnd.randint(8, 18)), anchor='mm')
        base = img.convert('RGBA'); base.alpha_composite(layer.rotate(rnd.uniform(-25, 25), center=(x, y))); img = base.convert('RGB')
    d = ImageDraw.Draw(img, 'RGBA')

    # sol: başlık
    px = int(W * .07)
    f_title = font(int(H * .145), 'Black')
    f_sub = font(int(H * .056), 'Bold')
    f_small = font(int(H * .04), 'SemiBold')
    # logo kutusu
    box = int(H * .19)
    lx, ly = px, int(H * .14)
    rounded(d, [lx, ly, lx + box, ly + box], int(box * .28), fill=NAVY + (255,), outline=(255, 255, 255, 40), width=3)
    question_mark(d, lx + box / 2, ly + box / 2, box, 4.6, ORANGE2 + (255,))
    d.text((px, int(H * .38)), 'Bilgi Yarışı', font=f_title, fill=(255, 255, 255, 255))
    d.text((px + 4, int(H * .56)), 'Quiz Race', font=f_sub, fill=ORANGE2 + (255,))
    d.text((px + 4, int(H * .655)), '8 kategori · 200+ soru · çok oyunculu', font=f_small, fill=(154, 166, 184, 255))
    # kategori rozetleri
    cy = int(H * .8)
    for i, col in enumerate(CATS):
        x = px + i * int(H * .1) + int(H * .035)
        r = int(H * .034)
        d.ellipse([x - r, cy - r, x + r, cy + r], fill=col + (60,), outline=col + (255,), width=4)
        d.ellipse([x - r * .35, cy - r * .35, x + r * .35, cy + r * .35], fill=col + (255,))

    # sağ: soru kartı ve cevaplar
    cx0, cy0 = int(W * .56), int(H * .12)
    cw, ch = int(W * .38), int(H * .76)
    shadow = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(shadow).rounded_rectangle([cx0 + 20, cy0 + 40, cx0 + cw + 20, cy0 + ch + 40], radius=60, fill=(0, 0, 0, 150))
    base = img.convert('RGBA'); base.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(40))); img = base.convert('RGB')
    d = ImageDraw.Draw(img, 'RGBA')
    rounded(d, [cx0, cy0, cx0 + cw, cy0 + ch], 56, fill=(17, 24, 39, 235), outline=(255, 255, 255, 36), width=3)
    # üst: kategori hapı + zamanlayıcı
    rounded(d, [cx0 + 44, cy0 + 44, cx0 + 300, cy0 + 104], 30, fill=(56, 189, 248, 40))
    d.text((cx0 + 172, cy0 + 75), 'Bilim · Science', font=font(30, 'Bold'), fill=(125, 211, 252, 255), anchor='mm')
    tr = 46
    tx, ty = cx0 + cw - 90, cy0 + 74
    d.arc([tx - tr, ty - tr, tx + tr, ty + tr], 0, 360, fill=(255, 255, 255, 30), width=9)
    d.arc([tx - tr, ty - tr, tx + tr, ty + tr], -90, 160, fill=ORANGE2 + (255,), width=9)
    d.text((tx, ty), '12', font=font(36, 'ExtraBold'), fill=(255, 255, 255, 255), anchor='mm')
    # soru metni (yer tutucu çizgiler)
    for i, wd in enumerate([.82, .6]):
        rounded(d, [cx0 + 46, cy0 + 150 + i * 56, cx0 + 46 + int((cw - 92) * wd), cy0 + 182 + i * 56], 16, fill=(255, 255, 255, 220 - i * 40))
    # cevaplar
    letters = 'ABCD'
    ay = cy0 + 300
    ah = int((ch - 340) / 4) - 14
    for i in range(4):
        y = ay + i * (ah + 14)
        right = i == 2
        fill = (6, 95, 70, 255) if right else (27, 37, 57, 255)
        outline = (52, 211, 153, 255) if right else (255, 255, 255, 40)
        rounded(d, [cx0 + 40, y, cx0 + cw - 40, y + ah], 28, fill=fill, outline=outline, width=4 if right else 2)
        k = ah - 28
        kx, ky = cx0 + 58, y + 14
        rounded(d, [kx, ky, kx + k, ky + k], 16, fill=(52, 211, 153, 255) if right else ORANGE + (45,))
        d.text((kx + k / 2, ky + k / 2), letters[i], font=font(int(k * .55), 'ExtraBold'), fill=(255, 255, 255, 255) if right else ORANGE2 + (255,), anchor='mm')
        rounded(d, [kx + k + 26, y + ah / 2 - 12, kx + k + 26 + int((cw - 260) * [.7, .55, .62, .45][i]), y + ah / 2 + 12], 12, fill=(255, 255, 255, 200 if right else 90))
        if right:
            mx, my = cx0 + cw - 92, y + ah / 2
            d.line([(mx - 18, my), (mx - 4, my + 14), (mx + 20, my - 14)], fill=(52, 211, 153, 255), width=9, joint='curve')
    # rozet: seri
    bx, by = cx0 - 70, cy0 + ch - 150
    rounded(d, [bx, by, bx + 250, by + 76], 38, fill=(239, 68, 68, 255))
    d.text((bx + 125, by + 38), 'Seri ×2', font=font(34, 'ExtraBold'), fill=(255, 255, 255, 255), anchor='mm')
    return img.resize((w, h), Image.LANCZOS)


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    icon(512).save(os.path.join(OUT, 'icon.png'), optimize=True)
    cover().save(os.path.join(OUT, 'cover.png'), optimize=True)
    avatar(256).save(os.path.join(OUT, 'avatar.png'), optimize=True)
    print('assets/icon.png, assets/cover.png, assets/avatar.png yazıldı')
