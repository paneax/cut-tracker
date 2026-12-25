/**
 * Verbindet die Cut-App mit diesem Google Sheet.
 * Das Skript darf nur auf dieses eine Sheet zugreifen:
 * @OnlyCurrentDoc
 */
var START = '2026-12-20';   // Datum in Zeile 3
var FIRST = 3;
var LIMITS = { weight: [30, 300], steps: [0, 200000], kcal: [0, 20000], protein: [0, 1000] };
var FIELDS = ['weight', 'steps', 'kcal', 'protein'];

function doGet() {
  return ContentService.createTextOutput('Die Verbindung steht. Kopiere diese Adresse in die Cut-App.');
}

function doPost(e) {
  var out, lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000);
    out = sync_(JSON.parse(e.postData.contents));
  } catch (err) {
    out = { ok: false, error: String(err && err.message || err) };
  } finally {
    lock.releaseLock();
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function sync_(req) {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), app = ss.getSheetByName('App'), tracker = ss.getSheetByName('Tracker');
  if (!app || !tracker) throw new Error('Die Tabellen "App" und "Tracker" fehlen.');
  if (req.goals) writeGoals_(tracker, req.goals);
  var goals = readGoals_(tracker), skipped = [];
  (req.changes || []).forEach(function (c) {
    var row = rowOf_(c.date);
    if (!row || !isNum_(c.updated)) { skipped.push(c.date); return; }
    growTo_(app, row); growTo_(tracker, row);
    var old = parseRow_(app.getRange(row, 2, 1, 6).getValues()[0]), rec = clean_(c);
    if (old && old.updated === rec.updated) return;
    /* Wurde der Tag inzwischen auch im Sheet geändert, gewinnt die neuere Eingabe.
       Felder, die dort leer sind, kommen aus der älteren. */
    if (old && old.updated !== c.base) rec = merge_(old, rec);
    app.getRange(row, 2, 1, 6).setValues([FIELDS.map(function (f) { return rec[f] === null ? '' : rec[f]; }).concat([rec.training, rec.updated])]);
    toTracker_(tracker, row, rec, goals);
  });
  var days = {}, n = Math.max(0, app.getLastRow() - FIRST + 1);
  if (n) app.getRange(FIRST, 2, n, 6).getValues().forEach(function (v, i) {
    var r = parseRow_(v);
    if (r) days[dateOf_(FIRST + i)] = r;
  });
  return { ok: true, app: 'cut-tracker', days: days, goals: goals, skipped: skipped };
}

function merge_(a, b) {
  var hi = b.updated >= a.updated ? b : a, lo = hi === b ? a : b, r = { training: hi.training, updated: hi.updated + 1 };
  FIELDS.forEach(function (f) { r[f] = hi[f] === null ? lo[f] : hi[f]; });
  return r;
}
function clean_(c) {
  var r = { training: c.training === true, updated: c.updated };
  FIELDS.forEach(function (f) { r[f] = isNum_(c[f]) && c[f] >= LIMITS[f][0] && c[f] <= LIMITS[f][1] ? c[f] : null; });
  return r;
}
function parseRow_(v) {
  if (v.slice(0, 4).every(function (x) { return x === ''; }) && v[4] !== true && v[5] === '') return null;
  return clean_({ weight: v[0], steps: v[1], kcal: v[2], protein: v[3], training: v[4], updated: isNum_(v[5]) ? v[5] : 0 });
}

/* Tabelle "Tracker": nur bekannte Werte, Notizen bleiben unberührt. */
function toTracker_(t, row, r, goals) {
  if (r.weight !== null) t.getRange(row, 2).setValue(r.weight);
  if (r.steps !== null) t.getRange(row, 3).setValue(r.steps);
  if (r.kcal !== null && isNum_(goals.kcal)) t.getRange(row, 4).setValue(r.kcal <= goals.kcal);
  if (r.protein !== null && isNum_(goals.protein)) t.getRange(row, 5).setValue(r.protein >= goals.protein);
  t.getRange(row, 6).setValue(r.training);
}
function readGoals_(t) {
  var v = t.getRange('J3:J6').getValues();
  return { weight: v[0][0], steps: v[1][0], kcal: v[2][0], protein: v[3][0] };
}
function writeGoals_(t, g) {
  var ok = FIELDS.every(function (f) { return isNum_(g[f]) && g[f] > 0 && g[f] >= LIMITS[f][0] && g[f] <= LIMITS[f][1]; });
  if (ok) t.getRange('J3:J6').setValues([[g.weight], [g.steps], [g.kcal], [g.protein]]);
}

/* Änderungen von Hand im Sheet: mit Zeitstempel versehen, damit die App sie übernimmt. */
function onEdit(e) {
  var sh = e.range.getSheet(), name = sh.getName(), c1 = e.range.getColumn(), c2 = c1 + e.range.getNumColumns() - 1;
  var r1 = Math.max(FIRST, e.range.getRow()), r2 = e.range.getRow() + e.range.getNumRows() - 1, r;
  if (name === 'App' && c1 <= 6 && c2 >= 2) {
    for (r = r1; r <= r2; r++) sh.getRange(r, 7).setValue(Date.now());
  }
  if (name === 'Tracker') {
    var app = e.source.getSheetByName('App'), map = { 2: 2, 3: 3, 6: 6 };   // Gewicht, Schritte, Training
    for (r = r1; r <= r2; r++) {
      var hit = false;
      Object.keys(map).forEach(function (c) {
        c = Number(c);
        if (c < c1 || c > c2) return;
        growTo_(app, r);
        app.getRange(r, map[c]).setValue(sh.getRange(r, c).getValue());
        hit = true;
      });
      if (hit) app.getRange(r, 7).setValue(Date.now());
    }
  }
}

function isNum_(v) { return typeof v === 'number' && isFinite(v); }
function utc_(k) { var p = k.split('-').map(Number); return Date.UTC(p[0], p[1] - 1, p[2]); }
function dateOf_(row) { return new Date(utc_(START) + (row - FIRST) * 864e5).toISOString().slice(0, 10); }
function rowOf_(k) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(k)) return 0;
  var n = Math.round((utc_(k) - utc_(START)) / 864e5);
  return n >= 0 && n < 2000 && dateOf_(FIRST + n) === k ? FIRST + n : 0;
}
function growTo_(sh, row) {
  if (row > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), row - sh.getMaxRows());
}
