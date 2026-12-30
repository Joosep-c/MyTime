// MyTime – kalenteri. Tiedot: Firebase Authentication + Cloud Firestore.
import { firebaseConfig } from './firebase-config.js';

const FB = 'https://www.gstatic.com/firebasejs/10.14.1/';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const ymd = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const parse = s => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, m - 1, d); };
const addD = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const monday = d => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); return addD(x, -((x.getDay() + 6) % 7)); };
const DAYS = ['ma', 'ti', 'ke', 'to', 'pe', 'la', 'su'];
const DAYL = ['maanantai', 'tiistai', 'keskiviikko', 'torstai', 'perjantai', 'lauantai', 'sunnuntai'];
const MONTHS = ['tammikuu', 'helmikuu', 'maaliskuu', 'huhtikuu', 'toukokuu', 'kesäkuu', 'heinäkuu', 'elokuu', 'syyskuu', 'lokakuu', 'marraskuu', 'joulukuu'];
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const weekNo = d => { const t = new Date(d.getFullYear(), d.getMonth(), d.getDate()); t.setDate(t.getDate() + 3 - (t.getDay() + 6) % 7); const w1 = new Date(t.getFullYear(), 0, 4); return 1 + Math.round(((t - w1) / 864e5 - 3 + (w1.getDay() + 6) % 7) / 7); };
const mins = t => { const [h, m] = String(t || '0:0').split(':').map(Number); return h * 60 + (m || 0); };
const hm = m => pad(Math.floor(m / 60)) + ':' + pad(m % 60);
const dm = d => d.getDate() + '.' + (d.getMonth() + 1) + '.';
const rid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
const todayS = () => ymd(new Date());
const dayName = ds => { const d = parse(ds); return cap(DAYL[(d.getDay() + 6) % 7]) + ' ' + dm(d); };
const TYPES = { tyo: { n: 'Työvuoro', c: 'var(--t1)' }, tap: { n: 'Tapaaminen', c: 'var(--t2)' }, vap: { n: 'Vapaa-aika', c: 'var(--t3)' }, muu: { n: 'Muu', c: 'var(--t4)' } };
const ty = k => TYPES[k] || TYPES.muu;
const ST = { wait: ['Odottaa vastausta', ''], ok: ['Hyväksytty', 'ok'], no: ['Hylätty', 'no'] };
const clone = o => JSON.parse(JSON.stringify(o));

let A, F, auth, fs, user = null, me = null, myName = '';
let events = new Map(), notes = {}, myShares = new Map(), inShares = new Map(), outProps = new Map(), inProps = new Map();
let evLive = false, shLive = false, unsubs = [], dirty = new Set();
let tab = 'cal', mode = 'month', cur = parse(todayS()), sv = null, editing = null, propCtx = null, ed = null, evVis = {}, rpend = false;

const toast = t => { const e = $('#toast'); e.textContent = t; e.style.display = 'block'; clearTimeout(toast.t); toast.t = setTimeout(() => e.style.display = 'none', 3400); };
const setNote = h => { const e = $('#note'); e.innerHTML = h; e.style.display = h ? 'block' : 'none'; };

/* tallennus: yksi kirjoitus kerrallaan per dokumentti */
const qs = {};
function queue(path, fn, fail) { qs[path] = (qs[path] || Promise.resolve()).then(fn).catch(err => { console.error(err); toast(fail || 'Tallennus epäonnistui'); }); return qs[path]; }
const put = (path, obj) => queue(path, () => F.setDoc(F.doc(fs, path), obj));
const upd = (path, obj) => queue(path, () => F.updateDoc(F.doc(fs, path), obj));
const del = path => queue(path, () => F.deleteDoc(F.doc(fs, path)), 'Poisto epäonnistui');
const evPath = id => `users/${me}/events/${id}`;

/* aikalohkot */
function segs(ev) { const s = mins(ev.start), e = mins(ev.end); if (e > s) return [[ev.date, s, e]]; const o = [[ev.date, s, 1440]]; if (e > 0) o.push([ymd(addD(parse(ev.date), 1)), 0, e]); return o; }
function itemsOn(ds) { const o = []; for (const ev of events.values()) for (const g of segs(ev)) if (g[0] === ds) o.push({ ev, s: g[1], e: g[2] }); return o.sort((a, b) => a.s - b.s); }
const inRange = (ev, f, u) => segs(ev).some(g => g[0] >= f && g[0] <= u);
const evsIn = (f, u) => [...events.values()].filter(ev => inRange(ev, f, u)).sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
const isVis = (p, id) => p.def === 'show' ? !(p.ex || []).includes(id) : (p.ex || []).includes(id);
function setVis(p, id, on) { const ex = new Set(p.ex || []); (p.def === 'show' ? !on : on) ? ex.add(id) : ex.delete(id); p.ex = [...ex]; }
// Kaverille tallennetaan vain: päivä, alku, loppu ja (vain näkyviltä) otsikko + tyyppi. Lisätiedot eivät lähde koskaan.
function itemsFor(p) {
  const vis = [], hid = {};
  for (const ev of events.values()) {
    const v = isVis(p, ev.id);
    for (const [d, s, e] of segs(ev)) if (d >= p.from && d <= p.until) { if (v) vis.push({ d, s, e, v: true, t: ev.title || '', ty: ev.type || 'muu' }); else (hid[d] = hid[d] || []).push([s, e]); }
  }
  const out = [...vis];
  for (const d in hid) { const l = hid[d].sort((a, b) => a[0] - b[0]); let c = null; for (const [s, e] of l) { if (c && s <= c[1]) c[1] = Math.max(c[1], e); else { c && out.push({ d, s: c[0], e: c[1], v: false }); c = [s, e]; } } c && out.push({ d, s: c[0], e: c[1], v: false }); }
  return out.sort((a, b) => a.d.localeCompare(b.d) || a.s - b.s);
}
function syncShare() {
  if (!me || !evLive || !shLive) return;
  for (const [id, p] of myShares) {
    const np = { ...p, ex: (p.ex || []).filter(x => events.has(x)), items: itemsFor(p) };
    if (dirty.has(id) || JSON.stringify(np) !== JSON.stringify(p)) { dirty.delete(id); myShares.set(id, np); put('shares/' + id, np); }
  }
}
const strip = bl => `<div class="strip" aria-hidden="true">${bl.map(b => `<i class="${b.p ? 'pp' : ''}" style="left:${(b.s / 14.4).toFixed(2)}%;width:${Math.max((b.e - b.s) / 14.4, .8).toFixed(2)}%;background:${b.c}"></i>`).join('')}</div><div class="ticks" aria-hidden="true"><span>0</span><span>6</span><span>12</span><span>18</span><span>24</span></div>`;
function range(kind, ds) { const d = parse(ds); let f, u; if (kind === 'week') { f = monday(d); u = addD(f, 6); } else { f = new Date(d.getFullYear(), d.getMonth(), 1); u = new Date(d.getFullYear(), d.getMonth() + 1, 0); } return [ymd(f), ymd(u)]; }
function plabel(p) { const a = parse(p.from), b = parse(p.until); return p.kind === 'week' ? `Viikko ${weekNo(a)} · ${dm(a)}–${dm(b)}${b.getFullYear()}` : cap(MONTHS[a.getMonth()]) + ' ' + a.getFullYear(); }
const byDate = (a, b) => (a.date + a.start).localeCompare(b.date + b.start);

