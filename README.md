# RGB-Tuning

Beamer- und TV-Bild mit der Handykamera einstellen: Helligkeit, Kontrast, Farbtemperatur und Farbe.
Abgestimmt auf den **XGIMI Horizon 20 Pro** (RGB-Laser, Google TV), läuft aber auf jedem Android-TV-Gerät (Shield, Fire TV, andere Beamer).

## So funktioniert es

1. **Beamer-App** installieren: [`RGB-Tuning.apk`](https://github.com/Postmen1971/RGB-Tuning/releases/download/latest/RGB-Tuning.apk) (z. B. über die App „Downloader“).
2. App starten. Auf dem Startbild ist ein QR-Code.
3. QR-Code mit der normalen Kamera vom **iPhone oder Android-Handy** scannen. Es öffnet sich die Messseite <https://postmen1971.github.io/RGB-Tuning/> (keine Installation nötig).
4. Profil wählen (Film, TV & Serien, Sport, Gaming), die Vorbereitung im Bildmenü erledigen, „Kamera starten“.
5. Mit **▶** auf der Fernbedienung durch die 6 Testbilder schalten, oder mit **OK** auf dem Startbild den Automatik-Durchlauf starten (je Messbild 12 s, am Ende listet das Handy alle Änderungen auf). Das Handy erkennt jedes Bild am kleinen QR-Code in der Mitte und sagt dir genau, was zu tun ist, zum Beispiel:
   > Zahnrad-Taste › Bildeinstellungen › Erweiterte Einstellungen › Weißabgleich › 2-Punkt › **Rot-Gain** – **◀ 3× drücken**

   Danach misst die Seite neu und sagt die restlichen Klicks an, bis ✓ erscheint.
6. Am Ende „Werte notieren“: Die Seite speichert deine Einstellungen je Profil auf dem Handy, mit **vorher → jetzt** je Schritt. „Alle Profile teilen / sichern“ macht daraus einen Text, zum Sichern (z. B. nach einem Firmware-Update) oder zum Teilen mit anderen.

**Bildmenü offen lassen:** Der Horizon blendet sein Bildmenü rechts ein. Die Mess-Testbilder (1–4) liegen deshalb in den linken zwei Dritteln, die Seite misst weiter, während das Menü offen ist.

**Raumlicht-Check:** Sobald die Helligkeit passt, zeigt Schritt 1, wie viel Kontrast im Raum übrig bleibt (Beamer-Schwarz plus Restlicht), z. B. „dunkel genug · ca. 1.000 : 1“ oder „zu hell“. Richtwert, weil die Tonkurve der Handykamera nicht genau bekannt ist.

| Schritt | Testbild | Einstellung | Messung |
|---|---|---|---|
| 1 | 8 dunkle Stufen (0,8–9 %) auf Schwarz | Helligkeit, Raumlicht-Check | Kamera |
| 2 | 8 helle Stufen (92–99,6 %) auf Weiß | Kontrast | Kamera |
| 3 | Graustufen 10–90 % | Farbtemperatur / Weißabgleich | Kamera (Weißpunkt nur mit Chrome auf Android) |
| 4 | Farbstreifen 75 % auf Grau | Farbsättigung, Farbton | Kamera |
| 5 | Siemenssterne, Linien, Schrift | Fokus, Schärfe, Overscan | Augencheck |
| 6 | Verlauf, Graustufen, Farbfelder | Gesamtbild | Augencheck |

## Profile (Empfehlungen für den Horizon 20 Pro)

| | Film | TV & Serien | Sport | Gaming |
|---|---|---|---|---|
| Bildmodus | Film | Standard | Sport | Spiel |
| Farbtemperatur | D65 | D65 | D65 | D65 |
| Gamma | 2.4 | 2.2 | 2.2 | 2.2 |
| Helligkeitsstufe | 5–7, Boost aus | 8–10 | 10 + Boost | nach Raumlicht |
| MEMC | Aus | Niedrig | Mittel | Aus |
| Rauschunterdrückung | Aus | Niedrig | Niedrig | Aus |

Für alle: Dynamischer Kontrast und KI-Optimierung aus, DBLE beim Messen aus, High-Power-Modus aus, Farbraum Auto, 11-Punkt-Weißabgleich auf 0 (die Seite nutzt nur den 2-Punkt-Weißabgleich), Color Tuner auf Standard, Trapezkorrektur vermeiden (Lens-Shift/Zoom nutzen), 10–15 Minuten warmlaufen lassen. Der Film-Modus mit D65 ist laut Tests ab Werk der genaueste Modus des Geräts. HDR hat eigene Einstellungen, die Testbilder gelten für SDR.

## Anweisungen: Menüpunkt und Klicks

Jedes Messergebnis kommt mit einer festen Anweisung: Menüweg, Richtung (◀ senken, ▶ erhöhen) und Anzahl der Klicks. Mehrere Schritte sind nummeriert, optionale Feinarbeit ist getrennt markiert.

| Testbild | Mögliche Anweisungen |
|---|---|
| Helligkeit | Helligkeit |
| Kontrast | Kontrast, bei einer clippenden Grundfarbe deren Gain |
| Farbtemperatur | 2-Punkt-Weißabgleich: Rot-, Grün-, Blau-Gain (nur absenken), Rot-/Blau-Offset |
| Farbe | Sättigung; optional Color Tuner › Rot/Blau › Sättigung und › Hautton › Farbton |

- Die Klickzahl ist eine Schätzung (Gain ca. 1 % je Klick, Sättigung ca. 2 % je Klick, höchstens 8 Klicks auf einmal). Weil die Seite nach jeder Änderung neu misst, nähert sie sich dem Ziel in ein bis zwei Runden.
- Alle Menünamen stehen an einer Stelle: `MENU` in `docs/profiles.js` (Stand Horizon 20 Pro, Firmware 2026). Heißt ein Punkt auf dem Gerät anders, nur dort ändern.

## Wie gemessen wird

- **Lage:** QR-Code (Version 2) plus vier Passmarken ergeben eine Perspektive. Das Handy darf schräg gehalten werden.
- **Lokale Referenzen:** Jedes Feld wird mit den Lücken links und rechts verglichen. Randabfall, Kamera-Vignette und Streulicht heben sich heraus.
- **Sichtbarkeit wie das Auge:** Eine Stufe gilt nur als sichtbar, wenn sie über dem Kamerarauschen liegt *und* den relativen Kontrast erreicht, den das Auge sieht (4 % im Schwarz, 1,2 % im Weiß).
- **Farbe:** Vergleiche nur innerhalb eines Kamerakanals (z. B. Blau von Blau, Cyan und Magenta). So stören der automatische Weißabgleich und die Kanalverstärkung der Kamera nicht.
- **Robust:** Median über mehrere Bilder, nur ruhige Bilder, Verdeckungserkennung (eingeblendetes Beamer-Menü), automatische Belichtungskorrektur, wo der Browser sie erlaubt.

## Grenzen

- Schritt 1 und 2 arbeiten nach dem PLUGE-Prinzip (gerade noch sichtbare Stufen knapp über Schwarz bzw. unter Weiß). Echtes „Schwärzer als Schwarz“ wie bei Studio-PLUGE-Bildern kann eine Android-App nicht ausgeben, das Bild wird immer im vollen Bereich 0–255 gezeichnet.
- Eine Handykamera ist kein Colorimeter. Helligkeit und Kontrast misst sie sehr zuverlässig, die Sättigung gut (in der Simulation auf etwa ±1 %), den Weißpunkt nur grob.
- RGB-Laser hat sehr schmalbandiges Licht. Kameras sehen es etwas anders als das Auge, deshalb Weißabgleich-Gains nur in kleinen Schritten ändern.
- Weißpunkt: Nur Chrome auf Android kann den Weißabgleich der Kamera auf 6500 K festsetzen. Safari auf dem iPhone kann das nicht; dort prüft die Seite nur, ob alle Grautöne denselben Farbton haben.
- Gamma lässt sich mit einer Handykamera nicht verlässlich messen; es wird je Profil empfohlen.

## Aufbau

- `app/` – Android-TV-App (Kotlin), zeigt nur die Testbilder an. Bedienung: ◀ ▶ wechseln, OK zeigt den Titel, Zurück beendet. Signiert mit dem festen Schlüssel `app/rgbtuning.keystore`, damit neue Versionen sich als Update installieren lassen.
- `docs/` – Messseite fürs Handy (GitHub Pages): `measure.js` (Messlogik), `profiles.js` (Profile und Texte), `app.js` (Ablauf und Anzeige), QR-Erkennung mit [jsQR](https://github.com/cozmo/jsQR) (Apache-2.0).
- `tools/make_patterns.py` – erzeugt die Testbilder und `docs/layout.json`: `python3 tools/make_patterns.py app/src/main/assets/p docs` (braucht nur Pillow; QR-Codes kommen aus dem eigenen `tools/qr_mini.py`). Die Marker tragen die Kennung `RGBT3:`; erkennt die Seite eine ältere Kennung, bittet sie, die TV-App zu aktualisieren.
- `tools/sim_camera.py`, `tools/test_measure.js`, `tools/run_sim_tests.py` – Simulationstests: simulieren Beamer-Fehleinstellungen und Handykamera (Perspektive, Rauschen, DLP-Streifen, Weißabgleich, Menü) und prüfen die Empfehlung. `python3 tools/run_sim_tests.py` (braucht numpy, Pillow, Node.js).

Die APK baut GitHub Actions bei jedem Push auf `main` und hängt sie an das Release „latest“.
