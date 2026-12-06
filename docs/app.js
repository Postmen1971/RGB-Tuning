/* RGB-Tuning Handy-Webseite: erkennt die Testbilder per QR-Code und misst sie mit der Kamera. */
'use strict';

var PAIR = 0, BLACK = 1, WHITE = 2, GREY = 3, COLOR = 4;
var $ = function (id) { return document.getElementById(id); };
var layout = null, video = $('video'), ov = $('ov'), ovCtx = ov.getContext('2d');
var work = document.createElement('canvas'), wctx = work.getContext('2d', { willReadFrequently: true });
var track = null, wbLocked = false;
var current = -1, readings = [], lastSeen = 0, busy = false;

var MENU = {
  1: 'Beamer-Menü: Bild → Helligkeit',
  2: 'Beamer-Menü: Bild → Kontrast',
  3: 'Beamer-Menü: Bild → Farbtemperatur (Warm/Standard/Kühl) oder RGB-Gain',
  4: 'Beamer-Menü: Bild → Sättigung (Farbe)'
};

fetch('layout.json').then(function (r) { return r.json(); }).then(function (j) { layout = j; });

$('start').onclick = function () {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    $('err').textContent = 'Dieser Browser erlaubt keinen Kamerazugriff. Bitte Safari (iPhone) oder Chrome (Android) verwenden.';
    return;
  }
  navigator.mediaDevices.getUserMedia({
    audio: false,
    video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }
  }).then(function (stream) {
    video.srcObject = stream;
    track = stream.getVideoTracks()[0];
    $('intro').style.display = 'none';
    $('app').style.display = 'flex';
    video.play();
    lockWhiteBalance();
    setInterval(tick, 120);
  }).catch(function (e) {
    $('err').textContent = 'Kamera nicht verfügbar: ' + (e && e.message ? e.message : e) +
      '\nBitte den Kamerazugriff für diese Seite erlauben.';
  });
};

/* Android/Chrome: Weißabgleich fest auf 6500 K (D65), damit die Farbtemperatur messbar ist. Safari kann das nicht. */
function lockWhiteBalance() {
  try {
    var caps = track.getCapabilities ? track.getCapabilities() : {};
    if (caps.whiteBalanceMode && caps.whiteBalanceMode.indexOf('manual') >= 0 && caps.colorTemperature) {
      var t = Math.min(caps.colorTemperature.max, Math.max(caps.colorTemperature.min, 6500));
      track.applyConstraints({ advanced: [{ whiteBalanceMode: 'manual', colorTemperature: t }] })
        .then(function () { wbLocked = true; }).catch(function () { wbLocked = false; });
    }
  } catch (e) { wbLocked = false; }
}

/* ---------- Geometrie: QR-Ecken -> Lage des Testbilds ---------- */
function QrFrame(loc) {
  var tl = loc.topLeftCorner, tr = loc.topRightCorner, br = loc.bottomRightCorner, bl = loc.bottomLeftCorner;
  this.cx = (tl.x + tr.x + br.x + bl.x) / 4; this.cy = (tl.y + tr.y + br.y + bl.y) / 4;
  this.uxX = ((tr.x - tl.x) + (br.x - bl.x)) / 2; this.uxY = ((tr.y - tl.y) + (br.y - bl.y)) / 2;
  this.uyX = ((bl.x - tl.x) + (br.x - tr.x)) / 2; this.uyY = ((bl.y - tl.y) + (br.y - tr.y)) / 2;
  this.unitPx = Math.sqrt(this.uxX * this.uxX + this.uxY * this.uxY);
}
QrFrame.prototype.map = function (u, v) {
  return { x: this.cx + u * this.uxX + v * this.uyX, y: this.cy + u * this.uxY + v * this.uyY };
};

