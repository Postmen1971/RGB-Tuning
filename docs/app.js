/* RGB-Tuning Handy-Seite: Ablauf, Kamera und Anzeige.
 * Messlogik: measure.js (window.RGBT) · Profile und Texte: profiles.js */
'use strict';

var $ = function (id) { return document.getElementById(id); };
var M = window.RGBT;
var KEY = 'rgbt.v2.';
var LAYOUT_VERSION = 3;
var ARROW = { ok: '✓ ', up: '▲ ', down: '▼ ', info: '', plain: '' };
var COLOR = { ok: '#66bb6a', up: '#ffb74d', down: '#ffb74d', info: '#8ab4f8', plain: '#ffffff' };
var GAUGE_LABELS = { 1: ['zu dunkel', 'ideal', 'zu hell'], 2: ['Luft nach oben', 'ideal', 'zu hoch'],
                     3: ['kühl', 'D65', 'warm'], 4: ['blass', 'ideal', 'zu kräftig'] };
var STEPS = 6;

var S = {
  profile: null, layout: null, screen: 'intro', prevScreen: 'intro',
  stream: null, track: null, caps: {}, wbWanted: 0, wbLocked: false, ev: 0,
  current: -1, since: 0, readings: [], prevH: null, goodH: null, goodT: 0, goodRead: null,
  lastSeen: 0, movingSince: 0, occlSince: 0, eyeSince: 0,
  cand: '', candN: 0, shown: null, okSince: 0,
  results: {}, done: {}, notesProfile: null
};

var video = $('video'), ov = $('ov'), octx = ov.getContext('2d');
var work = document.createElement('canvas'), wctx = work.getContext('2d', { willReadFrequently: true });

/* ------------------------------------------------------------ Hilfen */
function load(k) { try { return JSON.parse(localStorage.getItem(KEY + k)); } catch (e) { return null; } }
function save(k, v) { try { localStorage.setItem(KEY + k, JSON.stringify(v)); return true; } catch (e) { return false; } }
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; });
}
function li(html) { return '<li>' + html + '</li>'; }        // Texte aus profiles.js enthalten bewusst <b>
function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }
function signed(v, d) {
  var a = Math.abs(v), zero = Number(a.toFixed(d)) === 0;
  return (zero ? '±' : v > 0 ? '+' : '−') + M.fmt(a, d);
}
function menuPath(key) { var m = MENU[key]; return m ? m.path.concat([m.item]) : []; }
// Anweisung als Kasten: Menüweg, dann „◀ 3× drücken (Wert senken)“
function todoHtml(list) {
  if (!list || !list.length) return '';
  var req = list.filter(function (t) { return !t.optional; }), opt = list.filter(function (t) { return t.optional; });
  function one(t, nr) {
    var m = MENU[t.key]; if (!m) return '';
    var p = menuPath(t.key), word = t.dir > 0 ? (m.up || 'Wert erhöhen') : (m.down || 'Wert senken');
    return '<div class="todo"><div class="path">' + (nr ? '<span class="nr">' + nr + '</span>' : '') +
      p.slice(0, -1).map(esc).join(' › ') + ' › <b>' + esc(p[p.length - 1]) + '</b></div>' +
      '<div class="act">' + (t.dir > 0 ? '▶' : '◀') + ' ' + t.clicks + '× drücken <span>' + esc(word) + '</span></div></div>';
  }
  var h = '';
  req.forEach(function (t, i) { h += one(t, req.length > 1 ? i + 1 : 0); });
  if (opt.length) {
    h += '<div class="optHead">' + (req.length ? 'Danach optional, für Feinarbeit:' : 'Optional, für Feinarbeit:') + '</div>';
    opt.forEach(function (t) { h += one(t, 0); });
  }
  return h + '<div class="todoNote">Danach kurz warten: Die Seite misst neu und sagt dir, ob noch Klicks fehlen.</div>';
}
function each(list, fn) { Array.prototype.forEach.call(list, fn); }
function patById(id) {
  if (!S.layout) return null;
  for (var i = 0; i < S.layout.patterns.length; i++) if (S.layout.patterns[i].id === id) return S.layout.patterns[i];
  return null;
}
function show(screen) {
  ['intro', 'measure', 'notes'].forEach(function (s) { $(s).hidden = s !== screen; });
  if (screen !== S.screen) S.prevScreen = S.screen;
  S.screen = screen;
  window.scrollTo(0, 0);
}

/* ------------------------------------------------------------ Startseite */
function buildIntro() {
  var html = '';
  Object.keys(PROFILES).forEach(function (k) {
    var p = PROFILES[k];
    html += '<button class="card" data-p="' + k + '"><span class="ic">' + p.icon + '</span><span class="nm">' + esc(p.name) +
            '</span><span class="sb">' + esc(p.sub) + '</span></button>';
  });
  $('cards').innerHTML = html;
  each($('cards').children, function (b) { b.onclick = function () { pickProfile(b.getAttribute('data-p'), true); }; });
  $('commonList').innerHTML = COMMON_PREP.map(li).join('');
  $('tipList').innerHTML = TIPS.map(li).join('');
  var last = load('profile');
  if (last && PROFILES[last]) pickProfile(last, false);
}

