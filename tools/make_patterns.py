"""Erzeugt die Testbilder (1920x1080 PNG) fuer die Beamer-App und layout.json fuer die Handy-Seite.

Koordinaten in QR-Einheiten: 1 Einheit = Kantenlaenge des QR-Symbols (ohne Ruhezone),
Ursprung = QR-Mitte, x nach rechts, y nach unten.

Aufruf:  python3 tools/make_patterns.py app/src/main/assets/p docs
"""
import json
import math
import os
import sys

from PIL import Image, ImageDraw, ImageFont

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from qr_mini import get_matrix   # eigener QR-Erzeuger, keine Fremdpakete noetig

W, H = 1920, 1080
VERSION = 2                    # Version 2 hat ein Ausrichtungsmuster -> echte Perspektive auf dem Handy
MODULES = 17 + 4 * VERSION     # 25 Module
BOX = 10                       # px pro Modul
QUIET = 3                      # Ruhezone in Modulen
UNIT = MODULES * BOX           # 250 px = 1 Einheit
PREFIX = "RGBT3:"              # Marker-Text. Neue Kennung, weil die Lage der Felder sich geaendert hat:
                               # die Handy-Seite erkennt so eine veraltete TV-App
# Mess-Testbilder liegen in den linken zwei Dritteln: rechts blendet der Horizon sein Bildmenue ein
# (ca. das rechte Drittel). So bleibt das Menue offen, waehrend die Seite misst.
OX_MEASURE = 640               # x-Position der QR-Mitte (px) bei den Mess-Testbildern
OX = W / 2                     # aktuelle QR-Mitte, wird je Testbild gesetzt
URL = "https://postmen1971.github.io/RGB-Tuning/"

OUT, DOCS = sys.argv[1], sys.argv[2]
FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
FONT_B = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"


def font(size, bold=False):
    return ImageFont.truetype(FONT_B if bold else FONT, size)


def px(u, v):
    return OX + u * UNIT, H / 2 + v * UNIT


def img_bounds():
    """Bildrand in QR-Einheiten relativ zur QR-Mitte: [links, oben, rechts, unten]."""
    return [r4(-OX / UNIT), r4(-H / 2 / UNIT), r4((W - OX) / UNIT), r4(H / 2 / UNIT)]


def fill_rect(d, cx, cy, w, h, color):
    x0, y0 = px(cx - w / 2, cy - h / 2)
    x1, y1 = px(cx + w / 2, cy + h / 2)
    d.rectangle([round(x0), round(y0), round(x1) - 1, round(y1) - 1], fill=tuple(color))


def marker(text, dark=0, light=255):
    """QR-Marker Version 2 mit frei waehlbaren Hell/Dunkel-Stufen."""
    m = get_matrix(text, VERSION, border=QUIET)
    n = len(m)
    im = Image.new("RGB", (n * BOX, n * BOX), (light,) * 3)
    dr = ImageDraw.Draw(im)
    for r, row in enumerate(m):
        for c, v in enumerate(row):
            if v:
                dr.rectangle([c * BOX, r * BOX, (c + 1) * BOX - 1, (r + 1) * BOX - 1], fill=(dark,) * 3)
    return im