/* näkymät */
function renderTabs() { const pend = [...inProps.values()].filter(x => x.status === 'wait').length; const t = [['cal', 'Kalenteri'], ['share', 'Jaa'], ['shared', 'Jaettu minulle'], ['props', 'Ehdotukset']]; $('#tabs').innerHTML = me ? t.map(([k, n]) => `<button data-act="tab" data-v="${k}" aria-current="${tab === k}">${n}${k === 'props' && pend ? `<span class="badge">${pend}</span>` : ''}</button>`).join('') : ''; }
function render() {
  const ae = document.activeElement; if (ae && ae.closest && ae.closest('#notes') && ae.type === 'text') { rpend = true; renderTabs(); return; }
  rpend = false; renderTabs(); if (!me) return;
  $('#view').innerHTML = tab === 'cal' ? calHTML() : tab === 'share' ? shareHTML() : tab === 'shared' ? (sv ? svHTML() : sharedHTML()) : propsHTML();
}
function barHTML(title, extra) { return `<div class="bar"><button class="nav" data-act="prev" aria-label="Edellinen">‹</button><h2>${esc(title)}</h2><button class="nav" data-act="next" aria-label="Seuraava">›</button>${extra}</div>`; }
function calTitle() { if (mode === 'week') { const a = monday(cur), b = addD(a, 6); return `Viikko ${weekNo(a)} · ${dm(a)}–${dm(b)}${b.getFullYear()}`; } return cap(MONTHS[cur.getMonth()]) + ' ' + cur.getFullYear(); }
function calHTML() {
  const extra = `<button class="ghost" data-act="today">Tänään</button><div class="seg">${[['week', 'Viikko'], ['month', 'Kuukausi']].map(([m, n]) => `<button data-act="mode" data-v="${m}" aria-pressed="${mode === m}">${n}</button>`).join('')}</div><button class="pri" data-act="new">+ Uusi</button>`;
  let body = ''; const t = todayS();
  if (mode === 'week') {
    const a = monday(cur);
    body = [0, 1, 2, 3, 4, 5, 6].map(i => {
      const d = addD(a, i), ds = ymd(d), it = itemsOn(ds);
      return `<div class="day ${ds === t ? 'today' : ''}"><div class="dl"><b>${DAYS[i]}</b><span>${dm(d)}</span></div><div>${strip(it.map(x => ({ s: x.s, e: x.e, c: ty(x.ev.type).c })))}<div class="chips">${it.map(x => `<button class="chip" data-act="edit" data-id="${esc(x.ev.id)}" style="--c:${ty(x.ev.type).c}"><time>${hm(x.s)}–${hm(x.e)}</time><span>${esc(x.ev.title)}</span><small>${ty(x.ev.type).n}</small></button>`).join('') || '<span class="empty">Ei merkintöjä</span>'}</div></div><button class="add" data-act="new" data-d="${ds}" aria-label="Lisää merkintä ${DAYL[i]}">+</button></div>`;
    }).join('');
  } else body = monthGrid(cur, ds => { const it = itemsOn(ds); return { act: 'goday', inner: it.slice(0, 3).map(x => `<span class="mini" style="--c:${ty(x.ev.type).c}">${hm(x.s)} ${esc(x.ev.title)}</span>`).join('') + (it.length > 3 ? `<span class="more mut">+${it.length - 3} lisää</span>` : '') + `<span class="dots">${it.map(x => `<i style="--c:${ty(x.ev.type).c}"></i>`).join('')}</span>` }; });
  return barHTML(calTitle(), extra) + body + (mode === 'month' ? notesHTML() : '');
}
const mk = () => cur.getFullYear() + '-' + pad(cur.getMonth() + 1);
function notesHTML() {
  const d = (notes.m || {})[mk()] || {}, t = d.t || [], n = d.n || []; const R = [0, 1, 2, 3, 4, 5];
  return `<div class="notes" id="notes"><div><h3>Tehtävät</h3>${R.map(i => `<div class="nl"><input type="text" data-nt="t" data-i="${i}" value="${esc(t[i] || '')}" maxlength="120" aria-label="Tehtävä ${i + 1}"></div>`).join('')}</div><div><h3>Ensi kuussa</h3>${R.map(i => `<div class="nl"><input type="checkbox" class="ring" data-nt="c" data-i="${i}" ${n[i] && n[i].d ? 'checked' : ''} aria-label="Tehty"><input type="text" data-nt="n" data-i="${i}" value="${esc(n[i] ? n[i].x : '')}" maxlength="120" aria-label="Ensi kuussa ${i + 1}"></div>`).join('')}</div></div>`;
}
function saveNotes() {
  const box = $('#notes'); if (!box) return; const g = (k, i) => box.querySelector(`[data-nt="${k}"][data-i="${i}"]`); const R = [0, 1, 2, 3, 4, 5];
  const v = { t: R.map(i => g('t', i).value.trim()), n: R.map(i => ({ x: g('n', i).value.trim(), d: g('c', i).checked })) };
  notes = { m: { ...(notes.m || {}), [mk()]: v } }; put(`users/${me}/meta/notes`, notes);
}
function monthGrid(ref, cell, lim) {
  const f = new Date(ref.getFullYear(), ref.getMonth(), 1), s = monday(f), last = new Date(ref.getFullYear(), ref.getMonth() + 1, 0); const n = Math.ceil((((f.getDay() + 6) % 7) + last.getDate()) / 7) * 7; const t = todayS(); let h = DAYS.map(d => `<div class="wd">${d}</div>`).join('');
  for (let i = 0; i < n; i++) { const d = addD(s, i), ds = ymd(d), out = d.getMonth() !== ref.getMonth(), dis = lim && (ds < lim[0] || ds > lim[1]), c = cell(ds); h += `<button class="mc ${out ? 'out' : ''} ${ds === t ? 'today' : ''}" data-act="${c.act}" data-d="${ds}" ${dis ? 'disabled' : ''} aria-label="${d.getDate()}. ${MONTHS[d.getMonth()]}"><b>${d.getDate()}</b>${dis ? '' : c.inner}</button>`; }
  return `<div class="month">${h}</div>`;
}

