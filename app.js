/* 2027 Ledger — a personal objectives app.
   Data lives in the owner's Google Drive through a small Apps Script (see apps-script/Code.gs).
   This file holds no personal data. */
'use strict';

const LS_DATA = 'ledger.data.v1';
const LS_CONN = 'ledger.conn.v1';
const LS_DIRTY = 'ledger.dirty.v1';
const YEAR = 2027;
const MAX_GOALS = 10;
const MAX_AREAS = 7;
const PALETTE = ['#2F6B4F', '#6E5A8A', '#B5473D', '#D99A2B', '#2F5C8F', '#7FA58A', '#1B1A17', '#8C5E3C'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/* ---------- helpers ---------- */
const $ = (s, el = document) => el.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = (p) => p + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const todayISO = () => new Date().toISOString().slice(0, 10);
const fmtDate = (iso) => { if (!iso) return 'No date'; const d = new Date(iso + 'T12:00:00'); return d.getDate() + ' ' + MONTHS[d.getMonth()]; };
function isoWeek(date = new Date()) {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const day = d.getUTCDay() || 7; d.setUTCDate(d.getUTCDate() + 4 - day);
  const y0 = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return { year: d.getUTCFullYear(), week: Math.ceil(((d - y0) / 86400000 + 1) / 7) };
}
const weekKey = (date = new Date()) => { const w = isoWeek(date); return w.year + '-W' + String(w.week).padStart(2, '0'); };
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast._t); toast._t = setTimeout(() => (t.hidden = true), 2600); }

/* ---------- data ---------- */
function blankData() {
  const names = ['Money', 'Spirit', 'Love & Relationships', 'Fun & Hobbies', 'Studies', 'Health & Body', 'Germany'];
  return {
    version: 1, updatedAt: 0,
    areas: names.map((n, i) => ({ id: 'a' + (i + 1), name: n, color: PALETTE[i], base: 1, def1: '', def10: '', goals: [] })),
    milestones: [], reviews: []
  };
}
let D = load();
function load() { try { const d = JSON.parse(localStorage.getItem(LS_DATA)); if (d && d.areas) return d; } catch (e) {} return blankData(); }
function conn() { try { return JSON.parse(localStorage.getItem(LS_CONN)) || null; } catch (e) { return null; } }

function commit(msg) {
  D.updatedAt = Date.now();
  localStorage.setItem(LS_DATA, JSON.stringify(D));
  localStorage.setItem(LS_DIRTY, '1');
  if (msg) toast(msg);
  schedulePush();
  render();
}

const area = (id) => D.areas.find((a) => a.id === id);
const msOf = (aid) => D.milestones.filter((m) => m.areaId === aid && m.status !== 'dropped');
function levelOf(a) {
  let lvl = a.base;
  for (let L = a.base + 1; L <= 10; L++) {
    const ms = msOf(a.id).filter((m) => m.level === L);
    if (ms.length && ms.every((m) => m.status === 'hit')) lvl = L; else break;
  }
  return lvl;
}
const nextMs = (a) => msOf(a.id).filter((m) => m.level === levelOf(a) + 1);

/* ---------- sync with Google Drive (Apps Script) ---------- */
const sync = { state: 'local', busy: false, timer: null };
function setSync(s) { sync.state = s; const el = $('#syncbadge'); if (el) el.outerHTML = syncBadge(); }
function syncBadge() {
  const c = conn();
  const map = { local: ['#B8B2A6', c ? 'Not synced yet' : 'Only on this device'], ok: ['#2F6B4F', 'Saved to Drive'], saving: ['#D99A2B', 'Saving…'], offline: ['#B5473D', 'Offline, will sync later'], error: ['#B5473D', 'Sync problem'] };
  const [col, txt] = map[sync.state] || map.local;
  return `<a id="syncbadge" class="sync" href="#settings"><span class="dot" style="background:${col}"></span>${txt}</a>`;
}
async function api(payload) {
  const c = conn(); if (!c) throw new Error('not connected');
  const res = await fetch(c.url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ key: c.key, ...payload }), redirect: 'follow' });
  const j = await res.json();
  if (!j.ok) throw new Error(j.error || 'request failed');
  return j;
}
async function pull() {
  if (!conn()) return setSync('local');
  if (!navigator.onLine) return setSync('offline');
  try {
    setSync('saving');
    const j = await api({ action: 'load' });
    const remote = j.data;
    const dirty = localStorage.getItem(LS_DIRTY) === '1';
    if (remote && remote.areas && (!dirty || (remote.updatedAt || 0) > (D.updatedAt || 0))) {
      D = remote; localStorage.setItem(LS_DATA, JSON.stringify(D)); localStorage.removeItem(LS_DIRTY); render();
      setSync('ok');
    } else if (dirty) { await push(); } else setSync('ok');
    flushPhotos();
  } catch (e) { setSync(navigator.onLine ? 'error' : 'offline'); console.warn(e); }
}
function schedulePush() { clearTimeout(sync.timer); sync.timer = setTimeout(push, 1200); }
async function push(snapshot) {
  if (!conn()) return setSync('local');
  if (!navigator.onLine) return setSync('offline');
  if (sync.busy) return schedulePush();
  sync.busy = true; setSync('saving');
  try { await api({ action: 'save', data: D, snapshot: !!snapshot }); localStorage.removeItem(LS_DIRTY); setSync('ok'); }
  catch (e) { setSync(navigator.onLine ? 'error' : 'offline'); console.warn(e); }
  finally { sync.busy = false; }
}
window.addEventListener('online', () => pull());
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') pull(); });

/* ---------- photos: kept on the phone (IndexedDB) and uploaded to Drive ---------- */
const idb = (() => {
  let dbp;
  const open = () => dbp || (dbp = new Promise((res, rej) => { const r = indexedDB.open('ledger-photos', 1); r.onupgradeneeded = () => r.result.createObjectStore('p'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }));
  const tx = async (mode, fn) => { const db = await open(); return new Promise((res, rej) => { const t = db.transaction('p', mode); const s = t.objectStore('p'); const r = fn(s); t.oncomplete = () => res(r && r.result); t.onerror = () => rej(t.error); }); };
  return { get: (k) => tx('readonly', (s) => s.get(k)), set: (k, v) => tx('readwrite', (s) => s.put(v, k)), keys: () => tx('readonly', (s) => s.getAllKeys()) };
})();
async function shrink(file) {
  const bmp = await createImageBitmap(file).catch(() => null);
  const img = bmp || await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(file); });
  const max = 1600, w = img.width, h = img.height, k = Math.min(1, max / Math.max(w, h));
  const c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.82);
}
async function photoURL(id) {
  if (!id) return null;
  let rec = await idb.get(id).catch(() => null);
  if (!rec && conn() && navigator.onLine) {
    try { const j = await api({ action: 'photoGet', id }); if (j.dataUrl) { rec = { dataUrl: j.dataUrl, uploaded: true }; await idb.set(id, rec); } } catch (e) { console.warn(e); }
  }
  return rec ? rec.dataUrl : null;
}
async function flushPhotos() {
  if (!conn() || !navigator.onLine) return;
  const keys = await idb.keys().catch(() => []);
  for (const k of keys) {
    const rec = await idb.get(k);
    if (rec && !rec.uploaded) {
      try { await api({ action: 'photoPut', id: k, dataUrl: rec.dataUrl }); rec.uploaded = true; await idb.set(k, rec); } catch (e) { console.warn(e); return; }
    }
  }
}
function hydratePhotos(root = document) {
  root.querySelectorAll('img[data-photo]').forEach(async (img) => {
    const u = await photoURL(img.dataset.photo);
    if (u) img.src = u; else img.replaceWith(Object.assign(document.createElement('div'), { className: 'ph', textContent: 'Photo will appear when online' }));
  });
}

