// BarbiQ – hours report. All data is kept on this device (localStorage).

const DAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
const MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
const K_PLACES = 'barbiq.places';
const K_ENTRIES = 'barbiq.entries';

const $ = (id) => document.getElementById(id);

function load(key, fallback) {
  try { const v = JSON.parse(localStorage.getItem(key)); return v ?? fallback; }
  catch { return fallback; }
}
function store(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
}

// ---------- Countries ----------
const COUNTRIES = ['ישראל', 'מרוקו', 'ספרד', 'אחר'];
const COUNTRY_GUESS = [
  ['מרוקו', /מרוקו|מרקש|קזבלנק|רבאט|טנג.?יר|אגדיר|פאס|מכנס|אסוויר|morocc|morroc|marrak|casablanca|rabat|tang|agadir|fes\b/i],
  ['ספרד', /ספרד|ברצלונה|מדריד|ולנסיה|סביליה|מלאגה|spain|barcelona|madrid|valencia|sevill|malaga/i],
];
const MOROCCO_NAME = COUNTRY_GUESS[0][1];

/** Works out the country from a place name (Israel unless the name says otherwise). */
function guessCountry(name) {
  const hit = COUNTRY_GUESS.find(([, re]) => re.test(name || ''));
  return hit ? hit[0] : 'ישראל';
}

// Places are { name, country }. Older saves were strings or { name, morocco } – convert them.
let places = load(K_PLACES, ['מרוקו']).map((p) => {
  if (typeof p === 'string') return { name: p, country: guessCountry(p) };
  if (p.country) return p;
  return { name: p.name, country: p.morocco ? 'מרוקו' : guessCountry(p.name) };
});
let entries = load(K_ENTRIES, []);
let selectedPlace = '';

function countryOf(place) {
  const p = places.find((x) => x.name === place);
  return p ? p.country : guessCountry(place);
}

// ---------- Pay rules ----------
function isMorocco(place) {
  return !!place && countryOf(place) === 'מרוקו';
}
function isSaturday(dateStr) {
  return new Date(dateStr + 'T12:00:00').getDay() === 6;
}

/** Returns { pct, reason } for the given day. */
function calcPct({ date, place, over12, over13, freeDay }) {
  const sat = isSaturday(date);
  if (isMorocco(place)) {
    if (sat) return { pct: 200, reason: 'מרוקו · שבת' };
    if (freeDay) return { pct: 100, reason: 'מרוקו · יום חופש' };
    return { pct: 150, reason: 'מרוקו · יום עבודה' };
  }
  if (sat) return { pct: 150, reason: 'שבת' };
  if (over12 && over13) return { pct: 200, reason: 'יום חול · מעל 13 שעות' };
  if (over12) return { pct: 150, reason: 'יום חול · מעל 12 שעות' };
  return { pct: 100, reason: 'יום חול · עד 12 שעות' };
}