function shareHTML() {
  const ps = [...myShares.entries()].map(([id, p]) => ({ ...p, id })).sort((a, b) => a.from.localeCompare(b.from) || (a.rcName || '').localeCompare(b.rcName || '')); const t = todayS();
  return `<div class="panel"><h2>Jaa kalenterisi</h2><p>Jokainen jako tehdään yhdelle kaverille. Jaon yhteydessä valitset jokaisesta merkinnästä, näkyykö se kaverille otsikolla vai pelkkänä <b>harmaana varattuna aikana</b>. Harmaalle ajalle kaveri ei voi ehdottaa tapaamista. Lisätiedot eivät näy kenellekään.</p>
  <p>Kaveri ei voi muokata kalenteriasi, eikä hän näe muille tehtyjä jakoja. Hän voi vain lähettää ehdotuksia, jotka sinä hyväksyt tai hylkäät.</p>
  <button class="pri" data-act="newshare">+ Uusi jako</button>
  <h3>Jakosi</h3><div class="list">${ps.map(p => { const it = p.items || [], v = it.filter(x => x.v).length; return `<div class="item ${p.until < t ? 'old' : ''}"><div class="tx"><b>${esc(p.rcName || 'Kaveri')}</b><span>${esc(plabel(p))} · ${v} näkyvää, ${it.length - v} harmaata${p.until < t ? ' · päättynyt' : ''}</span></div><button class="ghost" data-act="editshare" data-id="${esc(p.id)}">Muokkaa</button><button class="danger" data-act="unshare" data-id="${esc(p.id)}">Lopeta</button></div>`; }).join('') || '<p class="mut">Et ole vielä jakanut kalenteriasi.</p>'}</div>
  <h3>Näin kaveri pääsee mukaan</h3><p>Lähetä kaverille tämän sovelluksen osoite. Kun hän on kirjautunut kerran (ja vahvistanut sähköpostinsa, jos hän käyttää salasanaa), löydät hänet jakoa tehdessä hänen sähköpostiosoitteellaan.</p></div>`;
}
function sharedHTML() {
  const t = todayS(); const cards = [...inShares.entries()].map(([id, p]) => ({ ...p, id })).sort((a, b) => (a.until < t) - (b.until < t) || a.from.localeCompare(b.from));
  return `<div class="panel"><h2>Jaettu minulle</h2><p>Kaverien sinulle jakamat viikot ja kuukaudet. Avaa jakso ja ehdota yhteistä aikaa. Harmaille ajoille ei voi ehdottaa.</p><div class="list">${cards.map(p => `<div class="item ${p.until < t ? 'old' : ''}"><div class="tx"><b>${esc(p.ownerName || 'Kaveri')}</b><span>${esc(plabel(p))}</span></div><button class="pri" data-act="open" data-p="${esc(p.id)}">Avaa</button></div>`).join('') || '<p class="mut">Kukaan ei ole vielä jakanut kalenteriaan sinulle.</p>'}</div></div>`;
}
const curPeriod = () => sv && inShares.get(sv.pid);
const itemChip = x => x.v ? `<span class="chip" style="--c:${ty(x.ty).c}"><time>${hm(x.s)}–${hm(x.e)}</time>${esc(x.t)}<small>${ty(x.ty).n}</small></span>` : `<span class="chip hid" style="--c:var(--busy)"><time>${hm(x.s)}–${hm(x.e)}</time>Varattu</span>`;
function svHTML() {
  const p = curPeriod(); if (!p) return `<button class="backb" data-act="back">‹ Takaisin</button><p class="mut">Jakso ei ole enää jaettuna sinulle.</p>`;
  const mine = [...outProps.values()].filter(x => x.share === sv.pid); const it = p.items || [];
  const bar = x => ({ s: x.s, e: x.e, c: x.v ? ty(x.ty).c : 'var(--busy)' });
  let body;
  if (p.kind === 'week') {
    const a = parse(p.from);
    body = [0, 1, 2, 3, 4, 5, 6].map(i => {
      const d = addD(a, i), ds = ymd(d), b = it.filter(x => x.d === ds), pr = mine.filter(x => x.date === ds);
      return `<div class="day ${ds === todayS() ? 'today' : ''}"><div class="dl"><b>${DAYS[i]}</b><span>${dm(d)}</span></div><div>${strip(b.map(bar).concat(pr.map(x => ({ s: mins(x.start), e: mins(x.end), c: 'var(--t3)', p: 1 }))))}<div class="chips">${b.map(itemChip).join('')}${pr.map(x => `<span class="chip prop" style="--c:var(--t3)"><time>${esc(x.start)}–${esc(x.end)}</time>${esc(x.title)}<small>${ST[x.status]?.[0] || ''}</small></span>`).join('')}${!b.length && !pr.length ? '<span class="empty">Ei merkintöjä</span>' : ''}</div></div><button class="add" data-act="prop" data-d="${ds}" aria-label="Ehdota aikaa ${DAYL[i]}">+</button></div>`;
    }).join('');
  } else body = `<p class="mut" style="margin:0 0 10px">Napauta päivää ehdottaaksesi aikaa.</p>` + monthGrid(parse(p.from), ds => { const b = it.filter(x => x.d === ds), pr = mine.filter(x => x.date === ds); return { act: 'prop', inner: b.slice(0, 3).map(x => x.v ? `<span class="mini" style="--c:${ty(x.ty).c}">${hm(x.s)} ${esc(x.t)}</span>` : `<span class="mini hid">${hm(x.s)}–${hm(x.e)}</span>`).join('') + (b.length > 3 ? `<span class="more mut">+${b.length - 3}</span>` : '') + pr.map(x => `<span class="mini" style="--c:var(--t3)">${esc(x.start)} ${esc(x.title)}</span>`).join('') + `<span class="dots">${b.map(x => `<i style="--c:${x.v ? ty(x.ty).c : 'var(--busy)'}"></i>`).join('')}${pr.map(() => '<i style="--c:var(--t3)"></i>').join('')}</span>` }; }, [p.from, p.until]);
  return `<div class="bar"><button class="backb" data-act="back">‹ Takaisin</button><h2>${esc(p.ownerName || 'Kaveri')} · ${esc(plabel(p))}</h2></div>` + body + `<div class="panel"><h3>Ehdotuksesi tälle jaksolle</h3><div class="list">${mine.sort(byDate).map(sentItem).join('') || '<p class="mut">Ei vielä ehdotuksia. Paina päivän kohdalla +.</p>'}</div></div>`;
}
const whenTxt = x => `${dayName(x.date)} klo ${x.start}–${x.end}`;
function sentItem(x) { const s = x.status; const added = events.has('p-' + x.id); return `<div class="item"><div class="tx"><b>${esc(x.title)}</b><span>${esc(whenTxt(x))} · ${esc(x.toName || 'Kaveri')}</span>${x.desc ? `<p>${esc(x.desc)}</p>` : ''}</div><span class="st ${ST[s]?.[1] || ''}">${ST[s]?.[0] || ''}</span>${s === 'ok' && !added ? `<button class="pri" data-act="addmine" data-id="${esc(x.id)}">Lisää kalenteriini</button>` : ''}${s === 'wait' ? `<button class="ghost" data-act="cancel" data-id="${esc(x.id)}">Peru</button>` : ''}</div>`; }
function propsHTML() {
  const inc = [...inProps.values()].sort(byDate); const pend = inc.filter(i => i.status === 'wait'), done = inc.filter(i => i.status !== 'wait'); const sent = [...outProps.values()].sort(byDate);
  const inItem = (x, act) => `<div class="item"><div class="tx"><b>${esc(x.title)}</b><span>${esc(x.fromName || 'Kaveri')} ehdottaa · ${esc(whenTxt(x))}</span>${x.desc ? `<p>${esc(x.desc)}</p>` : ''}</div>${act ? `<button class="ghost" data-act="rej" data-id="${esc(x.id)}">Hylkää</button><button class="pri" data-act="acc" data-id="${esc(x.id)}">Hyväksy</button>` : `<span class="st ${ST[x.status]?.[1] || ''}">${ST[x.status]?.[0] || ''}</span>`}</div>`;
  return `<div class="panel"><h2>Ehdotukset</h2><p>Kukaan ei voi muuttaa kalenteriasi ilman sinua: hyväksytty ehdotus lisätään kalenteriisi tapaamisena, ja kaverisi näkee vastauksesi.</p>
  <h3>Odottavat (${pend.length})</h3><div class="list">${pend.map(x => inItem(x, 1)).join('') || '<p class="mut">Ei uusia ehdotuksia.</p>'}</div>
  <h3>Lähettämäsi</h3><div class="list">${sent.map(sentItem).join('') || '<p class="mut">Et ole lähettänyt ehdotuksia. Avaa kaverin jakama jakso kohdasta Jaettu minulle.</p>'}</div>
  ${done.length ? `<h3>Vastatut</h3><div class="list">${done.map(x => inItem(x, 0)).join('')}</div>` : ''}</div>`;
}