function sample(img, f, cx, cy, w, h) {
  var r = 0, g = 0, b = 0, n = 0, S = 9, d = img.data, W = img.width, H = img.height;
  for (var i = 0; i < S; i++) for (var j = 0; j < S; j++) {
    var p = f.map(cx - w / 2 + w * (i + 0.5) / S, cy - h / 2 + h * (j + 0.5) / S);
    var x = Math.round(p.x), y = Math.round(p.y);
    if (x < 0 || y < 0 || x >= W || y >= H) continue;
    var k = (y * W + x) * 4; r += d[k]; g += d[k + 1]; b += d[k + 2]; n++;
  }
  if (n < S * S / 2) return null;
  return { r: r / n, g: g / n, b: b / n };
}
function Y(c) { return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b; }
function ch(c, i) { return i === 0 ? c.r : i === 1 ? c.g : c.b; }
function avgRgb(list) {
  var s = { r: 0, g: 0, b: 0 };
  list.forEach(function (c) { s.r += c.r; s.g += c.g; s.b += c.b; });
  return { r: s.r / list.length, g: s.g / list.length, b: s.b / list.length };
}

function read(img, f, pat) {
  var sc = layout.sampleScale, patches = [], bg = [];
  for (var i = 0; i < pat.patches.length; i++) {
    var p = pat.patches[i], s = sample(img, f, p.x, p.y, p.w * sc, p.h * sc);
    if (!s) return null; patches.push(s);
  }
  for (var k = 0; k < pat.bgSamples.length; k++) {
    var b = sample(img, f, pat.bgSamples[k][0], pat.bgSamples[k][1], 0.5, 0.5);
    if (!b) return null; bg.push(b);
  }
  return { patches: patches, bg: bg };
}
function average(list) {
  return {
    patches: list[0].patches.map(function (_, i) { return avgRgb(list.map(function (r) { return r.patches[i]; })); }),
    bg: list[0].bg.map(function (_, i) { return avgRgb(list.map(function (r) { return r.bg[i]; })); })
  };
}

/* ---------- Bewertung ---------- */
function f1(v) { return v.toFixed(1).replace('.', ','); }
function f2(v) { return v.toFixed(2).replace('.', ','); }
function noise(bg) {
  var ys = bg.map(Y);
  return Math.max(2.5, 1.5 * (Math.max.apply(null, ys) - Math.min.apply(null, ys)));
}
function marks(vis) {
  return vis.map(function (v, i) { return 'Feld ' + (i + 1) + ': ' + (v ? 'sichtbar' : 'unsichtbar'); }).join('\n');
}
function A(verdict, head, details, gauge) { return { verdict: verdict, head: head, details: details, gauge: gauge }; }

function evalBlack(r) {
  var bgY = r.bg.map(Y).reduce(function (a, b) { return a + b; }) / r.bg.length, t = noise(r.bg);
  var d = r.patches.map(function (p) { return Y(p) - bgY; }), vis = d.map(function (x) { return x > t; });
  var info = marks(vis) + '\n\nZiel: Feld 3 und 4 sichtbar, Feld 2 schwach, Feld 1 unsichtbar.\nAbstand zum Schwarz: ' +
    d.map(f1).join(' / ') + '  (Rauschen ' + f1(t) + ')';
  if (!vis[3]) return A('up', 'Helligkeit deutlich erhöhen', 'Dunkle Details versinken im Schwarz.\n\n' + info, -0.9);
  if (d[2] < 1.6 * t) return A('up', 'Helligkeit etwas erhöhen', 'Die dunklen Stufen fehlen noch.\n\n' + info, -0.4);
  if (vis[0] && d[0] > 0.35 * d[1]) return A('down', 'Helligkeit etwas senken', 'Schwarz wirkt grau angehoben, die dunkelste Stufe sollte verschwinden.\n\n' + info, 0.5);
  return A('ok', 'Helligkeit passt', info, 0);
}

