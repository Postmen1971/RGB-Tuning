"""Simuliert Handykamera-Bilder eines Beamers, um die Messlogik ohne echte Hardware zu testen.

Aufruf: python3 tools/sim_camera.py MUSTER.png AUSGABE_PREFIX FRAMES [key=value ...]
Schreibt AUSGABE_PREFIX_0.raw ... (RGBA, 1280x720).

Beamer:  offset (Helligkeit in Codewerten), gain (Kontrast), sat (Saettigung, 1=richtig), tint (Grad),
         wb=r,g,b (Kanal-Gain im Signal), gamma, floor (Schwarz relativ zu Weiss), boost (Weissanhebung),
         uni (Randabfall), grad (Helligkeitsverlauf links/rechts), ambient (Raumlicht),
         menu=right|bottom (eingeblendetes Beamer-Menue verdeckt einen Teil des Bilds)
Kamera:  size (Bildbreite im Kamerabild in px), yaw (Perspektive), roll (Drehung in Grad),
         xtalk (Kanal-Uebersprechen 0..1), awb (1 = automatischer Weissabgleich wie Safari),
         noise, band (DLP-Streifen), emax (maximale Belichtung), seed
"""
import sys

import numpy as np
from PIL import Image

CW, CH = 1280, 720


def params(argv):
    p = dict(offset=0.0, gain=1.0, sat=1.0, tint=0.0, wb="1,1,1", gamma=2.4, floor=1 / 1300, boost=0.0,
             uni=0.12, grad=0.06, ambient=0.0, size=1000.0, yaw=0.08, roll=3.0, xtalk=1.0, awb=0,
             noise=0.8, band=0.02, emax=300.0, seed=1, menu="", shoulder=0.0, curve=1.0)
    for a in argv:
        k, v = a.split("=", 1)
        p[k] = v if k in ("wb", "menu") else float(v)
    p["wb"] = [float(x) for x in str(p["wb"]).split(",")]
    return p


def overlay_menu(img, where):
    """Beamer-Menue: dunkles Feld mit hellen Textzeilen, vom Beamer ueber das Testbild gelegt."""
    v = img.astype(np.float64).copy()
    h, w = v.shape[:2]
    if where == "right":
        x0, y0, x1, y1 = int(w * 0.68), 0, w, h
    else:
        x0, y0, x1, y1 = 0, int(h * 0.80), w, h
    v[y0:y1, x0:x1] = 38
    for y in range(y0 + 30, y1 - 20, 54):
        v[y:y + 14, x0 + 40:x0 + 40 + int((x1 - x0) * 0.55)] = 210
    return v


def display(img, p):
    """Signalverarbeitung im Beamer -> lineares Licht (Weiss = 1)."""
    v = overlay_menu(img, p["menu"]) if p["menu"] else img.astype(np.float64)
    R, G, B = v[..., 0], v[..., 1], v[..., 2]
    Yv = 0.2126 * R + 0.7152 * G + 0.0722 * B
    Cb, Cr = (B - Yv) / 1.8556, (R - Yv) / 1.5748
    t = np.radians(p["tint"])
    Cb2 = p["sat"] * (Cb * np.cos(t) - Cr * np.sin(t))
    Cr2 = p["sat"] * (Cr * np.cos(t) + Cb * np.sin(t))
    R = Yv + 1.5748 * Cr2
    B = Yv + 1.8556 * Cb2
    G = (Yv - 0.2126 * R - 0.0722 * B) / 0.7152
    v = np.stack([R, G, B], -1)
    v = v * p["gain"] + p["offset"]
    v = v * np.array(p["wb"])
    v = np.clip(v, 0, 255)
    L = (v / 255.0) ** p["gamma"]
    if p["boost"]:
        L = L + p["boost"] * L.min(axis=-1, keepdims=True)
    L = p["floor"] + (1 - p["floor"]) * L
    h, w = L.shape[:2]
    yn, xn = np.mgrid[-1:1:h * 1j, -1:1:w * 1j]
    U = (1 - p["uni"] * (xn ** 2 + yn ** 2)) * (1 + p["grad"] * xn)
    return L * U[..., None] + p["ambient"]


def homography(src, dst):
    A, bvec = [], []
    for (x, y), (u, v) in zip(src, dst):
        A.append([x, y, 1, 0, 0, 0, -u * x, -u * y]); bvec.append(u)
        A.append([0, 0, 0, x, y, 1, -v * x, -v * y]); bvec.append(v)
    h = np.linalg.solve(np.array(A, float), np.array(bvec, float))
    return np.append(h, 1).reshape(3, 3)


