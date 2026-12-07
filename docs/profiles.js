/* RGB-Tuning: Profile, Vorbereitung und Texte zu den Schritten.
 * Menünamen orientieren sich am XGIMI Horizon 20 Pro (Google TV). Je nach Firmware heißen sie leicht anders. */
'use strict';

var PROFILES = {
  film: {
    name: 'Film', icon: '🎬', sub: 'abends, Raum dunkel',
    prep: [
      'Bildmodus: <b>Film</b>. Ab Werk der genaueste Modus deines Beamers.',
      'Farbtemperatur: <b>D65</b>',
      'Gamma: <b>2.4</b> (Norm für dunkle Räume)',
      'Helligkeitsstufe (Laser): <b>5–7</b>, Boost aus. Reicht im Dunkeln, Schwarz wird tiefer, der Lüfter leiser.',
      'MEMC (Zwischenbilder): <b>Aus</b> für echtes 24p-Kinobild. Stört dich Ruckeln bei Schwenks: Niedrig.',
      'Rauschunterdrückung: <b>Aus</b> (bei schwachen Quellen Niedrig)'
    ],
    fields: { mode: 'Film', temp: 'D65', gamma: '2.4', laser: '5–7, Boost aus', memc: 'Aus', nr: 'Aus',
              dyn: 'Aus', dble: 'Aus (nach der Messung optional Niedrig)' },
    stepNotes: { 1: 'Film-Profil: Tiefes Schwarz ist hier wichtiger als maximale Schattenzeichnung. „Ab Stufe 3“ ist für dunkle Räume ideal.' }
  },
  tv: {
    name: 'TV & Serien', icon: '📺', sub: 'tagsüber, Licht an',
    prep: [
      'Bildmodus: <b>Standard</b>. Ein eigener Modus, damit deine Film-Werte erhalten bleiben. Ab Werk ist er sehr kühl, deshalb Farbtemperatur auf D65.',
      'Farbtemperatur: <b>D65</b>',
      'Gamma: <b>2.2</b> (für Räume mit etwas Licht)',
      'Helligkeitsstufe (Laser): tagsüber <b>9–10</b> (Boost nach Bedarf), abends bei gedämpftem Licht <b>7–8</b>. Schritt 1 sagt dir nach dem Raumlicht-Check, was passt.',
      'MEMC: <b>Niedrig</b> (optional, macht TV-Sendungen ruhiger)',
      'Rauschunterdrückung: <b>Niedrig</b> (hilft bei TV und schwachen Streams)',
      'Miss bei dem Licht, bei dem du schaust. Die Kamera sieht dann dasselbe wie du.'
    ],
    fields: { mode: 'Standard', temp: 'D65', gamma: '2.2', laser: 'Tag 9–10, gedämpft 7–8', memc: 'Niedrig', nr: 'Niedrig', dyn: 'Aus', dble: 'Aus' },
    stepNotes: { 1: 'Bei Licht im Raum empfiehlt die Seite oft eine höhere Helligkeit als im Film-Profil. Das ist richtig so, sonst gehen Schatten im Restlicht unter.' }
  },
  sport: {
    name: 'Sport', icon: '⚽', sub: 'flüssige Bewegung',
    prep: [
      'Bildmodus: <b>Sport</b>',
      'Farbtemperatur: <b>D65</b>',
      'Gamma: <b>2.2</b>',
      'Helligkeitsstufe (Laser): tagsüber <b>10</b> mit Boost, abends bei gedämpftem Licht <b>8</b> ohne Boost',
      'MEMC: <b>Mittel</b> für flüssige Kameraschwenks. „Hoch“ erzeugt eher Schlieren um Spieler und Ball.',
      'Rauschunterdrückung: <b>Niedrig</b>',
      'Nach der Messung darf die Sättigung 1–2 Schritte höher, wenn dir der Rasen zu blass ist. Mehr nicht, sonst werden Gesichter rot.',
      'Miss bei dem Licht, bei dem du Sport schaust.'
    ],
    fields: { mode: 'Sport', temp: 'D65', gamma: '2.2', laser: 'Tag 10 + Boost, gedämpft 8', memc: 'Mittel', nr: 'Niedrig', dyn: 'Aus', dble: 'Aus' },
    stepNotes: { 1: 'Bei Licht im Raum empfiehlt die Seite oft eine höhere Helligkeit als im Film-Profil. Das ist richtig so.',
                 4: 'Sport: Wenn ✓ erscheint, darfst du 1–2 Schritte höher gehen, bis der Rasen kräftig wirkt. Mehr nicht, sonst werden Gesichter rot.' }
  },
  game: {
    name: 'Gaming', icon: '🎮', sub: 'geringe Verzögerung',
    prep: [
      'Bildmodus: <b>Spiel</b>. Geringste Verzögerung (laut Test ca. 3 ms bei 4K/60), MEMC und Rauschfilter gehen automatisch aus.',
      'Farbtemperatur: <b>D65</b>',
      'Gamma: <b>2.2</b> (im dunklen Raum 2.4)',
      'Black Equalizer: <b>Aus</b> für ein korrektes Bild. Nur für Shooter an, er hellt Schatten bewusst auf.',
      'HDR-Kalibrierung der Konsole bzw. des PCs zusätzlich dort durchführen.'
    ],
    fields: { mode: 'Spiel', temp: 'D65', gamma: '2.2', laser: 'nach Raumlicht', memc: 'Aus (automatisch)',
              nr: 'Aus (automatisch)', dyn: 'Aus', dble: 'Aus' },
    stepNotes: { 1: 'Black Equalizer muss für die Messung aus sein, sonst stimmt die Helligkeit nicht.' }
  }
};

