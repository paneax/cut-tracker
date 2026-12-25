(function () {
'use strict';

/* ---------- Helfer ---------- */
var KEY = 'cut-tracker-v1';
var days = {}, goals = null, current = todayKey(), seenToday = current, range = null, dirty = false, formBase = null;

function $(s) { return document.querySelector(s); }
function pad(n) { return String(n).padStart(2, '0'); }
function keyOf(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
function parseKey(k) { var p = k.split('-').map(Number); return new Date(p[0], p[1] - 1, p[2], 12); }
function validKey(k) { return typeof k === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(k) && keyOf(parseKey(k)) === k; }
function addDays(k, n) { var d = parseKey(k); d.setDate(d.getDate() + n); return keyOf(d); }
function diffDays(a, b) { return Math.round((parseKey(b) - parseKey(a)) / 864e5); }
function todayKey() { return keyOf(new Date()); }
function isNum(v) { return typeof v === 'number' && isFinite(v); }
function f1(n) { return n.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 }); }
function f0(n) { return Math.round(n).toLocaleString('de-DE'); }
function sgn(n) { return (n < 0 ? '\u2212' : '+') + f1(Math.abs(n)); }
function dm(k) { var d = parseKey(k); return d.getDate() + '.' + (d.getMonth() + 1) + '.'; }
function wdShort(k) { return parseKey(k).toLocaleDateString('de-DE', { weekday: 'short' }); }
function mean(a) { return a.length ? a.reduce(function (x, y) { return x + y; }, 0) / a.length : null; }
function val(k, f) { var d = days[k]; return d && isNum(d[f]) ? d[f] : null; }
/* Leeres Feld: null. Unlesbare Eingabe: NaN, damit sie nicht still verloren geht. */
function parseNum(t) { t = String(t).trim().replace(',', '.'); return t ? Number(t) : null; }
function parseInt0(t) { t = String(t).trim().replace(/[.,\s]/g, ''); return t ? Math.round(Number(t)) : null; }
function numOr(v) { return isNum(v) ? v : null; }

/* ---------- Speicher ---------- */
var LIMITS = { weight: [30, 300], steps: [0, 200000], kcal: [0, 20000], protein: [0, 1000] };
function within(f, v) { return isNum(v) && v >= LIMITS[f][0] && v <= LIMITS[f][1]; }

function cleanDay(k, d) {
  if (!validKey(k) || !d || typeof d !== 'object') return null;
  var r = { date: k };
  Object.keys(LIMITS).forEach(function (f) { r[f] = within(f, d[f]) ? d[f] : null; });
  ['kcalOk', 'proteinOk'].forEach(function (f) { r[f] = typeof d[f] === 'boolean' ? d[f] : null; });
  r.training = d.training === true;
  r.updated = isNum(d.updated) ? d.updated : 0;
  r.sync = isNum(d.sync) ? d.sync : null;   /* Stand im Google Sheet beim letzten Abgleich */
  return r;
}
function cleanGoals(g) {
  if (!g || typeof g !== 'object') return null;
  var ok = within('weight', g.weight) && within('weight', g.startWeight) && g.weight < g.startWeight &&
    ['steps', 'kcal', 'protein'].every(function (f) { return within(f, g[f]) && g[f] > 0; }) &&
    validKey(g.startDate) && validKey(g.endDate) && g.startDate < g.endDate;
  return ok ? { weight: g.weight, startWeight: g.startWeight, steps: g.steps, kcal: g.kcal, protein: g.protein, startDate: g.startDate, endDate: g.endDate } : null;
}
function load() {
  try {
    var raw = JSON.parse(localStorage.getItem(KEY) || '{}');
    days = {};
    Object.keys(raw.days || {}).forEach(function (k) { var d = cleanDay(k, raw.days[k]); if (d) days[k] = d; });
    goals = cleanGoals(raw.goals);
  } catch (e) { banner('Die gespeicherten Daten lassen sich nicht lesen. Spiel am besten dein letztes Backup ein.'); }
}
function store(nextDays, nextGoals) {
  try { localStorage.setItem(KEY, JSON.stringify({ days: nextDays, goals: nextGoals })); }
  catch (e) { banner('Speichern hat nicht geklappt. Ist der Speicher voll oder der private Modus an?'); return false; }
  days = nextDays; goals = nextGoals; banner('');
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});
  return true;
}
function banner(t) { var b = $('#banner'); b.textContent = t; b.hidden = !t; }