// ---------- Helpers ----------
function ymd(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function todayStr() { return ymd(new Date()); }
function dayName(dateStr) {
  return dateStr ? 'יום ' + DAYS[new Date(dateStr + 'T12:00:00').getDay()] : '';
}
function fmtDate(dateStr) {
  const [y, m, d] = dateStr.split('-');
  return `${d}/${m}/${y}`;
}
function shortDate(dateStr) {
  const [, m, d] = dateStr.split('-');
  return `${d}/${m}`;
}
function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function flash(text, isErr = false) {
  const m = $('msg');
  m.textContent = text;
  m.className = 'msg show' + (isErr ? ' err' : '');
  clearTimeout(flash.t);
  flash.t = setTimeout(() => (m.className = 'msg'), 2600);
}

// ---------- Percentage dialog ----------
/** Opens the dialog; resolves to a number, 'auto', or null (cancel). */
function askPct(title, sub, current, canAuto) {
  const dlg = $('pctDialog');
  $('pctDialogTitle').textContent = title;
  $('pctDialogSub').textContent = sub;
  $('pctInput').value = current;
  $('pctAutoBtn').hidden = !canAuto;
  if (pctResolve) pctResolve(null); // a dialog still waiting is cancelled
  if (!dlg.open) dlg.showModal();
  setTimeout(() => $('pctInput').select(), 50);
  return new Promise((resolve) => { pctResolve = resolve; });
}
let pctResolve = null;
/** Closes the dialog and hands the answer straight to whoever opened it. */
function finishPct(action) {
  const resolve = pctResolve;
  pctResolve = null;
  if ($('pctDialog').open) $('pctDialog').close();
  if (!resolve) return;
  if (action === 'auto') return resolve('auto');
  const n = Math.round(Number($('pctInput').value));
  resolve(action === 'save' && $('pctInput').value !== '' && n >= 0 && n <= 1000 ? n : null);
}
$('pctForm').addEventListener('submit', (e) => { e.preventDefault(); finishPct('save'); });
$('pctAutoBtn').addEventListener('click', () => finishPct('auto'));
$('pctCancelBtn').addEventListener('click', () => finishPct('cancel'));
$('pctDialog').addEventListener('cancel', (e) => { e.preventDefault(); finishPct('cancel'); }); // Escape / back
document.querySelectorAll('#pctDialog .chips button').forEach((b) =>
  b.addEventListener('click', () => { $('pctInput').value = b.dataset.v; }));
$('pctDialog').addEventListener('click', (e) => { if (e.target === $('pctDialog')) finishPct('cancel'); });

// ---------- Date range (one calendar: 1st tap = start, 2nd tap = end) ----------
let rangeStart = todayStr();
let rangeEnd = null; // null = single day
let pickingEnd = false; // false = next tap picks the start date
let calView = new Date();

function renderCalendar() {
  const y = calView.getFullYear(), m = calView.getMonth();
  $('calTitle').textContent = `${MONTHS[m]} ${y}`;
  const first = new Date(y, m, 1).getDay();
  const count = new Date(y, m + 1, 0).getDate();
  const end = rangeEnd || rangeStart;
  const today = todayStr();
  let html = '<span></span>'.repeat(first);
  for (let d = 1; d <= count; d++) {
    const ds = ymd(new Date(y, m, d));
    const cls = [
      ds === rangeStart && 'start',
      ds === end && 'end',
      ds > rangeStart && ds < end && 'in',
      ds === today && 'today',
      new Date(y, m, d).getDay() === 6 && 'sat',
      entries.some((e) => e.date === ds) && 'has',
    ].filter(Boolean).join(' ');
    html += `<button type="button" class="${cls}" data-d="${ds}"><span>${d}</span></button>`;
  }
  $('calDays').innerHTML = html;
  $('calHint').textContent = pickingEnd
    ? 'לתקופה: לחץ על תאריך הסיום. ליום אחד: אישור'
    : 'לחץ על תאריך ההתחלה';
}

function toggleCal(open) {
  const sheet = $('calSheet');
  sheet.hidden = open === undefined ? !sheet.hidden : !open;
  $('dateBtn').classList.toggle('open', !sheet.hidden);
  if (!sheet.hidden) {
    pickingEnd = false;
    calView = new Date(rangeStart + 'T12:00:00');
    renderCalendar();
  }
}

$('dateBtn').addEventListener('click', () => toggleCal());
$('calPrev').addEventListener('click', () => { calView.setMonth(calView.getMonth() - 1, 1); renderCalendar(); });
$('calNext').addEventListener('click', () => { calView.setMonth(calView.getMonth() + 1, 1); renderCalendar(); });
$('calDays').addEventListener('click', (e) => {
  const d = e.target.closest('button')?.dataset.d;
  if (!d) return;
  if (!pickingEnd || d < rangeStart) {
    rangeStart = d; rangeEnd = null; pickingEnd = true;
  } else {
    rangeEnd = d === rangeStart ? null : d; pickingEnd = false;
  }
  overrides = {};
  renderCalendar();
  refreshForm();
});
$('calToday').addEventListener('click', () => {
  rangeStart = todayStr(); rangeEnd = null; pickingEnd = true; overrides = {};
  calView = new Date(); renderCalendar(); refreshForm();
});
$('calOk').addEventListener('click', () => toggleCal(false));

// ---------- Form ----------
let overrides = {}; // date -> percentage typed by hand for the report being written

function formState() {
  return {
    place: selectedPlace,
    over12: $('over12').checked,
    over13: $('over13').checked,
    freeDay: $('freeDay').checked,
  };
}

/** Every date from start to end (inclusive). */
function allDates() {
  const out = [];
  const end = rangeEnd || rangeStart;
  for (let d = new Date(rangeStart + 'T12:00:00'); ymd(d) <= end; d.setDate(d.getDate() + 1)) out.push(ymd(d));
  return out;
}

/** The entry that would be saved for one date, given the form state. */
function entryFor(date, s) {
  const morocco = isMorocco(s.place);
  const sat = isSaturday(date);
  const e = {
    date,
    place: s.place,
    morocco,
    over12: !morocco && !sat && s.over12,
    over13: !morocco && !sat && s.over12 && s.over13,
    freeDay: morocco && !sat && s.freeDay,
  };
  const { pct, reason } = calcPct(e);
  return { ...e, pct, reason };
}

/** Entry including any percentage typed by hand. */
function finalEntry(date, s) {
  const e = entryFor(date, s);
  if (overrides[date] != null) { e.pct = overrides[date]; e.manual = true; e.reason = 'אחוז שהוזן ידנית'; }
  return e;
}

function refreshForm() {
  const s = formState();
  const dates = allDates();
  if (rangeEnd) {
    $('dateLabel').textContent = `${shortDate(rangeStart)} – ${shortDate(rangeEnd)}`;
    $('dayName').textContent = `${dates.length} ימים · ${dayName(rangeStart)} עד ${dayName(rangeEnd)}`;
  } else {
    $('dateLabel').textContent = fmtDate(rangeStart);
    $('dayName').textContent = dayName(rangeStart) + (rangeStart === todayStr() ? ' · היום' : '');
  }

  const anyWeekday = dates.some((d) => !isSaturday(d));
  const morocco = isMorocco(s.place);
  $('over12Row').hidden = morocco || !anyWeekday;
  $('over13Row').hidden = morocco || !anyWeekday || !s.over12;
  if (!s.over12) $('over13').checked = false;
  $('freeDayRow').hidden = !morocco || !anyWeekday;
  document.querySelector('.switches').hidden =
    $('over12Row').hidden && $('over13Row').hidden && $('freeDayRow').hidden;

  $('placeLabel').textContent = s.place || 'בחר מקום';
  $('placeBtn').classList.toggle('empty', !s.place);
  $('placeCountry').hidden = !s.place;
  $('placeCountry').textContent = s.place ? countryOf(s.place) : '';
  $('placeCountry').classList.toggle('mor', morocco);

  const multi = dates.length > 1;
  $('pctTitle').textContent = multi ? `אחוז שכר ל־${dates.length} ימים` : 'אחוז שכר ליום זה';
  $('pct').hidden = multi;
  $('pctReason').hidden = multi;
  $('pctList').hidden = !multi;
  $('saveBtn').textContent = multi ? `שמור ${dates.length} דיווחים` : 'שמור דיווח';

  if (multi) {
    $('pctList').innerHTML = dates.map((d) => {
      const e = finalEntry(d, s);
      return `<li><span>${shortDate(d)} · ${dayName(d)}</span>
        <button type="button" class="pct-pill${e.manual ? ' manual' : ''}" data-d="${d}">${e.pct}%</button></li>`;
    }).join('');
  } else {
    const e = finalEntry(dates[0], s);
    $('pct').textContent = e.pct + '%';
    $('pct').classList.toggle('manual', !!e.manual);
    $('pctReason').textContent = e.reason;
  }
}

async function editFormPct(date) {
  const s = formState();
  const auto = entryFor(date, s).pct;
  const cur = overrides[date] ?? auto;
  const v = await askPct('שינוי אחוז שכר', `${fmtDate(date)} · ${dayName(date)} · לפי הכללים: ${auto}%`, cur, overrides[date] != null);
  if (v === null) return;
  if (v === 'auto' || v === auto) delete overrides[date]; else overrides[date] = v;
  refreshForm();
}
$('pct').addEventListener('click', () => editFormPct(rangeStart));
$('pctList').addEventListener('click', (e) => {
  const d = e.target.closest('.pct-pill')?.dataset.d;
  if (d) editFormPct(d);
});

function resetToggles() {
  $('over12').checked = false;
  $('over13').checked = false;
  $('freeDay').checked = false;
}

// ---------- Places dropdown ----------
function renderPlaces() {
  const ul = $('placeList');
  if (!places.length) {
    ul.innerHTML = '<li class="empty-li">אין מקומות עדיין – הוסף למטה</li>';
    return;
  }
  ul.innerHTML = places.map((p, i) => `
    <li class="${p.name === selectedPlace ? 'selected' : ''}">
      <button type="button" class="pick" data-i="${i}">
        <span>${esc(p.name)}</span>
        <span class="country${p.country === 'מרוקו' ? ' mor' : ''}">${esc(p.country)}</span>
      </button>
      <button type="button" class="del" data-i="${i}" aria-label="מחק ${esc(p.name)}">
        <svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>
      </button>
    </li>`).join('');
}

function toggleSheet(open) {
  const sheet = $('placeSheet');
  sheet.hidden = open === undefined ? !sheet.hidden : !open;
  $('placeBtn').classList.toggle('open', !sheet.hidden);
  if (!sheet.hidden) renderPlaces();
}

$('placeBtn').addEventListener('click', () => toggleSheet());

$('placeList').addEventListener('click', (e) => {
  const btn = e.target.closest('button');
  if (!btn) return;
  const i = Number(btn.dataset.i);
  if (btn.classList.contains('pick')) {
    selectedPlace = places[i].name;
    overrides = {};
    toggleSheet(false);
    refreshForm();
  } else if (btn.classList.contains('del')) {
    const name = places[i].name;
    if (!confirm(`למחוק את "${name}" מהרשימה?`)) return;
    places.splice(i, 1);
    store(K_PLACES, places);
    if (selectedPlace === name) selectedPlace = '';
    renderPlaces();
    refreshForm();
  }
});

$('newCountry').innerHTML = COUNTRIES.map((c) => `<option>${c}</option>`).join('');
let countryTouched = false;
$('newPlace').addEventListener('input', () => {
  if (!countryTouched) $('newCountry').value = guessCountry($('newPlace').value);
});
$('newCountry').addEventListener('change', () => { countryTouched = true; });

$('addPlaceForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const name = $('newPlace').value.trim();
  if (!name) return;
  if (!places.some((p) => p.name === name)) {
    places.push({ name, country: $('newCountry').value });
    store(K_PLACES, places);
  }
  selectedPlace = name;
  overrides = {};
  $('newPlace').value = '';
  $('newCountry').value = 'ישראל';
  countryTouched = false;
  toggleSheet(false);
  refreshForm();
});

