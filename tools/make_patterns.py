"""Erzeugt die Testbilder (1920x1080 PNG) und layout.json fuer die App.
Alle Koordinaten in 'QR-Einheiten': 1 Einheit = Kantenlaenge des QR-Symbols,
Ursprung = QR-Mitte, x nach rechts, y nach unten."""
import json, os, sys
import qrcode
from PIL import Image, ImageDraw, ImageFont

W, H = 1920, 1080
BOX = 13            # px pro QR-Modul
QUIET = 4           # Ruhezone in Modulen
OUT = sys.argv[1]        # PNGs (Assets der Beamer-App)
DOCS = sys.argv[2]       # layout.json fuer die Handy-Webseite
URL = "https://postmen1971.github.io/RGB-Tuning/"

def qr_img(text):
    q = qrcode.QRCode(version=1, error_correction=qrcode.constants.ERROR_CORRECT_M, box_size=BOX, border=QUIET)
    q.add_data(text); q.make(fit=False)
    return q.make_image(fill_color="black", back_color="white").convert("RGB")

UNIT = 21 * BOX   # Version-1-QR = 21 Module

def px(u, v):
    return W / 2 + u * UNIT, H / 2 + v * UNIT

def rect(d, cx, cy, w, h, color):
    x0, y0 = px(cx - w / 2, cy - h / 2); x1, y1 = px(cx + w / 2, cy + h / 2)
    d.rectangle([round(x0), round(y0), round(x1) - 1, round(y1) - 1], fill=tuple(color))

def g(v): return [v, v, v]

ROW = [-2.8, -1.6, 1.6, 2.8]
BG_SAMPLES = [[-2.2, -1.45], [2.2, -1.45], [-2.2, 1.45], [2.2, 1.45]]

patterns = [
  {"id": 0, "key": "pair", "title": "Verbindung", "bg": g(24), "patches": [], "bgSamples": []},
  {"id": 1, "key": "black", "title": "Helligkeit (Schwarzwert)", "bg": g(0), "bgSamples": BG_SAMPLES,
   "patches": [{"name": f"Schwarz {v}", "level": v, "x": x, "y": 0, "w": 0.8, "h": 0.8, "color": g(v)}
               for x, v in zip(ROW, [4, 8, 13, 20])]},
  {"id": 2, "key": "white", "title": "Kontrast (Weißwert)", "bg": g(255), "bgSamples": BG_SAMPLES,
   "patches": [{"name": f"Weiß {v}", "level": v, "x": x, "y": 0, "w": 0.8, "h": 0.8, "color": g(v)}
               for x, v in zip(ROW, [230, 240, 248, 252])]},
  {"id": 3, "key": "grey", "title": "Farbtemperatur (Weißabgleich)", "bg": g(128), "bgSamples": BG_SAMPLES,
   "patches": [{"name": f"Grau {v}", "level": v, "x": x, "y": 0, "w": 0.8, "h": 0.8, "color": g(v)}
               for x, v in zip(ROW, [96, 160, 192, 224])]},
]
bars = [("Weiß", [191,191,191]), ("Gelb", [191,191,0]), ("Cyan", [0,191,191]), ("Grün", [0,191,0]),
        ("Magenta", [191,0,191]), ("Rot", [191,0,0]), ("Blau", [0,0,191]), ("Grau", [96,96,96])]
xs = [-2.7, -0.9, 0.9, 2.7]
cp = []
for i, (n, c) in enumerate(bars):
    cp.append({"name": n, "x": xs[i % 4], "y": -1.35 if i < 4 else 1.35, "w": 1.3, "h": 0.7, "color": c})
patterns.append({"id": 4, "key": "color", "title": "Farbe (Sättigung & Farbton)", "bg": g(0),
                 "bgSamples": [], "patches": cp})

os.makedirs(OUT, exist_ok=True)
font_big = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 64)
font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 36)
for p in patterns:
    im = Image.new("RGB", (W, H), tuple(p["bg"]))
    d = ImageDraw.Draw(im)
    for pa in p["patches"]:
        rect(d, pa["x"], pa["y"], pa["w"], pa["h"], pa["color"])
    if p["key"] == "pair":
        # Startbild: grosser QR-Code mit der Adresse der Handy-Webseite
        uq = qrcode.QRCode(error_correction=qrcode.constants.ERROR_CORRECT_M, box_size=14, border=3)
        uq.add_data(URL); uq.make(fit=True)
        q = uq.make_image(fill_color="black", back_color="white").convert("RGB")
        im.paste(q, (W // 2 - q.width // 2, H // 2 - q.height // 2 + 20))
        d.text((W / 2, 110), "RGB-Tuning", font=font_big, fill=(255, 255, 255), anchor="mm")
        d.text((W / 2, 190), "QR-Code mit der Handykamera scannen (iPhone oder Android)", font=font, fill=(220, 220, 220), anchor="mm")
        d.text((W / 2, 1000), "Danach mit  ▶  auf der Fernbedienung zum ersten Testbild", font=font, fill=(160, 160, 160), anchor="mm")
    else:
        q = qr_img(f"RGBT:{p['id']}")
        im.paste(q, (W // 2 - q.width // 2, H // 2 - q.height // 2))
    im.save(os.path.join(OUT, f"{p['id']}.png"), optimize=True)

layout = {"width": W, "height": H, "unitPx": UNIT, "sampleScale": 0.6, "patterns": patterns}
os.makedirs(DOCS, exist_ok=True)
with open(os.path.join(DOCS, "layout.json"), "w", encoding="utf-8") as f:
    json.dump(layout, f, ensure_ascii=False, indent=1)
print("ok", UNIT)