/* ---------- Auswertung ---------- */
function weightSeries() {
  var ks = Object.keys(days).filter(function (k) { return isNum(days[k].weight); }).sort();
  return ks.map(function (k) {
    var from = addDays(k, -6);
    return { k: k, w: days[k].weight, avg: mean(ks.filter(function (j) { return j <= k && j >= from; }).map(function (j) { return days[j].weight; })) };
  });
}
function weeklyChange(s) {
  if (!s.length) return null;
  var last = s[s.length - 1];
  for (var i = s.length - 1; i >= 0; i--) {
    var n = diffDays(s[i].k, last.k);
    if (n >= 7) return (last.avg - s[i].avg) / n * 7;
  }
  return null;
}
function rangeKeys() {
  var t = todayKey(), start = addDays(t, range === '30' ? -29 : -6);
  if (range === 'all') { var first = Object.keys(days).sort()[0]; if (first && first < start) start = first; }
  var out = [];
  for (var i = 0, n = diffDays(start, t); i <= n; i++) out.push(addDays(start, i));
  return out;
}

/* ---------- Heute ---------- */
function renderHero() {
  var n = diffDays(goals.startDate, todayKey()) + 1, total = diffDays(goals.startDate, goals.endDate) + 1;
  $('#phase').textContent = n >= 1 ? 'Tag ' + Math.min(n, total) + ' von ' + total : 'Start ' + dm(goals.startDate);
  var s = weightSeries(), cur = s.length ? s[s.length - 1].w : null;
  $('#hero-weight').innerHTML = (cur === null ? '\u2013' : f1(cur)) + ' <span>kg</span>';
  var done = cur === null ? 0 : Math.max(0, Math.min(1, (goals.startWeight - cur) / (goals.startWeight - goals.weight)));
  $('#hero-course').style.width = done * 100 + '%';
  $('#hero-course-a11y').setAttribute('aria-label', cur === null ? 'Noch kein Gewicht eingetragen' : Math.round(done * 100) + ' Prozent des Wegs bis zum Zielgewicht');
  $('#lab-start').textContent = 'Start ' + f1(goals.startWeight) + ' kg';
  $('#lab-goal').textContent = 'Ziel ' + f1(goals.weight) + ' kg';
  if (cur === null) { $('#hero-delta').textContent = 'Trag dein erstes Gewicht ein.'; return; }
  var diff = cur - goals.startWeight;
  $('#hero-delta').innerHTML = '<b' + (diff > 0 ? ' class="up"' : '') + '>' + sgn(diff) + ' kg</b>seit Start, noch ' + f1(Math.max(0, cur - goals.weight)) + ' kg';
}
function renderDayHeader() {
  var t = todayKey();
  $('#day-title').textContent = parseKey(current).toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
  $('#day-sub').textContent = current === t ? 'Heute' : (diffDays(current, t) === 1 ? 'Gestern' : '');
  $('#next').disabled = current >= t;
}
function fillInputs() {
  var d = days[current] || {};
  $('#in-weight').value = isNum(d.weight) ? String(d.weight).replace('.', ',') : '';
  ['steps', 'kcal', 'protein'].forEach(function (f) { $('#in-' + f).value = isNum(d[f]) ? String(d[f]) : ''; });
  $('#in-training').checked = d.training === true;
  dirty = false;
  formBase = isNum(d.sync) ? d.sync : null;
  updateHints();
}
function bar(id, v, goal) { $(id).style.width = (v === null ? 0 : Math.min(1, v / goal) * 100) + '%'; }
function updateHints() {
  var w = numOr(parseNum($('#in-weight').value)), s = numOr(parseInt0($('#in-steps').value)),
    k = numOr(parseInt0($('#in-kcal').value)), p = numOr(parseInt0($('#in-protein').value)), d = days[current] || {};
  var before = weightSeries().filter(function (x) { return x.k < current; }), prev = before.length ? before[before.length - 1].w : null;
  $('#h-weight').textContent = w === null ? 'Morgens nüchtern wiegen' : (prev === null ? 'Ziel ' + f1(goals.weight) + ' kg' : sgn(w - prev) + ' kg zum letzten Eintrag');
  bar('#b-steps', s, goals.steps); bar('#b-kcal', k, goals.kcal); bar('#b-protein', p, goals.protein);
  $('#h-steps').textContent = s === null ? 'Ziel ' + f0(goals.steps) : (s >= goals.steps ? 'Ziel erreicht' : 'noch ' + f0(goals.steps - s));
  $('#h-kcal').textContent = k === null ? (d.kcalOk === true ? 'Im Ziel, ohne Zahl' : 'bis ' + f0(goals.kcal)) : (k <= goals.kcal ? 'noch ' + f0(goals.kcal - k) + ' frei' : f0(k - goals.kcal) + ' drüber');
  $('#h-protein').textContent = p === null ? (d.proteinOk === true ? 'Erreicht, ohne Zahl' : 'Ziel ' + f0(goals.protein) + ' g') : (p >= goals.protein ? 'Ziel erreicht' : 'noch ' + f0(goals.protein - p) + ' g');
}
function saveDay() {
  var old = days[current] || {}, names = { weight: 'Das Gewicht', steps: 'Die Schrittzahl', kcal: 'Die Kalorienzahl', protein: 'Die Proteinmenge' };
  var rec = { date: current, weight: parseNum($('#in-weight').value), steps: parseInt0($('#in-steps').value), kcal: parseInt0($('#in-kcal').value), protein: parseInt0($('#in-protein').value) };
  var wrong = Object.keys(LIMITS).filter(function (f) { return rec[f] !== null && !within(f, rec[f]); })[0];
  if (wrong) { status('#status', names[wrong] + ' sieht nicht richtig aus.'); $('#in-' + wrong).focus(); return false; }
  /* Tage aus dem alten Tracker haben teils nur "im Ziel" ohne Zahl. Das bleibt erhalten. */
  rec.kcalOk = rec.kcal === null && typeof old.kcalOk === 'boolean' && old.kcal === null ? old.kcalOk : null;
  rec.proteinOk = rec.protein === null && typeof old.proteinOk === 'boolean' && old.protein === null ? old.proteinOk : null;
  rec.training = $('#in-training').checked;
  rec.updated = Date.now();
  rec.sync = formBase;
  var next = Object.assign({}, days);
  next[current] = rec;
  if (!store(next, goals)) return false;
  dirty = false;
  renderHero();
  syncNow();
  return true;
}
function goTo(k) {
  if (dirty && !saveDay()) return;
  current = k > todayKey() ? todayKey() : k;
  $('#status').textContent = '';
  renderDayHeader(); fillInputs();
}

