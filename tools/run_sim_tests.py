"""Simulationstests fuer die Messlogik: erzeugt Kamerabilder mit bekannten Fehleinstellungen
und prueft, ob die Handy-Seite die richtige Empfehlung gibt.

Aufruf (im Repo-Ordner): python3 tools/run_sim_tests.py [Filter]
"""
import json
import os
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
PAT = os.path.join(ROOT, "app", "src", "main", "assets", "p")
FRAMES = 8

# (Name, Testbild, Parameter, erlaubte Urteile, awb)
S = [
    # Helligkeit: offset = Verschiebung des Schwarzwerts in Codewerten
    ("schwarz richtig", 1, "", {"ok"}, 0),
    ("schwarz richtig, schraeg+klein", 1, "size=760 yaw=0.18 roll=-8", {"ok"}, 0),
    ("schwarz richtig, starker Randabfall", 1, "uni=0.3 grad=0.15", {"ok"}, 0),
    ("schwarz richtig, Kontrast 2000:1", 1, "floor=0.0005", {"ok"}, 0),
    ("schwarz leicht angehoben (+3)", 1, "offset=3", {"ok", "down"}, 0),
    ("schwarz angehoben (+7)", 1, "offset=7", {"down"}, 0),
    ("schwarz stark angehoben (+12)", 1, "offset=12", {"down"}, 0),
    ("schwarz leicht abgesenkt (-4)", 1, "offset=-4", {"up"}, 0),
    ("schwarz abgesenkt (-9)", 1, "offset=-9", {"up"}, 0),
    ("schwarz stark abgesenkt (-16)", 1, "offset=-16", {"up"}, 0),
    ("schwarz richtig, iPhone (AWB)", 1, "awb=1", {"ok"}, 1),
    ("schwarz richtig, Kamera belichtet knapp", 1, "emax=40", {"ok", "up"}, 0),
    ("schwarz richtig, starke DLP-Streifen+Rauschen", 1, "band=0.05 noise=2", {"ok"}, 0),
    ("schwarz richtig, Raumlicht an", 1, "ambient=0.002", {"ok", "up"}, 0),
    ("schwarz +4, Raumlicht an", 1, "ambient=0.002 offset=4", {"ok", "up"}, 0),
    # Kontrast: gain = Verstaerkung, >1 clippt helle Stufen
    ("weiss richtig", 2, "", {"ok"}, 0),
    ("weiss richtig, schraeg", 2, "size=800 yaw=0.2 roll=6 uni=0.25", {"ok"}, 0),
    ("weiss Kontrast 0.95", 2, "gain=0.95", {"ok"}, 0),
    ("weiss richtig, Bild klein", 2, "size=650", {"ok", "info"}, 0),
    ("weiss richtig, Streifen+Rauschen", 2, "band=0.05 noise=2", {"ok"}, 0),
    ("schwarz richtig, Handy hebt Schatten", 1, "curve=0.8", {"ok"}, 0),
    ("schwarz richtig, Handy drueckt Schatten", 1, "curve=1.2", {"ok"}, 0),
    ("schwarz -4, Handy hebt Schatten", 1, "offset=-4 curve=0.8", {"up"}, 0),
    ("schwarz +7, Handy drueckt Schatten", 1, "offset=7 curve=1.2", {"down"}, 0),
    ("grau richtig, Handy-Tonkurve", 3, "curve=0.85 shoulder=4", {"ok"}, 0),
    ("grau zu warm, Handy-Tonkurve", 3, "wb=1,0.97,0.9 curve=0.85 shoulder=4", {"down"}, 0),
    ("farbe richtig, Handy-Tonkurve", 4, "curve=0.85 shoulder=4", {"ok"}, 0),
    ("farbe +10 %, Handy-Tonkurve", 4, "sat=1.1 curve=0.85 shoulder=4", {"down"}, 0),
    ("farbe -10 %, Handy-Tonkurve", 4, "sat=0.9 curve=0.85 shoulder=4", {"up"}, 0),
    ("weiss richtig, Handy staucht Lichter", 2, "shoulder=4", {"ok"}, 0),
    ("weiss Kontrast 0.8, Handy staucht Lichter", 2, "gain=0.8 shoulder=4", {"ok"}, 0),
    ("weiss Kontrast 1.05, Handy staucht Lichter", 2, "gain=1.05 shoulder=4", {"down"}, 0),
    ("weiss Kontrast 1.02", 2, "gain=1.02", {"down"}, 0),
    ("weiss Kontrast 1.05", 2, "gain=1.05", {"down"}, 0),
    ("weiss Kontrast 1.10", 2, "gain=1.10", {"down"}, 0),
    ("weiss Rot-Gain 1.04 (Rot clippt)", 2, "wb=1.04,1,1", {"down"}, 0),
    # Farbtemperatur: wb = Kanal-Gain
    ("grau richtig", 3, "", {"ok"}, 0),
    ("grau richtig, Randabfall", 3, "uni=0.3", {"ok"}, 0),
    ("grau zu warm", 3, "wb=1,0.97,0.9", {"down"}, 0),
    ("grau zu kuehl", 3, "wb=0.92,0.97,1", {"up"}, 0),
    ("grau Gruenstich", 3, "wb=0.95,1,0.95", {"info"}, 0),
    ("grau richtig, iPhone", 3, "awb=1", {"ok"}, 1),
    ("grau zu warm, iPhone (nicht messbar)", 3, "awb=1 wb=1,0.97,0.9", {"ok", "info"}, 1),
    # Farbe: sat = Saettigung, tint = Farbton
    ("farbe richtig", 4, "", {"ok"}, 0),
    ("farbe richtig, ohne Uebersprechen", 4, "xtalk=0", {"ok"}, 0),
    ("farbe richtig, Weissanhebung", 4, "boost=0.15", {"ok"}, 0),
    ("farbe richtig, schraeg+Verlauf", 4, "size=1100 yaw=0.2 roll=-6 grad=0.15 uni=0.25", {"ok"}, 0),
    ("farbe richtig, Bild klein (Kamera uebersteuert)", 4, "size=700", {"ok", "info"}, 0),
    ("farbe richtig, iPhone", 4, "awb=1", {"ok"}, 1),
    ("farbe +6 %", 4, "sat=1.06", {"ok", "down"}, 0),
    ("farbe +10 %", 4, "sat=1.10", {"down"}, 0),
    ("farbe +20 %", 4, "sat=1.20", {"down"}, 0),
    ("farbe -10 %", 4, "sat=0.90", {"up"}, 0),
    ("farbe -20 %", 4, "sat=0.80", {"up"}, 0),
    ("farbe -10 %, iPhone", 4, "sat=0.90 awb=1", {"up"}, 1),
    ("farbe Farbton +6 Grad", 4, "tint=6", {"ok"}, 0),
    ("farbe +10 %, Streifen+Rauschen", 4, "sat=1.1 band=0.05 noise=2", {"down"}, 0),
    ("grau zu warm, Streifen+Rauschen", 3, "wb=1,0.97,0.9 band=0.05 noise=2", {"down"}, 0),
    # Beamer-Menue rechts (rechtes Drittel): die Messfelder liegen links, die Messung laeuft normal weiter
    ("schwarz richtig, Menue rechts offen", 1, "menu=right", {"ok"}, 0),
    ("weiss richtig, Menue rechts offen", 2, "menu=right", {"ok"}, 0),
    ("grau zu warm, Menue rechts offen", 3, "menu=right wb=1,0.97,0.9", {"down"}, 0),
    ("farbe +10 %, Menue rechts offen", 4, "menu=right sat=1.10", {"down"}, 0),
    # Menue unten verdeckt einen Teil: keine Empfehlung, sondern "verdeckt"
    ("schwarz, Menue unten", 1, "menu=bottom", {"covered"}, 0),
    ("weiss, Menue unten", 2, "menu=bottom", {"covered"}, 0),
    ("grau, Menue unten", 3, "menu=bottom", {"covered"}, 0),
    ("farbe, Menue unten", 4, "menu=bottom", {"covered"}, 0),
]