document.addEventListener('click', (e) => {
  // Ignore clicks on items that were just re-rendered (no longer in the page)
  if (!document.contains(e.target) || e.target.closest('dialog')) return;
  if (!e.target.closest('#placeField')) toggleSheet(false);
  if (!e.target.closest('#dateField')) { $('calSheet').hidden = true; $('dateBtn').classList.remove('open'); }
});

// ---------- Save ----------
$('saveBtn').addEventListener('click', () => {
  const s = formState();
  const dates = allDates();
  if (!s.place) return flash('נא לבחור מקום', true);

  const clash = dates.filter((d) => entries.some((x) => x.date === d));
  if (clash.length && !confirm(`כבר יש דיווח ל־${clash.map(fmtDate).join(', ')}. להחליף?`)) return;

  dates.forEach((d) => {
    const { reason, ...entry } = finalEntry(d, s);
    const i = entries.findIndex((x) => x.date === d);
    if (i >= 0) entries[i] = entry; else entries.push(entry);
  });
  entries.sort((a, b) => a.date.localeCompare(b.date));
  store(K_ENTRIES, entries);

  curMonth = dates[dates.length - 1].slice(0, 7);
  renderEntries();
  resetToggles();
  overrides = {};
  rangeStart = todayStr();
  rangeEnd = null;
  refreshForm();
  flash(dates.length > 1 ? `${dates.length} דיווחים נשמרו ✓` : 'הדיווח נשמר ✓');
});