/* ---------- Verlauf ---------- */
function summary(keys, f, flag, hit) {
  var known = 0, hits = 0, nums = [];
  keys.forEach(function (k) {
    var v = val(k, f), fl = flag && days[k] ? days[k][flag] : null;
    if (v !== null) { known++; nums.push(v); if (hit(v)) hits++; }
    else if (typeof fl === 'boolean') { known++; if (fl) hits++; }
  });
  var sub = known ? hits + ' von ' + known + ' Tagen im Ziel' : '&nbsp;';
  if (nums.length && nums.length < known) sub += ', Ø aus ' + nums.length + (nums.length === 1 ? ' Tag' : ' Tagen');
  return { v: nums.length ? f0(mean(nums)) : '\u2013', has: nums.length > 0, sub: sub };
}
function tiles() {
  var s = weightSeries(), last = s[s.length - 1], wk = weeklyChange(s), t = todayKey();
  var done = rangeKeys().filter(function (k) { return k !== t; });
  var st = summary(done, 'steps', null, function (v) { return v >= goals.steps; });
  var kc = summary(done, 'kcal', 'kcalOk', function (v) { return v <= goals.kcal; });
  var pr = summary(done, 'protein', 'proteinOk', function (v) { return v >= goals.protein; });
  var rem = last ? Math.max(0, last.w - goals.weight) : null, eta = '&nbsp;';
  if (rem === 0) eta = 'Ziel erreicht';
  else if (last && wk !== null && wk <= -0.1) eta = 'bei diesem Tempo ca. ' + Math.max(1, Math.round(rem / -wk)) + (Math.round(rem / -wk) <= 1 ? ' Woche' : ' Wochen');
  else if (last) eta = 'bis ' + f1(goals.weight) + ' kg';
  var tr = 0;
  for (var i = 0; i < 7; i++) { var d = days[addDays(t, -i)]; if (d && d.training) tr++; }
  function tile(c, k, v, u, sub) {
    return '<div class="card tile"><div class="k"><span class="dot" style="--c:var(' + c + ')"></span>' + k + '</div><div class="v">' + v + (u ? '<small>' + u + '</small>' : '') + '</div><div class="d">' + sub + '</div></div>';
  }
  $('#tiles').innerHTML =
    tile('--c-weight', 'Gewicht, Ø 7 Tage', last ? f1(last.avg) : '\u2013', 'kg', wk === null ? 'Trend ab 7 Tagen Verlauf' : sgn(wk) + ' kg pro Woche') +
    tile('--c-weight', 'Bis zum Ziel', rem === null ? '\u2013' : f1(rem), 'kg', eta) +
    tile('--c-steps', 'Schritte, Ø', st.v, '', st.sub) +
    tile('--c-kcal', 'Kalorien, Ø', kc.v, kc.has ? 'kcal' : '', kc.sub) +
    tile('--c-protein', 'Protein, Ø', pr.v, pr.has ? 'g' : '', pr.sub) +
    tile('--good', 'Training, 7 Tage', String(tr), '', 'Ziel 3 bis 4 pro Woche');
}