def warp(L, p, jitter):
    h, w = L.shape[:2]
    cx, cy = CW / 2 + jitter[0], CH / 2 + jitter[1]
    sw = p["size"]; sh = sw * h / w; yaw = p["yaw"]
    quad = np.array([[cx - sw / 2, cy - sh / 2 * (1 + yaw)], [cx + sw / 2, cy - sh / 2 * (1 - yaw)],
                     [cx + sw / 2, cy + sh / 2 * (1 - yaw)], [cx - sw / 2, cy + sh / 2 * (1 + yaw)]])
    a = np.radians(p["roll"])
    rot = np.array([[np.cos(a), -np.sin(a)], [np.sin(a), np.cos(a)]])
    quad = (quad - [cx, cy]) @ rot.T + [cx, cy]
    Hm = homography(quad, [(0, 0), (w, 0), (w, h), (0, h)])      # Kamera -> Bild
    ys, xs = np.mgrid[0:CH, 0:CW]
    pts = np.stack([xs.ravel() + 0.5, ys.ravel() + 0.5, np.ones(CW * CH)])
    s = Hm @ pts
    sx, sy = s[0] / s[2] - 0.5, s[1] / s[2] - 0.5
    inside = (sx >= 0) & (sy >= 0) & (sx <= w - 1) & (sy <= h - 1)
    x0 = np.clip(np.floor(sx).astype(int), 0, w - 2); y0 = np.clip(np.floor(sy).astype(int), 0, h - 2)
    fx = np.clip(sx - x0, 0, 1)[:, None]; fy = np.clip(sy - y0, 0, 1)[:, None]
    out = (L[y0, x0] * (1 - fx) * (1 - fy) + L[y0, x0 + 1] * fx * (1 - fy) +
           L[y0 + 1, x0] * (1 - fx) * fy + L[y0 + 1, x0 + 1] * fx * fy)
    wall = p["ambient"] + 0.0005
    out[~inside] = wall
    return out.reshape(CH, CW, 3)


def blur(img):
    k = np.array([0.06, 0.24, 0.40, 0.24, 0.06])
    out = img.copy()
    for axis in (0, 1):
        acc = np.zeros_like(out)
        for i, wgt in enumerate(k):
            acc += wgt * np.roll(out, i - 2, axis=axis)
        out = acc
    return out


def srgb_encode(x):
    x = np.clip(x, 0, 1)
    return np.where(x <= 0.0031308, 12.92 * x, 1.055 * np.power(x, 1 / 2.4) - 0.055)


def camera(L, p, rng):
    # Kanal-Uebersprechen (Zeilen summieren auf 1, D65-Weiss bleibt neutral)
    M = np.array([[0.94, 0.06, 0.00], [0.03, 0.92, 0.05], [0.00, 0.07, 0.93]])
    M = np.eye(3) * (1 - p["xtalk"]) + M * p["xtalk"]
    C = L @ M.T
    if p["awb"]:
        C = C * (C[..., 1].mean() / C.reshape(-1, 3).mean(axis=0))
    Yl = (C @ np.array([0.2126, 0.7152, 0.0722])).mean()
    E = min(p["emax"], 0.18 / max(Yl, 1e-6))
    C = C * E
    if p["band"]:
        rows = np.arange(CH)[:, None, None]
        ph = rng.uniform(0, 2 * np.pi, 3)
        C = C * (1 + p["band"] * np.sin(2 * np.pi * rows / 37.0 + ph))
    if p.get("curve", 1.0) != 1.0:  # Handy-Tonkurve: Schatten angehoben / abgesenkt
        C = np.clip(C, 0, None) ** p["curve"]
    if p.get("shoulder"):          # Handy-Tonkurve: Lichter gestaucht (wie Smart HDR)
        sh = p["shoulder"]
        C = (1 + sh) * C / (1 + sh * C)
    enc = srgb_encode(C) * 255
    sigma = p["noise"] * (1 + 1.2 * np.log2(max(1.0, E / 8)))
    enc = enc + rng.normal(0, sigma, enc.shape)
    return np.clip(np.round(enc), 0, 255).astype(np.uint8), E


def main():
    src, prefix, frames = sys.argv[1], sys.argv[2], int(sys.argv[3])
    p = params(sys.argv[4:])
    rng = np.random.default_rng(int(p["seed"]))
    img = np.asarray(Image.open(src).convert("RGB"))
    L = display(img, p)
    for f in range(frames):
        jit = rng.uniform(-0.4, 0.4, 2)
        frame = blur(warp(L, p, jit))
        enc, E = camera(frame, p, rng)
        rgba = np.dstack([enc, np.full((CH, CW), 255, np.uint8)])
        with open(f"{prefix}_{f}.raw", "wb") as fh:
            fh.write(rgba.tobytes())
    print(f"E={E:.2f}")


if __name__ == "__main__":
    main()