function evalWhite(r) {
  var bg = avgRgb(r.bg);
  if (Y(bg) > 250) return A('info', 'Kamera überbelichtet', 'Handy etwas weiter weg halten oder kurz auf den hellsten Bereich tippen, damit die Kamera neu belichtet.');
  var t = noise(r.bg), d = r.patches.map(function (p) { return Y(bg) - Y(p); }), vis = d.map(function (x) { return x > t; });
  var names = ['Rot', 'Grün', 'Blau'], p240 = r.patches[1], clipped = [];
  for (var i = 0; i < 3; i++) if (ch(bg, i) - ch(p240, i) < t / 1.5 && ch(bg, i) < 250) clipped.push(names[i]);
  var info = marks(vis) + '\n\nZiel: Feld 1 bis 3 sichtbar, Feld 4 darf fast verschwinden.\nAbstand zum Weiß: ' +
    d.map(f1).join(' / ') + '  (Rauschen ' + f1(t) + ')' +
    (clipped.length && vis[1] ? '\nAchtung: ' + clipped.join(', ') + ' schneidet früher ab.' : '');
  if (!vis[1]) return A('down', 'Kontrast deutlich senken', 'Helle Details brennen aus.\n\n' + info, 0.9);
  if (!vis[2]) return A('down', 'Kontrast etwas senken', 'Die hellsten Stufen fehlen.\n\n' + info, 0.4);
  if (clipped.length) return A('down', 'Kontrast leicht senken', info, 0.2);
  return A('ok', 'Kontrast passt', 'Du kannst ihn noch erhöhen, solange Feld 3 sichtbar bleibt.\n\n' + info, 0);
}

function evalGrey(r) {
  if (!wbLocked) {
    return A('info', 'Farbtemperatur: nur nach Augenmaß',
      'Dieser Browser lässt den Weißabgleich der Kamera nicht sperren (z. B. Safari auf dem iPhone). Die Kamera gleicht Farbstiche selbst aus, deshalb kann hier nichts zuverlässig gemessen werden.\n\n' +
      'Tipp: Die Einstellung „Warm“ (bei manchen Geräten „Warm 1“ oder „6500 K“) liegt fast immer am nächsten an der Norm. ' +
      'Mit Chrome auf einem Android-Handy ist diese Messung möglich.');
  }
  var samples = r.patches.slice(1).concat(r.bg);
  var rr = samples.reduce(function (a, c) { return a + c.r / Math.max(c.g, 1); }, 0) / samples.length;
  var bb = samples.reduce(function (a, c) { return a + c.b / Math.max(c.g, 1); }, 0) / samples.length;
  var dr = rr - 1, db = bb - 1, tol = 0.05;
  var gainR = Math.round((1 / rr - 1) * 100), gainB = Math.round((1 / bb - 1) * 100);
  function sg(v) { return v > 0 ? '+' + v : '' + v; }
  var info = 'Rot/Grün: ' + f2(rr) + '   Blau/Grün: ' + f2(bb) + '   (ideal 1,00)\n' +
    'Falls dein Beamer RGB-Gain hat: Rot ' + sg(gainR) + ' %, Blau ' + sg(gainB) + ' % (relativ zu Grün).';
  var warmth = (dr - db) / 2 * 4;
  if (Math.abs(dr) < tol && Math.abs(db) < tol) return A('ok', 'Weißabgleich passt', info, warmth);
  if (db - dr > 0.06) return A('up', 'Zu kühl/bläulich: Farbtemperatur wärmer', info, warmth);
  if (dr - db > 0.06) return A('down', 'Zu warm/rötlich: Farbtemperatur kühler', info, warmth);
  if (dr < -tol && db < -tol) return A('info', 'Grünstich: Grün-Gain senken', info);
  if (dr > tol && db > tol) return A('info', 'Magentastich: Grün-Gain erhöhen', info);
  if (dr > tol) return A('info', 'Leichter Rotstich: Rot-Gain senken', info);
  if (dr < -tol) return A('info', 'Zu wenig Rot: Rot-Gain erhöhen', info);
  if (db > tol) return A('info', 'Leichter Blaustich: Blau-Gain senken', info);
  return A('info', 'Zu wenig Blau: Blau-Gain erhöhen', info);
}