var W = 340, H = 176, PL = 38, PR = 8, PT = 12, PB = 22;
function niceStep(raw, list) {
  var m = list || [1, 2, 2.5, 3, 4, 5, 6, 10], e = Math.pow(10, Math.floor(Math.log10(raw)));
  for (var i = 0; i < m.length; i++) if (m[i] * e >= raw) return m[i] * e;
  return 10 * e;
}
function chartFrame(host, o) {
  host.innerHTML = '<h3><span class="dot" style="--c:var(' + o.cvar + ')"></span>' + o.title + '</h3><div class="sub">' + o.sub + '</div><div class="readout" aria-live="polite"></div><div class="plot"></div>';
}
function chartEmpty(host, text) { host.querySelector('.plot').innerHTML = '<div class="empty">' + text + '</div>'; host.querySelector('.readout').remove(); }
function axes(keys, ticks, fmt, y) {
  var step = (W - PL - PR) / keys.length, n = keys.length, cnt = n <= 8 ? n : 5, s = '';
  ticks.forEach(function (t) { s += '<line class="grid-line" x1="' + PL + '" x2="' + (W - PR) + '" y1="' + y(t) + '" y2="' + y(t) + '"/><text x="' + (PL - 6) + '" y="' + (y(t) + 3) + '" text-anchor="end">' + fmt(t) + '</text>'; });
  for (var i = 0; i < cnt; i++) { var x = Math.round(i * (n - 1) / Math.max(cnt - 1, 1)); s += '<text x="' + (PL + step * x + step / 2) + '" y="' + (H - 6) + '" text-anchor="middle">' + dm(keys[x]) + '</text>'; }
  return s;
}
function wireHover(host, keys, has, describe) {
  var svg = host.querySelector('svg'), cross = host.querySelector('.cross'), step = (W - PL - PR) / keys.length;
  function show(i) {
    i = Math.max(0, Math.min(keys.length - 1, i));
    host.querySelector('.readout').innerHTML = '<b>' + wdShort(keys[i]) + ' ' + dm(keys[i]) + '</b> ' + describe(keys[i]);
    cross.setAttribute('x1', PL + step * i + step / 2); cross.setAttribute('x2', PL + step * i + step / 2); cross.style.opacity = 1;
  }
  function at(e) { var r = svg.getBoundingClientRect(); show(Math.floor(((e.clientX - r.left) / r.width * W - PL) / step)); }
  svg.addEventListener('pointerdown', at);
  svg.addEventListener('pointermove', function (e) { if (e.pressure > 0 || e.pointerType === 'mouse') at(e); });
  for (var i = keys.length - 1; i >= 0; i--) if (has(keys[i])) { show(i); break; }
}
function weightChart() {
  var host = $('#ch-weight'), keys = rangeKeys(), byK = {};
  chartFrame(host, { cvar: '--c-weight', title: 'Gewicht', sub: 'Punkte sind Tageswerte, die Linie ist der Schnitt der letzten 7 Tage' });
  weightSeries().forEach(function (p) { byK[p.k] = p; });
  var vis = keys.filter(function (k) { return byK[k]; });
  if (!vis.length) return chartEmpty(host, 'Noch keine Gewichte in diesem Zeitraum.');
  var all = [];
  vis.forEach(function (k) { all.push(byK[k].w, byK[k].avg); });
  var lo = Math.min.apply(null, all) - 0.5, hi = Math.max.apply(null, all) + 0.5, st = niceStep((hi - lo) / 3, [1, 2, 5, 10]), ticks = [];
  lo = Math.floor(lo / st) * st; hi = Math.ceil(hi / st) * st;
  for (var v = lo; v <= hi + 1e-9; v += st) ticks.push(Math.round(v * 100) / 100);
  var step = (W - PL - PR) / keys.length;
  function y(v) { return PT + (H - PT - PB) * (1 - (v - lo) / (hi - lo)); }
  function cx(k) { return (PL + step * keys.indexOf(k) + step / 2).toFixed(1); }
  var svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Gewichtsverlauf">' + axes(keys, ticks, f1, y) + '<line class="cross" y1="' + PT + '" y2="' + (H - PB) + '"/>';
  if (vis.length > 1) svg += '<polyline points="' + vis.map(function (k) { return cx(k) + ',' + y(byK[k].avg).toFixed(1); }).join(' ') + '" fill="none" stroke="var(--c-weight)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>';
  vis.forEach(function (k) { svg += '<circle cx="' + cx(k) + '" cy="' + y(byK[k].w).toFixed(1) + '" r="4" fill="var(--c-weight)" fill-opacity=".45" stroke="var(--card)" stroke-width="2"/>'; });
  host.querySelector('.plot').innerHTML = svg + '</svg>';
  wireHover(host, keys, function (k) { return !!byK[k]; }, function (k) { return byK[k] ? f1(byK[k].w) + ' kg, Schnitt ' + f1(byK[k].avg) + ' kg' : 'kein Gewicht'; });
}
function barChart(id, o) {
  var host = $(id), keys = rangeKeys();
  function flag(k) { return o.flag && days[k] ? days[k][o.flag] : null; }
  function has(k) { return val(k, o.field) !== null || flag(k) === true; }
  chartFrame(host, o);
  if (!keys.some(has)) return chartEmpty(host, 'Noch keine Werte in diesem Zeitraum.');
  var mx = Math.max.apply(null, keys.map(function (k) { return val(k, o.field) || 0; }));
  var top = Math.max(o.goal * 1.2, mx * 1.06), st = niceStep(top / 4), max = Math.ceil(top / st) * st, ticks = [];
  for (var v = 0; v <= max + 1e-9; v += st) ticks.push(v);
  function y(v) { return PT + (H - PT - PB) * (1 - v / max); }
  var step = (W - PL - PR) / keys.length, bw = Math.max(1, Math.min(step * .62, 18));
  var svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + o.title + ' pro Tag">' + axes(keys, ticks, f0, y) + '<line class="cross" y1="' + PT + '" y2="' + (H - PB) + '"/>';
  keys.forEach(function (k, i) {
    var v = val(k, o.field), mid = PL + step * i + step / 2;
    if (v === null) {
      if (flag(k) === true) svg += '<circle cx="' + mid.toFixed(1) + '" cy="' + y(o.goal).toFixed(1) + '" r="4.5" fill="var(--card)" stroke="var(' + o.cvar + ')" stroke-width="2"/>';
      return;
    }
    var h = y(0) - y(v), r = Math.min(3, bw / 2, h);
    svg += '<path d="M' + (mid - bw / 2).toFixed(1) + ' ' + y(0).toFixed(1) + 'v' + (r - h).toFixed(1) + 'q0 ' + (-r).toFixed(1) + ' ' + r.toFixed(1) + ' ' + (-r).toFixed(1) + 'h' + (bw - 2 * r).toFixed(1) + 'q' + r.toFixed(1) + ' 0 ' + r.toFixed(1) + ' ' + r.toFixed(1) + 'V' + y(0).toFixed(1) + 'Z" fill="var(' + o.cvar + ')" fill-opacity="' + (o.hit(v) ? 1 : .4) + '"/>';
  });
  host.querySelector('.plot').innerHTML = svg + '<line class="goal-line" x1="' + PL + '" x2="' + (W - PR) + '" y1="' + y(o.goal) + '" y2="' + y(o.goal) + '"/></svg>';
  wireHover(host, keys, has, function (k) {
    var v = val(k, o.field), fl = flag(k);
    if (v !== null) return f0(v) + ' ' + o.unit + (o.hit(v) ? ', im Ziel' : ', Ziel verfehlt');
    return fl === true ? 'im Ziel, ohne Zahl' : (fl === false ? 'Ziel verfehlt, ohne Zahl' : 'kein Wert');
  });
}
function renderTrend() {
  if (!range) { var first = Object.keys(days).sort()[0]; range = first && diffDays(first, todayKey()) >= 30 ? '30' : 'all'; }
  document.querySelectorAll('.chips button').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.range === range); });
  tiles(); weightChart();
  barChart('#ch-steps', { cvar: '--c-steps', title: 'Schritte', sub: 'Gestrichelt: Ziel ' + f0(goals.steps) + '. Kräftig: erreicht', field: 'steps', goal: goals.steps, unit: 'Schritte', hit: function (v) { return v >= goals.steps; } });
  barChart('#ch-kcal', { cvar: '--c-kcal', title: 'Kalorien', sub: 'Gestrichelt: Ziel ' + f0(goals.kcal) + '. Kräftig: im Ziel, blass: darüber. Ring: im Ziel, ohne Zahl', field: 'kcal', flag: 'kcalOk', goal: goals.kcal, unit: 'kcal', hit: function (v) { return v <= goals.kcal; } });
  barChart('#ch-protein', { cvar: '--c-protein', title: 'Protein', sub: 'Gestrichelt: Ziel ' + f0(goals.protein) + ' g. Kräftig: erreicht. Ring: erreicht, ohne Zahl', field: 'protein', flag: 'proteinOk', goal: goals.protein, unit: 'g', hit: function (v) { return v >= goals.protein; } });
}