/* modaalit */
function openM(h, wide) { const sh = $('#sheet'); sh.className = 'sheet' + (wide ? ' wide' : ''); sh.innerHTML = h; $('#modal').classList.add('on'); $('#modal').setAttribute('aria-hidden', 'false'); const f = sh.querySelector('input:not([type=radio]):not([type=checkbox])'); f && f.focus(); }
function closeM() { $('#modal').classList.remove('on'); $('#modal').setAttribute('aria-hidden', 'true'); editing = null; propCtx = null; ed = null; evVis = {}; }

function evForm(ev, date) {
  editing = ev || null; evVis = {}; const td = parse(todayS()), a = monday(cur);
  const e = ev || { title: '', type: 'tyo', date: date || ymd(mode === 'week' ? (td >= a && td <= addD(a, 6) ? td : a) : (cur.getMonth() === td.getMonth() && cur.getFullYear() === td.getFullYear() ? td : cur)), start: '08:00', end: '16:00', note: '' };
  openM(`<h2>${ev ? 'Muokkaa merkintää' : 'Uusi merkintä'}</h2><form id="ef"><label>Otsikko<input name="title" required maxlength="80" value="${esc(e.title)}" placeholder="esim. Iltavuoro, Hammaslääkäri"></label>
  <fieldset class="types"><legend class="mut" style="margin-bottom:4px">Tyyppi</legend>${Object.entries(TYPES).map(([k, t]) => `<label style="--c:${t.c}"><input type="radio" name="type" value="${k}" ${e.type === k ? 'checked' : ''}><span>${t.n}</span></label>`).join('')}</fieldset>
  <div class="row3"><label>Päivä<input type="date" name="date" required value="${esc(e.date)}"></label><label>Alkaa<input type="time" name="start" required value="${esc(e.start)}"></label><label>Päättyy<input type="time" name="end" required value="${esc(e.end)}"></label></div><p class="hint" id="hint"></p>
  <label>Lisätiedot (näkyy vain sinulle)<textarea name="note" rows="3" maxlength="500">${esc(e.note)}</textarea></label>
  ${ev ? '' : `<label>Toista viikoittain<select name="rep">${[1, 2, 3, 4, 6, 8, 12].map(n => `<option value="${n}">${n === 1 ? 'Ei toistoa' : n + ' viikkoa'}</option>`).join('')}</select></label>`}
  <div id="visw"></div>
  <div class="acts">${ev ? '<button type="button" class="danger" data-act="delev">Poista</button>' : ''}<span></span><button type="button" class="ghost" data-act="close">Peruuta</button><button class="pri">Tallenna</button></div></form>`); hints();
}
function evVisHTML(date) {
  const ps = [...myShares.entries()].filter(([, p]) => date >= p.from && date <= p.until); if (!ps.length) return '';
  return `<div class="lab">Näkyvyys jaoissa</div><div class="visbox">${ps.map(([id, p]) => { const on = id in evVis ? evVis[id] : editing && editing.date === date ? isVis(p, editing.id) : p.def === 'show'; return `<label class="evr ${on ? '' : 'off'}"><span class="t">${esc(p.rcName || 'Kaveri')}<small>${esc(plabel(p))}</small></span><span class="swl">${on ? 'Näkyy' : 'Harmaa'}</span><input type="checkbox" class="sw" data-vp="${esc(id)}" ${on ? 'checked' : ''} aria-label="Näkyy kaverille ${esc(p.rcName || '')}"></label>`; }).join('')}</div>`;
}
function saveEv(ev) { events.set(ev.id, ev); put(evPath(ev.id), ev); }
function applyVis(ev) { for (const [id, p] of myShares) if (inRange(ev, p.from, p.until) && id in evVis) { setVis(p, ev.id, evVis[id]); dirty.add(id); } }