def run(name, pid, prm, allowed, awb, tmp):
    prefix = os.path.join(tmp, "f")
    sim = subprocess.run([sys.executable, "-I", os.path.join(HERE, "sim_camera.py"), os.path.join(PAT, f"{pid}.png"),
                          prefix, str(FRAMES)] + prm.split(), capture_output=True, text=True)
    if sim.returncode:
        return False, "SIM-FEHLER " + sim.stderr[-300:]
    extra = []
    if pid == 4:
        # Wie in der App: vorher Schritt 3 (Graustufen) mit derselben Kamera messen -> Kamerakurve
        cam = [a for a in prm.split() if a.split("=")[0] not in ("sat", "tint", "boost", "menu")]
        gp = os.path.join(tmp, "g")
        subprocess.run([sys.executable, "-I", os.path.join(HERE, "sim_camera.py"), os.path.join(PAT, "3.png"), gp, str(FRAMES)] + cam,
                       capture_output=True, text=True)
        cf = os.path.join(tmp, "curve.json")
        if os.path.exists(cf):
            os.remove(cf)
        subprocess.run(["node", os.path.join(HERE, "test_measure.js"), gp, str(FRAMES), "dumpcurve=" + cf] + (["awb"] if awb else []),
                       capture_output=True, text=True)
        extra = ["curve=" + cf]
    args = ["node", os.path.join(HERE, "test_measure.js"), prefix, str(FRAMES)] + (["awb"] if awb else []) + extra
    out = subprocess.run(args, capture_output=True, text=True)
    try:
        res = json.loads(out.stdout.strip().splitlines()[-1])
    except Exception:
        return False, "NODE-FEHLER " + out.stderr[-300:]
    # Ohne Menue darf kein Bild als verdeckt gelten
    ok = res.get("verdict") in allowed and res.get("id") == pid and ("covered" in allowed or not res.get("occl"))
    m = res.get("metric") or {}
    extra = " ".join(f"{k}={v:.3f}" if isinstance(v, float) else f"{k}={v}" for k, v in m.items())
    todo = ",".join(f"{t['key']}{'+' if t['dir'] > 0 else '-'}{t['clicks']}{'?' if t['optional'] else ''}" for t in res.get("todo") or [])
    room = f" Raum={res['room']}:1" if res.get("room") else ""
    return ok, f"{res.get('verdict')}: {res.get('head')} [{todo}]{room} | {extra} vis={res.get('vis')} miss={res.get('misses')} moved={res.get('moved')} ref={res.get('refined')} occl={res.get('occl')} used={res.get('used')} {sim.stdout.strip()}"


def main():
    flt = sys.argv[1] if len(sys.argv) > 1 else ""
    fails = 0
    with tempfile.TemporaryDirectory() as tmp:
        for name, pid, prm, allowed, awb in S:
            if flt and flt not in name:
                continue
            ok, txt = run(name, pid, prm, allowed, awb, tmp)
            fails += not ok
            print(("OK   " if ok else "FAIL ") + f"{name:42s} {txt}", flush=True)
    print(f"\n{fails} Fehler")
    sys.exit(1 if fails else 0)


if __name__ == "__main__":
    main()