// ---------- History ----------
let curMonth = todayStr().slice(0, 7);

function monthEntries() {
  return entries.filter((e) => e.date.startsWith(curMonth));
}

function entryNote(e) {
  const bits = [];
  if (e.over13) bits.push('מעל 13 ש׳');
  else if (e.over12) bits.push('מעל 12 ש׳');
  if (e.freeDay && !e.note) bits.push('יום חופש');
  if (e.note) bits.push(esc(e.note));
  return bits.join(' · ');
}

function renderEntries() {
  const [y, m] = curMonth.split('-').map(Number);
  $('monthLabel').textContent = `${MONTHS[m - 1]} ${y}`;
  const list = monthEntries();
  const ul = $('entries');
  if (!list.length) {
    ul.innerHTML = '<li class="none">אין דיווחים בחודש הזה</li>';
    $('summary').innerHTML = '';
    return;
  }
  ul.innerHTML = list.map((e) => {
    const d = new Date(e.date + 'T12:00:00');
    const note = entryNote(e);
    return `
    <li class="${isSaturday(e.date) ? 'sat' : ''}">
      <div class="day"><b>${d.getDate()}</b><small>${DAYS[d.getDay()]}</small></div>
      <div class="meta">
        <strong>${esc(e.place)} <span class="country small${e.morocco ? ' mor' : ''}">${esc(countryOf(e.place))}</span></strong>
        ${note ? `<small>${note}</small>` : ''}
      </div>
      <button type="button" class="pct-pill p${e.pct}${e.manual ? ' manual' : ''}" data-date="${e.date}" aria-label="שינוי אחוז">${e.pct}%</button>
      <button type="button" class="del" data-date="${e.date}" aria-label="מחק דיווח">
        <svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>
      </button>
    </li>`;
  }).join('');

  const counts = {};
  list.forEach((e) => (counts[e.pct] = (counts[e.pct] || 0) + 1));
  const totalDays = list.reduce((sum, e) => sum + e.pct / 100, 0);
  $('summary').innerHTML =
    `<div class="stat"><b>${list.length}</b><small>ימי עבודה</small></div>` +
    `<div class="stat main"><b>${+totalDays.toFixed(2)}</b><small>ימי שכר</small></div>` +
    `<div class="stat breakdown">${Object.keys(counts).sort((a, b) => a - b)
      .map((p) => `<span><b>${counts[p]}</b> × ${p}%</span>`).join('')}</div>`;
}