function propForm(ds) {
  const p = curPeriod(); if (!p) return; propCtx = { pid: sv.pid, p };
  openM(`<h2>Ehdota aikaa</h2><p class="mut" style="margin:-8px 0 12px">Kaverille ${esc(p.ownerName || '')}</p><form id="pf"><div class="row3"><label>Päivä<input type="date" name="date" required min="${esc(p.from)}" max="${esc(p.until)}" value="${esc(ds)}"></label><label>Alkaa<input type="time" name="start" required value="18:00"></label><label>Päättyy<input type="time" name="end" required value="20:00"></label></div>
  <div class="busyday" id="bd"></div><p class="hint" id="hint"></p>
  <label>Otsikko<input name="title" required maxlength="80" placeholder="esim. Kahville, Leffaan"></label><label>Lisäkuvaus<textarea name="desc" rows="3" maxlength="500" placeholder="Paikka, idea tai muuta mitä kaverin kannattaa tietää"></textarea></label>
  <div class="acts"><span></span><button type="button" class="ghost" data-act="close">Peruuta</button><button class="pri" id="psend">Lähetä ehdotus</button></div></form>`); hints();
}
function propCheck(f) {
  const E = f.elements, s = mins(E.start.value), e = mins(E.end.value), b = (propCtx.p.items || []).filter(x => x.d === E.date.value); const ov = b.filter(x => e > s && s < x.e && e > x.s);
  return { s, e, b, bad: e <= s ? 'Lopetusajan pitää olla alkamisen jälkeen.' : ov.some(x => !x.v) ? 'Tämä aika on varattu – valitse toinen aika.' : E.date.value < propCtx.p.from || E.date.value > propCtx.p.until ? 'Päivä ei kuulu jaettuun jaksoon.' : '', warn: ov.filter(x => x.v).map(x => x.t) };
}
function hints() {
  const f = $('#sheet form'); if (!f) return; const E = f.elements, h = $('#hint');
  if (f.id === 'ef') { const s = mins(E.start.value), e = mins(E.end.value); h.className = 'hint'; h.textContent = E.start.value && E.end.value && e <= s ? 'Päättyy seuraavana päivänä (esim. yövuoro).' : ''; $('#visw').innerHTML = E.date.value ? evVisHTML(E.date.value) : ''; }
  else if (f.id === 'pf') {
    const c = propCheck(f); const d = E.date.value;
    $('#bd').innerHTML = d ? `<b>${esc(dayName(d))}</b> · ${c.b.length ? c.b.map(x => hm(x.s) + '–' + hm(x.e) + ' ' + (x.v ? esc(x.t) : 'varattu')).join(', ') : 'ei merkintöjä'}${strip(c.b.map(x => ({ s: x.s, e: x.e, c: x.v ? ty(x.ty).c : 'var(--busy)' })).concat(c.e > c.s ? [{ s: c.s, e: c.e, c: 'var(--t3)', p: 1 }] : []))}` : '';
    h.className = 'hint' + (c.bad ? ' warn' : ''); h.textContent = c.bad || (c.warn.length ? 'Huom: päällekkäin merkinnän "' + c.warn.join('", "') + '" kanssa.' : ''); $('#psend').disabled = !!c.bad;
  }
}