function pickProfile(k, scroll) {
  if (S.profile !== k) {             // anderer Bildmodus: neu messen. Laufende Sitzung (letzte 6 h) weiterführen
    S.results = {}; S.done = {};
    var old = load('results.' + k) || {}, fresh = Date.now() - 6 * 3600e3;
    Object.keys(old).forEach(function (i) { if (old[i] && old[i].date > fresh) S.results[i] = old[i]; });
  }
  S.profile = k;
  save('profile', k);
  each($('cards').children, function (b) { b.classList.toggle('sel', b.getAttribute('data-p') === k); });
  var p = PROFILES[k];
  $('prepTitle').textContent = 'Vorbereitung: ' + p.name;
  $('prepList').innerHTML = p.prep.map(li).join('');
  $('prep').hidden = false;
  $('start').textContent = S.stream ? 'Weiter messen' : 'Kamera starten';
  if (scroll && $('prep').scrollIntoView) $('prep').scrollIntoView({ behavior: 'smooth', block: 'start' });
  renderPills();
}

/* ------------------------------------------------------------ Kamera */
function startCamera() {
  $('err').textContent = '';
  if (!S.layout) { $('err').textContent = 'Die Seite lädt noch. Bitte einen Moment warten oder neu laden.'; return; }
  if (S.stream) { show('measure'); renderStep(); return; }
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    $('err').textContent = 'Dieser Browser erlaubt keinen Kamerazugriff. Bitte Safari (iPhone) oder Chrome (Android) verwenden.';
    return;
  }
  $('start').disabled = true;
  navigator.mediaDevices.getUserMedia({
    audio: false,
    video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } }
  }).then(function (stream) {
    S.stream = stream;
    S.track = stream.getVideoTracks()[0];
    video.srcObject = stream;
    var pr = video.play(); if (pr && pr.catch) pr.catch(function () {});
    setupCamera();
    keepAwake();
    $('start').textContent = 'Weiter messen';
    show('measure');
    renderStep();
    loop();
  }).catch(function (e) {
    var n = e && e.name;
    $('err').textContent = n === 'NotAllowedError' || n === 'SecurityError'
      ? 'Der Kamerazugriff wurde abgelehnt. Erlaube ihn für diese Seite und lade sie neu.\niPhone: Einstellungen → Apps → Safari → Kamera.\nAndroid/Chrome: Schloss-Symbol neben der Adresse → Berechtigungen.'
      : n === 'NotFoundError' || n === 'OverconstrainedError' ? 'Keine passende Kamera gefunden.'
      : n === 'NotReadableError' ? 'Die Kamera wird gerade von einer anderen App benutzt. Diese schließen und erneut versuchen.'
      : 'Kamera nicht verfügbar: ' + (e && e.message ? e.message : e);
  }).then(function () { $('start').disabled = false; });
}

// Android/Chrome: Weißabgleich fest auf 6500 K (D65). Safari kann das nicht, dann misst die Seite nur relativ.
function setupCamera() {
  var c = {};
  try { c = S.track.getCapabilities ? S.track.getCapabilities() : {}; } catch (e) { c = {}; }
  S.caps = c || {};
  if (S.caps.whiteBalanceMode && S.caps.whiteBalanceMode.indexOf('manual') >= 0 && S.caps.colorTemperature) {
    S.wbWanted = clamp(6500, S.caps.colorTemperature.min, S.caps.colorTemperature.max);
  }
  applyCam();
}
function applyCam() {
  var adv = [];       // getrennte Sätze: was ein Gerät nicht kann, wird einzeln übersprungen
  if (S.wbWanted) adv.push({ whiteBalanceMode: 'manual', colorTemperature: S.wbWanted });
  if (S.caps.exposureCompensation) adv.push({ exposureCompensation: S.ev });
  if (!adv.length) { camInfo(); return; }
  S.track.applyConstraints({ advanced: adv }).then(checkCam, checkCam);
}
function checkCam() {
  var st = {};
  try { st = S.track.getSettings ? S.track.getSettings() : {}; } catch (e) { st = {}; }
  S.wbLocked = !!S.wbWanted && st.whiteBalanceMode === 'manual';
  camInfo(st);
}
function camInfo(st) {
  st = st || {};
  var t = S.wbLocked ? 'Weißabgleich fest ' + Math.round(st.colorTemperature || S.wbWanted) + ' K' : 'Weißabgleich automatisch';
  if (S.ev) t += ' · Belichtung ' + signed(S.ev, 1) + ' EV';
  $('camInfo').textContent = t;
}
function setEv(ev) {
  var c = S.caps.exposureCompensation;
  if (!c) return false;
  var step = c.step || 0.1;
  ev = Math.round(clamp(ev, c.min, c.max) / step) * step;
  if (Math.abs(ev - S.ev) < 1e-6) return false;
  S.ev = ev;
  applyCam();
  return true;
}
// Kamera übersteuert (Weiß- oder Farbbild): Belichtungskorrektur senken, wo der Browser das erlaubt
function lowerExposure(now) {
  var c = S.caps.exposureCompensation;
  if (!c || S.ev <= c.min + 1e-6) return false;
  if (!setEv(S.ev - Math.max(c.step || 0.1, 0.67))) return false;
  S.readings = []; S.since = now + 400; S.cand = ''; S.candN = 0; S.goodRead = null;
  setStatus('Kamera zu hell, Belichtung wird angepasst …');
  return true;
}

