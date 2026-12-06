# RGB-Tuning

Beamer- und TV-Bild mit der Handykamera einstellen: Helligkeit, Kontrast, Farbtemperatur und Farbe.
Abgestimmt auf den **XGIMI Horizon 20 Pro** (RGB-Laser, Google TV), läuft aber auf jedem Android-TV-Gerät (Shield, Fire TV, andere Beamer).

## So funktioniert es

1. **Beamer-App** installieren: [`RGB-Tuning.apk`](https://github.com/Postmen1971/RGB-Tuning/releases/download/latest/RGB-Tuning.apk) (z. B. über die App „Downloader“).
2. App starten. Auf dem Startbild ist ein QR-Code.
3. QR-Code mit der normalen Kamera vom **iPhone oder Android-Handy** scannen. Es öffnet sich die Messseite <https://postmen1971.github.io/RGB-Tuning/> (keine Installation nötig).
4. Profil wählen (Film, TV & Serien, Sport, Gaming), die Vorbereitung im Bildmenü erledigen, „Kamera starten“.
5. Mit **▶** auf der Fernbedienung durch die 6 Testbilder schalten. Das Handy erkennt jedes Bild am kleinen QR-Code in der Mitte und sagt live, ob du den Wert erhöhen oder senken sollst.
6. Am Ende „Werte notieren“: Die Seite speichert deine Einstellungen je Profil auf dem Handy.

| Schritt | Testbild | Einstellung | Messung |
|---|---|---|---|
| 1 | 8 dunkle Stufen (0,8–9 %) auf Schwarz | Helligkeit | Kamera |
| 2 | 8 helle Stufen (92–99,6 %) auf Weiß | Kontrast | Kamera |
| 3 | Graustufen 10–90 % | Farbtemperatur / Weißabgleich | Kamera (Weißpunkt nur mit Chrome auf Android) |
| 4 | Farbstreifen 75 % auf Grau | Farbsättigung, Farbton | Kamera |
| 5 | Siemenssterne, Linien, Schrift | Fokus, Schärfe, Overscan | Augencheck |
| 6 | Verlauf, Graustufen, Farbfelder | Gesamtbild | Augencheck |

## Profile (Empfehlungen für den Horizon 20 Pro)

| | Film | TV & Serien | Sport | Gaming |
|---|---|---|---|---|
| Bildmodus | Film | TV / Benutzer | Sport (sonst TV) | Spiel |
| Farbtemperatur | D65 | D65 | D65 | D65 |
| Gamma | 2.4 | 2.2 | 2.2 | 2.2 |
| Helligkeitsstufe | 5–7, Boost aus | 8–10 | 10 + Boost | nach Raumlicht |
| MEMC | Aus | Niedrig | Mittel | Aus |
| Rauschunterdrückung | Aus | Niedrig | Niedrig | Aus |

Für alle: Dynamischer Kontrast und KI-Optimierung aus, DBLE beim Messen aus, High-Power-Modus aus, Farbraum Auto/Nativ, Trapezkorrektur vermeiden (Lens-Shift/Zoom nutzen), 10–15 Minuten warmlaufen lassen. Der Film-Modus mit D65 ist laut Tests ab Werk der genaueste Modus des Geräts. HDR hat eigene Einstellungen, die Testbilder gelten für SDR.

## Wie gemessen wird

- **Lage:** QR-Code (Version 2) plus vier Passmarken ergeben eine Perspektive. Das Handy darf schräg gehalten werden.
- **Lokale Referenzen:** Jedes Feld wird mit den Lücken links und rechts verglichen. Randabfall, Kamera-Vignette und Streulicht heben sich heraus.
- **Sichtbarkeit wie das Auge:** Eine Stufe gilt nur als sichtbar, wenn sie über dem Kamerarauschen liegt *und* den relativen Kontrast erreicht, den das Auge sieht (4 % im Schwarz, 1,2 % im Weiß).
- **Farbe:** Vergleiche nur innerhalb eines Kamerakanals (z. B. Blau von Blau, Cyan und Magenta). So stören der automatische Weißabgleich und die Kanalverstärkung der Kamera nicht.
- **Robust:** Median über mehrere Bilder, nur ruhige Bilder, Verdeckungserkennung (eingeblendetes Beamer-Menü), automatische Belichtungskorrektur, wo der Browser sie erlaubt.

## Grenzen

- Eine Handykamera ist kein Colorimeter. Helligkeit und Kontrast misst sie sehr zuverlässig, die Sättigung gut (in der Simulation auf etwa ±1 %), den Weißpunkt nur grob.
- RGB-Laser hat sehr schmalbandiges Licht. Kameras sehen es etwas anders als das Auge, deshalb Weißabgleich-Gains nur in kleinen Schritten ändern.
- Weißpunkt: Nur Chrome auf Android kann den Weißabgleich der Kamera auf 6500 K festsetzen. Safari auf dem iPhone kann das nicht; dort prüft die Seite nur, ob alle Grautöne denselben Farbton haben.
- Gamma lässt sich mit einer Handykamera nicht verlässlich messen; es wird je Profil empfohlen.

## Aufbau

- `app/` – Android-TV-App (Kotlin), zeigt nur die Testbilder an. Bedienung: ◀ ▶ wechseln, OK zeigt den Titel, Zurück beendet. Signiert mit dem festen Schlüssel `app/rgbtuning.keystore`, damit neue Versionen sich als Update installieren lassen.
- `docs/` – Messseite fürs Handy (GitHub Pages): `measure.js` (Messlogik), `profiles.js` (Profile und Texte), `app.js` (Ablauf und Anzeige), QR-Erkennung mit [jsQR](https://github.com/cozmo/jsQR) (Apache-2.0).
- `tools/make_patterns.py` – erzeugt die Testbilder und `docs/layout.json`: `python3 tools/make_patterns.py app/src/main/assets/p docs`
- `tools/sim_camera.py`, `tools/test_measure.js`, `tools/run_sim_tests.py` – Simulationstests: simulieren Beamer-Fehleinstellungen und Handykamera (Perspektive, Rauschen, DLP-Streifen, Weißabgleich, Menü) und prüfen die Empfehlung. `python3 tools/run_sim_tests.py` (braucht numpy, Pillow, Node.js).

Die APK baut GitHub Actions bei jedem Push auf `main` und hängt sie an das Release „latest“.