/* jaon muokkain */
function shareEditor(id) {
  const p = id && myShares.get(id); const t = todayS();
  ed = p ? { id, rc: p.rc, rcName: p.rcName, kind: p.kind, date: p.from, def: p.def || 'show', vis: new Set(evsIn(p.from, p.until).filter(ev => isVis(p, ev.id)).map(ev => ev.id)), seen: new Set(evsIn(p.from, p.until).map(ev => ev.id)) } : { id: null, rc: null, rcName: '', kind: 'week', date: t, def: 'show', vis: new Set(), seen: new Set() };
  const recent = new Map(); for (const q of myShares.values()) if (q.rc) recent.set(q.rc, q.rcName || 'Kaveri');
  openM(`<h2>${p ? 'Muokkaa jakoa' : 'Uusi jako'}</h2><form id="shf">
  <div><div class="lab">Kenelle</div>${p ? `<span class="who">${esc(p.rcName || 'Kaveri')}</span>` : `<div class="rcrow"><input id="rcmail" type="email" placeholder="kaverin sähköposti" autocomplete="off" aria-label="Kaverin sähköposti"><button type="button" class="ghost" data-act="findrc">Hae</button></div><p class="hint" id="rchint"></p><div class="picks" id="pk">${[...recent].map(([uid, n]) => `<button type="button" class="pick" data-act="pick" data-id="${esc(uid)}" data-n="${esc(n)}" aria-pressed="false">${esc(n)}</button>`).join('')}</div>`}</div>
  <div><div class="lab">Jakso</div><div style="display:flex;gap:10px;flex-wrap:wrap;align-items:end"><div class="seg">${[['week', 'Viikko'], ['month', 'Kuukausi']].map(([k, n]) => `<button type="button" data-act="kind" data-v="${k}" aria-pressed="${ed.kind === k}">${n}</button>`).join('')}</div><label style="flex:1 1 160px">Alkaen päivästä<input type="date" name="d" value="${esc(ed.date)}" required></label></div><p class="hint" id="plab"></p></div>
  <div><div class="lab">Mitä kaveri näkee</div><p class="hint" style="margin-bottom:8px">Näkyy = otsikko, tyyppi ja kellonaika. Harmaa = vain varattu aika, jolle ei voi ehdottaa tapaamista.</p>
  <div class="acts" style="margin:0 0 6px"><button type="button" class="ghost small" data-act="allvis" data-v="1">Kaikki näkyviksi</button><button type="button" class="ghost small" data-act="allvis" data-v="0">Kaikki harmaiksi</button></div><div id="evl"></div></div>
  <label class="chk"><input type="checkbox" name="def" ${ed.def === 'show' ? 'checked' : ''}> Myöhemmin lisäämäni merkinnät näkyvät tälle kaverille otsikolla</label>
  <div class="acts"><span></span><button type="button" class="ghost" data-act="close">Peruuta</button><button class="pri">${p ? 'Tallenna muutokset' : 'Jaa'}</button></div></form>`, 1);
  edList();
}
const edRange = () => range(ed.kind, ed.date);
function edList() {
  const [f, u] = edRange(); const evs = evsIn(f, u);
  evs.forEach(ev => { if (!ed.seen.has(ev.id)) { ed.seen.add(ev.id); if (ed.def === 'show') ed.vis.add(ev.id); } });
  $('#plab').textContent = plabel({ kind: ed.kind, from: f, until: u });
  let last = '', h = '';
  for (const ev of evs) { if (ev.date !== last) { last = ev.date; h += `<div class="evd">${esc(dayName(ev.date))}</div>`; } const on = ed.vis.has(ev.id); h += `<label class="evr ${on ? '' : 'off'}"><span class="dotc" style="--c:${ty(ev.type).c}"></span><span class="t"><b>${esc(ev.start)}–${esc(ev.end)}</b>${esc(ev.title)}<small>${ty(ev.type).n}</small></span><span class="swl">${on ? 'Näkyy' : 'Harmaa'}</span><input type="checkbox" class="sw" data-ev="${esc(ev.id)}" ${on ? 'checked' : ''} aria-label="Näkyy: ${esc(ev.title)}"></label>`; }
  $('#evl').innerHTML = h || '<p class="hint">Tällä jaksolla ei ole merkintöjä. Kaveri näkee kaiken vapaana, kunnes lisäät merkintöjä.</p>';
}
async function findRc() {
  const inp = $('#rcmail'), hint = $('#rchint'); if (!inp || !ed) return; const m = inp.value.trim().toLowerCase(); if (!m) return;
  if (user.email && m === user.email.toLowerCase()) { hint.textContent = 'Tämä on oma osoitteesi.'; return; }
  hint.className = 'hint'; hint.textContent = 'Haetaan…';
  try {
    const s = await F.getDoc(F.doc(fs, 'people/' + m));
    if (s.exists()) { const d = s.data(); ed.rc = d.uid; ed.rcName = d.name || m; hint.textContent = 'Valittu: ' + ed.rcName; $('#pk').querySelectorAll('.pick').forEach(x => { x.classList.remove('on'); x.setAttribute('aria-pressed', 'false'); }); }
    else { ed.rc = null; hint.className = 'hint warn'; hint.textContent = 'Tällä osoitteella ei löydy käyttäjää. Pyydä kaveria kirjautumaan sovellukseen kerran.'; }
  } catch (e) { hint.className = 'hint warn'; hint.textContent = 'Haku epäonnistui. Tarkista verkkoyhteys.'; }
}

function step(n) { if (mode === 'week') cur = addD(cur, 7 * n); else cur = new Date(cur.getFullYear(), cur.getMonth() + n, 1); render(); }

