/* RGB-Tuning: Messlogik ohne Bedienoberflaeche.
 * Wird von app.js (Handy-Seite) und tools/test_measure.js (Simulationstests) genutzt.
 *
 * Grundideen:
 *  - Der QR-Code in der Bildmitte liefert ueber seine 4 Ecken eine Homographie. Damit liegen
 *    die Messfelder auch bei schraeg gehaltenem Handy an der richtigen Stelle.
 *  - Jedes Feld wird mit seiner direkten Umgebung links und rechts verglichen. So stoeren
 *    ungleichmaessige Ausleuchtung (Beamer-Randabfall, Kamera-Vignette) und Streulicht kaum.
 *  - Farbvergleiche finden nur innerhalb eines Kamerakanals statt. Dadurch heben sich der
 *    automatische Weissabgleich der Kamera und ihre Kanalverstaerkungen heraus.
 */
(function (root) {
  'use strict';

  var GAMMA = 2.3;          // angenommene Display-Gamma fuer Kleinsignal-Umrechnungen
  var TMIN = 0.8;           // kleinster Helligkeitsunterschied (Kamera-Codewerte), der als sichtbar gilt
  // Wirkung eines Klicks im Beamer-Menue (Regler 0..100, Mitte 50). Grobe Annahmen: die Seite misst nach
  // jeder Aenderung neu und sagt die restlichen Klicks an, deshalb ist eine Schaetzung hier ausreichend.
  var GAIN_PER_CLICK = 0.01;   // Weissabgleich-Gain: 1 Klick ~ 1 % Kanalhelligkeit
  var SAT_PER_CLICK = 0.02;    // Saettigung: 1 Klick ~ 2 %
  var MAX_CLICKS = 8;          // nie mehr auf einmal ansagen, danach wird nachgemessen

  // Anweisung fuer die Anzeige: welcher Regler (Schluessel fuer MENU in profiles.js), Richtung, Klicks
  function todo(key, dir, clicks, optional) {
    return { key: key, dir: dir, clicks: clamp(Math.round(clicks), 1, MAX_CLICKS), optional: !!optional };
  }

  function lin(v) {         // sRGB-Codewert (0..255, auch gebrochen) -> linear 0..1
    var c = Math.max(0, v) / 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  }
  function Y(c) { return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; }
  function mean(a) { var s = 0; for (var i = 0; i < a.length; i++) s += a[i]; return a.length ? s / a.length : 0; }
  function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }
  function dist(a, b) { var dx = a.x - b.x, dy = a.y - b.y; return Math.sqrt(dx * dx + dy * dy); }
  function fmt(v, d) { return v.toFixed(d === undefined ? 1 : d).replace('.', ','); }
  function signed(v, d) { return (v > 0 ? '+' : v < 0 ? '−' : '±') + fmt(Math.abs(v), d); }

  /* ------------------------------------------------------------ Geometrie */
  // Kleines lineares Gleichungssystem (Gauss mit Pivotsuche)
  function solve(A, b) {
    var n = b.length, M = A.map(function (r, i) { return r.concat([b[i]]); });
    for (var c = 0; c < n; c++) {
      var p = c;
      for (var r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
      var t = M[c]; M[c] = M[p]; M[p] = t;
      if (Math.abs(M[c][c]) < 1e-12) return null;
      for (var r2 = c + 1; r2 < n; r2++) {
        var f = M[r2][c] / M[c][c];
        for (var k = c; k <= n; k++) M[r2][k] -= f * M[c][k];
      }
    }
    var x = new Array(n);
    for (var i = n - 1; i >= 0; i--) {
      var s = M[i][n];
      for (var j = i + 1; j < n; j++) s -= M[i][j] * x[j];
      x[i] = s / M[i][i];
    }
    return x;
  }

  // Abbildung QR-Einheiten (u, v) -> Kamerapixel. Ursprung = QR-Mitte, 1 Einheit = QR-Kantenlaenge.
  // h = [a, b, c, d, e, f, g, h]: x = (a u + b v + c) / (g u + h v + 1), y = (d u + e v + f) / (g u + h v + 1)
  function Mapping(h) {
    this.p = h;
    var o = this.map(0, 0), ex = this.map(0.5, 0), ey = this.map(0, 0.5);
    this.cx = o.x; this.cy = o.y;
    this.unitPx = 2 * (dist(o, ex) + dist(o, ey)) / 2;
  }
  Mapping.prototype.map = function (u, v) {
    var h = this.p, w = h[6] * u + h[7] * v + 1;
    return { x: (h[0] * u + h[1] * v + h[2]) / w, y: (h[3] * u + h[4] * v + h[5]) / w };
  };
  // Groesste Verschiebung der aeusseren Messpunkte gegenueber einer anderen Lage, in QR-Einheiten (Wackel-Erkennung)
  Mapping.prototype.shift = function (o) {
    var pts = [[0, 0], [-2.3, -1.6], [2.3, -1.6], [-2.3, 1.6], [2.3, 1.6]], mx = 0;
    for (var i = 0; i < pts.length; i++) mx = Math.max(mx, dist(this.map(pts[i][0], pts[i][1]), o.map(pts[i][0], pts[i][1])));
    return mx / this.unitPx;
  };
  // Perspektive aus genau 4 Punktpaaren
  function projective(src, dst) {
    var A = [], b = [];
    for (var i = 0; i < 4; i++) {
      var u = src[i][0], v = src[i][1], x = dst[i].x, y = dst[i].y;
      A.push([u, v, 1, 0, 0, 0, -x * u, -x * v]); b.push(x);
      A.push([0, 0, 0, u, v, 1, -y * u, -y * v]); b.push(y);
    }
    var h = solve(A, b);
    return h ? new Mapping(h) : null;
  }
  // Affine Naeherung (kleinste Quadrate) aus allen QR-Merkmalen: robust gegen Eckenrauschen
  function affine(src, dst) {
    var N = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], bx = [0, 0, 0], by = [0, 0, 0];
    for (var i = 0; i < src.length; i++) {
      var r = [src[i][0], src[i][1], 1];
      for (var a = 0; a < 3; a++) {
        for (var c = 0; c < 3; c++) N[a][c] += r[a] * r[c];
        bx[a] += r[a] * dst[i].x; by[a] += r[a] * dst[i].y;
      }
    }
    var X = solve(N, bx), Yv = solve(N, by);
    return X && Yv ? new Mapping([X[0], X[1], X[2], Yv[0], Yv[1], Yv[2], 0, 0]) : null;
  }
  function qrPoints(loc) {
    // Ecken des Symbols und Mitten der Suchmuster (Version 2: 25 Module, Suchmuster-Mitte bei Modul 3,5)
    var f = 3.5 / 25 - 0.5, src = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5], [f, f], [-f, f], [f, -f]];
    var dst = [loc.topLeftCorner, loc.topRightCorner, loc.bottomRightCorner, loc.bottomLeftCorner,
               loc.topLeftFinderPattern, loc.topRightFinderPattern, loc.bottomLeftFinderPattern];
    if (loc.bottomRightAlignmentPattern) { src.push([18.5 / 25 - 0.5, 18.5 / 25 - 0.5]); dst.push(loc.bottomRightAlignmentPattern); }
    return { src: src, dst: dst };
  }

  // Schwerpunkt einer Passmarke in einem Fenster um die erwartete Position.
  // inside(x, y) schliesst Pixel ausserhalb des projizierten Bildes aus (dunkle Wand daneben).
  function findMark(img, center, half, dark, expectArea, inside) {
    var d = img.data, W = img.width, Hh = img.height;
    var x0 = Math.max(0, Math.round(center.x - half)), x1 = Math.min(W - 1, Math.round(center.x + half));
    var y0 = Math.max(0, Math.round(center.y - half)), y1 = Math.min(Hh - 1, Math.round(center.y + half));
    if (x1 - x0 < 6 || y1 - y0 < 6) return null;
    var lo = 255, hi = 0, x, y, k, v;
    for (y = y0; y <= y1; y++) for (x = x0; x <= x1; x++) {
      if (!inside(x, y)) continue;
      k = (y * W + x) * 4; v = (d[k] + 2 * d[k + 1] + d[k + 2]) / 4;
      if (v < lo) lo = v; if (v > hi) hi = v;
    }
    if (hi - lo < 10) return null;
    var thr = (lo + hi) / 2, sx = 0, sy = 0, sw = 0, n = 0;
    for (y = y0; y <= y1; y++) for (x = x0; x <= x1; x++) {
      if (!inside(x, y)) continue;
      k = (y * W + x) * 4; v = (d[k] + 2 * d[k + 1] + d[k + 2]) / 4;
      var wgt = dark ? thr - v : v - thr;
      if (wgt > 0) { sx += x * wgt; sy += y * wgt; sw += wgt; n++; }
    }
    if (!sw || n < expectArea * 0.3 || n > expectArea * 3) return null;
    return { x: sx / sw, y: sy / sw };
  }

  // Lage des Testbilds im Kamerabild: QR-Code grob, Passmarken fein
  function locate(img, code, pat) {
    var q = qrPoints(code.location), A = affine(q.src, q.dst);
    if (!A) return null;
    A.refined = false;
    if (!pat || !pat.fid) return A;
    var f = pat.fid, area = Math.pow(f.size * A.unitPx, 2), marks = [];
    var P = A.p, det = P[0] * P[4] - P[1] * P[3];
    var bd = pat.img || [-3.84, -2.16, 3.84, 2.16], mg = 0.12;   // Bildrand relativ zur QR-Mitte
    var inside = function (x, y) {      // nur Pixel innerhalb des Testbilds (mit Sicherheitsabstand zum Rand)
      var u = (P[4] * (x - P[2]) - P[1] * (y - P[5])) / det, v = (-P[3] * (x - P[2]) + P[0] * (y - P[5])) / det;
      return u > bd[0] + mg && u < bd[2] - mg && v > bd[1] + mg && v < bd[3] - mg;
    };
    for (var i = 0; i < f.pts.length; i++) {
      var guess = A.map(f.pts[i][0], f.pts[i][1]);
      var m = findMark(img, guess, 0.3 * A.unitPx, f.dark, area, inside);
      if (m) m = findMark(img, m, 0.22 * A.unitPx, f.dark, area, inside) || m;   // zweiter Durchgang, zentriert
      if (!m) return A;
      marks.push(m);
    }
    var H = projective(f.pts, marks);
    if (!H) return A;
    // Plausibel? Die QR-Mitte muss zur Perspektive aus den Passmarken passen.
    var c = H.map(0, 0);
    if (dist(c, { x: A.cx, y: A.cy }) > 0.12 * A.unitPx) return A;
    H.refined = true;
    return H;
  }

  /* ------------------------------------------------------------ Abtastung */
  // Mittelwert eines Rechtecks [cx, cy, w, h] (QR-Einheiten) ueber ein n x n Raster -> [r, g, b] (Codewerte)
  function sampleRect(img, H, r, n) {
    var d = img.data, W = img.width, Hh = img.height, sr = 0, sg = 0, sb = 0, cnt = 0, mx = 0;
    for (var i = 0; i < n; i++) {
      for (var j = 0; j < n; j++) {
        var p = H.map(r[0] - r[2] / 2 + r[2] * (i + 0.5) / n, r[1] - r[3] / 2 + r[3] * (j + 0.5) / n);
        var x = Math.round(p.x), y = Math.round(p.y);
        if (x < 0 || y < 0 || x >= W || y >= Hh) continue;
        var k = (y * W + x) * 4;
        sr += d[k]; sg += d[k + 1]; sb += d[k + 2]; cnt++;
        if (d[k] > mx) mx = d[k]; if (d[k + 1] > mx) mx = d[k + 1]; if (d[k + 2] > mx) mx = d[k + 2];
      }
    }
    if (cnt < n * n * 0.85) return null;
    return [sr / cnt, sg / cnt, sb / cnt, mx];
  }

  function read(img, H, pat) {
    if (!pat.rows) return null;
    var out = { rows: [] };
    for (var ri = 0; ri < pat.rows.length; ri++) {
      var row = pat.rows[ri], o = {};
      if (row.stripes) {
        o.stripes = [];
        for (var i = 0; i < row.stripes.length; i++) {
          var s = sampleRect(img, H, row.stripes[i].rect, 10); if (!s) return null; o.stripes.push(s);
        }
        if (row.refs) {
          o.refs = [];
          for (var m = 0; m < row.refs.length; m++) { var rf = sampleRect(img, H, row.refs[m].rect, 8); if (!rf) return null; o.refs.push(rf); }
        }
      } else {
        o.patches = []; o.gaps = [];
        for (var j = 0; j < row.patches.length; j++) {
          var p = sampleRect(img, H, row.patches[j].rect, 12); if (!p) return null; o.patches.push(p);
        }
        for (var k = 0; k < row.gaps.length; k++) {
          var q = sampleRect(img, H, row.gaps[k].rect, 8); if (!q) return null; o.gaps.push(q);
        }
      }
      out.rows.push(o);
    }
    return out;
  }

  // Median je Wert ueber mehrere Bilder: einzelne Ausreisser (Wackler, DLP-Streifen) fallen heraus
  function med(a) {
    var b = a.slice().sort(function (x, y) { return x - y; }), n = b.length;
    return n % 2 ? b[(n - 1) / 2] : (b[n / 2 - 1] + b[n / 2]) / 2;
  }
  function medList(list) {
    return [med(list.map(function (c) { return c[0]; })), med(list.map(function (c) { return c[1]; })),
            med(list.map(function (c) { return c[2]; })), Math.max.apply(null, list.map(function (c) { return c[3]; }))];
  }
  function average(readings) {
    var first = readings[0];
    return {
      rows: first.rows.map(function (row, ri) {
        var o = {};
        ['stripes', 'patches', 'gaps', 'refs'].forEach(function (key) {
          if (!row[key]) return;
          o[key] = row[key].map(function (_, i) { return medList(readings.map(function (rd) { return rd.rows[ri][key][i]; })); });
        });
        return o;
      })
    };
  }

  /* ------------------------------------------------------------ Stufen (Helligkeit, Kontrast) */
  // Lineare Leuchtdichte eines Messwerts (Kamera-Codewerte -> linear)
  function Ylin(c) { return 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]); }

  // sign +1: Feld heller als Umgebung (Schwarzbild), -1: Feld dunkler (Weissbild)
  // cmin: kleinster relativer Leuchtdichteunterschied, den ein Auge im Heimkino sicher erkennt
  function stairData(reading, pat, sign, cmin) {
    var levels = [], d = [], dc = [], con = [], e = [], surround = [];
    reading.rows.forEach(function (row, ri) {
      // Rauschen aus zweiten Differenzen der Luecken: Helligkeitsverlauf und Randabfall fallen heraus
      var gy = row.gaps.map(Y), sd = [];
      for (var j = 0; j + 2 < gy.length; j++) sd.push(gy[j] - 2 * gy[j + 1] + gy[j + 2]);
      var m = mean(sd);
      sd.forEach(function (x) { e.push(x - m); });
      row.patches.forEach(function (p, i) {
        var a = row.gaps[i], b = row.gaps[i + 1];
        var s = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
        levels.push(pat.rows[ri].patches[i].level);
        d.push(sign * (Y(p) - Y(s)));
        dc.push([sign * (p[0] - s[0]), sign * (p[1] - s[1]), sign * (p[2] - s[2])]);
        var ls = Ylin(s);
        con.push(ls > 0 ? sign * (Ylin(p) - ls) / ls : 0);
        surround.push(s);
      });
    });
    var sigmaG = Math.sqrt(mean(e.map(function (x) { return x * x; })) / 4);
    var T = Math.max(TMIN, 3.2 * sigmaG);
    return { levels: levels, d: d, dc: dc, con: con, T: T,
             vis: d.map(function (x, i) { return x > T && con[i] > cmin; }),
             surroundMax: Math.max.apply(null, surround.map(function (s) { return Math.max(s[0], s[1], s[2]); })) };
  }

  function pct(level) { return fmt(level / 255 * 100, 1) + ' %'; }

  // Raumlicht-Check: Wie weit hebt sich die hellste dunkle Stufe vom Schwarz ab? Daraus folgt grob der
  // Kontrast, den du im Raum wirklich siehst (Beamer-Schwarz plus Restlicht auf der Leinwand).
  // Richtwert: Die Tonkurve der Handykamera ist nicht genau bekannt.
  function roomCheck(s) {
    var i = s.levels.length - 1, c = s.con[i];
    if (!(c > 0)) return null;
    var lvl = Math.pow(s.levels[i] / 255, GAMMA);                // Sollhelligkeit der Stufe relativ zu Weiß
    var k = Math.round(c / lvl / 10) * 10, grade, text;
    if (k >= 700) { grade = 'ok'; text = 'Raum dunkel genug. Grundhelligkeit (Helligkeitsstufe des Lasers): 5–7 reicht, Boost aus.'; }
    else if (k >= 250) { grade = 'mid'; text = 'Etwas Restlicht im Raum (gedämpftes Licht). Grundhelligkeit: Helligkeitsstufe 7–8. Für Filmabende Licht dimmen.'; }
    else { grade = 'low'; text = 'Viel Licht im Raum: Schwarz wirkt grau und dunkle Details gehen unter. Licht dimmen oder Vorhänge zu, dann neu messen. Bei Tageslicht: Helligkeitsstufe 9–10, bei Bedarf Boost, und das TV-Profil nehmen.'; }
    return { contrast: k, grade: grade, text: 'Raumlicht-Check: Kontrast im Raum ca. ' + k.toLocaleString('de-DE') + ' : 1. ' + text };
  }

  function evalBlack(reading, pat) {
    var s = stairData(reading, pat, +1, 0.04), v = s.vis, n = v.length, first = -1;
    for (var i = 0; i < n; i++) if (v[i] && (i === n - 1 || v[i + 1])) { first = i; break; }
    var info = 'Sichtbar für die Kamera: ' + (first < 0 ? 'keine Stufe' : 'Stufe ' + (first + 1) + ' bis 8') +
      '.\nZiel: Stufe 1 unsichtbar, Stufe 2 oder 3 gerade so erkennbar.\n' +
      'Kontrast zum Schwarz: ' + s.con.map(function (x) { return Math.round(x * 100) + ' %'; }).join(' / ');
    var res = { viz: { type: 'steps', kind: 'black', levels: s.levels, vis: v }, metric: { first: first } };
    // Nur wenn die Helligkeit passt (oder Schwarz angehoben ist): sonst sind auch die Stufen abgesenkt
    res.room = first >= 0 && first <= 2 ? roomCheck(s) : null;
    if (res.room) res.metric.room = res.room.contrast;
    function out(verdict, head, text, gauge, sum) {
      res.verdict = verdict; res.head = head; res.details = text + '\n\n' + info + (res.room ? '\n\n' + res.room.text : ''); res.gauge = gauge; res.summary = sum; return res;
    }
    var T = function (dir, n) { res.todo = [todo('brightness', dir, n)]; };
    if (first < 0) T(1, 5);
    else if (first === 0) T(-1, 2);
    else if (first === 3) T(1, 1);
    else if (first === 4) T(1, 3);
    else if (first > 4) T(1, 5);
    if (first < 0) return out('up', 'Helligkeit deutlich erhöhen', 'Keine dunkle Stufe hebt sich vom Schwarz ab. Falls sich beim Erhöhen nichts tut: Raum abdunkeln oder näher heran.', -1, 'zu dunkel');
    if (first === 0) return out('down', 'Helligkeit etwas senken', 'Selbst Stufe 1 (' + pct(s.levels[0]) + ') hebt sich ab: Schwarz ist angehoben und wirkt grau.', 0.6, 'Schwarz angehoben');
    if (first === 1) return out('ok', 'Helligkeit passt', 'Stufe 2 ist gerade sichtbar, Stufe 1 nicht. Schwarz bleibt schwarz, dunkle Details sind da.', 0.1, 'passt (ab Stufe 2)');
    if (first === 2) return out('ok', 'Helligkeit passt', 'Ab Stufe 3 sichtbar. Wenn du es ganz genau willst: einen Schritt höher, bis auch Stufe 2 erscheint, aber Stufe 1 unsichtbar bleibt.', -0.1, 'passt (ab Stufe 3)');
    if (first === 3) return out('up', 'Helligkeit etwas erhöhen', 'Erst Stufe 4 (' + pct(s.levels[3]) + ') ist sichtbar, die dunkelsten Details fehlen.', -0.35, 'etwas zu dunkel');
    if (first === 4) return out('up', 'Helligkeit erhöhen', 'Erst Stufe 5 (' + pct(s.levels[4]) + ') ist sichtbar.', -0.6, 'zu dunkel');
    return out('up', 'Helligkeit deutlich erhöhen', 'Erst Stufe ' + (first + 1) + ' ist sichtbar, Schatten saufen ab.', -0.9, 'deutlich zu dunkel');
  }

  function evalWhite(reading, pat) {
    var s = stairData(reading, pat, -1, 0.012), last = -1, i;
    // Handykameras stauchen die Lichter (Tonkurve, Smart HDR). Deshalb nicht den absoluten Abstand zum Weiss
    // bewerten, sondern das Verhaeltnis der Stufen zueinander: Eine glatte Kamerakurve skaliert alle Stufen
    // gleich, ein clippender Beamer laesst die hellen Stufen gegenueber Stufe 1 einbrechen.
    function expct(level) { return 1 - Math.pow(level / 255, 2.2); }
    var k = s.d[0] / expct(s.levels[0]), unres = 0, v = [];
    for (i = 0; i < s.d.length; i++) {
      var want = k * expct(s.levels[i]);
      if (want < 2.5 * s.T) { v.push(true); unres++; continue; }      // fuer die Kamera zu fein: nicht bestrafen
      v.push(s.d[i] >= 0.5 * want);
    }
    // Hebt sich selbst Stufe 1 (92 %) kaum ab, clippt der Beamer stark: dann die direkte Sichtbarkeit nehmen
    if (s.d[0] < 4 * s.T) { v = s.vis; unres = 0; }
    for (i = 0; i < v.length; i++) { if (v[i]) last = i; else break; }
    var info = 'Erhalten: Stufe 1 bis ' + (last + 1) + ' von 8' + (unres ? ' (' + unres + ' Stufen für die Kamera zu fein)' : '') +
      '.\nZiel: mindestens bis Stufe 6 (' + pct(s.levels[5]) + ').\n' +
      'Unterschied zum Weiß: ' + s.con.map(function (x) { return fmt(x * 100) + ' %'; }).join(' / ');
    s.vis = v;
    var res = { viz: { type: 'steps', kind: 'white', levels: s.levels, vis: v }, metric: { last: last } };
    function out(verdict, head, text, gauge, sum) {
      res.verdict = verdict; res.head = head; res.details = text + '\n\n' + info; res.gauge = gauge; res.summary = sum; return res;
    }
    if (s.surroundMax > 251) res.camClip = true;
    if (res.camClip) return out('info', 'Kamera überbelichtet', 'Das Weiß ist für die Kamera zu hell. Näher heran, sodass das Testbild das Kamerabild fast ganz ausfüllt. Dann belichtet die Kamera auf das Weiß und nicht auf die dunkle Wand daneben.', null, '');
    // Kanalweise: schneidet eine Grundfarbe frueher ab? (Stufe 4 = 247)
    var dc = s.dc[3], mx = Math.max(dc[0], dc[1], dc[2]), names = ['Rot', 'Grün', 'Blau'], clipped = [];
    if (mx > 2 * s.T) for (var c = 0; c < 3; c++) if (dc[c] < 0.35 * mx) clipped.push(names[c]);
    var clipKey = { Rot: 'gainR', 'Grün': 'gainG', Blau: 'gainB' };
    if (last < 2) res.todo = [todo('contrast', -1, 5)];
    else if (last < 4) res.todo = [todo('contrast', -1, 3)];
    else if (last < 5) res.todo = [todo('contrast', -1, 1)];
    else if (clipped.length) res.todo = [todo(clipKey[clipped[0]], -1, 2)];
    var clipText = clipped.length ? '\nAchtung: ' + clipped.join(' und ') + ' schneidet früher ab. Dann im 2-Punkt-Weißabgleich den ' + clipped[0] + '-Gain etwas senken.' : '';
    if (last < 2) return out('down', 'Kontrast deutlich senken', 'Helle Details brennen aus (schon Stufe ' + (last + 2) + ' verschwindet).' + clipText, 0.9, 'Weiß clippt stark');
    if (last < 4) return out('down', 'Kontrast senken', 'Die hellen Stufen ab Stufe ' + (last + 2) + ' verschwinden im Weiß.' + clipText, 0.55, 'Weiß clippt');
    if (last < 5) return out('down', 'Kontrast leicht senken', 'Stufe 6 (' + pct(s.levels[5]) + ') verschwindet noch.' + clipText, 0.25, 'leicht zu hoch');
    if (clipped.length) return out('down', clipped[0] + '-Gain leicht senken', 'Die Graustufen passen, aber eine Farbe clippt.' + clipText, 0.2, 'Farbkanal clippt');
    var maxTip = 'Für das hellste Bild: Kontrast schrittweise erhöhen, bis ▼ erscheint, dann einen Schritt zurück.';
    if (last >= 7) return out('ok', 'Kontrast passt', 'Es ist noch Luft nach oben. ' + maxTip, -0.2, 'passt (Luft nach oben)');
    return out('ok', 'Kontrast passt', 'Helle Details bleiben erhalten. ' + maxTip, 0, 'passt');
  }

  /* ------------------------------------------------------------ Kamerakurve */
  // Handykameras haben keine sRGB-Kurve: Schatten werden angehoben, Lichter gestaucht (Smart HDR & Co.).
  // Die Graustufen aus Schritt 3 (Codewerte 26..230 bekannt) zeigen, wie diese Kamera Helligkeit abbildet.
  // Daraus wird eine Tabelle Kamerawert -> Signalwert, die Farbe und Weisspunkt kamera-unabhaengig macht.
  function camCurve(reading, pat) {
    var by = {};
    reading.rows.forEach(function (row, ri) {
      function add(c, level) { (by[level] = by[level] || []).push(c); }
      row.patches.forEach(function (p, i) { add(p, pat.rows[ri].patches[i].level); });
      row.gaps.forEach(function (q) { add(q, 128); });
    });
    var pts = Object.keys(by).map(Number).sort(function (a, b) { return a - b; }).map(function (lv) {
      var l = by[lv];
      return [lv, mean(l.map(function (c) { return c[0]; })), mean(l.map(function (c) { return c[1]; })), mean(l.map(function (c) { return c[2]; }))];
    });
    for (var ch = 1; ch <= 3; ch++) for (var i = 1; i < pts.length; i++) if (pts[i][ch] <= pts[i - 1][ch]) return null;  // nicht monoton: unbrauchbar
    return { pts: pts };
  }
  // Kamerawert -> lineares Signal (wie GAMMA), ueber die Kurve des Kanals ch (0 R, 1 G, 2 B)
  function curveLin(cc, code, ch) {
    var p = cc.pts, k = ch + 1, n = p.length, lv;
    if (code <= p[0][k]) lv = p[0][0] * Math.max(0, code) / p[0][k];                  // unterhalb: linear zur Null
    else if (code >= p[n - 1][k]) lv = p[n - 1][0] + (p[n - 1][0] - p[n - 2][0]) * (code - p[n - 1][k]) / (p[n - 1][k] - p[n - 2][k]);
    else for (var i = 1; i < n; i++) if (code <= p[i][k]) { lv = p[i - 1][0] + (p[i][0] - p[i - 1][0]) * (code - p[i - 1][k]) / (p[i][k] - p[i - 1][k]); break; }
    return Math.pow(Math.max(0, lv) / 255, GAMMA);
  }

  /* ------------------------------------------------------------ Farbtemperatur */
  function evalGrey(reading, pat, opts) {
    var items = [], gc = camCurve(reading, pat);
    function L(v) { return gc ? curveLin(gc, v, 1) : lin(v); }   // Gruen-Kurve fuer alle Kanaele
    reading.rows.forEach(function (row, ri) {
      function add(c, level) {
        var g = L(c[1]); if (g <= 0) return;
        items.push({ level: level, r: L(c[0]) / g, b: L(c[2]) / g });
      }
      row.patches.forEach(function (p, i) { add(p, pat.rows[ri].patches[i].level); });
      row.gaps.forEach(function (q) { add(q, 128); });
    });
    function avg(f, key) { return mean(items.filter(f).map(function (it) { return it[key]; })); }
    var hi = function (it) { return it.level >= 150; }, lo = function (it) { return it.level >= 45 && it.level <= 80; };
    var rh = avg(hi, 'r'), bh = avg(hi, 'b'), rl = avg(lo, 'r'), bl = avg(lo, 'b');
    var trR = rl / rh, trB = bl / bh, trackTol = 0.07;
    var track = '';
    if (Math.abs(trR - 1) > trackTol || Math.abs(trB - 1) > trackTol) {
      var parts = [];
      if (trR > 1 + trackTol) parts.push('mehr Rot'); if (trR < 1 - trackTol) parts.push('weniger Rot');
      if (trB > 1 + trackTol) parts.push('mehr Blau'); if (trB < 1 - trackTol) parts.push('weniger Blau');
      track = 'Dunkle Grautöne haben ' + parts.join(' und ') + ' als helle. Das korrigiert der Offset (Bias) im 2-Punkt-Weißabgleich: ' +
        (trR > 1 + trackTol ? 'Rot-Offset senken. ' : trR < 1 - trackTol ? 'Rot-Offset erhöhen. ' : '') +
        (trB > 1 + trackTol ? 'Blau-Offset senken.' : trB < 1 - trackTol ? 'Blau-Offset erhöhen.' : '');
    }
    var offTodo = [];
    function offStep(tr, key) {
      if (Math.abs(tr - 1) > trackTol) offTodo.push(todo(key, tr > 1 ? -1 : 1, Math.abs(tr - 1) / 0.04));
    }
    offStep(trR, 'offsetR'); offStep(trB, 'offsetB');
    var trackInfo = 'Gleichmäßigkeit dunkel/hell: Rot ' + fmt(trR, 2) + ', Blau ' + fmt(trB, 2) + ' (ideal 1,00)';
    // Ausleuchtung: die 10 grauen Luecken (alle 50 %) verteilt ueber das Bild
    var gl = [], gr = [];
    reading.rows.forEach(function (row) {
      row.gaps.forEach(function (q, i) {
        var l = [lin(q[0]), lin(q[1]), lin(q[2])];
        gl.push(Ylin(q));
        if (i === 0) gr.push({ side: -1, r: l[0] / l[1], b: l[2] / l[1] });
        if (i === row.gaps.length - 1) gr.push({ side: 1, r: l[0] / l[1], b: l[2] / l[1] });
      });
    });
    var uni = Math.min.apply(null, gl) / Math.max.apply(null, gl);
    function sideAvg(sd, k) { return mean(gr.filter(function (g) { return g.side === sd; }).map(function (g) { return g[k]; })); }
    var lrR = sideAvg(1, 'r') / sideAvg(-1, 'r'), lrB = sideAvg(1, 'b') / sideAvg(-1, 'b');
    trackInfo += '\nAusleuchtung (dunkelste/hellste Stelle): ' + Math.round(uni * 100) + ' %' +
      (uni < 0.75 ? ' (eher ungleichmäßig; teils auch Randabdunklung der Handykamera)' : '') +
      (Math.abs(lrR - 1) > 0.08 || Math.abs(lrB - 1) > 0.08 ? '\nFarbton links und rechts unterschiedlich: Wand/Leinwand prüfen (farbige Wand, Licht von einer Seite).' : '');
    var res = { viz: { type: 'wb', r: rh, b: bh, locked: !!opts.wbLocked }, metric: { r: rh, b: bh, trR: trR, trB: trB }, gaugeLabels: ['kühl', 'D65', 'warm'] };

    if (!opts.wbLocked) {
      res.viz.r = null; res.viz.b = null;
      res.verdict = track ? 'info' : 'ok';
      res.head = track ? 'Graustufen ungleichmäßig' : 'Graustufen gleichmäßig';
      res.details = (track ? track + '\n\n' : 'Dunkle und helle Grautöne haben denselben Farbton. ') +
        'Den Weißpunkt selbst kann dieser Browser nicht messen, weil sich der Weißabgleich der Kamera nicht sperren lässt (z. B. Safari auf dem iPhone). ' +
        'Stell die Farbtemperatur auf „D65“, das ist bei deinem Beamer ab Werk nah an der Norm. Für die Feinabstimmung des Weißpunkts: Chrome auf einem Android-Handy.\n\n' + trackInfo;
      res.gauge = null; res.summary = track ? 'D65, Graustufen ungleichmäßig' : 'D65, Graustufen gleichmäßig';
      if (offTodo.length) res.todo = offTodo;
      return res;
    }
    // Toleranz bewusst grosszuegig: Handykameras sehen schmalbandiges Laserlicht nicht exakt wie das Auge
    // (Tests des Apple-TV-Farbabgleichs zeigen typische Verschiebungen ins Blaeuliche).
    var dr = rh - 1, db = bh - 1, tol = 0.06;
    var gR = Math.pow(rh, -1 / GAMMA), gB = Math.pow(bh, -1 / GAMMA), m = Math.max(gR, 1, gB);
    function p(x) { var v = Math.round((x / m - 1) * 100); return v === 0 ? '±0 %' : '−' + Math.abs(v) + ' %'; }
    var gains = 'Gain-Korrektur (2-Punkt-Weißabgleich, nur absenken): Rot ' + p(gR) + ', Grün ' + p(1) + ', Blau ' + p(gB) + '.\nIn kleinen Schritten ändern und die Anzeige beobachten.';
    var gainTodo = [];
    [['gainR', gR], ['gainG', 1], ['gainB', gB]].forEach(function (g) {
      var cut = 1 - g[1] / m;                       // nur absenken: die staerkste Farbe bleibt stehen
      if (cut >= GAIN_PER_CLICK * 0.75) gainTodo.push(todo(g[0], -1, cut / GAIN_PER_CLICK));
    });
    var info = 'Rot/Grün ' + fmt(rh, 2) + ' · Blau/Grün ' + fmt(bh, 2) + ' (ideal 1,00)\n' + trackInfo;
    var warmth = clamp((dr - db) * 4, -1, 1);
    res.gauge = warmth;
    function out(verdict, head, text, sum) {
      res.verdict = verdict; res.head = head; res.details = text + (track ? '\n\n' + track : '') + '\n\n' + info; res.summary = sum; return res;
    }
    if (Math.abs(dr) < tol && Math.abs(db) < tol) {
      if (offTodo.length) res.todo = offTodo;
      return out(track ? 'info' : 'ok', 'Weißpunkt passt (D65)', 'Weiß ist neutral.', 'D65 passt');
    }
    res.todo = gainTodo.concat(offTodo);
    var head, sum;
    if (db - dr > 0.05) { head = 'Zu kühl (bläulich)'; sum = 'zu kühl'; }
    else if (dr - db > 0.05) { head = 'Zu warm (rötlich)'; sum = 'zu warm'; }
    else if (dr < 0 && db < 0) { head = 'Grünstich'; sum = 'Grünstich'; }
    else if (dr > 0 && db > 0) { head = 'Magentastich'; sum = 'Magentastich'; }
    else if (Math.abs(dr) >= Math.abs(db)) { head = dr > 0 ? 'Leichter Rotstich' : 'Zu wenig Rot'; sum = head; }
    else { head = db > 0 ? 'Leichter Blaustich' : 'Zu wenig Blau'; sum = head; }
    return out(head.indexOf('Zu ') === 0 ? (dr > db ? 'down' : 'up') : 'info', head,
      'Zuerst Farbtemperatur „D65“ wählen. Bleibt eine Abweichung:\n' + gains, sum);
  }

  /* ------------------------------------------------------------ Farbe (Saettigung, Farbton) */
  function evalColor(reading, pat, opts) {
    var acc = { Bb: 0, Bc: 0, Bm: 0, Rr: 0, Rm: 0, Ry: 0 }, n = 0, camClip = false;
    // Mit Kamerakurve aus Schritt 3: Kamerawerte zurueck in Signalwerte. Der graue Hintergrund (128) gleicht
    // Belichtung und Weissabgleich zwischen Schritt 3 und 4 aus.
    var cc = opts && opts.curve, refs = reading.rows[0].refs, f = [1, 1, 1];
    if (cc && refs) {
      for (var q = 0; q < 3; q++) {
        var m = mean(refs.map(function (c) { return curveLin(cc, c[q], q); }));
        f[q] = m > 0 ? Math.pow(128 / 255, GAMMA) / m : 1;
      }
    } else cc = null;
    function toLin(v, q) { return cc ? curveLin(cc, v, q) * f[q] : lin(v); }
    reading.rows.forEach(function (row, ri) {
      var names = pat.rows[ri].stripes.map(function (s) { return s.name; });
      var L = row.stripes.map(function (c) { if (Math.max(c[0], c[1], c[2]) > 250) camClip = true; return [toLin(c[0], 0), toLin(c[1], 1), toLin(c[2], 2)]; });
      function nb(i, name) { return names[i - 1] === name ? i - 1 : names[i + 1] === name ? i + 1 : -1; }
      var iB = names.indexOf('B'), iC = names.indexOf('C'), iM = names.indexOf('M'), iR = names.indexOf('R'), iY = names.indexOf('Y');
      var gC = nb(iC, 'G'), gY = nb(iY, 'G');
      // Blau-Kanal: Blau, Cyan und Magenta haben dasselbe Blau (191). Uebersprechen aus den Nachbarn abziehen.
      acc.Bb += L[iB][2]; acc.Bc += L[iC][2] - L[gC][2]; acc.Bm += L[iM][2] - L[iR][2];
      // Rot-Kanal: Rot, Magenta und Gelb haben dasselbe Rot (191).
      acc.Rr += L[iR][0]; acc.Rm += L[iM][0] - L[iB][0]; acc.Ry += L[iY][0] - L[gY][0];
      n++;
    });
    Object.keys(acc).forEach(function (k) { acc[k] /= n; });
    var res = { viz: { type: 'color' }, metric: { camClip: camClip } };
    if (camClip) {
      res.verdict = 'info'; res.head = 'Kamera übersteuert'; res.gauge = null; res.summary = ''; res.camClip = true;
      res.details = 'Die Farbfelder sind für die Kamera zu hell, so lässt sich die Sättigung nicht messen. Näher heran, sodass das Testbild das Kamerabild fast ganz ausfüllt. Dann belichtet die Kamera richtig.';
      return res;
    }
    if (acc.Bc <= 0.05 * acc.Bb || acc.Bm <= 0.05 * acc.Bb || acc.Rm <= 0.05 * acc.Rr || acc.Ry <= 0.05 * acc.Rr) {
      res.verdict = 'info'; res.head = 'Messung unsicher'; res.gauge = null; res.summary = '';
      res.details = 'Die Farbfelder lassen sich nicht sauber trennen. Handy ruhiger halten, näher heran oder Raumlicht dimmen.';
      return res;
    }
    var eB = Math.log(acc.Bb / ((acc.Bc + acc.Bm) / 2)), eR = Math.log(acc.Rr / ((acc.Rm + acc.Ry) / 2));
    var dkB = eB * 191 / (GAMMA * 88.6), dkR = eR * 191 / (GAMMA * 75.2), dk = (dkB + dkR) / 2;
    var eT = Math.log(acc.Bc / acc.Bm), theta = (eT * 191 / GAMMA + 96 * dk) / 338, deg = theta * 180 / Math.PI;
    res.metric = { sat: dk, satB: dkB, satR: dkR, tint: deg };
    res.viz = { type: 'color', sat: dk, tint: deg };
    var pctS = Math.round(dk * 100);
    var info = 'Sättigung: ' + (pctS > 0 ? '+' : '') + pctS + ' % (Blau ' + signed(dkB * 100, 0) + ' %, Rot ' + signed(dkR * 100, 0) + ' %)\n' +
      'Farbton: ' + signed(deg, 1) + '° (ideal 0°)';
    var tintText = '';
    if (Math.abs(deg) > 3) {
      tintText = '\n\nFarbton weicht ab: Hauttöne wirken eher ' + (deg > 0 ? 'grünlich/gelblich' : 'rötlich/magenta') +
        '. Optional im Color Tuner beim Hautton den Farbton anpassen (siehe Anweisung oben).';
    }
    var gamutText = Math.abs(dkB - dkR) > 0.1 ? '\n\nRot und Blau weichen unterschiedlich stark ab. Prüfe zuerst, ob „Farbraum“ auf Auto steht und kein „Lebendig“-Modus aktiv ist.' : '';
    var clipText = '';
    res.gauge = clamp(dk * 5, -1, 1);
    var tintTodo = Math.abs(deg) > 3 ? [todo('hueFlesh', deg > 0 ? 1 : -1, Math.abs(deg) / 3, true)] : [];
    function out(verdict, head, text, sum) {
      res.verdict = verdict; res.head = head; res.details = text + tintText + gamutText + clipText + '\n\n' + info; res.summary = sum; return res;
    }
    if (Math.abs(dk) < 0.04) {
      // Gesamtsaettigung passt. Weichen Rot und Blau unterschiedlich ab: Feinarbeit in der Farbabstimmung (optional)
      var fine = [];
      [['satRed', dkR], ['satBlue', dkB]].forEach(function (c) {
        if (Math.abs(c[1]) >= 0.06) fine.push(todo(c[0], c[1] > 0 ? -1 : 1, Math.abs(c[1]) / SAT_PER_CLICK, true));
      });
      res.todo = fine.concat(tintTodo);
      return out('ok', 'Sättigung passt', 'Die Farben sind so kräftig wie vorgesehen.', 'passt (' + (pctS > 0 ? '+' : '') + pctS + ' %)');
    }
    res.todo = [todo('saturation', dk > 0 ? -1 : 1, Math.abs(dk) / SAT_PER_CLICK)].concat(tintTodo);
    var strong = Math.abs(dk) >= 0.12;
    if (dk > 0) return out('down', strong ? 'Sättigung deutlich senken' : 'Sättigung etwas senken', 'Farben sind um ca. ' + pctS + ' % übersättigt.', 'zu kräftig (+' + pctS + ' %)');
    return out('up', strong ? 'Sättigung deutlich erhöhen' : 'Sättigung etwas erhöhen', 'Farben sind um ca. ' + Math.abs(pctS) + ' % zu blass.', 'zu blass (' + pctS + ' %)');
  }

  /* ------------------------------------------------------------ Verdeckung */
  // Ist ein Teil des Testbilds verdeckt (eingeblendetes Beamer-Menue, Person, Gegenstand)?
  // Alle Luecken eines Testbilds haben denselben Sollwert und duerfen sich nur sanft unterscheiden
  // (Randabfall, Verlauf). Oben und unten stehen dieselben Farbstreifen, nur gespiegelt.
  function occluded(reading, pat) {
    var gapMeans = [], ri, i, k;
    for (ri = 0; ri < reading.rows.length; ri++) {
      var row = reading.rows[ri];
      if (!row.gaps) continue;
      var g = row.gaps.map(Y), m = mean(g);
      for (i = 0; i + 2 < g.length; i++) if (Math.abs(g[i] - 2 * g[i + 1] + g[i + 2]) > 0.15 * m + 5) return true;
      gapMeans.push(m);
    }
    if (gapMeans.length === 2) {
      var a = gapMeans[0], b = gapMeans[1];
      if (Math.abs(a - b) > 6 && Math.max(a, b) > 1.6 * Math.min(a, b)) return true;
    }
    var sr = [], sd = [];
    for (ri = 0; ri < reading.rows.length; ri++) if (reading.rows[ri].stripes) { sr.push(reading.rows[ri].stripes); sd.push(pat.rows[ri].stripes); }
    function on(c, col) { var s = 0; for (var q = 0; q < 3; q++) if (col[q] > 0) s += lin(c[q]); return s; }
    for (ri = 0; ri < sr.length; ri++) {
      for (i = 0; i < sr[ri].length; i++) {       // jede Grundfarbe muss deutlich ueber den ausgeschalteten Kanaelen liegen
        var c = sr[ri][i], col = sd[ri][i].color, lo = 1e9, hi = 0;
        for (k = 0; k < 3; k++) { var l = lin(c[k]); if (col[k] > 0) lo = Math.min(lo, l); else hi = Math.max(hi, l); }
        if (lo < 1.5 * hi + 0.004) return true;
      }
    }
    if (sr.length === 2) {
      for (i = 0; i < sr[0].length; i++) {
        var best = -1, bd = 1e9;
        for (k = 0; k < sr[1].length; k++) {
          if (sd[1][k].name !== sd[0][i].name) continue;
          var dx = Math.abs(sd[1][k].rect[0] - sd[0][i].rect[0]);
          if (dx < bd) { bd = dx; best = k; }
        }
        if (best < 0) continue;
        var e1 = on(sr[0][i], sd[0][i].color), e2 = on(sr[1][best], sd[1][best].color);
        if (Math.max(e1, e2) > 1.6 * Math.min(e1, e2)) return true;
      }
    }
    return false;
  }

  /* ------------------------------------------------------------ QR-Erkennung */
  // Zweiter Versuch mit angehobenem Kontrast hilft bei sehr dunklen Testbildern.
  var boostBuf = null;
  function remap(img, lo, hi) {
    var d = img.data, n = d.length, k = 255 / Math.max(1, hi - lo);
    if (!boostBuf || boostBuf.length !== n) boostBuf = new Uint8ClampedArray(n);
    for (var j = 0; j < n; j += 4) {
      var v = (d[j] + d[j + 1] + d[j + 2]) / 3, o = v <= lo ? 0 : v >= hi ? 255 : (v - lo) * k;
      boostBuf[j] = boostBuf[j + 1] = boostBuf[j + 2] = o; boostBuf[j + 3] = 255;
    }
    return boostBuf;
  }
  function detect(img, jsQR) {
    var opt = { inversionAttempts: 'dontInvert' }, W = img.width, H = img.height;
    var c = jsQR(img.data, W, H, opt);
    if (c) return c;
    var d = img.data, sum = 0, cnt = 0;
    for (var i = 0; i < d.length; i += 64) { sum += d[i] + d[i + 1] + d[i + 2]; cnt += 3; }
    var m = sum / cnt;
    // 1) dunkles, flaues Bild: unteren Bereich spreizen
    c = jsQR(remap(img, Math.max(2, m * 0.6), Math.max(m * 0.6 + 8, m * 2.2)), W, H, opt);
    if (c) return c;
    // 2) ueberstrahlter Marker (dunkle Module "zugelaufen"): oberen Bereich spreizen
    return jsQR(remap(img, 170, 250), W, H, opt);
  }

  function evaluate(pat, reading, opts) {
    opts = opts || {};
    switch (pat.key) {
      case 'black': return evalBlack(reading, pat);
      case 'white': return evalWhite(reading, pat);
      case 'grey': return evalGrey(reading, pat, opts);
      case 'color': return evalColor(reading, pat, opts);
    }
    return null;
  }

  var api = { lin: lin, Y: Y, locate: locate, sampleRect: sampleRect, read: read, average: average,
              evaluate: evaluate, detect: detect, occluded: occluded, camCurve: camCurve, fmt: fmt };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.RGBT = api;
})(this);