$('entries').addEventListener('click', async (ev) => {
  const pctBtn = ev.target.closest('.pct-pill');
  const delBtn = ev.target.closest('.del');
  if (pctBtn) {
    const e = entries.find((x) => x.date === pctBtn.dataset.date);
    if (!e) return;
    const auto = calcPct(e).pct;
    const v = await askPct('שינוי אחוז שכר', `${fmtDate(e.date)} · ${e.place} · לפי הכללים: ${auto}%`, e.pct, !!e.manual);
    if (v === null) return;
    if (v === 'auto' || v === auto) { e.pct = auto; delete e.manual; } else { e.pct = v; e.manual = true; }
    store(K_ENTRIES, entries);
    renderEntries();
  } else if (delBtn) {
    const date = delBtn.dataset.date;
    if (!confirm(`למחוק את הדיווח של ${fmtDate(date)}?`)) return;
    entries = entries.filter((x) => x.date !== date);
    store(K_ENTRIES, entries);
    renderEntries();
  }
});

function shiftMonth(n) {
  const [y, m] = curMonth.split('-').map(Number);
  curMonth = ymd(new Date(y, m - 1 + n, 1)).slice(0, 7);
  renderEntries();
}
$('monthPrev').addEventListener('click', () => shiftMonth(-1));
$('monthNext').addEventListener('click', () => shiftMonth(1));