document.addEventListener('click', e => {
  if (e.target.id === 'modal') { closeM(); return; }
  const b = e.target.closest('[data-act]'); if (!b || b.disabled) return; const a = b.dataset.act, ds = b.dataset;
  if (a === 'tab') { tab = ds.v; sv = null; render(); window.scrollTo(0, 0); }
  else if (a === 'prev') step(-1); else if (a === 'next') step(1);
  else if (a === 'today') { cur = parse(todayS()); render(); }
  else if (a === 'mode') { mode = ds.v; render(); }
  else if (a === 'new') evForm(null, ds.d);
  else if (a === 'edit') { const ev = events.get(ds.id); ev && evForm(ev); }
  else if (a === 'goday') { cur = parse(ds.d); mode = 'week'; render(); }
  else if (a === 'close') closeM();
  else if (a === 'delev' && editing) { events.delete(editing.id); del(evPath(editing.id)); closeM(); syncShare(); render(); toast('Merkintä poistettu'); }
  else if (a === 'newshare') shareEditor(null);
  else if (a === 'editshare') shareEditor(ds.id);
  else if (a === 'findrc') findRc();
  else if (a === 'kind' && ed) { ed.kind = ds.v; b.parentElement.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); edList(); }
  else if (a === 'pick' && ed) { ed.rc = ds.id; ed.rcName = ds.n; $('#rchint').textContent = 'Valittu: ' + ds.n; $('#pk').querySelectorAll('.pick').forEach(x => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on); }); }
  else if (a === 'allvis' && ed) { const [f, u] = edRange(); evsIn(f, u).forEach(ev => ds.v === '1' ? ed.vis.add(ev.id) : ed.vis.delete(ev.id)); edList(); }
  else if (a === 'unshare') { myShares.delete(ds.id); del('shares/' + ds.id); render(); toast('Jako lopetettu'); }
  else if (a === 'open') { sv = { pid: ds.p }; render(); window.scrollTo(0, 0); }
  else if (a === 'back') { sv = null; render(); }
  else if (a === 'prop') propForm(ds.d);
  else if (a === 'acc' || a === 'rej') respond(ds.id, a === 'acc' ? 'ok' : 'no');
  else if (a === 'cancel') { outProps.delete(ds.id); del('proposals/' + ds.id); render(); toast('Ehdotus peruttu'); }
  else if (a === 'addmine') { const x = outProps.get(ds.id); if (x) { saveEv({ id: 'p-' + x.id, title: x.title, type: 'tap', date: x.date, start: x.start, end: x.end, note: x.desc || '', with: x.toName || '' }); syncShare(); } render(); toast('Lisätty kalenteriisi'); }
});
document.addEventListener('focusout', e => { if (rpend && e.target.closest && e.target.closest('#notes')) setTimeout(() => { const a = document.activeElement; if (!(a && a.closest && a.closest('#notes'))) render(); }, 0); });
document.addEventListener('change', e => {
  const t = e.target; if (t.dataset.nt) { saveNotes(); return; }
  if (t.dataset.ev && ed) { t.checked ? ed.vis.add(t.dataset.ev) : ed.vis.delete(t.dataset.ev); const r = t.closest('.evr'); r.classList.toggle('off', !t.checked); r.querySelector('.swl').textContent = t.checked ? 'Näkyy' : 'Harmaa'; }
  else if (t.dataset.vp) { evVis[t.dataset.vp] = t.checked; const r = t.closest('.evr'); r.classList.toggle('off', !t.checked); r.querySelector('.swl').textContent = t.checked ? 'Näkyy' : 'Harmaa'; }
  else if (t.name === 'd' && ed && t.value) { ed.date = t.value; edList(); }
  else if (t.name === 'def' && ed) ed.def = t.checked ? 'show' : 'hide';
});
document.addEventListener('input', e => { const t = e.target; if (t.dataset.nt || t.dataset.ev || t.dataset.vp || t.closest('#shf') || t.closest('#authf')) return; if (t.closest('#sheet')) hints(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('#modal').classList.contains('on')) closeM(); if (e.key === 'Enter' && e.target.id === 'rcmail') { e.preventDefault(); findRc(); } });
function respond(id, v) {
  const x = inProps.get(id); if (!x) return; inProps.set(id, { ...x, status: v }); upd('proposals/' + id, { status: v });
  if (v === 'ok') { saveEv({ id: 'p-' + x.id, title: x.title, type: 'tap', date: x.date, start: x.start, end: x.end, note: x.desc || '', with: x.fromName || '' }); syncShare(); toast('Hyväksytty ja lisätty kalenteriisi'); } else toast('Ehdotus hylätty');
  render();
}
document.addEventListener('submit', e => {
  const f = e.target; if (f.id === 'authf') return; e.preventDefault(); const E = f.elements;
  if (f.id === 'ef') {
    const base = { title: E.title.value.trim(), type: E.type.value || 'muu', date: E.date.value, start: E.start.value, end: E.end.value, note: E.note.value.trim() }; if (!base.title || !base.date) return;
    if (base.start === base.end) { toast('Alku- ja loppuaika eivät voi olla samat'); return; }
    if (editing) { const ev = { ...editing, ...base }; applyVis(ev); saveEv(ev); }
    else { const n = +(E.rep?.value || 1); for (let i = 0; i < n; i++) { const ev = { ...base, id: rid(), date: ymd(addD(parse(base.date), 7 * i)) }; applyVis(ev); saveEv(ev); } }
    syncShare(); cur = parse(base.date); closeM(); render(); toast('Tallennettu');
  } else if (f.id === 'pf') {
    const c = propCheck(f); if (c.bad) { hints(); return; }
    const p = propCtx.p; const x = { id: rid(), share: propCtx.pid, from: me, fromName: myName, to: p.owner, toName: p.ownerName || '', date: E.date.value, start: E.start.value, end: E.end.value, title: E.title.value.trim(), desc: E.desc.value.trim(), status: 'wait', at: Date.now() }; if (!x.title) return;
    outProps.set(x.id, x); put('proposals/' + x.id, x); closeM(); render(); toast('Ehdotus lähetetty');
  } else if (f.id === 'shf' && ed) {
    if (!ed.rc) { toast('Valitse kenelle jaat'); return; }
    const [from, until] = edRange();
    if ([...myShares.entries()].some(([id, q]) => id !== ed.id && q.rc === ed.rc && q.kind === ed.kind && q.from === from)) { toast('Olet jo jakanut tämän jakson tälle kaverille'); return; }
    const ids = evsIn(from, until).map(ev => ev.id); const ex = ed.def === 'show' ? ids.filter(id => !ed.vis.has(id)) : ids.filter(id => ed.vis.has(id));
    const id = ed.id || rid(); const p = { owner: me, ownerName: myName, rc: ed.rc, rcName: ed.rcName || 'Kaveri', kind: ed.kind, from, until, def: ed.def, ex, items: [] };
    p.items = itemsFor(p); myShares.set(id, p); put('shares/' + id, p); const msg = 'Jaettu: ' + p.rcName + ' · ' + plabel(p); closeM(); render(); toast(msg);
  }
});

