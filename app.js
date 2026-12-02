// BarbiQ – hours report. All data is kept on this device (localStorage).

const DAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
const DEFAULT_PLACES = ['מרוקו'];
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

const MOROCCO_NAME = /מרוקו|moroc|morroc/i;

// Places are { name, morocco }. Older saves were plain strings – convert them.
let places = load(K_PLACES, DEFAULT_PLACES).map((p) =>
  typeof p === 'string' ? { name: p, morocco: MOROCCO_NAME.test(p) } : p);
let entries = load(K_ENTRIES, []);
let selectedPlace = '';

// ---------- Pay rules ----------
function isMorocco(place) {
  if (!place) return false;
  const p = places.find((x) => x.name === place);
  return p ? p.morocco : MOROCCO_NAME.test(place);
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
function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function dayName(dateStr) {
  return dateStr ? 'יום ' + DAYS[new Date(dateStr + 'T12:00:00').getDay()] : '';
}
function fmtDate(dateStr) {
  const [y, m, d] = dateStr.split('-');
  return `${d}/${m}/${y}`;
}
function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function flash(text, isErr = false) {
  const m = $('msg');
  m.textContent = text;
  m.className = 'msg' + (isErr ? ' err' : '');
  clearTimeout(flash.t);
  flash.t = setTimeout(() => (m.textContent = ''), 2500);
}

// ---------- Form ----------
function formState() {
  return {
    date: $('date').value,
    place: selectedPlace,
    over12: $('over12').checked,
    over13: $('over13').checked,
    freeDay: $('freeDay').checked,
  };
}

function refreshForm() {
  const s = formState();
  $('dayName').textContent = dayName(s.date);

  const sat = s.date && isSaturday(s.date);
  const morocco = isMorocco(s.place);

  // Hours boxes only matter on a regular weekday at a regular place
  $('over12Row').hidden = morocco || sat;
  $('over13Row').hidden = morocco || sat || !s.over12;
  if (!s.over12) $('over13').checked = false;
  // Free day only matters for Morocco on a weekday
  $('freeDayRow').hidden = !morocco || sat;

  $('placeLabel').textContent = s.place || 'בחר מקום';
  $('placeBtn').classList.toggle('empty', !s.place);

  if (!s.date) { $('pct').textContent = '—'; $('pctReason').textContent = ''; return; }
  const { pct, reason } = calcPct(formState());
  $('pct').textContent = pct + '%';
  $('pctReason').textContent = reason;
}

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
      <button type="button" class="pick" data-i="${i}">${esc(p.name)}</button>
      <button type="button" class="mor ${p.morocco ? 'on' : ''}" data-i="${i}"
        aria-pressed="${p.morocco}" title="תעריף מרוקו">מרוקו</button>
      <button type="button" class="del" data-i="${i}" aria-label="מחק ${esc(p.name)}">✕</button>
    </li>`).join('');
}

function toggleSheet(open) {
  const sheet = $('placeSheet');
  sheet.hidden = open === undefined ? !sheet.hidden : !open;
  if (!sheet.hidden) renderPlaces();
}

$('placeBtn').addEventListener('click', () => toggleSheet());

$('placeList').addEventListener('click', (e) => {
  const btn = e.target.closest('button');
  if (!btn) return;
  const i = Number(btn.dataset.i);
  if (btn.classList.contains('pick')) {
    selectedPlace = places[i].name;
    toggleSheet(false);
    refreshForm();
  } else if (btn.classList.contains('mor')) {
    places[i].morocco = !places[i].morocco;
    store(K_PLACES, places);
    renderPlaces();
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

$('addPlaceForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const name = $('newPlace').value.trim();
  if (!name) return;
  const morocco = $('newMorocco').checked || MOROCCO_NAME.test(name);
  const existing = places.find((p) => p.name === name);
  if (existing) existing.morocco = existing.morocco || morocco;
  else places.push({ name, morocco });
  store(K_PLACES, places);
  selectedPlace = name;
  $('newPlace').value = '';
  $('newMorocco').checked = false;
  toggleSheet(false);
  refreshForm();
});

document.addEventListener('click', (e) => {
  // Ignore clicks on list items that were just re-rendered (no longer in the page)
  if (document.contains(e.target) && !e.target.closest('.field')) toggleSheet(false);
});

// ---------- Save ----------
$('saveBtn').addEventListener('click', () => {
  const s = formState();
  if (!s.date) return flash('נא לבחור תאריך', true);
  if (!s.place) return flash('נא לבחור מקום', true);

  const existing = entries.findIndex((x) => x.date === s.date);
  if (existing >= 0 && !confirm(`כבר יש דיווח ל־${fmtDate(s.date)}. להחליף אותו?`)) return;

  const { pct } = calcPct(s);
  const entry = {
    date: s.date,
    place: s.place,
    morocco: isMorocco(s.place),
    over12: !$('over12Row').hidden && s.over12,
    over13: !$('over13Row').hidden && s.over13,
    freeDay: !$('freeDayRow').hidden && s.freeDay,
    pct,
  };
  if (existing >= 0) entries[existing] = entry; else entries.push(entry);
  entries.sort((a, b) => a.date.localeCompare(b.date));
  store(K_ENTRIES, entries);

  $('month').value = s.date.slice(0, 7);
  renderEntries();
  resetToggles();
  refreshForm();
  flash('הדיווח נשמר ✓');
});

// ---------- History ----------
function monthEntries() {
  const m = $('month').value;
  return entries.filter((e) => e.date.startsWith(m));
}

function entryNote(e) {
  const bits = [];
  if (e.morocco && !MOROCCO_NAME.test(e.place)) bits.push('מרוקו');
  if (e.over13) bits.push('מעל 13 ש׳');
  else if (e.over12) bits.push('מעל 12 ש׳');
  if (e.freeDay) bits.push('יום חופש');
  return bits.join(' · ');
}

function renderEntries() {
  const list = monthEntries();
  const ul = $('entries');
  if (!list.length) {
    ul.innerHTML = '<li class="none">אין דיווחים בחודש הזה</li>';
    $('summary').innerHTML = '';
    return;
  }
  ul.innerHTML = list.map((e) => `
    <li>
      <div class="meta">
        <strong>${fmtDate(e.date)} · ${dayName(e.date)}</strong>
        <small>${esc(e.place)}${entryNote(e) ? ' · ' + entryNote(e) : ''}</small>
      </div>
      <span class="pct">${e.pct}%</span>
      <button class="del" data-date="${e.date}" aria-label="מחק דיווח">✕</button>
    </li>`).join('');

  const counts = {};
  list.forEach((e) => (counts[e.pct] = (counts[e.pct] || 0) + 1));
  const totalDays = list.reduce((sum, e) => sum + e.pct / 100, 0);
  $('summary').innerHTML =
    `<span class="chip"><b>${list.length}</b> ימים</span>` +
    Object.keys(counts).sort((a, b) => a - b)
      .map((p) => `<span class="chip">${p}%: <b>${counts[p]}</b></span>`).join('') +
    `<span class="chip">סה״כ ימי שכר: <b>${+totalDays.toFixed(2)}</b></span>`;
}

$('entries').addEventListener('click', (e) => {
  const btn = e.target.closest('.del');
  if (!btn) return;
  const date = btn.dataset.date;
  if (!confirm(`למחוק את הדיווח של ${fmtDate(date)}?`)) return;
  entries = entries.filter((x) => x.date !== date);
  store(K_ENTRIES, entries);
  renderEntries();
});

$('month').addEventListener('change', renderEntries);

$('exportBtn').addEventListener('click', () => {
  const list = monthEntries();
  if (!list.length) return alert('אין דיווחים לייצוא בחודש הזה');
  const rows = [['תאריך', 'יום', 'מקום', 'מעל 12 שעות', 'מעל 13 שעות', 'יום חופש', 'אחוז שכר']];
  list.forEach((e) => rows.push([
    fmtDate(e.date), DAYS[new Date(e.date + 'T12:00:00').getDay()], e.place,
    e.over12 ? 'כן' : '', e.over13 ? 'כן' : '', e.freeDay ? 'כן' : '', e.pct + '%',
  ]));
  const csv = '﻿' + rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = `BarbiQ-${$('month').value}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
});

// ---------- Init ----------
['date', 'over12', 'over13', 'freeDay'].forEach((id) => $(id).addEventListener('change', refreshForm));
$('date').value = todayStr();
$('month').value = todayStr().slice(0, 7);
refreshForm();
renderEntries();

// Offline support / install as an app
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