def paste_center(im, q):
    im.paste(q, (round(OX) - q.width // 2, H // 2 - q.height // 2))


# Vier Passmarken links und rechts vom QR-Code: weiter aussen liegende Punkte machen die Perspektive
# auf dem Handy genau (die QR-Ecken allein liegen dafuer zu nah beieinander).
FID_PTS = [[-2.05, -0.62], [2.05, -0.62], [2.05, 0.62], [-2.05, 0.62]]
FID_SIZE = 0.28


def draw_fiducials(d, level):
    for u, v in FID_PTS:
        fill_rect(d, u, v, FID_SIZE, FID_SIZE, g(level))


def fid_layout(dark):
    return {"pts": FID_PTS, "size": FID_SIZE, "dark": dark}


def r4(x):
    return round(x, 4)


def g(v):
    return [v, v, v]


# ---------------------------------------------------------------- Stufen-Bilder
def stair_rows(levels_top, levels_bottom, pw, gw, h, y):
    """Zwei Reihen: Luecke, Feld, Luecke, Feld, ... Luecke.
    Jede Luecke ist Hintergrund und dient als lokale Referenz links und rechts vom Feld."""
    rows = []
    for yy, levels in ((-y, levels_top), (y, levels_bottom)):
        n = len(levels)
        total = n * pw + (n + 1) * gw
        x = -total / 2
        gaps, patches = [], []
        for i in range(n + 1):
            gaps.append({"x": x + gw / 2})
            x += gw
            if i < n:
                patches.append({"x": x + pw / 2, "level": levels[i]})
                x += pw
        rows.append({"y": yy, "h": h, "pw": pw, "gw": gw, "gaps": gaps, "patches": patches})
    return rows


def draw_stairs(d, rows, color_of):
    for row in rows:
        for p in row["patches"]:
            fill_rect(d, p["x"], row["y"], row["pw"], row["h"], color_of(p))


def layout_stairs(rows, ps=(0.6, 0.62), gs=(0.5, 0.62)):
    out = []
    for row in rows:
        out.append({
            "patches": [{"level": p["level"],
                         "rect": [r4(p["x"]), r4(row["y"]), r4(row["pw"] * ps[0]), r4(row["h"] * ps[1])]}
                        for p in row["patches"]],
            "gaps": [{"rect": [r4(q["x"]), r4(row["y"]), r4(row["gw"] * gs[0]), r4(row["h"] * gs[1])]}
                     for q in row["gaps"]],
        })
    return out


# ---------------------------------------------------------------- Bild 0: Start
def centered_frame():
    global OX
    OX = W / 2


def make_start():
    centered_frame()
    im = Image.new("RGB", (W, H), (24, 24, 24))
    d = ImageDraw.Draw(im)
    um = get_matrix(URL, 3, border=3)
    q = Image.new("RGB", (len(um) * 14, len(um) * 14), (255, 255, 255))
    qd = ImageDraw.Draw(q)
    for r, row in enumerate(um):
        for c, on in enumerate(row):
            if on:
                qd.rectangle([c * 14, r * 14, c * 14 + 13, r * 14 + 13], fill=(0, 0, 0))
    im.paste(q, (W // 2 - q.width // 2, H // 2 - q.height // 2 + 10))
    d.text((W / 2, 95), "RGB-Tuning", font=font(64, True), fill=(255, 255, 255), anchor="mm")
    d.text((W / 2, 170), "QR-Code mit der Handykamera scannen (iPhone oder Android)",
           font=font(36), fill=(225, 225, 225), anchor="mm")
    d.text((W / 2, 960), "Auf dem Handy dein Profil wählen (Film, TV, Sport, Gaming)",
           font=font(34), fill=(190, 190, 190), anchor="mm")
    d.text((W / 2, 1015), "▶ = nächstes Testbild   ·   OK = Automatik-Durchlauf",
           font=font(34), fill=(190, 190, 190), anchor="mm")
    for i, c in enumerate([(229, 57, 53), (67, 160, 71), (30, 136, 229)]):
        d.rectangle([W // 2 - 90 + i * 60, 205, W // 2 - 90 + i * 60 + 50, 213], fill=c)
    return im, {"id": 0, "key": "start", "title": "Start"}


# ---------------------------------------------------------------- Bild 1: Helligkeit
BLACK_TOP, BLACK_BOTTOM = [2, 4, 6, 8], [11, 14, 18, 24]


def measure_frame():
    global OX
    OX = OX_MEASURE


def make_black():
    measure_frame()
    rows = stair_rows(BLACK_TOP, BLACK_BOTTOM, pw=0.62, gw=0.42, h=0.9, y=1.5)
    im = Image.new("RGB", (W, H), (0, 0, 0))
    d = ImageDraw.Draw(im)
    draw_stairs(d, rows, lambda p: g(p["level"]))
    draw_fiducials(d, 30)
    # stark gedimmter Marker (so hell wie die hellste Stufe): die Kamera belichtet fuer die dunklen
    # Stufen, ohne dass der Marker ueberstrahlt
    paste_center(im, marker(PREFIX + "1", dark=0, light=30))
    return im, {"id": 1, "key": "black", "title": "Helligkeit", "rows": layout_stairs(rows), "fid": fid_layout(False),
                "img": img_bounds()}


# ---------------------------------------------------------------- Bild 2: Kontrast
WHITE_TOP, WHITE_BOTTOM = [235, 240, 244, 247], [250, 252, 253, 254]


def make_white():
    measure_frame()
    rows = stair_rows(WHITE_TOP, WHITE_BOTTOM, pw=0.62, gw=0.42, h=0.9, y=1.5)
    im = Image.new("RGB", (W, H), (255, 255, 255))
    d = ImageDraw.Draw(im)
    draw_stairs(d, rows, lambda p: g(p["level"]))
    draw_fiducials(d, 0)
    paste_center(im, marker(PREFIX + "2"))
    return im, {"id": 2, "key": "white", "title": "Kontrast", "rows": layout_stairs(rows), "fid": fid_layout(True),
                "img": img_bounds()}


# ---------------------------------------------------------------- Bild 3: Farbtemperatur
GREY_TOP, GREY_BOTTOM = [51, 102, 153, 204], [26, 77, 179, 230]


def make_grey():
    measure_frame()
    rows = stair_rows(GREY_TOP, GREY_BOTTOM, pw=0.7, gw=0.32, h=0.9, y=1.5)
    im = Image.new("RGB", (W, H), (128, 128, 128))
    d = ImageDraw.Draw(im)
    draw_stairs(d, rows, lambda p: g(p["level"]))
    draw_fiducials(d, 0)
    paste_center(im, marker(PREFIX + "3"))
    lay = layout_stairs(rows, ps=(0.6, 0.62), gs=(0.5, 0.62))
    for row in lay:   # Luecken = Grau 128
        for q in row["gaps"]:
            q["level"] = 128
    return im, {"id": 3, "key": "grey", "title": "Farbtemperatur", "rows": lay, "fid": fid_layout(True), "img": img_bounds()}


# ---------------------------------------------------------------- Bild 4: Farbe
C75 = 191
COLORS = {"G": [0, C75, 0], "C": [0, C75, C75], "B": [0, 0, C75], "M": [C75, 0, C75],
          "R": [C75, 0, 0], "Y": [C75, C75, 0]}
# Jede Farbe liegt direkt neben den Farben, mit denen sie verglichen wird.
# Die untere Reihe ist gespiegelt, damit sich ein Helligkeitsverlauf von links nach rechts aufhebt.
COLOR_ROWS = [("G", "C", "B", "M", "R", "Y", "G"), ("G", "Y", "R", "M", "B", "C", "G")]


def make_color():
    measure_frame()
    # mittelgrauer Hintergrund: die Kamera belichtet dann nicht so stark, dass die Farben uebersteuern
    im = Image.new("RGB", (W, H), (128, 128, 128))
    d = ImageDraw.Draw(im)
    sw, sh, y0 = 0.65, 1.05, 1.55
    rows = []
    for ri, names in enumerate(COLOR_ROWS):
        y = -y0 if ri == 0 else y0
        x = -len(names) * sw / 2
        stripes = []
        for n in names:
            cx = x + sw / 2
            fill_rect(d, cx, y, sw, sh, COLORS[n])
            stripes.append({"name": n, "color": COLORS[n], "rect": [r4(cx), r4(y), r4(sw * 0.58), r4(sh * 0.6)]})
            x += sw
        rows.append({"stripes": stripes})
    # Grauer Hintergrund (128) links und rechts vom QR-Code: Bezug fuer Belichtung und Weissabgleich der Kamera
    rows[0]["refs"] = [{"rect": [-1.33, 0.0, 0.4, 0.6], "level": 128}, {"rect": [1.33, 0.0, 0.4, 0.6], "level": 128}]
    draw_fiducials(d, 0)
    paste_center(im, marker(PREFIX + "4"))
    return im, {"id": 4, "key": "color", "title": "Farbe", "rows": rows, "fid": fid_layout(True), "img": img_bounds()}


# ---------------------------------------------------------------- Bild 5: Schaerfe, Fokus, Geometrie
def siemens_star(d, cx, cy, r, spokes=36):
    for i in range(0, spokes, 2):
        a0 = 2 * math.pi * i / spokes
        a1 = 2 * math.pi * (i + 1) / spokes
        d.polygon([(cx, cy), (cx + r * math.cos(a0), cy + r * math.sin(a0)),
                   (cx + r * math.cos(a1), cy + r * math.sin(a1))], fill=(0, 0, 0))
    d.ellipse([cx - r, cy - r, cx + r, cy + r], outline=(0, 0, 0), width=2)


def line_group(d, x, y, w, h, width, color, vertical=True):
    step = width * 2
    if vertical:
        for xx in range(x, x + w, step):
            d.rectangle([xx, y, xx + width - 1, y + h - 1], fill=color)
    else:
        for yy in range(y, y + h, step):
            d.rectangle([x, yy, x + w - 1, yy + width - 1], fill=color)


def make_sharp():
    centered_frame()
    im = Image.new("RGB", (W, H), (128, 128, 128))
    d = ImageDraw.Draw(im)
    # Rahmen ganz am Rand: muss komplett sichtbar sein (kein Zoom/Overscan, Trapez pruefen)
    d.rectangle([0, 0, W - 1, H - 1], outline=(255, 255, 255), width=3)
    d.rectangle([3, 3, W - 4, H - 4], outline=(0, 0, 0), width=3)
    d.rectangle([24, 24, W - 25, H - 25], outline=(255, 255, 255), width=1)
    # Fokus-Sterne in den Ecken
    for cx, cy in ((230, 200), (W - 230, 200), (230, H - 200), (W - 230, H - 200)):
        d.ellipse([cx - 112, cy - 112, cx + 112, cy + 112], fill=(255, 255, 255))
        siemens_star(d, cx, cy, 110)
    # Liniengruppen links (senkrecht) und rechts (waagrecht): 1, 2, 3 px, schwarz und weiss
    for side, x0 in enumerate((420, 1180)):
        y = 380
        for width in (1, 2, 3):
            line_group(d, x0, y, 150, 90, width, (0, 0, 0), vertical=(side == 0))
            line_group(d, x0 + 170, y, 150, 90, width, (255, 255, 255), vertical=(side == 0))
            y += 110
    # einzelne Linien: daran sieht man Saeume durch zu viel Schaerfe am besten
    for i, (c, wdt) in enumerate((((0, 0, 0), 1), ((255, 255, 255), 1), ((0, 0, 0), 2), ((255, 255, 255), 2))):
        for x0 in (760, 1040):
            x = x0 + i * 30
            d.rectangle([x, 760, x + wdt - 1, 900], fill=c)
    for i, s in enumerate((14, 18, 24, 32)):
        d.text((W / 2, 90 + i * 42), "Schärfe 0123456789 ABCDEFG abcdefg", font=font(s), fill=(0, 0, 0), anchor="mm")
    d.text((W / 2, 975), "Schärfe & Fokus: Linien klar, ohne helle Säume  ·  Rahmen rundum sichtbar?",
           font=font(26), fill=(20, 20, 20), anchor="mm")
    paste_center(im, marker(PREFIX + "5"))
    return im, {"id": 5, "key": "sharp", "title": "Schärfe & Fokus"}


# ---------------------------------------------------------------- Bild 6: Kontrolle
# 24 Farbfelder mit Werten aehnlich einer Farbkarte (Hauttoene, Himmel, Laub, Grautoene ...)
CHECKER = [(115, 82, 68), (194, 150, 130), (98, 122, 157), (87, 108, 67), (133, 128, 177), (103, 189, 170),
           (214, 126, 44), (80, 91, 166), (193, 90, 99), (94, 60, 108), (157, 188, 64), (224, 163, 46),
           (56, 61, 150), (70, 148, 73), (175, 54, 60), (231, 199, 31), (187, 86, 149), (8, 133, 161),
           (243, 243, 242), (200, 200, 200), (160, 160, 160), (122, 122, 121), (85, 85, 85), (52, 52, 52)]


def make_check():
    centered_frame()
    im = Image.new("RGB", (W, H), (0, 0, 0))
    d = ImageDraw.Draw(im)
    for x in range(60, W - 60):                       # Grauverlauf 0..255
        v = round((x - 60) / (W - 121) * 255)
        d.line([(x, 30), (x, 150)], fill=(v, v, v))
    n = 21                                            # 21 Graustufen
    bw = (W - 120) / n
    for i in range(n):
        v = round(i * 255 / (n - 1))
        d.rectangle([round(60 + i * bw), 165, round(60 + (i + 1) * bw) - 1, 265], fill=(v, v, v))
    pw, ph, gap = 140, 105, 12                        # Farbfelder links/rechts vom Marker
    for idx, c in enumerate(CHECKER):
        row, col = divmod(idx, 6)
        x = 150 + col * (pw + gap) if col < 3 else W - 150 - (6 - col) * (pw + gap) + gap
        y = 312 + row * (ph + gap)
        d.rectangle([x, y, x + pw - 1, y + ph - 1], fill=c)
    for i, (r, gg, b) in enumerate([(1, 0, 0), (0, 1, 0), (0, 0, 1), (0, 1, 1), (1, 0, 1), (1, 1, 0)]):
        y = 800 + i * 42                              # Farbverlaeufe
        for x in range(60, W - 60):
            v = round((x - 60) / (W - 121) * 255)
            d.line([(x, y), (x, y + 37)], fill=(v * r, v * gg, v * b))
    paste_center(im, marker(PREFIX + "6"))
    return im, {"id": 6, "key": "check", "title": "Kontrolle"}


def main():
    os.makedirs(OUT, exist_ok=True)
    os.makedirs(DOCS, exist_ok=True)
    patterns = []
    for maker in (make_start, make_black, make_white, make_grey, make_color, make_sharp, make_check):
        im, lay = maker()
        im.save(os.path.join(OUT, f"{lay['id']}.png"), optimize=True)
        patterns.append(lay)
    with open(os.path.join(OUT, "titles.json"), "w", encoding="utf-8") as f:
        json.dump([p["title"] for p in patterns], f, ensure_ascii=False)
    layout = {"version": 3, "prefix": PREFIX, "width": W, "height": H, "unitPx": UNIT, "patterns": patterns}
    with open(os.path.join(DOCS, "layout.json"), "w", encoding="utf-8") as f:
        json.dump(layout, f, ensure_ascii=False, separators=(",", ":"))
    print("ok", len(patterns), "Testbilder, Einheit", UNIT, "px")


if __name__ == "__main__":
    main()