/* Farbbalken 75 %: Weiß, Gelb, Cyan, Grün, Magenta, Rot, Blau, Grau */
function evalColor(r) {
  var p = r.patches, w = p[0];
  var sr = p[5].r / Math.max(w.r, 1), sgn = p[3].g / Math.max(w.g, 1), sb = p[6].b / Math.max(w.b, 1);
  var sat = (sr + sgn + sb) / 3, g = Math.max(-1, Math.min(1, (sat - 1) * 3));
  var tint = (p[2].b - p[4].b) / Math.max(w.b, 1);
  var info = 'Sättigung je Grundfarbe: Rot ' + f2(sr) + ', Grün ' + f2(sgn) + ', Blau ' + f2(sb) + ' (ideal 1,00)\n' +
    'Farbton (Cyan − Magenta): ' + (tint >= 0 ? '+' : '') + f2(tint) + ' (ideal 0,00)' +
    (Math.abs(tint) > 0.08 ? '\nFalls dein Gerät „Farbton/Tint“ hat: so verstellen, dass der Wert Richtung 0 geht.' : '');
  if (sat > 1.20) return A('down', 'Sättigung deutlich senken', info, g);
  if (sat > 1.08) return A('down', 'Sättigung etwas senken', info, g);
  if (sat < 0.80) return A('up', 'Sättigung deutlich erhöhen', info, g);
  if (sat < 0.92) return A('up', 'Sättigung etwas erhöhen', info, g);
  return A('ok', 'Sättigung passt', info, g);
}

function evaluate(id, r) {
  return id === BLACK ? evalBlack(r) : id === WHITE ? evalWhite(r) : id === GREY ? evalGrey(r) : evalColor(r);
}

/* ---------- Anzeige ---------- */
var COLORS = { ok: '#66bb6a', up: '#ffb74d', down: '#ffb74d', info: '#8ab4f8', plain: '#ffffff' };
var ARROWS = { ok: '✓ ', up: '▲ ', down: '▼ ', info: '', plain: '' };
function show(step, head, verdict, details, gauge, hint) {
  $('step').textContent = step;
  $('head').textContent = ARROWS[verdict] + head;
  $('head').style.color = COLORS[verdict];
  $('details').textContent = details || '';
  $('hint').textContent = hint || '';
  if (typeof gauge === 'number') {
    $('gaugeWrap').style.display = 'block';
    $('needle').style.left = (50 + 50 * Math.max(-1, Math.min(1, gauge))) + '%';
  } else $('gaugeWrap').style.display = 'none';
}

function drawOverlay(f, pat, pw, ph) {
  var rect = ov.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
  ov.width = rect.width * dpr; ov.height = rect.height * dpr;
  ovCtx.clearRect(0, 0, ov.width, ov.height);
  if (!f) return;
  var s = Math.min(ov.width / pw, ov.height / ph), ox = (ov.width - pw * s) / 2, oy = (ov.height - ph * s) / 2;
  function poly(pts, color) {
    ovCtx.beginPath();
    pts.forEach(function (p, i) { var x = ox + p.x * s, y = oy + p.y * s; if (i) ovCtx.lineTo(x, y); else ovCtx.moveTo(x, y); });
    ovCtx.closePath(); ovCtx.strokeStyle = color; ovCtx.lineWidth = 2 * dpr; ovCtx.stroke();
  }
  function box(cx, cy, w, h) { return [f.map(cx - w / 2, cy - h / 2), f.map(cx + w / 2, cy - h / 2), f.map(cx + w / 2, cy + h / 2), f.map(cx - w / 2, cy + h / 2)]; }
  poly(box(0, 0, 1, 1), '#ffc107');
  if (pat) pat.patches.forEach(function (p) { poly(box(p.x, p.y, p.w * layout.sampleScale, p.h * layout.sampleScale), '#00e676'); });
}

