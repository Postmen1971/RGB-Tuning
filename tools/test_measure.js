// Wertet simulierte Kamerabilder mit derselben Logik aus wie die Handy-Seite.
// Aufruf: node tools/test_measure.js PREFIX FRAMES [awb]
'use strict';
const fs = require('fs');
const path = require('path');
const docs = path.join(__dirname, '..', 'docs');
const jsQR = require(path.join(docs, 'jsQR.js'));
const M = require(path.join(docs, 'measure.js'));
const layout = JSON.parse(fs.readFileSync(path.join(docs, 'layout.json'), 'utf8'));

const [prefix, nStr, ...flags] = process.argv.slice(2);
const opts = { wbLocked: !flags.includes('awb') };
const flag = k => { const f = flags.find(x => x.startsWith(k + '=')); return f && f.slice(k.length + 1); };
if (flag('curve') && fs.existsSync(flag('curve'))) opts.curve = JSON.parse(fs.readFileSync(flag('curve'), 'utf8'));
const readings = [];
let id = null, misses = 0, H = null, prevH = null, moved = 0, refined = 0, occl = 0;
for (let f = 0; f < Number(nStr); f++) {
  const data = new Uint8ClampedArray(fs.readFileSync(`${prefix}_${f}.raw`));
  const img = { data, width: 1280, height: 720 };
  const code = M.detect(img, jsQR);
  if (code && code.data.startsWith(layout.prefix)) {
    id = Number(code.data.slice(layout.prefix.length));
    const h = M.locate(img, code, layout.patterns.find(p => p.id === id));
    if (h && h.refined) refined++;
    const stable = prevH && h.shift(prevH) < 0.06;   // wie in der App: nur ruhige Bilder verwenden
    prevH = h;
    if (!stable) { moved++; continue; }
    H = h;
  } else {
    misses++;
    if (!H) continue;          // wie in der App: letzte ruhige Lage kurz weiterverwenden
  }
  const pat = layout.patterns.find(p => p.id === id);
  const r = M.read(img, H, pat);
  if (!r) continue;
  if (M.occluded(r, pat)) { occl++; continue; }   // wie in der App: verdeckte Bilder verwerfen
  readings.push(r);
}
if (!readings.length) {
  console.log(JSON.stringify({ id, verdict: occl ? 'covered' : 'none', head: occl ? 'verdeckt' : 'keine Messung', misses, moved, occl }));
} else {
  const pat = layout.patterns.find(p => p.id === id);
  const avg = M.average(readings);
  // wie in der App: Graustufen aus Schritt 3 liefern die Kamerakurve fuer Schritt 4
  if (flag('dumpcurve') && pat.key === 'grey') fs.writeFileSync(flag('dumpcurve'), JSON.stringify(M.camCurve(avg, pat)));
  const a = M.evaluate(pat, avg, opts);
  console.log(JSON.stringify({ id, misses, moved, refined, occl, used: readings.length, verdict: a.verdict, head: a.head, summary: a.summary,
    metric: a.metric, todo: a.todo, room: a.room && a.room.contrast, vis: a.viz && a.viz.vis ? a.viz.vis.map(v => (v ? 1 : 0)).join('') : undefined }));
}