/* ---------- Ziele und Backup ---------- */
function fillGoals() {
  var g = goals || { startDate: todayKey() };
  ['startWeight', 'weight', 'steps', 'kcal', 'protein', 'startDate', 'endDate'].forEach(function (f) {
    $('#g-' + f).value = g[f] === undefined ? '' : String(g[f]).replace('.', ',');
  });
  $('#welcome').hidden = !!goals;
}
function status(sel, t, ms) {
  var el = $(sel); el.textContent = t;
  if (ms) setTimeout(function () { if (el.textContent === t) el.textContent = ''; }, ms);
}
function hand(name, type, text) {
  var file = new File([text], name, { type: type });
  if (navigator.maxTouchPoints > 0 && navigator.canShare && navigator.canShare({ files: [file] })) {
    navigator.share({ files: [file] }).catch(function (e) { if (e.name !== 'AbortError') status('#backup-status', 'Teilen hat nicht geklappt.'); });
    return;
  }
  var a = document.createElement('a'), url = URL.createObjectURL(file);
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(function () { URL.revokeObjectURL(url); }, 10000);
}
function exportDays() {
  var out = {};
  Object.keys(days).sort().forEach(function (k) { out[k] = Object.assign({}, days[k]); delete out[k].sync; });
  return out;
}
function csvText() {
  var de = function (v) { return isNum(v) ? String(v).replace('.', ',') : ''; };
  return '\ufeff' + ['Datum;Gewicht;Schritte;Kalorien;Protein;Training'].concat(Object.keys(days).sort().map(function (k) {
    var d = days[k]; return [k, de(d.weight), de(d.steps), de(d.kcal), de(d.protein), d.training ? 'ja' : 'nein'].join(';');
  })).join('\r\n');
}
function importText(text) {
  var raw;
  try { raw = JSON.parse(text); } catch (e) { raw = null; }
  if (!raw || raw.app !== 'cut-tracker' || !raw.days || typeof raw.days !== 'object') { status('#backup-status', 'Das ist kein Backup vom Cut Tracker.'); return; }
  /* Gibt es einen Tag doppelt, gewinnt der zuletzt gespeicherte Stand. */
  var next = Object.assign({}, days), n = 0, first = !goals;
  Object.keys(raw.days).forEach(function (k) {
    var d = cleanDay(k, raw.days[k]);
    if (d) d.sync = next[k] ? next[k].sync : null;
    if (d && (!next[k] || d.updated > next[k].updated)) { next[k] = d; n++; }
  });
  if (!store(next, cleanGoals(raw.goals) || goals)) return;
  fillGoals();
  if (goals) { renderHero(); fillInputs(); $('#tabs').hidden = false; }
  if (first && goals) setTab('today');
  status(first && goals ? '#status' : '#backup-status', n + (n === 1 ? ' Tag' : ' Tage') + ' übernommen.', 5000);
  syncNow();
}