/* QR-Erkennung; bei sehr dunklen Testbildern zweiter Versuch mit angehobenem Kontrast */
var boost = null;
function detect(img) {
  var opt = { inversionAttempts: 'dontInvert' };
  var c = jsQR(img.data, img.width, img.height, opt);
  if (c) return c;
  var d = img.data, n = d.length;
  if (!boost || boost.length !== n) boost = new Uint8ClampedArray(n);
  for (var i = 0; i < n; i += 4) {
    var v = (d[i] + d[i + 1] + d[i + 2]) / 3, o = v < 60 ? 0 : v > 120 ? 255 : (v - 60) * 4.25;
    boost[i] = boost[i + 1] = boost[i + 2] = o; boost[i + 3] = 255;
  }
  return jsQR(boost, img.width, img.height, opt);
}

/* ---------- Hauptschleife ---------- */
function tick() {
  if (busy || !layout || video.readyState < 2 || !video.videoWidth) return;
  busy = true;
  try {
    var vw = video.videoWidth, vh = video.videoHeight, sc = Math.min(1, 1280 / Math.max(vw, vh));
    var pw = Math.round(vw * sc), ph = Math.round(vh * sc);
    if (work.width !== pw || work.height !== ph) { work.width = pw; work.height = ph; }
    wctx.drawImage(video, 0, 0, pw, ph);
    var img = wctx.getImageData(0, 0, pw, ph);
    var code = detect(img);
    var now = Date.now();

    if (!code || code.data.indexOf('RGBT:') !== 0) {
      if (now - lastSeen > 1500) {
        drawOverlay(null, null, pw, ph);
        var isStart = code && code.data.indexOf('http') === 0;
        show(isStart ? 'Startbild erkannt' : 'Suche Testbild …',
          isStart ? 'Jetzt ▶ auf der Fernbedienung drücken' : 'Kamera auf den Beamer richten', 'plain',
          isStart ? 'Damit kommt das erste Testbild (Helligkeit).' :
            'Das ganze Testbild sollte im Sucher sein. Die RGB-Tuning-App auf dem Beamer muss laufen.', null, '');
      }
      return;
    }
    lastSeen = now;
    var id = parseInt(code.data.slice(5), 10), pat = null;
    layout.patterns.forEach(function (p) { if (p.id === id) pat = p; });
    if (!pat || id === PAIR) return;
    var f = new QrFrame(code.location);
    drawOverlay(f, pat, pw, ph);

    if (id !== current) { current = id; readings = []; }
    var step = 'Schritt ' + id + ' von 4 · ' + pat.title;
    var hint = MENU[id] + (id < COLOR ? '\nDanach ▶ auf der Fernbedienung für den nächsten Schritt.' : '\nDas war der letzte Schritt.');

    if (f.unitPx < 18) { show(step, 'Näher heran', 'plain', 'Das Testbild ist im Kamerabild zu klein.', null, hint); return; }
    var r = read(img, f, pat);
    if (!r) { show(step, 'Bild nicht vollständig', 'plain', 'Ein Teil des Testbilds liegt außerhalb des Kamerabilds. Ganzes Bild in den Sucher nehmen.', null, hint); return; }
    readings.push(r); if (readings.length > 6) readings.shift();
    if (readings.length < 3) { show(step, 'Messe …', 'plain', 'Handy ruhig halten.', null, hint); return; }
    var a = evaluate(id, average(readings));
    show(step, a.head, a.verdict, a.details, a.gauge, hint);
  } catch (e) {
    show('Fehler', 'Fehler bei der Analyse', 'info', String(e && e.message || e), null, '');
  } finally { busy = false; }
}