$('exportBtn').addEventListener('click', () => {
  const list = monthEntries();
  if (!list.length) return flash('אין דיווחים לייצוא בחודש הזה', true);
  const rows = [['תאריך', 'יום', 'מקום', 'מדינה', 'מעל 12 שעות', 'מעל 13 שעות', 'יום חופש', 'הערה', 'אחוז שכר']];
  list.forEach((e) => rows.push([
    fmtDate(e.date), DAYS[new Date(e.date + 'T12:00:00').getDay()], e.place, countryOf(e.place),
    e.over12 ? 'כן' : '', e.over13 ? 'כן' : '', e.freeDay ? 'כן' : '', e.note || (e.manual ? 'אחוז ידני' : ''), e.pct + '%',
  ]));
  const csv = '﻿' + rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = `BarbiQ-${curMonth}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
});

// ---------- One-time import of past reports (history.js) ----------
// Each history date is imported once. Dates already imported are remembered, so a day
// he deleted on purpose never comes back, but days added to history.js later still arrive.
const K_IMPORTED = 'barbiq.importedDates';
const ADDED_LATER = ['2026-08-09', '2026-08-10', '2026-08-11', '2026-08-12'];

function importHistory() {
  if (!window.BARBIQ_HISTORY) return;
  const year = window.BARBIQ_HISTORY_YEAR;
  const lines = window.BARBIQ_HISTORY.trim().split('\n').map((l) => l.trim()).filter(Boolean)
    .map((line) => {
      const [dm, place, flags = '', note = ''] = line.split('|').map((x) => x.trim());
      const [d, m] = dm.split('/');
      return { date: `${year}-${m}-${d}`, place, flags, note };
    });

  let imported = load(K_IMPORTED, null);
  if (!imported) {
    // Phones that ran the first version of the import: everything but the later days is done.
    const oldKey = 'barbiq.historyImported.' + year;
    imported = load(oldKey, false) ? lines.map((l) => l.date).filter((d) => !ADDED_LATER.includes(d)) : [];
  }
  const done = new Set(imported);

  let added = 0;
  lines.forEach(({ date, place, flags, note }) => {
    if (done.has(date)) return;
    done.add(date);
    if (!places.some((p) => p.name === place)) places.push({ name: place, country: guessCountry(place) });
    if (entries.some((x) => x.date === date)) return; // never overwrite his own report
    const e = entryFor(date, { place, over12: /\bo12\b/.test(flags), over13: false, freeDay: /\bfree\b/.test(flags) });
    delete e.reason;
    const forced = flags.match(/pct=(\d+)/);
    if (forced) { e.pct = Number(forced[1]); e.manual = true; }
    if (note) e.note = note;
    entries.push(e);
    added++;
  });
  entries.sort((a, b) => a.date.localeCompare(b.date));
  store(K_PLACES, places);
  store(K_ENTRIES, entries);
  store(K_IMPORTED, [...done]);
  if (added) setTimeout(() => flash(`נוספו ${added} דיווחים מהשנה האחרונה ✓`), 300);
}

// ---------- Init ----------
importHistory();
store(K_PLACES, places); // saves converted place data
['over12', 'over13', 'freeDay'].forEach((id) => $(id).addEventListener('change', () => { overrides = {}; refreshForm(); }));
{
  const t = new Date();
  $('todayChip').textContent = `${DAYS[t.getDay()]} · ${shortDate(todayStr())}`;
}
refreshForm();
renderEntries();

// Offline support / install as an app
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