/* ---------- Abgleich mit dem Google Sheet ---------- */
/* link: Adresse, letzter Abgleich, goals = eigene Ziele noch nicht übertragen. Kommt nicht ins Backup. */
var LINK_KEY = 'cut-tracker-sync', link = null, running = false, again = false;
function loadLink() { try { link = JSON.parse(localStorage.getItem(LINK_KEY)); } catch (e) { link = null; } if (!link || !validUrl(link.url)) link = null; }
function saveLink() {
  try { if (link) localStorage.setItem(LINK_KEY, JSON.stringify(link)); else localStorage.removeItem(LINK_KEY); } catch (e) { /* Der Abgleich läuft dann bis zum Schließen weiter. */ }
}
function validUrl(u) { return /^https:\/\/script\.google\.com\/(a\/macros\/[\w.-]+|macros)\/s\/[\w-]+\/exec$/.test(u); }
function renderLink() {
  $('#sync-off').hidden = !!link; $('#sync-on').hidden = !link;
  if (link && link.last && !running) status('#sync-status', 'Verbunden. Zuletzt abgeglichen: ' + new Date(link.last).toLocaleString('de-DE', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }));
}
function pending() { return Object.keys(days).filter(function (k) { return days[k].updated !== days[k].sync; }); }
function call(url, body) {
  var ctl = new AbortController(), timer = setTimeout(function () { ctl.abort(); }, 40000);
  /* Ohne Content-Type-Header, weil Apps Script keine CORS-Voranfragen beantwortet. */
  return fetch(url, { method: 'POST', body: JSON.stringify(body), signal: ctl.signal, credentials: 'omit' })
    .then(function (r) { return r.json(); })
    .then(function (r) { if (!r || r.ok !== true || r.app !== 'cut-tracker' || !r.days) throw new Error(r && r.error || 'Antwort'); return r; })
    .finally(function () { clearTimeout(timer); });
}
function adopt(res, sent) {
  var next = Object.assign({}, days), nextGoals = goals;
  Object.keys(res.days).forEach(function (k) {
    var r = cleanDay(k, res.days[k]), mine = days[k];
    if (!r) return;
    if (mine && mine.updated !== mine.sync && mine.updated !== sent[k]) return;   /* inzwischen neu eingetragen */
    r.sync = r.updated;
    if (mine && r.kcal === null && mine.kcal === null) r.kcalOk = mine.kcalOk;
    if (mine && r.protein === null && mine.protein === null) r.proteinOk = mine.proteinOk;
    next[k] = r;
  });
  (res.skipped || []).forEach(function (k) { if (next[k] && next[k].updated === sent[k]) next[k] = Object.assign({}, next[k], { sync: sent[k] }); });
  if (goals && !link.goals) nextGoals = cleanGoals(Object.assign({}, goals, res.goals)) || goals;
  if (!store(next, nextGoals)) return;
  if (!goals) return;
  renderHero(); renderDayHeader();
  if (dirty) updateHints(); else fillInputs();
  if (!$('#view-trend').hidden) renderTrend();
  if (!$('#view-setup').hidden && !$('#goal-form').contains(document.activeElement)) fillGoals();
}
function syncNow() {
  if (!link) return Promise.resolve(false);
  if (running) { again = true; return Promise.resolve(false); }
  running = true; again = false;
  var me = link, sent = {}, withGoals = me.goals && goals;
  var changes = pending().map(function (k) {
    var d = days[k]; sent[k] = d.updated;
    return { date: k, weight: d.weight, steps: d.steps, kcal: d.kcal, protein: d.protein, training: d.training, updated: d.updated, base: d.sync };
  });
  me.goals = false;
  status('#sync-status', 'Gleicht ab …');
  return call(me.url, { changes: changes, goals: withGoals ? { weight: goals.weight, steps: goals.steps, kcal: goals.kcal, protein: goals.protein } : null }).then(function (res) {
    if (link !== me) return false;
    adopt(res, sent);
    me.last = Date.now(); saveLink();
    if (/Sheet/.test($('#status').textContent)) status('#status', 'Gespeichert und mit dem Sheet abgeglichen', 3000);
    return true;
  }, function () {
    if (link !== me) return false;
    if (withGoals) me.goals = true;
    saveLink();
    if (/Sheet/.test($('#status').textContent)) status('#status', 'Auf dem Handy gespeichert. Das Sheet war nicht erreichbar, die App versucht es später noch einmal.');
    return false;
  }).then(function (ok) {
    running = false;
    if (link === me) { if (ok) renderLink(); else status('#sync-status', 'Das Sheet ist gerade nicht erreichbar. Deine Einträge sind auf dem Handy gespeichert.'); }
    if (again) syncNow();
    return ok;
  });
}
$('#sync-form').addEventListener('submit', function (e) {
  e.preventDefault();
  var url = $('#sync-url').value.trim(), btn = $('#sync-connect');
  if (!validUrl(url)) { status('#sync-status', 'Die Adresse muss mit https://script.google.com/ anfangen und mit /exec enden.'); return; }
  if (running) return;
  link = { url: url, last: 0, goals: false }; btn.disabled = true;
  syncNow().then(function (ok) {
    btn.disabled = false;
    if (ok) { $('#sync-url').value = ''; return; }
    link = null; saveLink(); renderLink();
    status('#sync-status', 'Die Verbindung hat nicht geklappt. Prüf, ob du ins Internet kommst und ob beim Bereitstellen „Zugriff: Jeder“ ausgewählt ist.');
  });
});
$('#sync-now').addEventListener('click', syncNow);
$('#sync-stop').addEventListener('click', function () { link = null; saveLink(); renderLink(); status('#sync-status', 'Getrennt. Deine Einträge bleiben auf dem Handy und im Sheet.'); });
window.addEventListener('online', syncNow);