var wakeLock = null;
function keepAwake() {
  if (!navigator.wakeLock || !navigator.wakeLock.request) return;
  navigator.wakeLock.request('screen').then(function (l) { wakeLock = l; }, function () {});
}
document.addEventListener('visibilitychange', function () {
  if (document.visibilityState === 'visible' && S.stream) {
    keepAwake();
    var pr = video.play(); if (pr && pr.catch) pr.catch(function () {});
  }
});

/* ------------------------------------------------------------ Messschleife */
var looping = false;
function loop() {
  if (looping) return;
  looping = true;
  (function next() {
    var t0 = Date.now();
    if (S.screen === 'measure' && $('sheet').hidden && document.visibilityState === 'visible') {
      try { tick(t0); } catch (e) { setStatus('Fehler bei der Auswertung: ' + (e && e.message ? e.message : e), true); }
    }
    setTimeout(next, Math.max(30, 120 - (Date.now() - t0)));
  })();
}

function tick(now) {
  if (!S.layout || video.readyState < 2 || !video.videoWidth) return;
  var vw = video.videoWidth, vh = video.videoHeight, sc = Math.min(1, 1280 / Math.max(vw, vh));
  var pw = Math.round(vw * sc), ph = Math.round(vh * sc);
  if (work.width !== pw || work.height !== ph) { work.width = pw; work.height = ph; }
  wctx.drawImage(video, 0, 0, pw, ph);
  var img = wctx.getImageData(0, 0, pw, ph);
  $('turn').hidden = !(vh > vw * 1.05);

  var code = M.detect(img, jsQR), H = null, pat = null, fresh = false;
  var pre = S.layout.prefix || 'RGBT3:';
  if (code && code.data.indexOf('RGBT') === 0 && code.data.indexOf(pre) !== 0) { oldApp(); overlay(null); return; }  // ältere TV-App
  if (code && code.data.indexOf(pre) === 0) {
    pat = patById(parseInt(code.data.slice(pre.length), 10));
    if (!pat) return;
    if (pat.id !== S.current) enterPattern(pat, now);
    H = M.locate(img, code, pat);
    if (!H) return;
    S.lastSeen = now;
    var still = S.prevH && H.shift(S.prevH) < 0.06;     // nur ruhige Bilder messen
    S.prevH = H;
    if (!still) {
      if (!S.movingSince) S.movingSince = now;
      overlay(H, pat, pw, ph, false);
      if (now - S.movingSince > 700) setStatus('Handy ruhig halten …', true);
      return;
    }
    S.movingSince = 0; S.goodH = H; S.goodT = now; fresh = true;
  } else {
    if (code && /^https?:\/\//.test(code.data)) { startImage(now); overlay(null); return; }
    // QR in diesem Bild nicht erkannt (passiert auf dem dunklen Testbild öfter): letzte ruhige Lage kurz weiterverwenden
    pat = patById(S.current);
    if (!pat || !S.goodH || now - S.goodT > 700) { lost(now); overlay(null); return; }
    H = S.goodH;
  }
  overlay(H, pat, pw, ph, true);
  if (!pat.rows) { eyeCheck(pat, now); return; }
  if (H.unitPx < 55) { setStatus('Näher heran: Das Testbild ist im Kamerabild zu klein.', true); return; }
  var r = M.read(img, H, pat);
  if (!r) { setStatus('Das ganze Testbild muss ins Kamerabild, ein Teil liegt außerhalb.', true); return; }
  if (M.occluded(r, pat)) {
    if (!S.occlSince) S.occlSince = now;
    if (now - S.occlSince > 400) setStatus('Testbild teilweise verdeckt. Beamer-Menü schließen (Zurück) oder warten, bis es ausgeblendet ist. Auch Personen oder Gegenstände vor dem Bild stören.', true);
    return;
  }
  S.occlSince = 0;
  if (fresh) S.goodRead = r;
  else if (!S.goodRead || !similar(r, S.goodRead)) return;   // ohne QR nur, wenn sich das Bild nicht verändert hat
  if (now < S.since + 600) { setStatus('Messe …'); return; }
  S.readings.push(r);
  if (S.readings.length > 8) S.readings.shift();
  if (S.readings.length < 4) { setStatus(H.unitPx < 80 ? 'Messe … Für genauere Werte etwas näher heran.' : 'Messe …'); return; }
  var avg = M.average(S.readings);
  // Schritt 3 vermisst nebenbei die Tonkurve dieser Handykamera, Schritt 4 rechnet sie heraus
  if (pat.key === 'grey') { var cc = M.camCurve(avg, pat); if (cc) S.camCurve = cc; }
  var a = M.evaluate(pat, avg, { wbLocked: S.wbLocked, curve: S.camCurve });
  if (a && pat.key === 'color' && !S.camCurve && a.details) a.details += '\n\nTipp: Erst Schritt 3 (Farbtemperatur) messen. Dabei vermisst die Seite die Kamera, die Farbmessung wird dann genauer.';
  if (a) result(pat, a, now);
}

// Zwei Messungen desselben Testbilds unterscheiden sich nur durch Rauschen
function similar(a, b) {
  var s = 0, n = 0;
  a.rows.forEach(function (row, ri) {
    ['stripes', 'patches', 'gaps'].forEach(function (k) {
      if (!row[k]) return;
      row[k].forEach(function (c, i) {
        var d = b.rows[ri][k][i];
        for (var q = 0; q < 3; q++) { s += Math.abs(c[q] - d[q]) / (c[q] + d[q] + 8); n++; }
      });
    });
  });
  return n > 0 && s / n < 0.08;
}

function enterPattern(pat, now) {
  S.current = pat.id; S.since = now; S.readings = []; S.prevH = null; S.goodH = null; S.goodRead = null;
  S.cand = ''; S.candN = 0; S.shown = null; S.okSince = 0; S.stuckSince = 0; S.summaryShown = false; S.occlSince = 0; S.movingSince = 0; S.eyeSince = 0;
  if (S.ev) setEv(0);
  renderStep();
}

function result(pat, a, now) {
  if (a.camClip && lowerExposure(now)) return;
  var key = a.verdict + '|' + a.head;
  S.candN = key === S.cand ? S.candN + 1 : 1;
  S.cand = key;
  // Neues Urteil erst nach 3 gleichen Auswertungen in Folge zeigen, Zahlen des gezeigten Urteils sofort
  if ((S.shown && S.shown.key === key) || S.candN >= 3) {
    a.key = key;
    var changed = !S.shown || S.shown.key !== key;
    S.shown = a;
    if (a.summary) {
      var prev = S.results[pat.id];          // Vorher-Wert: erste Messung dieser Sitzung
      S.results[pat.id] = { verdict: a.verdict, head: a.head, summary: a.summary, t: now, date: Date.now(),
        before: prev ? prev.before : a.summary, beforeOk: prev ? prev.beforeOk : a.verdict === 'ok',
        room: a.room ? a.room.contrast : prev && prev.room, todo: a.verdict === 'ok' ? null : a.todo || null };
      if ((changed || (a.room && !(prev && prev.room))) && S.profile) save('results.' + S.profile, S.results);
    }
    renderResult(pat, a);
  }
  if (!S.shown) { setStatus('Messe …'); return; }
  if (S.shown.verdict === 'ok') {
    if (!S.okSince) S.okSince = now;
    if (now - S.okSince > 2000 && !S.done[pat.id]) {
      S.done[pat.id] = true;
      renderPills();
      if (navigator.vibrate) navigator.vibrate(60);
    }
  } else {
    S.okSince = 0;
    if (S.done[pat.id]) { S.done[pat.id] = false; renderPills(); }
  }
  var v = S.shown.verdict;
  // Gleiches Nicht-OK-Urteil lange unveraendert (Regler am Anschlag?): als bestmoeglich akzeptieren, weiter erlauben
  if (v === 'ok') S.stuckSince = 0;
  else if (!S.stuckSince || S.stuckKey !== S.shown.key) { S.stuckSince = now; S.stuckKey = S.shown.key; }
  if (v !== 'ok' && now - S.stuckSince > 20000) {
    if (!S.done[pat.id]) { S.done[pat.id] = true; renderPills(); }
    setStatus('Ändert sich nichts mehr, weil der Regler schon am Anschlag ist? Dann ist das hier das Bestmögliche. Einfach mit ▶ weitergehen.' +
      (pat.id === 2 ? ' Tipp: Bleibt „Kontrast senken“ trotz Kontrast 0, ist meist die Kamera übersteuert. Näher heran gehen oder die Laser-Helligkeitsstufe 1–2 Stufen senken hilft.' : ''), true);
    return;
  }
  setStatus(v === 'ok' && S.done[pat.id] ? (pat.id < STEPS ? 'Passt. Weiter mit ▶ auf der Fernbedienung.' : 'Passt.')
          : S.shown.todo && S.shown.todo.length && v !== 'ok' ? 'So oft drücken wie angegeben, dann kurz warten.' : '');
}

// Zusammenfassung wie nach Samsungs Kalibrierung: alle Änderungen aus den Schritten 1–4 auf einen Blick
function summaryHtml() {
  var h = '', any = false;
  [1, 2, 3, 4].forEach(function (i) {
    var r = S.results[i], t = STEP_INFO[i] ? STEP_INFO[i].title : 'Schritt ' + i;
    if (!r) { h += '<div class="optHead">' + i + ' · ' + esc(t) + ': noch nicht gemessen</div>'; return; }
    any = true;
    h += '<div class="optHead">' + (r.verdict === 'ok' ? '✓ ' : '') + i + ' · ' + esc(t) + ': ' + esc(r.summary || r.head) + '</div>';
    if (r.verdict !== 'ok' && r.todo) h += todoHtml(r.todo).replace(/<div class="todoNote">[\s\S]*$/, '');
  });
  return any ? '<div class="optHead"><b>Alle Änderungen aus deiner Messung</b></div>' + h +
    '<div class="todoNote">Alles eingestellt? Dann mit OK auf dem Startbild noch einmal den Automatik-Durchlauf starten und prüfen.</div>' : '';
}

function eyeCheck(pat, now) {
  if (pat.key === 'check' && !S.summaryShown) {
    var sh = summaryHtml();
    if (sh) { $('todo').innerHTML = sh; $('todo').hidden = false; S.summaryShown = true; }
  }
  if (!S.eyeSince) S.eyeSince = now;
  setStatus('');
  if (now - S.eyeSince > 3000 && !S.done[pat.id]) { S.done[pat.id] = true; renderPills(); }
}

function lost(now) {
  if (now - S.lastSeen < 1500) return;
  S.prevH = null;
  if (S.current < 0) {
    setHead('plain', 'Kamera auf den Beamer richten');
    setStatus('Die RGB-Tuning-App auf dem Beamer starten. Das ganze Testbild muss ins Kamerabild.');
  } else {
    setStatus('Testbild nicht im Blick. Kamera auf das ganze Testbild richten.', true);
  }
}

/* ------------------------------------------------------------ Anzeige */
function setHead(v, t) { $('head').textContent = (ARROW[v] || '') + t; $('head').style.color = COLOR[v] || '#fff'; }
function setStatus(t, warn) {
  if ($('status').textContent !== (t || '')) $('status').textContent = t || '';
  $('status').className = warn ? 'warn' : '';
}

function renderPills() {
  var h = '';
  for (var i = 1; i <= STEPS; i++) {
    var r = S.results[i], cls = S.done[i] ? 'ok' : r && r.verdict !== 'ok' ? 'todo' : '';
    if (i === S.current) cls += ' cur';
    h += '<span class="' + cls + '">' + i + (S.done[i] ? ' ✓' : '') + '</span>';
  }
  $('pills').innerHTML = h;
}

function renderStep() {
  var id = S.current, pat = patById(id), info = STEP_INFO[id];
  renderPills();
  if (!pat || id < 1) return;
  $('step').textContent = 'Schritt ' + id + ' von ' + STEPS + ' · ' + pat.title;
  setHead(info && info.eye ? 'info' : 'plain', info && info.eye ? info.head : 'Messe …');
  $('gaugeWrap').hidden = true;
  $('viz').innerHTML = '';
  $('beforeAfter').hidden = true;
  $('todo').innerHTML = ''; $('todo').hidden = true;
  $('more').hidden = true;
  $('details').textContent = '';
  var hint = '';
  if (info) {
    if (info.eye) hint = esc(info.text) + (info.menu ? '\n\n<b>Menü:</b> ' + esc(info.menu) : '');
    else hint = '<b>Menü:</b> ' + info.keys.map(function (k) { return esc(menuPath(k).join(' → ')); }).join('\n') + '\n' + esc(info.how);
    var notes = S.profile && PROFILES[S.profile].stepNotes, note = notes && notes[id];
    if (note) hint += '\n\n' + esc(note);
    if (id === 3 && !S.wbLocked) hint += '\n\nDieser Browser kann den Weißabgleich der Kamera nicht festsetzen. Gemessen wird hier nur, ob dunkle und helle Grautöne denselben Farbton haben.';
    hint += id < STEPS ? '\n\nDanach ▶ für den nächsten Schritt.' : '';
  }
  $('menuHint').innerHTML = hint;
  $('menuHint').hidden = !hint;
  var gl = GAUGE_LABELS[id];
  if (gl) for (var i = 0; i < 3; i++) $('gaugeLbl').children[i].textContent = gl[i];
  if (S.shown && pat.rows) renderResult(pat, S.shown);      // z. B. nach dem Merkzettel: letztes Ergebnis wieder zeigen
}

function renderResult(pat, a) {
  setHead(a.verdict, a.head);
  var r = S.results[pat.id], ba = '';
  if (r && r.before && r.before !== a.summary && a.summary) ba = 'Am Anfang: ' + r.before + '  →  jetzt: ' + a.summary;
  $('beforeAfter').textContent = ba; $('beforeAfter').hidden = !ba;
  var room = a.room ? '<div class="room ' + a.room.grade + '"><b>Raumlicht:</b> ' +
    ({ ok: 'dunkel genug', mid: 'etwas Restlicht', low: 'zu hell' })[a.room.grade] + ' · ca. ' + a.room.contrast.toLocaleString('de-DE') + ' : 1</div>' : '';
  if (typeof a.gauge === 'number') {
    $('gaugeWrap').hidden = false;
    $('needle').style.left = (50 + 50 * clamp(a.gauge, -1, 1)) + '%';
  } else $('gaugeWrap').hidden = true;
  $('viz').innerHTML = vizHtml(a.viz) + room;
  var th = todoHtml(a.todo);
  if ($('todo').innerHTML !== th) $('todo').innerHTML = th;
  $('todo').hidden = !th;
  $('details').textContent = a.details || '';
  $('more').hidden = !a.details;
  renderPills();
}

function vizHtml(v) {
  if (!v) return '';
  if (v.type === 'steps') {
    var h = '<div class="stairs">';
    for (var i = 0; i < v.vis.length; i++) h += '<span class="' + (v.vis[i] ? 'on' : '') + '">' + (i + 1) + (v.vis[i] ? ' ●' : ' ○') + '</span>';
    return h + '</div><div class="legend">● sichtbar · ○ unsichtbar · Ziel: ' +
      (v.kind === 'black' ? 'Stufe 1 unsichtbar, ab Stufe 2 oder 3 sichtbar' : 'Stufe 1 bis 6 sichtbar') + '</div>';
  }
  if (v.type === 'wb') return v.r == null ? '' : bar('Rot', (v.r - 1) * 100, 15, 4, '%', 0) + bar('Blau', (v.b - 1) * 100, 15, 4, '%', 0);
  if (v.type === 'color' && typeof v.sat === 'number') return bar('Sättigung', v.sat * 100, 25, 4, '%', 0) + bar('Farbton', v.tint, 12, 3, '°', 1);
  return '';
}
function bar(label, val, range, tol, unit, dec) {
  var pos = 50 + 50 * clamp(val / range, -1, 1), t = 50 * tol / range;
  return '<div class="bar"><span>' + label + '</span><div class="tr"><i class="tol" style="left:' + (50 - t) + '%;width:' + (2 * t) +
    '%"></i><i class="mid"></i><i class="mk" style="left:' + pos + '%"></i></div><span class="v">' + signed(val, dec) + ' ' + unit + '</span></div>';
}

function startImage(now) {
  S.lastSeen = now;
  if (S.current === 0) return;
  S.current = 0; S.readings = []; S.shown = null; S.goodH = null; S.prevH = null;
  renderPills();
  $('step').textContent = 'Startbild erkannt';
  setHead('info', 'Jetzt ▶ auf der Fernbedienung drücken');
  setStatus('');
  $('gaugeWrap').hidden = true; $('viz').innerHTML = ''; $('more').hidden = true; $('todo').hidden = true;
  $('menuHint').innerHTML = 'Mit ▶ (rechts) kommt Testbild 1: Helligkeit. Die Seite erkennt jedes Testbild automatisch und sagt dir genau, welchen Menüpunkt du wie oft änderst.';
  $('menuHint').hidden = false;
}

function oldApp() {
  if (S.current === -2) return;
  S.current = -2;
  $('step').textContent = 'Alte TV-App erkannt';
  setHead('info', 'Bitte die TV-App aktualisieren');
  setStatus('');
  $('gaugeWrap').hidden = true; $('viz').innerHTML = ''; $('more').hidden = true;
  $('menuHint').innerHTML = 'Auf dem Beamer läuft eine ältere Version der RGB-Tuning-App. Die neuen Testbilder lassen rechts Platz für das Bildmenü, die Seite braucht diese Version.\n\n' +
    'Im Downloader denselben Link oder Code noch einmal öffnen und installieren. Bricht die Installation ab: die alte App zuerst deinstallieren (Einstellungen → Apps → RGB-Tuning).';
  $('menuHint').hidden = false;
}

// Markiert im Kamerabild, wo gemessen wird
function overlay(H, pat, pw, ph, steady) {
  var rc = ov.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
  var W = Math.round(rc.width * dpr), Hh = Math.round(rc.height * dpr);
  if (ov.width !== W || ov.height !== Hh) { ov.width = W; ov.height = Hh; }
  octx.clearRect(0, 0, W, Hh);
  if (!H || !pw) return;
  var s = Math.min(W / pw, Hh / ph), ox = (W - pw * s) / 2, oy = (Hh - ph * s) / 2;
  function P(u, v) { var p = H.map(u, v); return [ox + p.x * s, oy + p.y * s]; }
  function quad(r, color, lw) {
    var a = P(r[0] - r[2] / 2, r[1] - r[3] / 2), b = P(r[0] + r[2] / 2, r[1] - r[3] / 2),
        c = P(r[0] + r[2] / 2, r[1] + r[3] / 2), d = P(r[0] - r[2] / 2, r[1] + r[3] / 2);
    octx.beginPath(); octx.moveTo(a[0], a[1]); octx.lineTo(b[0], b[1]); octx.lineTo(c[0], c[1]); octx.lineTo(d[0], d[1]); octx.closePath();
    octx.strokeStyle = color; octx.lineWidth = lw * dpr; octx.stroke();
  }
  var L = S.layout, b = pat && pat.img;
  quad(b ? [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2, b[2] - b[0], b[3] - b[1]] : [0, 0, L.width / L.unitPx, L.height / L.unitPx],
       steady ? 'rgba(255,193,7,.9)' : 'rgba(255,255,255,.45)', 2);
  if (!pat || !pat.rows) return;
  pat.rows.forEach(function (row) {
    (row.patches || []).forEach(function (p) { quad(p.rect, 'rgba(0,230,118,.9)', 1.5); });
    (row.gaps || []).forEach(function (g) { quad(g.rect, 'rgba(255,255,255,.35)', 1); });
    (row.stripes || []).forEach(function (st) { quad(st.rect, 'rgba(255,255,255,.8)', 1.5); });
  });
  if (H.refined && pat.fid) pat.fid.pts.forEach(function (q) { quad([q[0], q[1], pat.fid.size * 1.6, pat.fid.size * 1.6], 'rgba(0,229,255,.9)', 1.5); });
}

/* ------------------------------------------------------------ Profil-Blatt */
function openSheet() {
  var P = PROFILES[S.profile] || PROFILES.film;
  $('sheetBody').innerHTML = '<h2>' + P.icon + ' ' + esc(P.name) + '</h2><ol>' + P.prep.map(li).join('') + '</ol>' +
    '<h2>Für alle Profile</h2><ul>' + COMMON_PREP.map(li).join('') + '</ul>' +
    '<h2>Tipps zum Messen</h2><ul>' + TIPS.map(li).join('') + '</ul>' +
    '<p class="small muted">Kamera: ' + esc($('camInfo').textContent) + '</p>';
  $('sheet').hidden = false;
}

/* ------------------------------------------------------------ Merkzettel */
function resultsFor(k) {
  if (k === S.profile && Object.keys(S.results).length) return S.results;
  var saved = load('notes.' + k);
  return load('results.' + k) || (saved && saved.results) || {};
}
function openNotes(k) {
  k = k || S.profile || load('profile') || 'film';
  S.notesProfile = k;
  var P = PROFILES[k], saved = load('notes.' + k), res = resultsFor(k);
  $('notesTitle').textContent = 'Meine Werte · ' + P.icon + ' ' + P.name;
  $('notesChips').innerHTML = Object.keys(PROFILES).map(function (p) {
    return '<button data-p="' + p + '" class="' + (p === k ? 'sel' : '') + '">' + PROFILES[p].icon + ' ' + esc(PROFILES[p].name) +
      (load('notes.' + p) ? ' ✓' : '') + '</button>';
  }).join('');
  each($('notesChips').children, function (b) { b.onclick = function () { openNotes(b.getAttribute('data-p')); }; });
  var rh = '';
  [1, 2, 3, 4].forEach(function (i) {
    var r = res[i];
    rh += '<div><span class="k">' + esc(STEP_INFO[i].title) + '</span><span>' + (r ? esc(beforeAfter(r)) : '–') + '</span></div>';
  });
  if (res[1] && res[1].room) rh += '<div><span class="k">Raumlicht</span><span>ca. ' + res[1].room.toLocaleString('de-DE') + ' : 1</span></div>';
  $('notesResults').innerHTML = '<div class="res"><div><b>Messung</b><span class="k">vorher → jetzt</span></div>' + rh + '</div>';
  var vals = (saved && saved.values) || {};
  $('notesForm').innerHTML = NOTE_FIELDS.map(function (f) {
    var v = vals[f.key] != null ? vals[f.key] : (P.fields[f.key] || f.def || ''), r = f.measured && res[f.measured];
    return '<div class="field"><label for="nf_' + f.key + '">' + esc(f.label) + '</label><input id="nf_' + f.key + '" value="' + esc(v) +
      '" placeholder="' + (f.measured ? 'Wert aus dem Bildmenü' : '') + '" autocomplete="off">' +
      (r ? '<div class="hint">Messung: ' + esc(r.summary || r.head) + '</div>' : '') + '</div>';
  }).join('');
  $('savedInfo').textContent = saved && saved.date ? 'Zuletzt gespeichert: ' + new Date(saved.date).toLocaleString('de-DE') : 'Noch nicht gespeichert.';
  show('notes');
}
function beforeAfter(r) {
  var now = (r.verdict === 'ok' ? '✓ ' : '') + (r.summary || r.head);
  return r.before && r.before !== r.summary ? r.before + ' → ' + now : now;
}
// Text zum Teilen/Sichern: Gerät, Profil, Menüwerte, Messung vorher → jetzt
function notesText(k, rec) {
  var P = PROFILES[k], v = rec.values || {}, res = rec.results || {};
  var lines = ['RGB-Tuning · ' + P.icon + ' ' + P.name + (rec.date ? ' · ' + new Date(rec.date).toLocaleDateString('de-DE') : '')];
  NOTE_FIELDS.forEach(function (f) { if (v[f.key]) lines.push(f.label + ': ' + v[f.key]); });
  var r = [1, 2, 3, 4].filter(function (i) { return res[i]; });
  if (r.length) {
    lines.push('', 'Messung (vorher → jetzt):');
    r.forEach(function (i) { lines.push(STEP_INFO[i].title + ': ' + beforeAfter(res[i])); });
    if (res[1] && res[1].room) lines.push('Raumlicht: Kontrast ca. ' + res[1].room.toLocaleString('de-DE') + ' : 1');
  }
  return lines.join('\n');
}
function shareText(title, text) {
  if (navigator.share) {
    navigator.share({ title: title, text: text }).catch(function () {});
  } else if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(function () { $('savedInfo').textContent = 'In die Zwischenablage kopiert.'; },
      function () { $('savedInfo').textContent = 'Kopieren nicht möglich.'; });
  }
}
function collectNotes() {
  var vals = {};
  NOTE_FIELDS.forEach(function (f) { vals[f.key] = $('nf_' + f.key).value.trim(); });
  return { date: new Date().toISOString(), values: vals, results: resultsFor(S.notesProfile) };
}
function saveNotes() {
  var rec = collectNotes(), k = S.notesProfile;
  if (!save('notes.' + k, rec)) { $('savedInfo').textContent = 'Speichern nicht möglich (privater Modus?). Nutze „Teilen“.'; return; }
  openNotes(k);
  $('savedInfo').textContent = 'Gespeichert: ' + new Date(rec.date).toLocaleString('de-DE');
}
function shareNotes() {
  var k = S.notesProfile;
  shareText('RGB-Tuning ' + PROFILES[k].name, notesText(k, collectNotes()));
}
// Alle gespeicherten Profile als ein Text: zum Sichern (z. B. nach einem Firmware-Update alles wieder einstellen)
// oder um gute Einstellungen mit anderen Nutzern zu teilen
function shareAll() {
  var parts = [];
  Object.keys(PROFILES).forEach(function (k) {
    var rec = k === S.notesProfile ? collectNotes() : load('notes.' + k);
    if (rec) parts.push(notesText(k, rec));
  });
  if (!parts.length) { $('savedInfo').textContent = 'Noch keine Profile gespeichert.'; return; }
  shareText('RGB-Tuning: alle Profile', parts.join('\n\n———\n\n'));
}

/* ------------------------------------------------------------ Start */
fetch('layout.json?v=4', { cache: 'no-cache' }).then(function (r) { return r.json(); }).then(function (j) {
  if (j.version !== LAYOUT_VERSION) throw new Error('Version');
  S.layout = j;
}).catch(function () {
  $('err').textContent = 'Die Testbild-Beschreibung konnte nicht geladen werden. Bitte die Seite neu laden.';
});

buildIntro();
renderPills();
$('start').onclick = startCamera;
$('openNotes').onclick = function (e) { e.preventDefault(); openNotes(); };
$('btnNotes').onclick = function () { openNotes(S.profile); };
$('btnInfo').onclick = openSheet;
$('sheetClose').onclick = function () { $('sheet').hidden = true; };
$('changeProfile').onclick = function () { $('sheet').hidden = true; show('intro'); };
$('saveNotes').onclick = saveNotes;
$('shareNotes').onclick = shareNotes;
$('shareAll').onclick = shareAll;
$('notesBack').onclick = function () {
  var back = S.prevScreen === 'notes' ? 'intro' : S.prevScreen;
  show(back === 'measure' && !S.stream ? 'intro' : back);
  if (S.screen === 'measure') renderStep();
};