/* ---------- routing ---------- */
const ui = { area: null, openArea: null, review: null, editGoals: false, filter: 'all' };
function route() { return (location.hash || '#wheel').slice(1).split('/')[0]; }
window.addEventListener('hashchange', () => { window.scrollTo(0, 0); render(); });

function render() {
  const r = route();
  const views = { wheel: vWheel, scales: vScales, calendar: vCalendar, moments: vMoments, review: vReviewStart, settings: vSettings };
  const v = views[r] || vWheel;
  $('#app').innerHTML = v();
  document.querySelectorAll('#tabs a').forEach((a) => a.setAttribute('aria-current', a.dataset.tab === r ? 'page' : 'false'));
  $('#tabs').hidden = r === 'settings';
  hydratePhotos($('#app'));
}

/* ---------- Wheel ---------- */
function wheelSVG(sel) {
  const cx = 160, cy = 160, R = 130, n = D.areas.length || 1, gap = n > 1 ? 1.2 : 0;
  let s = '';
  for (let r = 1; r <= 10; r++) s += `<circle cx="160" cy="160" r="${R * r / 10}" fill="none" stroke="#1B1A17" stroke-opacity="${r % 5 ? 0.08 : 0.22}"/>`;
  D.areas.forEach((a, i) => {
    const am = (-90 + i * 360 / n) * Math.PI / 180;
    if (n > 1) s += `<line x1="160" y1="160" x2="${cx + R * Math.cos(am)}" y2="${cy + R * Math.sin(am)}" stroke="#1B1A17" stroke-opacity=".12"/>`;
  });
  D.areas.forEach((a, i) => {
    const a0 = (-90 + i * 360 / n + gap) * Math.PI / 180, a1 = (-90 + (i + 1) * 360 / n - gap) * Math.PI / 180;
    const r = R * levelOf(a) / 10, on = !sel || a.id === sel;
    const large = a1 - a0 > Math.PI ? 1 : 0;
    const d = n === 1 ? `M160 ${160 - r} A${r} ${r} 0 1 1 159.9 ${160 - r} Z` : `M160 160 L${cx + r * Math.cos(a0)} ${cy + r * Math.sin(a0)} A${r} ${r} 0 ${large} 1 ${cx + r * Math.cos(a1)} ${cy + r * Math.sin(a1)} Z`;
    s += `<path d="${d}" fill="${a.color}" fill-opacity="${on ? 1 : 0.28}" ${a.id === sel ? 'stroke="#1B1A17" stroke-width="1.5"' : ''} data-act="pickArea" data-id="${a.id}"/>`;
    const mid = (a0 + a1) / 2, lx = cx + (R + 16) * Math.cos(mid), ly = cy + (R + 16) * Math.sin(mid) + 4;
    const anc = Math.abs(Math.cos(mid)) < 0.3 ? 'middle' : Math.cos(mid) > 0 ? 'start' : 'end';
    const short = a.name.split(/[ &]/)[0];
    s += `<text x="${lx}" y="${ly}" text-anchor="${anc}" font-family="Inter, sans-serif" font-size="13" font-weight="${a.id === sel ? 700 : 500}" fill="${a.id === sel ? '#1B1A17' : '#5E5A52'}">${esc(short)}</text>`;
  });
  return `<svg viewBox="-40 -6 400 336" width="100%" style="max-width:320px;display:block;margin:0 auto" role="img" aria-label="Wheel of your areas; each slice reaches the area's current level out of 10">${s}</svg>`;
}
function vWheel() {
  if (!D.areas.length) return `<div class="empty">No areas yet. <a href="#settings">Add your areas in settings.</a></div>`;
  if (!ui.area || !area(ui.area)) ui.area = D.areas[0].id;
  const a = area(ui.area);
  const up = D.milestones.filter((m) => m.status === 'planned').sort((x, y) => (x.date || '9999').localeCompare(y.date || '9999'))[0];
  const goals = a.goals.map((g, i) => `
    <div class="row"><span class="num muted" style="width:18px;font-size:13px">${i + 1}</span>
    ${ui.editGoals ? `<input class="field" style="border:0;flex:1" value="${esc(g)}" data-act="goalEdit" data-i="${i}" aria-label="Goal ${i + 1}"><button class="del" data-act="goalDel" data-i="${i}" aria-label="Delete goal">×</button>` : `<span style="flex:1;font-size:15px;font-weight:500;padding:10px 0">${esc(g)}</span>`}</div>`).join('');
  return `
  <div class="head">
    <div><div class="eyebrow">Week ${isoWeek().week} · ${new Date().toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}</div><h1 class="year">${YEAR}</h1></div>
    <div style="text-align:right;display:flex;flex-direction:column;align-items:flex-end;gap:6px">
      <a href="#settings" class="icon-btn" aria-label="Settings" style="margin:-8px -10px 0 0"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg></a>
      ${up ? `<a href="#scales" data-act="openArea" data-id="${up.areaId}" style="text-decoration:none"><div class="eyebrow">Next milestone</div><div class="serif" style="font-size:20px;line-height:1.2">${esc(up.title)} →</div></a>` : ''}
    </div>
  </div>
  ${wheelSVG(a.id)}
  <div class="chips">${D.areas.map((x) => `<button class="chip" aria-pressed="${x.id === a.id}" data-act="pickArea" data-id="${x.id}">${esc(x.name.split(/ &/)[0])} <span class="n">${levelOf(x)}</span></button>`).join('')}</div>
  <div class="section-h"><h2>${esc(a.name)} goals</h2><span class="small muted">${a.goals.length} of ${MAX_GOALS}${a.goals.length ? ` · <button class="link-btn" style="display:inline;width:auto;min-height:0;color:var(--ink);font-weight:600" data-act="toggleGoalEdit">${ui.editGoals ? 'Done' : 'Edit'}</button>` : ''}</span></div>
  <div class="pad">${goals || `<p class="empty" style="padding:16px 0">Goals are the year's fixed list for this area, like "Gym daily". Up to ${MAX_GOALS}.</p>`}
  ${a.goals.length < MAX_GOALS ? `<form data-form="goalAdd" style="display:flex;gap:12px;align-items:center;border-bottom:1px solid var(--line)"><span class="muted" style="width:18px">+</span><input class="field" style="border:0" name="g" placeholder="Add goal" aria-label="Add goal" autocomplete="off" enterkeyhint="done"></form>` : ''}
  </div>
  <div class="pad" style="margin-top:20px">${syncBadge()}</div>`;
}

/* ---------- Scales ---------- */
function scaleSVG(a) {
  const lv = levelOf(a), x = (i) => 8 + (i - 1) * (310 / 9);
  let s = `<line x1="8" y1="18" x2="318" y2="18" stroke="#1B1A17" stroke-opacity=".18" stroke-width="2"/>`;
  if (lv > 1) s += `<line x1="8" y1="18" x2="${x(lv)}" y2="18" stroke="${a.color}" stroke-width="4" stroke-linecap="round"/>`;
  for (let i = 1; i <= 10; i++) {
    let c;
    if (i < lv) c = `<circle cx="${x(i)}" cy="18" r="5" fill="${a.color}"/>`;
    else if (i === lv) c = `<circle cx="${x(i)}" cy="18" r="8" fill="${a.color}" stroke="#FBF8F2" stroke-width="2"/>`;
    else if (i === lv + 1) c = `<circle cx="${x(i)}" cy="18" r="5" fill="#FBF8F2" stroke="#1B1A17" stroke-width="1.5" stroke-dasharray="2 2"/>`;
    else if (i === 10) c = `<circle cx="${x(i)}" cy="18" r="5" fill="#FBF8F2" stroke="#1B1A17" stroke-width="1.5"/>`;
    else c = `<circle cx="${x(i)}" cy="18" r="3" fill="#1B1A17" fill-opacity=".25"/>`;
    s += c + `<text x="${x(i)}" y="41" text-anchor="middle" font-family="Inter, sans-serif" font-size="11" ${i === lv ? 'font-weight="700"' : ''} fill="#1B1A17">${i}</text>`;
  }
  return `<svg viewBox="0 0 326 44" width="100%" role="img" aria-label="${esc(a.name)} scale: level ${lv} of 10" style="display:block;margin-top:14px">${s}</svg>`;
}
function msRow(m, dark) {
  const late = m.status === 'planned' && m.date && m.date < todayISO();
  return `<div class="row" style="${dark ? '' : ''}">
    <button class="tick tick-hit ${m.status === 'hit' ? 'on' : ''}" data-act="toggleMs" data-id="${m.id}" aria-label="${m.status === 'hit' ? 'Mark not done' : 'Mark as hit'}: ${esc(m.title)}">${m.status === 'hit' ? '✓' : ''}</button>
    <button data-act="editMs" data-id="${m.id}" style="flex:1;border:0;background:none;text-align:left;padding:10px 0;font-size:15px;font-weight:${m.status === 'hit' ? 400 : 600}">${esc(m.title)}</button>
    <span class="small" style="color:${late ? 'var(--alert)' : 'var(--muted)'};font-weight:${late ? 600 : 400}">${m.status === 'hit' ? (m.photoId ? '📷 ' : '') + 'hit' : fmtDate(m.date)}</span></div>`;
}
function vScales() {
  if (!ui.openArea || !area(ui.openArea)) ui.openArea = (D.areas.find((a) => a.name === 'Germany') || D.areas[0] || {}).id;
  const a = area(ui.openArea);
  if (!a) return `<div class="empty">No areas yet.</div>`;
  const lv = levelOf(a), next = nextMs(a), done = msOf(a.id).filter((m) => m.level <= lv && m.status === 'hit');
  const later = msOf(a.id).filter((m) => m.level > lv + 1).sort((x, y) => x.level - y.level);
  const rows = D.areas.filter((x) => x.id !== a.id).map((x) => `
    <button class="row" data-act="openArea" data-id="${x.id}" style="width:100%;border-left:0;border-right:0;border-top:0;background:none;padding:0;text-align:left">
      <span style="width:120px;font-size:15px;font-weight:500">${esc(x.name)}</span>
      <span class="bar"><span style="width:${levelOf(x) * 10}%;background:${x.color}"></span></span>
      <span class="num" style="width:24px;text-align:right;font-size:22px">${levelOf(x)}</span></button>`).join('');
  return `
  <div class="head"><div><div class="eyebrow">Long-term · not bound to one year</div><h1 class="title">Scales</h1></div></div>
  <section class="card">
    <div style="display:flex;align-items:baseline;justify-content:space-between">
      <button data-act="editArea" data-id="${a.id}" style="border:0;background:none;padding:0;text-align:left"><h2 class="serif" style="font-size:26px">${esc(a.name)}</h2><span class="small muted">Edit area</span></button>
      <div class="serif" style="font-size:64px;font-weight:300;line-height:.8">${lv}<span style="font-size:20px;color:var(--muted)">/10</span></div>
    </div>
    ${scaleSVG(a)}
    ${lv < 10 ? `<div style="margin-top:14px;display:flex;justify-content:space-between;align-items:baseline"><h3 class="serif" style="font-size:20px">To reach level ${lv + 1}</h3>${next.length ? `<span class="small muted">${next.filter((m) => m.status === 'hit').length} of ${next.length} done</span>` : ''}</div>
    <div>${next.map((m) => msRow(m)).join('') || `<p class="small muted" style="margin:8px 0">Add the milestones that will move you to ${lv + 1}.</p>`}</div>
    <button class="link-btn" data-act="newMs" data-id="${a.id}" data-level="${lv + 1}"><span style="width:22px;text-align:center">+</span>Add milestone for level ${lv + 1}</button>` : `<p class="serif" style="font-size:20px">Level 10. Perfection reached.</p>`}
    ${later.length ? `<details style="margin-top:6px"><summary class="small muted" style="min-height:36px;display:flex;align-items:center">Later levels (${later.length})</summary>${later.map((m) => `<div class="row"><span class="num muted" style="width:22px">${m.level}</span><button data-act="editMs" data-id="${m.id}" style="flex:1;border:0;background:none;text-align:left;padding:10px 0;font-size:14px">${esc(m.title)}</button><span class="small muted">${fmtDate(m.date)}</span></div>`).join('')}</details>` : ''}
    ${done.length ? `<div class="small muted" style="margin-top:8px;padding-top:8px;border-top:1px dashed var(--line2);line-height:1.5">Done: ${done.map((m) => esc(m.title)).join(' · ')}</div>` : ''}
    ${a.def1 || a.def10 ? `<details style="margin-top:6px"><summary class="small muted" style="min-height:36px;display:flex;align-items:center">What 1 and 10 mean</summary><p class="small" style="line-height:1.5"><b>1</b> · ${esc(a.def1)}<br><b>10</b> · ${esc(a.def10)}</p></details>` : ''}
  </section>
  <div class="rule" style="margin:16px 24px 0">${rows.replace(/<button class="row"/g, '<button class="row"')}</div>`;
}

/* ---------- Calendar ---------- */
function vCalendar() {
  const ms = D.milestones.filter((m) => m.status !== 'dropped');
  const inYear = (m) => { const d = m.status === 'hit' ? (m.hitDate || m.date) : m.date; return d && d.startsWith(String(YEAR)) ? d : null; };
  const hit = ms.filter((m) => m.status === 'hit').length, planned = ms.filter((m) => m.status === 'planned').length;
  const late = ms.filter((m) => m.status === 'planned' && m.date && m.date < todayISO()).length;
  const monthRows = MONTHS.map((mn, mi) => {
    const dots = ms.filter((m) => { const d = inYear(m); return d && +d.slice(5, 7) === mi + 1; }).map((m) => {
      const d = inYear(m), day = +d.slice(8, 10), a = area(m.areaId) || { color: '#1B1A17' };
      const isLate = m.status === 'planned' && m.date < todayISO();
      const fill = m.status === 'hit' ? a.color : isLate ? 'var(--alert-bg)' : 'var(--paper)';
      const ring = isLate ? 'var(--alert)' : a.color;
      return `<button data-act="editMs" data-id="${m.id}" aria-label="${esc(m.title)}, ${fmtDate(d)}" style="position:absolute;top:2px;left:calc(${(day - 1) / 31 * 100}% - 14px);width:28px;height:28px;border:0;background:none;padding:0;display:flex;align-items:center;justify-content:center"><span style="width:12px;height:12px;border-radius:6px;background:${fill};border:2px solid ${ring};box-sizing:border-box"></span></button>`;
    }).join('');
    return `<div class="row" style="min-height:32px;gap:10px"><span style="width:32px;font-size:12px;font-weight:600;color:var(--muted)">${mn}</span><span style="flex:1;position:relative;height:32px">${dots}</span></div>`;
  }).join('');
  const nextUp = ms.filter((m) => m.status === 'planned').sort((x, y) => (x.date || '9999').localeCompare(y.date || '9999')).slice(0, 3);
  const undated = ms.filter((m) => m.status === 'planned' && !m.date).length;
  return `
  <div class="head"><div><div class="eyebrow">Projected milestones</div><h1 class="title">Calendar</h1></div>
  <div class="small muted" style="text-align:right;line-height:1.5">${hit} hit · ${planned} planned${late ? `<br><span style="color:var(--alert);font-weight:600">${late} slipping</span>` : ''}</div></div>
  <div class="pad small muted" style="display:flex;gap:14px;padding-bottom:8px">
    <span style="display:flex;align-items:center;gap:5px"><span class="dot" style="background:var(--ink);width:9px;height:9px"></span>hit</span>
    <span style="display:flex;align-items:center;gap:5px"><span class="dot" style="border:1.5px solid var(--ink)"></span>planned</span>
    <span style="display:flex;align-items:center;gap:5px"><span class="dot" style="border:1.5px solid var(--alert);background:var(--alert-bg)"></span>slipping</span></div>
  <div class="rule" style="margin:0 24px">${monthRows}</div>
  ${undated ? `<p class="pad small muted">${undated} planned milestone${undated > 1 ? 's have' : ' has'} no date yet. Tap one in Scales to set it.</p>` : ''}
  <div class="pad" style="margin-top:16px"><div class="eyebrow" style="margin-bottom:6px">Next up</div>
  ${nextUp.map((m) => { const a = area(m.areaId) || {}; return `<button class="row" data-act="editMs" data-id="${m.id}" style="width:100%;border-left:0;border-right:0;border-top:0;background:none;padding:0;text-align:left"><span style="width:4px;height:28px;border-radius:2px;background:${a.color}"></span><span style="flex:1"><span style="display:block;font-size:15px;font-weight:500">${esc(m.title)}</span><span class="small muted">${esc(a.name)} · level ${m.level}</span></span><span class="serif" style="font-size:16px">${fmtDate(m.date)}</span></button>`; }).join('') || '<p class="small muted">Nothing planned yet.</p>'}
  </div>`;
}

/* ---------- Moments ---------- */
function vMoments() {
  let hits = D.milestones.filter((m) => m.status === 'hit' && m.hitDate).sort((x, y) => (y.hitDate || '').localeCompare(x.hitDate || ''));
  const areasWith = D.areas.filter((a) => hits.some((m) => m.areaId === a.id));
  if (ui.filter !== 'all') hits = hits.filter((m) => m.areaId === ui.filter);
  const photos = hits.filter((m) => m.photoId).length;
  const groups = {};
  hits.forEach((m) => { const k = (m.hitDate || '').slice(0, 7) || 'undated'; (groups[k] = groups[k] || []).push(m); });
  const card = (m, big) => { const a = area(m.areaId) || {}; return `<button class="moment" data-act="openMoment" data-id="${m.id}" style="border:0;background:none;padding:0;text-align:left;width:100%">
      ${m.photoId ? `<img data-photo="${m.photoId}" alt="${esc(m.title)}">` : `<div class="ph" style="background:${a.color}22">${esc(m.note || 'No photo')}</div>`}
      <div style="display:flex;gap:10px;align-items:center;margin-top:8px">${big && m.levelUp ? `<span class="num" style="font-size:22px">${m.levelUp}</span>` : ''}<div style="flex:1;min-width:0"><div style="font-size:${big ? 15 : 13}px;font-weight:600">${esc(m.title)}</div><div class="small muted">${esc(a.name)}${m.note && m.photoId ? ' · “' + esc(m.note) + '”' : ''}</div></div></div></button>`; };
  const sections = Object.keys(groups).sort().reverse().map((k) => {
    const list = groups[k];
    const label = k === 'undated' ? 'Earlier' : MONTHS_LONG[+k.slice(5, 7) - 1] + (k.slice(0, 4) !== String(YEAR) ? ' ' + k.slice(0, 4) : '');
    return `<div class="section-h"><h2 style="font-size:22px">${label}</h2><span class="small muted">${list.length} milestone${list.length > 1 ? 's' : ''}</span></div>
      <div class="pad" style="margin-top:12px">${card(list[0], true)}${list.length > 1 ? `<div class="grid2" style="margin-top:14px">${list.slice(1).map((m) => card(m)).join('')}</div>` : ''}</div>`;
  }).join('');
  return `
  <div class="head"><div><div class="eyebrow">Your record · ${YEAR}</div><h1 class="title">Moments</h1></div><div class="small muted" style="text-align:right">${photos} photo${photos === 1 ? '' : 's'}<br>${hits.length} milestone${hits.length === 1 ? '' : 's'}</div></div>
  ${areasWith.length ? `<div class="chips" style="justify-content:flex-start"><button class="chip" aria-pressed="${ui.filter === 'all'}" data-act="filter" data-id="all">All</button>${areasWith.map((a) => `<button class="chip" aria-pressed="${ui.filter === a.id}" data-act="filter" data-id="${a.id}"><span class="dot" style="background:${a.color}"></span>${esc(a.name.split(/ &/)[0])}</button>`).join('')}</div>` : ''}
  ${sections || `<p class="empty">When you hit a milestone you can add a photo of the moment. They collect here, so you can look back at the year.</p>`}`;
}

/* ---------- overlays ---------- */
function openOverlay(html, dark) { const o = $('#overlay'); o.className = dark ? 'dark' : ''; o.innerHTML = `<div class="inner">${html}</div>`; o.hidden = false; document.body.style.overflow = 'hidden'; hydratePhotos(o); }
function closeOverlay() { const o = $('#overlay'); o.hidden = true; o.innerHTML = ''; document.body.style.overflow = ''; render(); }
const closeBtn = (act = 'close') => `<button class="icon-btn" data-act="${act}" aria-label="Close" style="margin-left:-12px"><svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M3 3l12 12M15 3L3 15" stroke="currentColor" stroke-width="1.6" fill="none"/></svg></button>`;

function msForm(m) {
  const a = area(m.areaId);
  openOverlay(`
  <div style="display:flex;justify-content:space-between;align-items:center">${closeBtn()}<span class="eyebrow">${esc(a.name)}</span><span style="width:32px"></span></div>
  <h1 class="serif" style="font-size:32px;margin-top:12px">${m._new ? 'New milestone' : 'Milestone'}</h1>
  <form data-form="ms" data-id="${m.id}">
    <label class="lbl" for="f-t">What is it?</label><input id="f-t" class="field" name="title" required value="${esc(m.title)}" placeholder="e.g. Reach 95 kg">
    <label class="lbl" for="f-l">Unlocks level</label><select id="f-l" class="field" name="level">${[2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => `<option ${n === m.level ? 'selected' : ''}>${n}</option>`).join('')}</select>
    <label class="lbl" for="f-d">Target date</label><input id="f-d" class="field" type="date" name="date" value="${esc(m.date || '')}">
    ${m.status === 'hit' ? `<label class="lbl" for="f-h">Date hit</label><input id="f-h" class="field" type="date" name="hitDate" value="${esc(m.hitDate || '')}">` : ''}
    <label class="lbl" for="f-n">Note</label><textarea id="f-n" class="field" name="note" placeholder="Optional">${esc(m.note || '')}</textarea>
    <div style="display:flex;gap:10px;margin-top:24px"><button class="btn primary" style="flex:1" type="submit">Save</button></div>
    ${m._new ? '' : `<div style="display:flex;gap:10px;margin-top:10px">${m.status === 'hit' ? `<button type="button" class="btn small" data-act="openMoment" data-id="${m.id}">${m.photoId ? 'View photo' : 'Add photo'}</button>` : ''}<button type="button" class="btn small" data-act="dropMs" data-id="${m.id}" style="color:var(--alert)">Delete</button></div>`}
  </form>`);
}

function momentView(m, opts = {}) {
  const a = area(m.areaId);
  const up = m.levelUp;
  openOverlay(`
  <div style="display:flex;justify-content:space-between;align-items:center">${closeBtn(opts.back || 'close')}<span class="eyebrow">${opts.fresh ? 'Milestone hit' : fmtDate(m.hitDate)}</span><span style="width:32px"></span></div>
  <div style="display:flex;align-items:flex-end;gap:14px;margin-top:8px">
    <span class="big-num">${up ? up.split('→')[1] : '✓'}</span>
    <div style="padding-bottom:14px;min-width:0"><div class="eyebrow">${esc(a.name)}${up ? ' · level unlocked' : ''}</div><h1 class="serif" style="font-size:26px;line-height:1.1;margin-top:4px">${esc(m.title)}</h1><div class="small muted" style="margin-top:4px">${fmtDate(m.hitDate)}${up ? ' · ' + up : ''}</div></div>
  </div>
  <div class="photo-slot" id="pslot">${m.photoId ? `<img data-photo="${m.photoId}" alt="Photo for ${esc(m.title)}">` : 'Add a photo of this moment<br>(the certificate, the people, the place)'}</div>
  <div class="grid2" style="margin-top:12px">
    <label class="btn" style="font-size:14px"><input type="file" accept="image/*" capture="environment" data-photo-for="${m.id}" hidden>Take photo</label>
    <label class="btn" style="font-size:14px"><input type="file" accept="image/*" data-photo-for="${m.id}" hidden>From library</label>
  </div>
  <label class="lbl" for="mnote">A line to remember it by</label>
  <input id="mnote" class="field serif" style="font-size:18px" data-act="momentNote" data-id="${m.id}" value="${esc(m.note || '')}" placeholder="How did it feel?">
  <div style="flex:1;min-height:24px"></div>
  <div style="display:flex;gap:10px">${opts.fresh ? `<button class="btn" data-act="${opts.back || 'close'}">Skip</button>` : ''}<button class="btn primary" style="flex:1" data-act="${opts.back || 'close'}">${opts.fresh ? 'Save to my record' : 'Done'}</button></div>`, true);
}

function areaForm(a) {
  openOverlay(`
  <div style="display:flex;justify-content:space-between;align-items:center">${closeBtn()}<span class="eyebrow">Area</span><span style="width:32px"></span></div>
  <form data-form="area" data-id="${a.id}">
    <label class="lbl" for="a-n">Name</label><input id="a-n" class="field" name="name" required value="${esc(a.name)}">
    <label class="lbl">Colour</label><div class="swatches">${PALETTE.map((c) => `<button type="button" aria-label="Colour ${c}" aria-pressed="${c === a.color}" data-act="swatch" data-c="${c}" style="background:${c}"></button>`).join('')}</div><input type="hidden" name="color" value="${a.color}">
    <label class="lbl" for="a-b">Starting level (where you are before any milestone in this app)</label><select id="a-b" class="field" name="base">${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => `<option ${n === a.base ? 'selected' : ''}>${n}</option>`).join('')}</select>
    <label class="lbl" for="a-1">What 1 means</label><textarea id="a-1" class="field" name="def1">${esc(a.def1)}</textarea>
    <label class="lbl" for="a-10">What 10 means</label><textarea id="a-10" class="field" name="def10">${esc(a.def10)}</textarea>
    <button class="btn primary" style="width:100%;margin-top:24px" type="submit">Save</button>
    ${D.areas.length > 1 ? `<button type="button" class="btn small" style="margin-top:10px;color:var(--alert)" data-act="delArea" data-id="${a.id}">Delete area</button>` : ''}
  </form>`);
}

/* ---------- Weekly review ---------- */
function vReviewStart() {
  const wk = weekKey(), done = D.reviews.find((r) => r.week === wk);
  const last = D.reviews[D.reviews.length - 1];
  const focus = last ? (last.focus || []).map((id) => D.milestones.find((m) => m.id === id)).filter(Boolean) : [];
  const pulseRows = D.areas.map((a) => {
    const pts = D.reviews.slice(-8).map((r) => (r.pulse || {})[a.id]).filter((v) => v);
    const spark = pts.length > 1 ? `<svg width="72" height="22" viewBox="0 0 72 22" aria-hidden="true"><polyline fill="none" stroke="${a.color}" stroke-width="2" points="${pts.map((v, i) => `${i * 72 / (pts.length - 1)},${20 - (v - 1) * 4.5}`).join(' ')}"/></svg>` : `<span class="small muted">–</span>`;
    return `<div class="row"><span class="dot" style="background:${a.color}"></span><span style="flex:1;font-size:14px">${esc(a.name)}</span>${spark}</div>`;
  }).join('');
  return `
  <div class="head"><div><div class="eyebrow">Sunday evening · about 5 minutes</div><h1 class="title">Review</h1></div></div>
  <div class="pad">
    <button class="btn primary" style="width:100%;margin-top:8px" data-act="startReview">${done ? 'Redo' : 'Start'} week ${isoWeek().week} review</button>
    ${done ? `<p class="small muted">Done for this week. Redoing it replaces it.</p>` : ''}
    <button class="link-btn" data-act="ics"><span style="width:22px;text-align:center">⏰</span>Add a Sunday 19:00 reminder to my calendar</button>
  </div>
  ${focus.length ? `<div class="section-h"><h2 style="font-size:20px">This week's focus</h2></div><div class="pad">${focus.map((m) => msRow(m)).join('')}</div>` : ''}
  <div class="section-h"><h2 style="font-size:20px">How it felt</h2><span class="small muted">last 8 weeks</span></div>
  <div class="pad">${pulseRows}</div>
  ${D.reviews.length ? `<div class="section-h"><h2 style="font-size:20px">Past reviews</h2></div><div class="pad">${D.reviews.slice(-6).reverse().map((r) => `<div class="row" style="align-items:flex-start;padding:10px 0"><span class="num" style="width:44px">${r.week.slice(-3)}</span><span style="flex:1;font-size:14px;line-height:1.4">${(r.wins || []).length} win${(r.wins || []).length === 1 ? '' : 's'}${r.note ? ' · ' + esc(r.note) : ''}</span></div>`).join('')}</div>` : ''}`;
}
function reviewStep() {
  const R = ui.review, steps = ['Wins', 'Pulse', 'Dates', 'Next week'];
  const header = `
  <div style="display:flex;justify-content:space-between;align-items:center">${closeBtn('closeReview')}<span class="eyebrow">Week ${isoWeek().week} review</span><span style="width:32px"></span></div>
  <div class="steps">${steps.map((_, i) => `<span class="${i <= R.step ? 'on' : ''}"></span>`).join('')}</div>
  <div class="steps-l">${steps.map((s, i) => `<span class="${i === R.step ? 'on' : ''}">${s}</span>`).join('')}</div>`;
  let body = '', next = 'Next';
  if (R.step === 0) {
    const cands = D.areas.flatMap((a) => nextMs(a)).filter((m) => m.status === 'planned' || R.wins.includes(m.id));
    body = `<h1 class="serif" style="font-size:36px;font-weight:300;line-height:1.05;margin-top:28px">Did anything move this week?</h1>
    <p class="muted" style="font-size:14px;line-height:1.45">Tick a milestone you hit. It fills its dot on the scale and the calendar, and you can add a photo.</p>
    ${cands.map((m) => { const a = area(m.areaId), on = R.wins.includes(m.id), lv = levelOf(a); return `<button class="rv-item ${on ? 'on' : ''}" data-act="rvWin" data-id="${m.id}" aria-pressed="${on}"><span class="tick ${on ? 'on' : ''}" style="color:var(--ink);border-color:${a.color === '#1B1A17' ? '#F2EDE3' : a.color};background:${on ? (a.color === '#1B1A17' ? '#F2EDE3' : a.color) : 'transparent'}">${on ? '✓' : ''}</span><span style="flex:1"><span style="display:block;font-size:15px;font-weight:500">${esc(m.title)}</span><span class="small muted">${esc(a.name)}</span></span><span class="serif muted">${lv} → ${m.level}</span></button>`; }).join('') || '<p class="muted">No open milestones. Add some in Scales.</p>'}`;
    next = R.wins.length ? 'Next: pulse check' : 'Nothing this week';
  } else if (R.step === 1) {
    body = `<h1 class="serif" style="font-size:36px;font-weight:300;line-height:1.05;margin-top:28px">How did each area feel?</h1>
    <p class="muted" style="font-size:14px">1 is rough, 5 is great. Just this week.</p>
    ${D.areas.map((a) => `<div style="margin-top:14px"><div style="font-size:14px;font-weight:600;margin-bottom:6px;display:flex;align-items:center;gap:8px"><span class="dot" style="background:${a.color === '#1B1A17' ? '#F2EDE3' : a.color}"></span>${esc(a.name)}</div><div class="pulse" role="group" aria-label="${esc(a.name)}">${[1, 2, 3, 4, 5].map((n) => `<button class="${R.pulse[a.id] === n ? 'on' : ''}" data-act="rvPulse" data-id="${a.id}" data-n="${n}" aria-pressed="${R.pulse[a.id] === n}">${n}</button>`).join('')}</div></div>`).join('')}`;
  } else if (R.step === 2) {
    const soon = new Date(Date.now() + 21 * 864e5).toISOString().slice(0, 10);
    const list = D.milestones.filter((m) => m.status === 'planned' && (!m.date || m.date <= soon));
    body = `<h1 class="serif" style="font-size:36px;font-weight:300;line-height:1.05;margin-top:28px">Are the dates still right?</h1>
    <p class="muted" style="font-size:14px">Milestones that are late, due in the next 3 weeks, or have no date.</p>
    ${list.map((m) => { const late = m.date && m.date < todayISO(); return `<div class="rv-item" style="display:block"><div style="font-size:15px;font-weight:500">${esc(m.title)}</div><div class="small" style="color:${late ? '#F4A79D' : 'var(--dark-muted)'}">${esc(area(m.areaId).name)}${late ? ' · late' : ''}</div><input class="field" type="date" value="${esc(m.date || '')}" data-act="rvDate" data-id="${m.id}" aria-label="Date for ${esc(m.title)}"></div>`; }).join('') || '<p class="muted">Nothing late or close. 👍</p>'}`;
  } else {
    const open = D.areas.flatMap((a) => nextMs(a)).filter((m) => m.status === 'planned');
    body = `<h1 class="serif" style="font-size:36px;font-weight:300;line-height:1.05;margin-top:28px">What gets your focus next week?</h1>
    <p class="muted" style="font-size:14px">Pick up to 3.</p>
    ${open.map((m) => { const on = R.focus.includes(m.id); return `<button class="rv-item ${on ? 'on' : ''}" data-act="rvFocus" data-id="${m.id}" aria-pressed="${on}"><span class="tick ${on ? 'on' : ''}" style="color:var(--ink);border-color:#F2EDE3;background:${on ? '#F2EDE3' : 'transparent'}">${on ? '✓' : ''}</span><span style="flex:1"><span style="display:block;font-size:15px;font-weight:500">${esc(m.title)}</span><span class="small muted">${esc(area(m.areaId).name)}</span></span></button>`; }).join('')}
    <label class="lbl" for="rv-note">One line about the week (optional)</label><input id="rv-note" class="field" data-act="rvNote" value="${esc(R.note)}">`;
    next = 'Finish review';
  }
  openOverlay(`${header}${body}<div style="flex:1;min-height:24px"></div>
  <div style="display:flex;gap:10px;margin-top:20px">${R.step ? `<button class="btn" data-act="rvBack">Back</button>` : ''}<button class="btn primary" style="flex:1" data-act="rvNext">${next}</button></div>`, true);
}
function finishReview() {
  const R = ui.review, wk = weekKey();
  D.reviews = D.reviews.filter((r) => r.week !== wk);
  D.reviews.push({ week: wk, date: todayISO(), wins: R.wins, pulse: R.pulse, focus: R.focus, note: R.note });
  D.updatedAt = Date.now(); localStorage.setItem(LS_DATA, JSON.stringify(D)); localStorage.setItem(LS_DIRTY, '1');
  ui.review = null; closeOverlay(); toast('Review saved. See you next Sunday.'); push(true);
}

/* ---------- marking a milestone hit ---------- */
function markHit(m, fromReview) {
  const a = area(m.areaId), before = levelOf(a);
  m.status = 'hit'; m.hitDate = todayISO();
  const after = levelOf(a);
  m.levelUp = after > before ? `${before}→${after}` : '';
  commit();
  momentView(m, { fresh: true, back: fromReview ? 'backToReview' : 'close' });
}

/* ---------- Settings ---------- */
function vSettings() {
  const c = conn() || {};
  return `
  <div class="head"><div><a href="#wheel" class="eyebrow" style="text-decoration:none">← Back</a><h1 class="title">Settings</h1></div></div>
  <div class="pad">
    <h2 class="serif" style="font-size:22px;margin-top:8px">Google Drive</h2>
    <p class="small muted" style="line-height:1.5">Paste the web app link and the secret key from the setup steps. Your data is saved in the "2027 Ledger" folder in your Drive.</p>
    <form data-form="conn">
      <label class="lbl" for="c-u">Web app link</label><input id="c-u" class="field" name="url" value="${esc(c.url || '')}" placeholder="https://script.google.com/macros/s/…/exec" autocomplete="off" autocapitalize="off" spellcheck="false">
      <label class="lbl" for="c-k">Secret key</label><input id="c-k" class="field" name="key" type="password" value="${esc(c.key || '')}" autocomplete="off">
      <button class="btn primary" style="width:100%;margin-top:18px" type="submit">Connect and sync</button>
    </form>
    <div style="margin-top:12px">${syncBadge()}</div>
    <h2 class="serif" style="font-size:22px;margin-top:28px">Areas</h2>
    ${D.areas.map((a) => `<button class="row" data-act="editArea" data-id="${a.id}" style="width:100%;border-left:0;border-right:0;border-top:0;background:none;padding:0;text-align:left"><span class="dot" style="background:${a.color}"></span><span style="flex:1;font-size:15px">${esc(a.name)}</span><span class="small muted">Edit</span></button>`).join('')}
    ${D.areas.length < MAX_AREAS ? `<button class="link-btn" data-act="addArea"><span style="width:8px">+</span>Add area</button>` : `<p class="small muted">Up to ${MAX_AREAS} areas.</p>`}
    <h2 class="serif" style="font-size:22px;margin-top:28px">Backup</h2>
    <p class="small muted" style="line-height:1.5">Every review also saves a dated copy in Drive. You can also download everything as a file.</p>
    <div style="display:flex;gap:10px;flex-wrap:wrap"><button class="btn small" data-act="export">Download backup</button><label class="btn small"><input type="file" accept="application/json,.json" data-act="import" hidden>Restore from file</label></div>
  </div>`;
}

/* ---------- events ---------- */
document.addEventListener('click', (e) => {
  const t = e.target.closest('[data-act]'); if (!t) return;
  const act = t.dataset.act, id = t.dataset.id;
  const m = id && D.milestones.find((x) => x.id === id);
  switch (act) {
    case 'pickArea': ui.area = id; ui.editGoals = false; render(); break;
    case 'openArea': ui.openArea = id; if (route() !== 'scales') location.hash = '#scales'; else render(); window.scrollTo(0, 0); break;
    case 'toggleGoalEdit': ui.editGoals = !ui.editGoals; render(); break;
    case 'goalDel': area(ui.area).goals.splice(+t.dataset.i, 1); commit(); break;
    case 'toggleMs':
      if (m.status === 'hit') { m.status = 'planned'; m.hitDate = ''; m.levelUp = ''; commit('Marked as not done'); }
      else markHit(m);
      break;
    case 'editMs': msForm(m); break;
    case 'newMs': msForm({ id: uid('m'), areaId: id, title: '', level: +t.dataset.level, date: '', status: 'planned', note: '', _new: true }); break;
    case 'dropMs': D.milestones = D.milestones.filter((x) => x.id !== id); closeOverlay(); commit('Milestone deleted'); break;
    case 'editArea': areaForm(area(id)); break;
    case 'addArea': { const a = { id: uid('a'), name: 'New area', color: PALETTE[D.areas.length % PALETTE.length], base: 1, def1: '', def10: '', goals: [] }; D.areas.push(a); commit(); areaForm(a); break; }
    case 'delArea': D.areas = D.areas.filter((a) => a.id !== id); D.milestones = D.milestones.filter((x) => x.areaId !== id); closeOverlay(); commit('Area deleted'); break;
    case 'swatch': t.parentElement.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', b === t)); t.closest('form').color.value = t.dataset.c; break;
    case 'close': closeOverlay(); break;
    case 'openMoment': momentView(m); break;
    case 'filter': ui.filter = id; render(); break;
    case 'startReview': ui.review = { step: 0, wins: [], pulse: {}, focus: [], note: '' }; reviewStep(); break;
    case 'closeReview': ui.review = null; closeOverlay(); break;
    case 'backToReview': reviewStep(); break;
    case 'rvWin': {
      const R = ui.review;
      if (R.wins.includes(id)) { R.wins = R.wins.filter((x) => x !== id); m.status = 'planned'; m.hitDate = ''; m.levelUp = ''; commit(); reviewStep(); }
      else { R.wins.push(id); markHit(m, true); }
      break;
    }
    case 'rvPulse': ui.review.pulse[id] = +t.dataset.n; reviewStep(); break;
    case 'rvFocus': { const R = ui.review; if (R.focus.includes(id)) R.focus = R.focus.filter((x) => x !== id); else if (R.focus.length < 3) R.focus.push(id); else toast('Up to 3'); reviewStep(); break; }
    case 'rvBack': ui.review.step--; reviewStep(); break;
    case 'rvNext': if (ui.review.step === 3) finishReview(); else { ui.review.step++; reviewStep(); $('#overlay').scrollTo(0, 0); } break;
    case 'ics': downloadICS(); break;
    case 'export': { const b = new Blob([JSON.stringify(D, null, 2)], { type: 'application/json' }); const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `ledger-${YEAR}-backup-${todayISO()}.json`; a.click(); break; }
  }
});
document.addEventListener('input', (e) => {
  const t = e.target, act = t.dataset && t.dataset.act;
  if (act === 'goalEdit') { area(ui.area).goals[+t.dataset.i] = t.value; D.updatedAt = Date.now(); localStorage.setItem(LS_DATA, JSON.stringify(D)); localStorage.setItem(LS_DIRTY, '1'); schedulePush(); }
  if (act === 'momentNote') { const m = D.milestones.find((x) => x.id === t.dataset.id); m.note = t.value; D.updatedAt = Date.now(); localStorage.setItem(LS_DATA, JSON.stringify(D)); localStorage.setItem(LS_DIRTY, '1'); schedulePush(); }
  if (act === 'rvNote') ui.review.note = t.value;
});
document.addEventListener('change', async (e) => {
  const t = e.target;
  if (t.dataset.act === 'rvDate') { const m = D.milestones.find((x) => x.id === t.dataset.id); m.date = t.value; D.updatedAt = Date.now(); localStorage.setItem(LS_DATA, JSON.stringify(D)); localStorage.setItem(LS_DIRTY, '1'); schedulePush(); }
  if (t.dataset.photoFor && t.files && t.files[0]) {
    const m = D.milestones.find((x) => x.id === t.dataset.photoFor);
    const slot = $('#pslot'); slot.textContent = 'Preparing photo…';
    try {
      const dataUrl = await shrink(t.files[0]);
      const pid = m.photoId || uid('p');
      await idb.set(pid, { dataUrl, uploaded: false });
      m.photoId = pid; slot.innerHTML = `<img src="${dataUrl}" alt="Photo for ${esc(m.title)}">`;
      D.updatedAt = Date.now(); localStorage.setItem(LS_DATA, JSON.stringify(D)); localStorage.setItem(LS_DIRTY, '1'); schedulePush();
      flushPhotos();
    } catch (err) { slot.textContent = 'Could not read that photo. Try another.'; console.warn(err); }
  }
  if (t.dataset.act === 'import' && t.files && t.files[0]) {
    try { const d = JSON.parse(await t.files[0].text()); if (!d.areas) throw new Error(); D = d; commit('Restored from file'); } catch (err) { toast('That file is not a backup from this app'); }
  }
});
document.addEventListener('submit', async (e) => {
  const f = e.target; e.preventDefault();
  const v = Object.fromEntries(new FormData(f));
  if (f.dataset.form === 'goalAdd') { const g = (v.g || '').trim(); if (!g) return; const a = area(ui.area); if (a.goals.length >= MAX_GOALS) return toast(`Up to ${MAX_GOALS} goals`); a.goals.push(g); commit(); setTimeout(() => { const i = $('[data-form=goalAdd] input'); if (i) i.focus(); }, 0); }
  if (f.dataset.form === 'ms') {
    let m = D.milestones.find((x) => x.id === f.dataset.id);
    if (!m) { m = { id: f.dataset.id, areaId: ui.openArea, status: 'planned', hitDate: '', photoId: '', levelUp: '' }; D.milestones.push(m); }
    Object.assign(m, { title: v.title.trim(), level: +v.level, date: v.date, note: v.note });
    if (v.hitDate !== undefined) m.hitDate = v.hitDate;
    closeOverlay(); commit('Saved');
  }
  if (f.dataset.form === 'area') {
    const a = area(f.dataset.id); Object.assign(a, { name: v.name.trim(), color: v.color, base: +v.base, def1: v.def1, def10: v.def10 });
    closeOverlay(); commit('Saved');
  }
  if (f.dataset.form === 'conn') {
    localStorage.setItem(LS_CONN, JSON.stringify({ url: v.url.trim(), key: v.key.trim() }));
    toast('Connecting…'); await pull(); render();
    if (sync.state === 'ok') toast('Connected to Google Drive'); else toast('Could not connect. Check the link and key.');
  }
});

/* ---------- reminder (.ics) ---------- */
function downloadICS() {
  const url = location.href.split('#')[0] + '#review';
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//2027 Ledger//EN', 'BEGIN:VEVENT', 'UID:ledger-weekly-review@local', 'DTSTAMP:20261221T000000Z',
    'DTSTART;TZID=Europe/Berlin:20270103T190000', 'DTEND;TZID=Europe/Berlin:20270103T191500', 'RRULE:FREQ=WEEKLY;BYDAY=SU;UNTIL=20280101T000000Z',
    'SUMMARY:Weekly review · 2027', 'DESCRIPTION:Open the app: ' + url, 'URL:' + url,
    'BEGIN:VALARM', 'TRIGGER:PT0M', 'ACTION:DISPLAY', 'DESCRIPTION:Weekly review', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' })); a.download = 'weekly-review.ics'; a.click();
}

/* ---------- start ---------- */
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
render();
pull();
