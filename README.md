# RGB-Tuning

Beamer- und TV-Bild mit der Handykamera einstellen: Helligkeit, Kontrast, Farbtemperatur und Sättigung.

## So funktioniert es

1. **Beamer-App** (Android TV / Google TV, z. B. Xgimi, Nvidia Shield, Fire TV) installieren: `RGB-Tuning.apk` aus dem [neuesten Release](../../releases/latest).
2. App starten. Auf dem Startbild ist ein QR-Code.
3. QR-Code mit der normalen Kamera vom **iPhone oder Android-Handy** scannen. Es öffnet sich die Messseite <https://postmen1971.github.io/RGB-Tuning/> (keine Installation nötig).
4. „Kamera starten“ und das Handy auf das Bild richten.
5. Mit **▶** auf der Fernbedienung durch die 4 Testbilder schalten. Das Handy erkennt jedes Bild am kleinen QR-Code in der Mitte und sagt dir live, ob du den Wert im Beamer-Menü erhöhen oder senken sollst.

| Schritt | Testbild | Einstellung |
|---|---|---|
| 1 | dunkle Stufen auf Schwarz | Helligkeit |
| 2 | helle Stufen auf Weiß | Kontrast |
| 3 | Graustufen | Farbtemperatur / RGB-Gain |
| 4 | Farbbalken 75 % | Sättigung (und ggf. Farbton) |

## Grenzen

- Eine Handykamera ist kein Colorimeter. Die Ergebnisse sind gute Richtwerte.
- Farbtemperatur: Nur Chrome auf Android kann den Weißabgleich der Kamera sperren (fest 6500 K). Safari auf dem iPhone kann das nicht, dort gibt die Seite nur einen Tipp.
- Bildmodus vorher auf „Film/Kino/Benutzer“ stellen, dynamischen Kontrast und KI-Bildverbesserung ausschalten.

## Aufbau

- `app/` – Android-TV-App (Kotlin), zeigt nur die Testbilder an. Bedienung: ◀ ▶ wechseln, Zurück beendet.
- `docs/` – Messseite fürs Handy (GitHub Pages): Kamera per `getUserMedia`, QR-Erkennung mit [jsQR](https://github.com/cozmo/jsQR) (Apache-2.0), Auswertung in `app.js`.
- `tools/make_patterns.py` – erzeugt die Testbilder (`app/src/main/assets/p/*.png`) und `docs/layout.json`. Danach `python3 tools/make_patterns.py app/src/main/assets/p docs`.

Die APK baut GitHub Actions bei jedem Push auf `main` und hängt sie an das Release „latest“.