/* Menüpfade am Horizon 20 Pro (Google TV, Stand Firmware 2026). Aufbau laut Bedienungsanleitung, Kapitel 4.3
 * „Picture Settings“: Picture Mode, Brightness, Contrast, Saturation, Sharpness, Advanced Settings →
 * 11-Point / 2-Point White Balance Correction, Color Temperature, Dynamic Black Level Enhancer, Gamma, Color Space, Color Tuner.
 * Die deutschen Namen sind übersetzt. Heißt ein Punkt auf deinem Gerät anders, nur hier ändern. */
var MENU_ROOT = ['Zahnrad-Taste', 'Bildeinstellungen'];
var MENU_ADV = MENU_ROOT.concat(['Erweiterte Einstellungen']);
var MENU_WB2 = MENU_ADV.concat(['2-Punkt-Weißabgleich']);
var MENU_CMS = MENU_ADV.concat(['Color Tuner']);
var MENU = {
  brightness: { path: MENU_ROOT, item: 'Helligkeit' },
  contrast:   { path: MENU_ROOT, item: 'Kontrast' },
  saturation: { path: MENU_ROOT, item: 'Sättigung' },
  sharpness:  { path: MENU_ROOT, item: 'Schärfe' },
  colortemp:  { path: MENU_ADV, item: 'Farbtemperatur' },
  gamma:      { path: MENU_ADV, item: 'Gamma' },
  gainR:   { path: MENU_WB2, item: 'Rot-Gain' },
  gainG:   { path: MENU_WB2, item: 'Grün-Gain' },
  gainB:   { path: MENU_WB2, item: 'Blau-Gain' },
  offsetR: { path: MENU_WB2, item: 'Rot-Offset' },
  offsetB: { path: MENU_WB2, item: 'Blau-Offset' },
  satRed:  { path: MENU_CMS.concat(['Rot']), item: 'Sättigung' },
  satBlue: { path: MENU_CMS.concat(['Blau']), item: 'Sättigung' },
  hueFlesh: { path: MENU_CMS.concat(['Hautton']), item: 'Farbton', up: 'Richtung Rot', down: 'Richtung Gelb/Grün' }
};

var COMMON_PREP = [
  'Vor der ersten Messung die Bildeinstellungen des gewählten Modus <b>zurücksetzen</b> (Werkseinstellung, so macht es auch Samsung bei der Handy-Kalibrierung). So startest du von einer sauberen Basis.',
  'Dynamischer Kontrast und KI-Bildoptimierung: <b>Aus</b>. Beide verändern das Bild je nach Szene und verfälschen die Messung.',
  'Dynamische Schwarzwertverbesserung (DBLE): für die Messung <b>Aus</b>.',
  'High-Power-Modus: <b>Aus</b> (laut Tests Grünstich und laut).',
  'Farbraum: <b>Auto</b>, damit normale Inhalte nicht übersättigt erscheinen.',
  '11-Punkt-Weißabgleich (Erweiterte Einstellungen): <b>alle Punkte auf 0</b> (oder zurücksetzen). Die Seite arbeitet nur mit dem 2-Punkt-Weißabgleich, für 11 Punkte misst eine Handykamera nicht genau genug.',
  'Color Tuner (Erweiterte Einstellungen; Rot, Grün, Blau, Cyan, Magenta, Gelb, Hautton): alles auf Standard. Nur ändern, wenn die Seite es ausdrücklich sagt.',
  'Trapezkorrektur möglichst <b>aus</b>: Beamer gerade ausrichten und Lens-Shift/Zoom nutzen. Digitale Korrektur kostet Schärfe.',
  'Weiße Leinwand: Wandfarbanpassung aus. Farbige Wand: an lassen und damit messen.',
  'Beamer 10–15 Minuten warmlaufen lassen.',
  'Der Beamer speichert die Bildwerte je Bildmodus. Kalibriere jeden Modus, den du nutzt, einmal und notiere die Werte hier.',
  'HDR und Dolby Vision haben eigene Einstellungen. Diese Testbilder gelten für normales Bild (SDR).'
];