/* kirjautuminen */
let signup = false;
const authErr = c => ({ 'auth/invalid-credential': 'Väärä sähköposti tai salasana.', 'auth/wrong-password': 'Väärä salasana.', 'auth/user-not-found': 'Käyttäjää ei löydy.', 'auth/email-already-in-use': 'Osoitteella on jo tili – kirjaudu sisään.', 'auth/weak-password': 'Salasanan pitää olla vähintään 6 merkkiä.', 'auth/invalid-email': 'Tarkista sähköpostiosoite.', 'auth/popup-closed-by-user': 'Kirjautuminen keskeytyi.', 'auth/unauthorized-domain': 'Tätä osoitetta ei ole lisätty Firebasen sallittuihin verkkotunnuksiin (README, kohta 3).', 'auth/operation-not-allowed': 'Tämä kirjautumistapa ei ole päällä Firebasessa (README, kohta 2).', 'auth/too-many-requests': 'Liian monta yritystä. Odota hetki.' }[c] || 'Kirjautuminen epäonnistui (' + c + ').');
function showAuth(on) { $('#auth').style.display = on ? 'block' : 'none'; $('#app').style.display = on ? 'none' : 'block'; $('#signout').hidden = on; }
function wireAuth() {
  $('#google').onclick = async () => { $('#autherr').textContent = ''; try { await A.signInWithPopup(auth, new A.GoogleAuthProvider()); } catch (e) { if (e.code === 'auth/popup-blocked' || e.code === 'auth/operation-not-supported-in-this-environment') { try { await A.signInWithRedirect(auth, new A.GoogleAuthProvider()); } catch (x) { $('#autherr').textContent = authErr(x.code); } } else $('#autherr').textContent = authErr(e.code); } };
  $('#authmode').onclick = () => { signup = !signup; $('#namel').hidden = !signup; $('#authsubmit').textContent = signup ? 'Luo tili' : 'Kirjaudu'; $('#authmode').textContent = signup ? 'Onko sinulla jo tili? Kirjaudu' : 'Uusi käyttäjä? Luo tili'; $('#authh').textContent = signup ? 'Luo tili' : 'Kirjaudu'; $('#authf').elements.pw.autocomplete = signup ? 'new-password' : 'current-password'; };
  $('#forgot').onclick = async () => { const m = $('#authf').elements.email.value.trim(); if (!m) { $('#autherr').textContent = 'Kirjoita ensin sähköpostiosoitteesi.'; return; } try { await A.sendPasswordResetEmail(auth, m); toast('Salasanan vaihtolinkki lähetetty'); } catch (e) { $('#autherr').textContent = authErr(e.code); } };
  $('#authf').addEventListener('submit', async e => {
    e.preventDefault(); const E = e.target.elements; $('#autherr').textContent = '';
    try {
      if (signup) { const c = await A.createUserWithEmailAndPassword(auth, E.email.value.trim(), E.pw.value); const n = E.name.value.trim(); if (n) await A.updateProfile(c.user, { displayName: n }); await A.sendEmailVerification(c.user); myName = n || c.user.email; toast('Tili luotu – vahvista sähköpostisi'); verifyNote(c.user); }
      else await A.signInWithEmailAndPassword(auth, E.email.value.trim(), E.pw.value);
    } catch (x) { $('#autherr').textContent = authErr(x.code); }
  });
  $('#signout').onclick = () => A.signOut(auth);
}
function verifyNote(u) {
  if (!u || u.emailVerified || !u.providerData.some(p => p.providerId === 'password')) { setNote(''); return; }
  setNote(`Vahvista sähköpostisi (linkki on lähetetty osoitteeseen ${esc(u.email)}), jotta kaverit löytävät sinut jakoa tehdessään. <button class="link" id="vresend">Lähetä uudelleen</button> · <button class="link" id="vcheck">Olen vahvistanut</button>`);
  $('#vresend').onclick = async () => { try { await A.sendEmailVerification(auth.currentUser); toast('Vahvistuslinkki lähetetty'); } catch (e) { toast('Lähetys epäonnistui – yritä hetken päästä'); } };
  $('#vcheck').onclick = async () => { await auth.currentUser.reload(); await A.getIdToken(auth.currentUser, true); if (auth.currentUser.emailVerified) { toast('Sähköposti vahvistettu'); registerPerson(auth.currentUser); } verifyNote(auth.currentUser); };
}
function registerPerson(u) { if (u.email && u.emailVerified) put('people/' + u.email.toLowerCase(), { uid: u.uid, name: myName }); }

function subscribe() {
  const live = s => !s.metadata.fromCache; const fail = err => { console.error(err); setNote('Tietojen lataus epäonnistui. Tarkista verkkoyhteys ja päivitä sivu.'); };
  const timer = setTimeout(() => { if (!evLive) setNote('Yhteys tallennukseen ei vastaa vielä. Näet tallennetut tiedot, kun yhteys palaa.'); }, 10000);
  const Q = (field) => F.query(F.collection(fs, 'shares'), F.where(field, '==', me));
  const P = (field) => F.query(F.collection(fs, 'proposals'), F.where(field, '==', me));
  const docs = s => new Map(s.docs.map(d => [d.id, { ...clone(d.data()), id: d.id }]));
  unsubs = [
    F.onSnapshot(F.collection(fs, 'users', me, 'events'), { includeMetadataChanges: true }, s => { events = new Map(s.docs.map(d => [d.id, { ...d.data(), id: d.id }])); if (live(s) && !evLive) { evLive = true; clearTimeout(timer); verifyNote(user); } syncShare(); render(); }, fail),
    F.onSnapshot(F.doc(fs, 'users', me, 'meta', 'notes'), s => { notes = s.exists() ? clone(s.data()) : {}; render(); }, fail),
    F.onSnapshot(Q('owner'), { includeMetadataChanges: true }, s => { myShares = new Map(s.docs.map(d => { const x = clone(d.data()); return [d.id, x]; })); if (live(s)) shLive = true; syncShare(); render(); }, fail),
    F.onSnapshot(Q('rc'), s => { inShares = new Map(s.docs.map(d => [d.id, clone(d.data())])); render(); }, fail),
    F.onSnapshot(P('from'), s => { outProps = docs(s); render(); }, fail),
    F.onSnapshot(P('to'), s => { inProps = docs(s); render(); }, fail),
  ];
}

(async () => {
  if (!firebaseConfig.apiKey) {
    $('#app').style.display = 'block';
    $('#view').innerHTML = `<div class="setup"><h2 style="font-size:22px;margin-bottom:12px">Melkein valmista</h2><p>Sovellus tarvitsee vielä oman Firebase-projektin tietojen tallentamiseen. Täytä asetukset tiedostoon <code>firebase-config.js</code> – ohjeet ovat repositorion <code>README.md</code>-tiedostossa.</p></div>`;
    return;
  }
  let mods;
  try { mods = await Promise.all([import(FB + 'firebase-app.js'), import(FB + 'firebase-auth.js'), import(FB + 'firebase-firestore.js')]); }
  catch (e) { $('#app').style.display = 'block'; $('#view').innerHTML = '<p class="mut">Sovelluksen lataus epäonnistui. Tarkista verkkoyhteys ja päivitä sivu.</p>'; return; }
  [, A, F] = mods; const app = mods[0].initializeApp(firebaseConfig);
  auth = A.getAuth(app);
  try { fs = F.initializeFirestore(app, { localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }) }); } catch (e) { fs = F.getFirestore(app); }
  wireAuth();
  A.getRedirectResult(auth).catch(e => { $('#autherr').textContent = authErr(e.code); });
  A.onAuthStateChanged(auth, u => {
    unsubs.forEach(f => f()); unsubs = []; events = new Map(); notes = {}; myShares = new Map(); inShares = new Map(); outProps = new Map(); inProps = new Map(); evLive = shLive = false; sv = null; tab = 'cal';
    user = u; me = u ? u.uid : null;
    if (!u) { setNote(''); $('#who').textContent = ''; showAuth(true); renderTabs(); return; }
    myName = u.displayName || myName || (u.email || '').split('@')[0] || 'Käyttäjä';
    $('#who').textContent = myName; showAuth(false); render(); subscribe(); registerPerson(u); verifyNote(u);
  });
})();