/* ---------- Bedienung ---------- */
function setTab(name) {
  if (!goals) name = 'setup';
  else if (dirty && name !== 'today' && !saveDay()) return;
  ['today', 'trend', 'setup'].forEach(function (n) { $('#view-' + n).hidden = n !== name; $('#tab-' + n).setAttribute('aria-selected', n === name); });
  $('#tabs').hidden = !goals;
  if (name === 'today') { renderHero(); renderDayHeader(); updateHints(); }
  if (name === 'trend') renderTrend();
  if (name === 'setup') { fillGoals(); renderLink(); }
  window.scrollTo(0, 0);
}
['today', 'trend', 'setup'].forEach(function (n) { $('#tab-' + n).addEventListener('click', function () { setTab(n); }); });
document.querySelectorAll('.chips button').forEach(function (b) { b.addEventListener('click', function () { range = b.dataset.range; renderTrend(); }); });
$('#prev').addEventListener('click', function () { goTo(addDays(current, -1)); });
$('#next').addEventListener('click', function () { goTo(addDays(current, 1)); });
$('#day-form').addEventListener('input', function () { dirty = true; updateHints(); });
$('#day-form').addEventListener('submit', function (e) {
  e.preventDefault();
  if (!saveDay()) return;
  updateHints();
  if (document.activeElement) document.activeElement.blur();
  status('#status', link ? 'Gespeichert, wird mit dem Sheet abgeglichen …' : 'Gespeichert', link ? 0 : 3000);
});
$('#goal-form').addEventListener('submit', function (e) {
  e.preventDefault();
  var g = cleanGoals({
    startWeight: parseNum($('#g-startWeight').value), weight: parseNum($('#g-weight').value), steps: parseInt0($('#g-steps').value),
    kcal: parseInt0($('#g-kcal').value), protein: parseInt0($('#g-protein').value), startDate: $('#g-startDate').value, endDate: $('#g-endDate').value
  });
  if (!g) { status('#goal-status', 'Bitte alles ausfüllen. Das Zielgewicht muss unter dem Startgewicht liegen, das Ende nach dem Start.'); return; }
  var first = !goals;
  if (!store(days, g)) return;
  if (link) { link.goals = true; saveLink(); syncNow(); }
  if (first) { fillInputs(); setTab('today'); } else { fillGoals(); renderHero(); status('#goal-status', 'Gespeichert', 3000); }
});
$('#import').addEventListener('click', function () { $('#file').click(); });
$('#file').addEventListener('change', function () {
  var f = this.files[0], input = this;
  if (f) f.text().then(importText, function () { status('#backup-status', 'Die Datei lässt sich nicht lesen.'); }).then(function () { input.value = ''; });
});
$('#export').addEventListener('click', function () { hand('cut-tracker-backup-' + todayKey() + '.json', 'application/json', JSON.stringify({ app: 'cut-tracker', version: 1, days: exportDays(), goals: goals }, null, 1)); });
$('#csv').addEventListener('click', function () { hand('cut-tracker-' + todayKey() + '.csv', 'text/csv', csvText()); });
/* Die App bleibt am Handy oft über Nacht offen: beim Zurückkommen auf den neuen Tag springen. */
document.addEventListener('visibilitychange', function () {
  if (document.visibilityState === 'hidden' || !goals) return;
  syncNow();
  var t = todayKey();
  if (t === seenToday) return;
  var follow = current === seenToday && !dirty;
  seenToday = t;
  if (follow) current = t;
  renderHero(); renderDayHeader();
  if (follow) fillInputs();
  if (!$('#view-trend').hidden) renderTrend();
});

load();
loadLink();
if (goals) fillInputs();
setTab('today');
syncNow();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(function () {});
})();