var TIPS = [
  'Handy <b>quer</b> halten, aus 2–3 m Abstand, am besten von deinem Sitzplatz aus.',
  'Das ganze Testbild muss ins Kamerabild, aber möglichst groß.',
  'Handy ruhig halten oder anlehnen. Die Messung läuft automatisch, sobald ein Testbild erkannt ist.',
  'Die Seite sagt dir genau, wo du im Menü hin musst und wie oft du ◀ oder ▶ drückst. Danach kurz warten: Sie misst neu und sagt dir, ob noch etwas fehlt.',
  'Das Bildmenü des Beamers erscheint rechts. Die Testbilder lassen dort Platz: Du kannst es offen lassen, während die Seite misst. Nur ein Menü unten verdeckt die Messfelder, dann kurz Zurück drücken.',
  'Für die Farbtemperatur: Chrome auf einem Android-Handy. Safari auf dem iPhone kann den Weißabgleich der Kamera nicht festsetzen.'
];

var STEP_INFO = {
  1: { title: 'Helligkeit', keys: ['brightness'],
       how: 'Ziel: Stufe 1 unsichtbar, Stufe 2 oder 3 gerade so sichtbar. Sobald die Helligkeit passt, zeigt die Seite auch den Raumlicht-Check: wie viel Kontrast im Raum bei dem aktuellen Licht übrig bleibt.' },
  2: { title: 'Kontrast', keys: ['contrast'],
       how: 'So hoch wie möglich, ohne dass helle Stufen verschwinden. Danach Schritt 1 kurz gegenprüfen.' },
  3: { title: 'Farbtemperatur', keys: ['colortemp', 'gainR'],
       how: 'Zuerst Farbtemperatur auf D65 stellen. Den 11-Punkt-Weißabgleich nicht anfassen (alle Punkte 0). Die Seite sagt dir dann, welchen Gain du im 2-Punkt-Weißabgleich wie oft senkst. Bei RGB-Laser sieht die Handykamera Weiß etwas anders als dein Auge (Profi-Tests des Apple-TV-Farbabgleichs zeigen bei Handykameras oft einen Blaustich). Deshalb nur wenige Klicks: Wirkt Weiß für dich neutral, ist es gut, und im Zweifel ist reines D65 besser als eine große Korrektur.' },
  4: { title: 'Farbe', keys: ['saturation'],
       how: 'Die Seite sagt dir, wie oft du die Sättigung änderst, bis ✓ erscheint.' },
  5: { title: 'Schärfe & Fokus', menu: 'Zahnrad-Taste → Bildeinstellungen → Schärfe · Fokus: Zahnrad-Taste → Projektor', eye: true,
       head: 'Augencheck: Schärfe & Fokus',
       text: '• Fokus: Autofokus auslösen oder nachstellen, bis die Sterne in allen vier Ecken gleich scharf sind.\n' +
             '• Schärfe: Die feinen Linien sollen klar sein, aber neben den einzelnen Linien unten dürfen keine hellen oder dunklen Säume entstehen. Meist ist das der Standardwert oder etwas darunter.\n' +
             '• Rand: Der weiße Rahmen muss an allen vier Seiten vollständig zu sehen sein. Sonst Zoom/Overscan oder Trapez prüfen.\n' +
             '• Rahmen schief: Beamer gerade ausrichten statt digital zu korrigieren.' },
  6: { title: 'Kontrolle', menu: '', eye: true,
       head: 'Augencheck: Gesamtbild',
       text: '• Grauverlauf oben: gleichmäßig, ohne Farbstich und ohne harte Stufen.\n' +
             '• Graustufenleiste: alle 21 Felder unterscheidbar, das erste fast schwarz, das letzte weiß.\n' +
             '• Farbfelder: Hauttöne (oben links) wirken natürlich, Grautöne (unten) neutral.\n' +
             '• Farbverläufe unten: weich, ohne Streifen.\n\n' +
             'Passt alles? Dann tippe auf „Werte notieren“ und speichere deine Einstellungen.' }
};

var NOTE_FIELDS = [
  { key: 'device', label: 'Beamer', def: 'XGIMI Horizon 20 Pro' },
  { key: 'firmware', label: 'Firmware (Einstellungen → System → Info)' },
  { key: 'mode', label: 'Bildmodus' },
  { key: 'brightness', label: 'Helligkeit', measured: 1 },
  { key: 'contrast', label: 'Kontrast', measured: 2 },
  { key: 'temp', label: 'Farbtemperatur' },
  { key: 'wb', label: 'Weißabgleich R / G / B (Gain)', measured: 3 },
  { key: 'saturation', label: 'Farbsättigung', measured: 4 },
  { key: 'sharpness', label: 'Schärfe', measured: 5 },
  { key: 'gamma', label: 'Gamma' },
  { key: 'laser', label: 'Helligkeitsstufe (Laser)' },
  { key: 'memc', label: 'MEMC' },
  { key: 'nr', label: 'Rauschunterdrückung' },
  { key: 'dyn', label: 'Dyn. Kontrast / KI-Optimierung' },
  { key: 'dble', label: 'Dyn. Schwarzwertverbesserung' }
];
