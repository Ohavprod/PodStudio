/* PodStudio – frontend (vanilla JS) */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const PAL = ['#c26a2d', '#3d73c2', '#7b59b8', '#2f8a7e', '#b24f7c', '#9a8c2c'];
const SPLIT_COLOR = '#5b6270';
const SUBCOLORS = ['#FFFFFF', '#FFD84D', '#7FE3FF', '#FF9EC7', '#B4FF8A'];

async function api(path, method = 'GET', body) {
  const o = { method, headers: {} };
  if (body !== undefined) { o.headers['content-type'] = 'application/json'; o.body = JSON.stringify(body); }
  const r = await fetch(path, o);
  if (!r.ok) { let d = r.statusText; try { d = (await r.json()).detail || d; } catch (e) { } throw new Error(d); }
  return r.json();
}
function toast(msg, ms = 2600) { const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg; document.body.appendChild(t); setTimeout(() => t.remove(), ms); }
function tc(t, frac = true) {
  t = Math.max(0, t || 0);
  const h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, s = Math.floor(t % 60), f = Math.floor((t % 1) * 30);
  const p = n => String(n).padStart(2, '0');
  return `${p(h)}:${p(m)}:${p(s)}${frac ? ':' + p(f) : ''}`;
}
const tcs = t => tc(t, false).replace(/^00:/, '');
/* numpad keys behave like the main keys (NumLock on: digits; NumLock off: arrows/Home/End/Delete) */
function keyCode(e) {
  const c = e.code || ''; if (!c.startsWith('Numpad')) return c;
  if (/^(Arrow\w+|Home|End|Delete|Insert|PageUp|PageDown)$/.test(e.key)) return e.key;
  const d = c.slice(6); if (/^\d$/.test(d)) return 'Digit' + d;
  return ({ Enter: 'Enter', Decimal: 'Period' })[d] || c;
}
/* size of all interface text (View menu), kept per computer */
function FK() { return +(localStorage.fk || 1.15); }
function setFK(v) { localStorage.fk = v; document.documentElement.style.setProperty('--fk', v); renderMenus(); if (S.tl) S.tl.resize(); }
document.documentElement.style.setProperty('--fk', FK());
function debounce(fn, ms) { let id; return (...a) => { clearTimeout(id); id = setTimeout(() => fn(...a), ms); }; }

const I = (d, extra = '') => `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" ${extra}>${d}</svg>`;
const ICON = {
  play: I('<path d="M7 4.5v15l12-7.5z" fill="currentColor"/>'),
  pause: I('<path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" fill="currentColor" stroke="none"/>'),
  start: I('<path d="M6 5v14M18 5 9 12l9 7z" fill="currentColor"/>'),
  end: I('<path d="M18 5v14M6 5l9 7-9 7z" fill="currentColor"/>'),
  back: I('<path d="M11 6 5 12l6 6M19 6l-6 6 6 6"/>'),
  fwd: I('<path d="m13 6 6 6-6 6M5 6l6 6-6 6"/>'),
  wand: I('<path d="m4 20 11-11M14 4v2M19 9h2M17.5 5.5 19 4M17.5 12.5 19 14M10 5.5 8.5 4"/><path d="m13 8 3 3"/>'),
  plus: I('<path d="M12 5v14M5 12h14"/>'),
  cam: I('<rect x="3" y="6" width="13" height="12" rx="2"/><path d="m16 10 5-3v10l-5-3z"/>'),
  mic: I('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>'),
  trash: I('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>'),
  dl: I('<path d="M12 4v11m0 0-4-4m4 4 4-4M5 20h14"/>'),
  folder: I('<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>'),
  cut: I('<circle cx="6" cy="6" r="2.5"/><circle cx="6" cy="18" r="2.5"/><path d="M8 7.5 20 18M8 16.5 20 6"/>'),
  zoom: I('<circle cx="11" cy="11" r="6"/><path d="m20 20-4.5-4.5M11 8v6M8 11h6"/>'),
  undo: I('<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>'),
  join: I('<path d="M4 12h16M8 8l-4 4 4 4M16 8l4 4-4 4"/>'),
  swap: I('<path d="M7 4 3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7"/>'),
  film: I('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4"/>'),
  media: I('<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>'),
  cc: I('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M10 10.5a2 2 0 1 0 0 3M17 10.5a2 2 0 1 0 0 3"/>'),
  out: I('<path d="M12 15V3m0 0L8 7m4-4 4 4"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/>'),
  link: I('<path d="M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1"/>'),
  flag: I('<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>'),
  magnet: I('<path d="M6 3v8a6 6 0 0 0 12 0V3M6 7h4M14 7h4M10 3v8a2 2 0 0 0 4 0V3"/>'),
  copy: I('<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>'),
  marker: I('<path d="M12 21s-6-5.5-6-11a6 6 0 0 1 12 0c0 5.5-6 11-6 11z"/><circle cx="12" cy="10" r="2"/>'),
  check: I('<path d="m5 12 5 5 9-10"/>'),
  x: I('<path d="M6 6l12 12M18 6 6 18"/>'),
  alert: I('<path d="M12 4 2.5 20h19z"/><path d="M12 10v4M12 17v.5"/>'),
  search: I('<circle cx="11" cy="11" r="6"/><path d="m20 20-4.5-4.5"/>'),
  merge: I('<path d="M12 4v8m0 0-4 4m4-4 4 4"/><path d="M6 20h12"/>'),
  imp: I('<path d="M12 4v11m0 0-4-4m4 4 4-4M5 20h14"/>'),
  grid: I('<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M9 21V9"/>'),
  rec: I('<circle cx="12" cy="12" r="6" fill="currentColor" stroke="none"/>'),
  redo: I('<path d="m15 14 5-5-5-5"/><path d="M20 9H10a6 6 0 0 0 0 12h3"/>'),
  home: I('<path d="M5 12 12 5l7 7"/><path d="M7 10v9h4v-5h2v5h4v-9"/>'),
  save: I('<path d="M6 4h10l4 4v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2"/><path d="M12 14m-2 0a2 2 0 1 0 4 0a2 2 0 1 0-4 0M14 4v4H8V4"/>'),
  saveas: I('<path d="M12 20H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h10l4 4v3"/><path d="M14 4v4H8V4M18.4 14.6a1.9 1.9 0 0 1 2.7 2.7L17.5 21H15v-2.5z"/>'),
  open: I('<path d="M5 19 7.5 12H21l-2.5 7z"/><path d="M5 19a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h4l2 2h6a2 2 0 0 1 2 2v4"/>'),
  info: I('<circle cx="12" cy="12" r="9"/><path d="M12 8h.01M11 12h1v4h1"/>'),
  keys: I('<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>'),
  refresh: I('<path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7"/>'),
  full: I('<path d="M4 8V4h4M20 8V4h-4M4 16v4h4M20 16v4h-4"/>'),
  news: I('<path d="M16 6h3a1 1 0 0 1 1 1v11a2 2 0 0 1-4 0V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v12a3 3 0 0 0 3 3h11M8 8h4M8 12h4M8 16h4"/>'),
  exit: I('<path d="M14 8V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h7a2 2 0 0 0 2-2v-2M9 12h12l-3-3m0 6 3-3"/>'),
  gauge: I('<path d="M4.5 17a8.5 8.5 0 1 1 15 0"/><path d="m12 13 4-5"/><circle cx="12" cy="13" r="1.2"/>'),
  trans: I('<path d="M3 5h7v14H3zM14 5h7v14h-7z" opacity=".5"/><path d="M8 12h8M13 9l3 3-3 3"/>'),
  snow: I('<path d="M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9"/><path d="m9.5 4.5 2.5 2 2.5-2M9.5 19.5l2.5-2 2.5 2"/>'),
  type: I('<path d="M4 20h3M14 20h7M6.9 15h6.9M10.2 6.3 16 20M5 20l6-16h2l7 16"/>'),
  photo: I('<path d="M15 8h.01"/><rect x="3" y="3" width="18" height="18" rx="3"/><path d="m3 16 5-5c.9-.9 2.1-.9 3 0l5 5M14 14l1-1c.9-.9 2.1-.9 3 0l3 3"/>'),
  copy: I('<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>'),
  users: I('<circle cx="9" cy="7" r="4"/><path d="M3 21v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2M16 3.1a4 4 0 0 1 0 7.8M21 21v-2a4 4 0 0 0-3-3.9"/>'),
  popout: I('<path d="M12 6H6a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6M11 13l9-9M15 4h5v5"/>'),
  eye: I('<path d="M10 12a2 2 0 1 0 4 0a2 2 0 0 0 -4 0"/><path d="M21 12c-2.4 4 -5.4 6 -9 6c-3.6 0 -6.6 -2 -9 -6c2.4 -4 5.4 -6 9 -6c3.6 0 6.6 2 9 6"/>'),
  eyeoff: I('<path d="M10.585 10.587a2 2 0 0 0 2.829 2.828"/><path d="M16.681 16.673a8.717 8.717 0 0 1 -4.681 1.327c-3.6 0 -6.6 -2 -9 -6c1.272 -2.12 2.712 -3.678 4.32 -4.674m2.86 -1.146a9.055 9.055 0 0 1 1.82 -.18c3.6 0 6.6 2 9 6c-.666 1.11 -1.379 2.067 -2.138 2.87"/><path d="M3 3l18 18"/>'),
  vol: I('<path d="M15 8a5 5 0 0 1 0 8"/><path d="M17.7 5a9 9 0 0 1 0 14"/><path d="M6 15h-2a1 1 0 0 1 -1 -1v-4a1 1 0 0 1 1 -1h2l3.5 -4.5a.8 .8 0 0 1 1.5 .5v14a.8 .8 0 0 1 -1.5 .5l-3.5 -4.5"/>'),
  voloff: I('<path d="M6 15h-2a1 1 0 0 1 -1 -1v-4a1 1 0 0 1 1 -1h2l3.5 -4.5a.8 .8 0 0 1 1.5 .5v14a.8 .8 0 0 1 -1.5 .5l-3.5 -4.5"/><path d="M16 10l4 4m0 -4l-4 4"/>'),
  move: I('<path d="M18 9l3 3l-3 3"/><path d="M15 12h6"/><path d="M6 9l-3 3l3 3"/><path d="M3 12h6"/><path d="M9 18l3 3l3 -3"/><path d="M12 15v6"/><path d="M15 6l-3 -3l-3 3"/><path d="M12 3v6"/>'),
  star: I('<path d="m12 17.8-6.2 3.2 1.2-6.9-5-4.9 6.9-1L12 2l3.1 6.2 6.9 1-5 4.9 1.2 6.9z" fill="currentColor" stroke="none"/>'),
  bolt: I('<path d="M13 3v7h6l-8 11v-7H5z"/>'),
  wave: I('<path d="M3 12h2M7 8v8M11 5v14M15 9v6M19 7v10M21 12h0"/>'),
  fx: I('<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>'),
};

/* ---------------- modal ---------------- */
function modal({ title, text = '', input = null, ok = 'אישור', cancel = 'ביטול', danger = false, alt = null }) {
  return new Promise(res => {
    const bg = document.createElement('div'); bg.className = 'modalbg';
    bg.innerHTML = `<div class="modal"><div class="mh">${esc(title)}</div><div class="mb">${esc(text)}${input !== null ? `<input type="text" value="${esc(input)}">` : ''}</div>
      <div class="mf">${alt ? `<button class="btn danger" data-a style="margin-inline-end:auto">${alt}</button>` : ''}${cancel ? `<button class="btn" data-c>${cancel}</button>` : ''}<button class="btn ${danger ? 'danger' : 'pri'}" data-o>${ok}</button></div></div>`;
    document.body.appendChild(bg);
    const inp = $('input', bg); if (inp) { inp.focus(); inp.select(); }
    const close = v => { bg.remove(); res(v); };
    $('[data-o]', bg).onclick = () => close(inp ? inp.value : true);
    if ($('[data-c]', bg)) $('[data-c]', bg).onclick = () => close(null);
    if ($('[data-a]', bg)) $('[data-a]', bg).onclick = () => close(false);
    bg.onkeydown = e => { if (e.key === 'Enter') close(inp ? inp.value : true); if (e.key === 'Escape') close(null); };
    bg.onmousedown = e => { if (e.target === bg) close(null); };
    if (!inp) $('[data-o]', bg).focus();
  });
}
const ask = (title, text, ok = 'המשך', danger = false) => modal({ title, text, ok, danger });

/* ---------------- state & router ---------------- */
const S = { p: null, player: null, tl: null, jobsSeen: {}, doneAt: {}, inT: null, outT: null, undo: [], redo: [], snapOn: localStorage.getItem('ps_snap') !== '0' };
window.addEventListener('hashchange', route);
window.addEventListener('resize', debounce(() => { if (S.p && /\/(edit|subs|gfx|shorts)$|^#\/preview\//.test(location.hash)) route(); }, 300));

async function route() {
  const h = location.hash.replace(/^#\/?/, '').split('/');
  renderRail(h);
  if (S.player) { S.player.destroy(); S.player = null; }
  if (S.mini) { S.mini.pause(); S.mini = null; }
  S.tl = null;
  if (h[0] !== 'rec') recPage.stop();
  if (h[0] === 'preview' && h[1]) return previewPage(h[1]);
  if (h[0] === 'p' && h[1]) return projectPage(h[1], h[2] || 'media');
  $('#crumb').innerHTML = ''; $('#bartools').innerHTML = '';
  if (h[0] === 'rec') return recPage.render();
  return homePage();
}

/* ---------------- second-screen preview ---------------- */
const LINK = {
  bc: null, pid: null, last: 0, key: '', peers: 0,
  open(pid) {
    if (this.pid === pid) return; this.close(); this.pid = pid;
    this.bc = new BroadcastChannel('podstudio-' + pid);
    this.bc.onmessage = e => { if (e.data.type === 'hello') { this.peers = 1; this.key = ''; this.sendState(true); } if (e.data.type === 'bye') this.peers = 0; };
  },
  close() { if (this.bc) this.bc.close(); this.bc = null; this.pid = null; },
  data() { const p = S.p; return { subtitles: p.subtitles, segments: p.segments, graphics: p.graphics || [], settings: p.settings, speakers: p.speakers, cameras: p.cameras }; },
  sendState(force) {
    if (!this.bc || !this.peers || !S.p) return;
    const d = this.data(), k = JSON.stringify(d);
    if (force || k !== this.key) { this.key = k; this.bc.postMessage({ type: 'p', data: d }); }
  },
  tick(P) {
    if (!this.bc || !this.peers) return; const now = performance.now(); this.last = now;
    this.bc.postMessage({ type: 't', t: P.t, playing: P.playing });
    if (!this._st || now - this._st > 400) { this._st = now; this.sendState(); }
  },
};
setInterval(() => { if (S.player && !document.body.classList.contains('popout')) LINK.tick(S.player); }, 100);
function popoutPreview() {
  if (!S.p) return;
  const w = window.open(`/#/preview/${S.p.id}`, 'podstudio-preview-' + S.p.id, 'width=560,height=960');
  if (!w) return toast('הדפדפן חסם את החלון. מאשרים חלונות קופצים לכתובת הזו ומנסים שוב');
  LINK.peers = 1; toast('התצוגה נפתחה בחלון נפרד. גוררים אותו למסך השני');
}
async function previewPage(pid) {
  document.body.classList.add('popout'); document.title = 'PodStudio – תצוגה';
  const p = await api('/api/projects/' + pid); S.p = p; await loadGfxT();
  $('#view').innerHTML = `<div class="viewer pop-viewer"><div class="stage" id="stage"></div><div class="pop-hint" id="popHint"></div></div>`;
  const P = S.player = new Player($('#stage'), p); P.audio.muted = true;
  const bc = new BroadcastChannel('podstudio-' + pid);
  let seen = 0;
  bc.onmessage = e => {
    const m = e.data; seen = performance.now();
    if (m.type === 't') {
      if (Math.abs(P.t - m.t) > (m.playing ? 0.25 : 0.02)) P.seek(m.t);
      if (m.playing && !P.playing) P.play(); else if (!m.playing && P.playing) P.pause();
    } else if (m.type === 'p') {
      const fmt = P.p.settings.format; Object.assign(P.p, m.data); P.subKey = ''; P.gfxKey = ''; P.lastKey = '';
      if (m.data.settings.format !== fmt) return previewPage(pid);
      P.frame(true);
    }
  };
  bc.postMessage({ type: 'hello' });
  window.addEventListener('beforeunload', () => bc.postMessage({ type: 'bye' }));
  setInterval(() => { const h = $('#popHint'); if (h) { const off = performance.now() - seen > 3000; h.classList.toggle('off', off); h.textContent = off ? 'מחכה לחלון הראשי של PodStudio…' : ''; } }, 1000);
}

/* ---------------- tool rail ---------------- */
const RAIL = [['media', 'מדיה', 'media'], ['edit', 'עריכה', 'film'], ['subs', 'כתוביות', 'cc'], ['text', 'תמלול', 'news'], ['gfx', 'גרפיקה', 'type'], ['shorts', 'שורטס', 'bolt'], ['export', 'ייצוא', 'out']];
function curTab() { const h = location.hash.replace(/^#\/?/, '').split('/'); return h[0] === 'p' ? (h[2] || 'media') : h[0] === 'rec' ? 'rec' : 'home'; }
function renderRail(h = location.hash.replace(/^#\/?/, '').split('/')) {
  const pid = h[0] === 'p' ? h[1] : (S.p?.id || S.lastPid);
  const cur = curTab();
  const it = (href, key, label, ic, dis) => `<a ${dis ? '' : `href="${href}"`} class="${cur === key ? 'on' : ''} ${dis ? 'dis' : ''}" title="${label}"><span class="ri">${ICON[ic]}</span>${label}</a>`;
  $('#rail').innerHTML = it('#/', 'home', 'פרויקטים', 'home') + '<hr>'
    + RAIL.filter(([k]) => !(isAudio(S.p) && S.p.id === pid && ['gfx', 'shorts'].includes(k))).map(([k, l, ic]) => it(`#/p/${pid}/${k}`, k, l, ic, !pid)).join('')
    + '<div class="rs"></div>' + it('#/rec', 'rec', 'הקלטה', 'mic');
}

/* ---------------- menu bar ---------------- */
const isMac = /Mac/.test(navigator.platform);
const kb = k => `<kbd dir="ltr">${isMac ? k.replace('Ctrl+', '⌘').replace('Shift+', '⇧') : k}</kbd>`;
function menus() {
  const p = S.p, tab = curTab(), inEdit = !!S.tl, synced = !!p?.sync;
  return [
    ['file', 'קובץ', [
      ['plus', 'פרויקט חדש…', newProject, 'Ctrl+N'],
      ['open', 'פתיחת פרויקט…', () => openPod(), 'Ctrl+O'],
      '-',
      ['save', 'שמירה', saveNow, 'Ctrl+S', !p],
      ['saveas', 'שמירה בשם…', () => saveAs(), 'Ctrl+Shift+S', !p],
      '-',
      ['out', 'ייצוא…', () => go('export'), 'Ctrl+E', !synced],
      ['folder', 'פתיחת תיקיית הייצוא', () => api(`/api/projects/${p.id}/open_folder`, 'POST'), '', !p],
      ['refresh', 'המרת קבצים (MP3, WAV, MP4)…', () => convertDlg(), ''],
      ['folder', 'פינוי מקום בדיסק…', () => storageDlg(), ''],
      '-',
      ['exit', 'סגירת הפרויקט', () => { location.hash = '#/'; }, '', !p],
    ]],
    ['edit', 'עריכה', [
      ['undo', 'ביטול', undo, 'Ctrl+Z', !S.undo.length],
      ['redo', 'ביצוע מחדש', redo, 'Ctrl+Y', !S.redo.length],
      '-',
      ['cut', 'חיתוך בנקודה', () => cutHere(), 'S', !inEdit],
      ['join', 'מחיקת חיתוך', () => removeCut(), 'Del', !inEdit],
      ['zoom', 'תקריב לשוט', () => toggleZoom(), 'Z', !inEdit],
      '-',
      ['flag', 'סימון In', () => { if (S.player) { S.inT = S.player.ioT; S.tl?.draw(); } }, 'I', !S.player],
      ['flag', 'סימון Out', () => { if (S.player) { S.outT = S.player.ioT; S.tl?.draw(); } }, 'O', !S.player],
      ['x', 'ניקוי In/Out', () => { S.inT = S.outT = null; S.tl?.draw(); }, '', S.inT == null && S.outT == null],
    ]],
    ['actions', 'פעולות', [
      ['wand', p?.settings?.mode === 'audio' ? 'תמלול ההקלטה' : 'עריכה אוטומטית מלאה', () => autoEdit(), '', !p],
      ['wave', 'שיפור איכות השמע וניקוי רעשים…', () => enhDlg(), '', !p],
      '-',
      ['refresh', 'סנכרון מחדש', () => runSteps(isGeneral(p) ? ['sync', 'mix', 'edit'] : ['sync', 'speakers', 'mix', 'edit']), '', !p],
      ['film', 'בניית המולטיקאם מחדש', () => runSteps(['speakers', 'edit']), '', !synced],
      ['wave', 'עיבוד הסאונד מחדש', () => runSteps(['mix']), '', !synced],
      ['cc', 'תמלול מחדש', () => runSteps(['subs']), '', !synced],
      ['swap', 'החלפה בין הדוברים', swapSpeakers, '', !(p?.activity && p.speakers.length >= 2)],
      '-',
      ['bolt', 'הצעת קטעים לשורטס', () => go('shorts'), '', !p?.subtitles?.length],
    ]],
    ['view', 'תצוגה', [
      ...RAIL.map(([k, l, ic], i) => [ic, l, () => go(k), `Alt+${i + 1}`, !p]),
      '-',
      ['mic', 'הקלטה', () => { location.hash = '#/rec'; }, ''],
      ['full', 'מסך מלא', () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen(), 'F11'],
      ['bolt', 'ביצועים והאצת חומרה…', () => perfDlg(), ''],
      '-',
      ...[['1', 'טקסט רגיל'], ['1.15', 'טקסט גדול'], ['1.3', 'טקסט גדול מאוד']].map(([v, l]) => [String(FK()) === v ? 'check' : 'type', l, () => setFK(v), v === '1.15' ? 'ברירת מחדל' : '']),
    ]],
    ['help', 'עזרה', [
      ['keys', 'קיצורי מקלדת', showKeys, '?'],
      ['news', 'מה חדש', showNews, ''],
      ['refresh', 'בדיקת עדכונים', () => checkUpdate(true), ''],
      '-',
      ['info', 'אודות PodStudio', showAbout, ''],
    ]],
  ];
}
function renderMenus() {
  $('#menubar').innerHTML = menus().map(([id, label, items]) => `<div class="mi" data-menu="${id}"><button>${label}</button><div class="menu">${items.map((x, i) => x === '-' ? '<hr>'
    : `<button data-i="${i}" ${x[4] ? 'disabled' : ''}>${ICON[x[0]] || ''}<span>${esc(x[1])}</span>${x[3] ? kb(x[3]) : ''}</button>`).join('')}</div></div>`).join('');
}
renderMenus();
$('#menubar').addEventListener('mousedown', e => {
  const top = e.target.closest('.mi>button'); const mi = e.target.closest('.mi');
  if (top) { e.preventDefault(); const was = mi.classList.contains('open'); closeMenus(); if (!was) { renderMenus(); $(`.mi[data-menu=${mi.dataset.menu}]`).classList.add('open'); } return; }
});
$('#menubar').addEventListener('mouseover', e => {
  const mi = e.target.closest('.mi'); const open = $('.mi.open');
  if (mi && open && mi !== open) { open.classList.remove('open'); mi.classList.add('open'); }
});
$('#menubar').addEventListener('click', e => {
  const b = e.target.closest('.menu button'); if (!b || b.disabled) return;
  const m = menus().find(x => x[0] === b.closest('.mi').dataset.menu); closeMenus();
  m[2][+b.dataset.i][2]();
});
function closeFloat() { $$('.menu.float').forEach(m => m.remove()); }
document.addEventListener('mousedown', e => { if (!e.target.closest('.menu.float')) closeFloat(); });
function spkEdited() {
  const b = $('#spkApply'); if (b) { b.hidden = false; return; }
}
function closeMenus() { $$('.mi.open').forEach(m => m.classList.remove('open')); }
document.addEventListener('mousedown', e => { if (e.target.isConnected && !e.target.closest('#menubar')) closeMenus(); });
function go(tab) { const pid = S.p?.id || S.lastPid; if (pid) location.hash = `#/p/${pid}/${tab}`; }
const MODES = [['podcast', 'פודקאסט', 'כמה מצלמות ומיקרופונים. העריכה האוטומטית מזהה מי מדבר וחותכת בין המצלמות', 'mic'],
  ['general', 'סרטון רגיל', 'סרטון אחד (אפשר גם עם קובץ סאונד חיצוני). העריכה האוטומטית מסנכרנת את הסאונד, מתמללת ומוסיפה כתוביות', 'film'],
  ['audio', 'אודיו בלבד', 'הקלטות בלי וידאו: חיתוך, ניקוי רעשים, שיפור הקלטות מטלפון, מוזיקה וייצוא ל-MP3 או WAV', 'wave']];
const isGeneral = p => ['general', 'audio'].includes(p?.settings?.mode);  // no speakers, no multicam
const isAudio = p => p?.settings?.mode === 'audio';  // sound only: the recordings play one after the other on V1
/* is there anything to look at: a camera, a video, a picture or a text layer */
const hasPic = p => p.cameras.length > 0 || tlOf(p).clips.some(c => c.src === 'text' || ['video', 'image'].includes(libItem(p, c.src)?.kind) && trackOf(p, c.track)?.kind === 'video');
const TARGETS = [
  ['tiktok', 'טיקטוק', 'tt', [['tiktok', 'סרטון', '9:16', 'tiktok']]],
  ['ig', 'אינסטגרם', 'ig', [['ig_reel', 'ריל', '9:16', 'reels'], ['ig_sq', 'ריבוע', '1:1', 'sq'], ['ig_feed', 'פיד', '4:5', 'igfeed'], ['ig_wide', 'רוחב', '16:9', null]]],
  ['fb', 'פייסבוק', 'fb', [['fb_reel', 'ריל', '9:16', 'reels'], ['fb_sq', 'ריבוע', '1:1', 'sq'], ['fb_wide', 'רוחב', '16:9', null]]],
  ['yt', 'יוטיוב', 'yt', [['yt', 'סרטון', '16:9', 'yt'], ['yt_short', 'שורטס', '9:16', 'shorts']]],
];
const TGT = Object.fromEntries(TARGETS.flatMap(([g, gn, ico, L]) => L.map(([id, n, f, pre]) => [id, { id, name: `${gn} ${n}`, short: n, fmt: f, pre, ico, group: gn }])));
const arBox = f => { const [w, h] = f.split(':').map(Number), k = 16 / Math.max(w, h); return `<i class="arb" style="width:${Math.round(w * k)}px;height:${Math.round(h * k)}px"></i>`; };
function targetCards(cur) {
  return `<div class="tgts">${TARGETS.map(([g, gn, ico, L]) => `<div class="tgg"><div class="tgh">${PRE_ICO[ico]}<b>${gn}</b></div><div class="tgl">${L.map(([id, n, f]) => `<button type="button" class="tgt ${id === cur ? 'on' : ''}" data-tgt="${id}">${arBox(f)}<span>${n}</span><small dir="ltr">${f}</small></button>`).join('')}</div></div>`).join('')}
    <div class="tgg"><div class="tgh"><b>אחר</b></div><div class="tgl"><button type="button" class="tgt ${!cur ? 'on' : ''}" data-tgt=""><i class="arb free"></i><span>חופשי</span><small>בוחרים פורמט לבד</small></button></div></div></div>`;
}
async function setTarget(id) {
  const p = S.p, t = TGT[id]; if (!p) return;
  const upd = { target: id || null }; if (t) upd.format = t.fmt;
  Object.assign(p.settings, upd); await api('/api/projects/' + p.id, 'PATCH', { settings: upd });
  if (t) toast(`${t.name}: פורמט ${t.fmt}. בייצוא ההגדרות של ${t.group} ייבחרו מראש`, 4500);
}
function modeCards(cur) { return `<div class="modec">${MODES.map(([k, t, d, ic]) => `<button type="button" class="mcard ${k === cur ? 'on' : ''}" data-mode="${k}">${ICON[ic]}<b>${t}</b><span>${d}</span></button>`).join('')}</div>`; }
function newProject() {
  const bg = document.createElement('div'); bg.className = 'modalbg';
  bg.innerHTML = `<div class="modal newpm"><div class="mh">פרויקט חדש</div><div class="mb"><label class="dim">שם</label><input type="text" value="פרק חדש">
    <label class="dim" style="margin-top:12px;display:block">מה עורכים?</label>${modeCards('podcast')}
    <div id="npTgt"><label class="dim" style="margin-top:14px;display:block">לאן זה הולך?</label>${targetCards('')}</div><div class="dim" style="font-size:calc(11.5px*var(--fk));margin-top:6px">אפשר לשנות אחר כך בלשונית מדיה</div></div>
    <div class="mf"><button class="btn" data-c>ביטול</button><button class="btn pri" data-o>צור</button></div></div>`;
  document.body.appendChild(bg);
  let mode = 'podcast', tgt = ''; const inp = $('input', bg); inp.focus(); inp.select();
  $$('.tgt', bg).forEach(b => b.onclick = () => { tgt = b.dataset.tgt; $$('.tgt', bg).forEach(x => x.classList.toggle('on', x === b)); });
  $$('.mcard', bg).forEach(b => b.onclick = () => { mode = b.dataset.mode; $$('.mcard', bg).forEach(x => x.classList.toggle('on', x === b)); $('#npTgt', bg).hidden = mode === 'audio'; });
  const close = () => bg.remove();
  const ok = async () => { const name = inp.value.trim() || 'פרויקט חדש'; close(); const p = await api('/api/projects', 'POST', { name }); const set = {}; if (mode !== 'podcast') Object.assign(set, { mode, format: '16:9' }); if (TGT[tgt] && mode !== 'audio') Object.assign(set, { target: tgt, format: TGT[tgt].fmt });
    if (Object.keys(set).length) await api('/api/projects/' + p.id, 'PATCH', { settings: set }); location.hash = `#/p/${p.id}/media`; };
  $('[data-o]', bg).onclick = ok; $('[data-c]', bg).onclick = close;
  bg.onkeydown = e => { if (e.key === 'Enter') ok(); if (e.key === 'Escape') close(); };
  bg.onmousedown = e => { if (e.target === bg) close(); };
}
async function setMode(mode) {
  const p = S.p; if (!p || p.settings.mode === mode) return;
  p.settings.mode = mode; await api('/api/projects/' + p.id, 'PATCH', { settings: { mode } });
  renderRail(); autoButton();
  toast(mode === 'audio' ? 'אודיו בלבד: ההקלטות מסתדרות אחת אחרי השנייה בציר הזמן, והייצוא הוא קובץ שמע' : mode === 'general' ? 'סרטון רגיל: העריכה האוטומטית תסנכרן, תתמלל ותוסיף כתוביות, בלי חיתוכי מולטיקאם' : 'פודקאסט: העריכה האוטומטית מזהה דוברים וחותכת בין המצלמות', 5000);
  mediaTab();
}
const AUTO_STEPS = p => isGeneral(p) ? ['sync', 'mix', 'edit', 'subs'] : ['sync', 'speakers', 'mix', 'edit', 'subs'];
async function saveNow() {
  if (!S.p) return;
  const r = await api(`/api/projects/${S.p.id}/save`, 'POST');
  if (r.need_save_as) saveAs(); else toast('נשמר');
}
async function swapSpeakers() {
  const p = S.p; const [a, b] = p.speakers; pushUndo();
  S.p = await api(`/api/projects/${p.id}/swap_speakers`, 'POST', { a: a.id, b: b.id }); toast('הדוברים הוחלפו והעריכה נבנתה מחדש'); rerender();
}
function rerender() { if (S.player) { S.player.destroy(); S.player = null; } if (S.p) projectPage(S.p.id, curTab()); }
function infoModal(title, html, wide) {
  const bg = document.createElement('div'); bg.className = 'modalbg';
  bg.innerHTML = `<div class="modal" style="${wide ? 'width:520px' : ''}"><div class="mh">${esc(title)}</div><div class="mb">${html}</div><div class="mf"><button class="btn pri" data-o>סגירה</button></div></div>`;
  document.body.appendChild(bg);
  const close = () => bg.remove();
  $('[data-o]', bg).onclick = close; bg.onmousedown = e => { if (e.target === bg) close(); }; bg.onkeydown = e => { if (e.key === 'Escape' || e.key === 'Enter') close(); };
  $('[data-o]', bg).focus();
}
async function showAbout() {
  const v = S.version || (await api('/api/version').catch(() => ({}))).version || '';
  infoModal('אודות', `<div class="about"><img src="logo.svg" alt=""><h2>PodStudio</h2><div class="v" dir="ltr">${esc(v)}</div>
    <p><b>תוכנה לעריכת וידאו ופודקאסט.</b></p>
    <p>הקלטה, סנכרון, מולטיקאם לפי הדובר, עריכת וידאו חופשית, כתוביות בעברית וייצוא לכל הרשתות.</p>
    <p>כל הזכויות שמורות לאביב ויצמן ©</p>
    <p class="dim">תמלול: ivrit.ai · גופן: Heebo · עיבוד: FFmpeg</p></div>`);
}
async function showNews() {
  let t = '';
  try { t = await (await fetch('/api/changelog')).text(); } catch (e) { }
  const html = esc(t).replace(/^# .*$/m, '').replace(/^## (.*)$/gm, '<b style="color:var(--text);display:block;margin-top:10px">$1</b>').replace(/^- (.*)$/gm, '<div>• $1</div>').replace(/\n+/g, '');
  infoModal('מה חדש', `<div style="max-height:52vh;overflow:auto">${html || 'אין מידע'}</div>`, true);
}
function showKeys() {
  const K = [['Space', 'ניגון / עצירה'], ['J K L', 'אחורה · עצירה · קדימה'], ['← →', 'פריים (Shift: 5 שנ׳)'], ['1–9', 'החלפת מצלמה'], ['S', 'חיתוך מצלמה'], ['Z', 'תקריב'], ['B / Ctrl+B', 'פיצול קליפ'], ['F', 'הקפאת פריים'], ['Del', 'מחיקת הקליפ הנבחר (או חיתוך)'],
    ['I / O', 'נקודות In / Out'], ['[ / ]', 'התחלה / סוף הכתובית בנקודת הניגון'], ['+ / −', 'זום בציר הזמן'], ['Ctrl+Z', 'ביטול'], ['Ctrl+Y', 'ביצוע מחדש'], ['Ctrl+S', 'שמירה'], ['Ctrl+Shift+S', 'שמירה בשם'], ['Ctrl+O', 'פתיחת קובץ'], ['Alt+1–6', 'מעבר בין המסכים']];
  infoModal('קיצורי מקלדת', `<div class="keys2">${K.map(([k, l]) => `${kb(k)}<span>${l}</span>`).join('')}</div>`);
}

/* ---------------- home ---------------- */
async function homePage(q = '') {
  const list = await api('/api/projects');
  S.p = null; renderStatus([]);
  $('#view').innerHTML = `<div class="home">
    <div class="nav"><div class="lbl">ספרייה</div><a class="on">${ICON.grid} כל הפרויקטים <span class="spacer"></span><span class="dim">${list.length}</span></a>
      <a href="#/rec">${ICON.mic} הקלטה חדשה</a></div>
    <div class="panel"><div class="ph"><span class="t">פרויקטים</span><span class="spacer"></span>
      <input type="search" id="q" placeholder="חיפוש" value="${esc(q)}" style="height:24px;width:200px">
      <button class="btn sm" id="openPod">${ICON.open} פתיחת קובץ <span dir="ltr">.pod</span></button><button class="btn sm pri" id="newP">${ICON.plus} פרויקט חדש</button></div>
      <div class="pb"><div class="tiles">
        <div class="tile new" id="newTile"><div class="th">${ICON.plus}</div><div class="nm">פרויקט חדש</div><div class="mt">פרק חדש מאפס</div></div>
        ${list.filter(p => !q || p.name.includes(q)).map(p => `<div class="tile" data-id="${p.id}">
          <div class="th" style="${p.thumb ? `background-image:url('/files/${p.id}/${p.thumb}')` : ''}">${p.thumb ? '' : ICON.film}</div>
          <div class="nm">${esc(p.name)}</div>
          <div class="mt">${new Date(p.created * 1000).toLocaleDateString('he-IL')} · ${p.cameras} מצלמות${p.duration ? ' · ' + tcs(p.duration) : ''}</div>
          ${p.pod_path ? `<div class="mt" dir="ltr" style="text-align:right;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${esc(p.pod_path)}">${esc(p.pod_path.split(/[\\/]/).pop())}</div>` : ''}
          <button class="btn sm ico danger del" data-del="${p.id}" title="מחיקה">${ICON.trash}</button></div>`).join('')}
      </div></div></div></div>`;
  const create = newProject;
  $('#newP').onclick = create; $('#newTile').onclick = create; $('#openPod').onclick = () => openPod();
  $('#q').oninput = debounce(e => homePage(e.target.value).then(() => { const i = $('#q'); i.focus(); i.setSelectionRange(99, 99); }), 250);
  $$('.tile[data-id]').forEach(c => c.onclick = e => { if (!e.target.closest('[data-del]')) location.hash = `#/p/${c.dataset.id}/media`; });
  $$('[data-del]').forEach(b => b.onclick = async () => {
    if (!await ask('מחיקת פרויקט', 'הפרויקט וכל הקבצים שהועלו אליו יימחקו לצמיתות.', 'מחק', true)) return;
    await api('/api/projects/' + b.dataset.del, 'DELETE'); homePage();
  });
}

/* ---------------- .pod files ---------------- */
async function openPod(path) {
  let r = await api('/api/open_pod', 'POST', path ? { path } : {}).catch(e => { toast(e.message, 4000); return null; });
  if (r?.need_path) {
    const p2 = await modal({ title: 'פתיחת פרויקט', text: 'הנתיב לקובץ ה-‎.pod', input: '', ok: 'פתח' });
    if (!p2) return; return openPod(p2);
  }
  if (!r || r.cancelled) return;
  location.hash = `#/p/${r.project}/edit`;
}
async function saveAs(path) {
  let r = await api(`/api/projects/${S.p.id}/save_as`, 'POST', path ? { path } : {}).catch(e => { toast(e.message); return null; });
  if (r?.need_path) {
    const p2 = await modal({ title: 'שמירת פרויקט', text: 'איפה לשמור? (נתיב מלא לקובץ)', input: `C:\\Podcasts\\${S.p.name}.pod`, ok: 'שמור' });
    if (!p2) return; return saveAs(p2);
  }
  if (!r || r.cancelled) return;
  toast('נשמר: ' + r.path, 3500);
  const tab = location.hash.split('/')[3] || 'media';
  if (S.player) { S.player.destroy(); S.player = null; }
  projectPage(S.p.id, tab);
}
document.addEventListener('keydown', e => {
  const mod = e.ctrlKey || e.metaKey, k = keyCode(e);
  if (e.key === 'Escape') closeMenus();
  if ($('.modalbg')) return;
  if (mod && k === 'KeyS') { e.preventDefault(); if (e.shiftKey) { if (S.p) saveAs(); } else saveNow(); return; }
  if (mod && k === 'KeyO') { e.preventDefault(); openPod(); return; }
  if (mod && k === 'KeyN') { e.preventDefault(); newProject(); return; }
  if (mod && k === 'KeyE' && S.p?.sync) { e.preventDefault(); go('export'); return; }
  if (e.altKey && /^Digit[1-6]$/.test(k) && (S.p || S.lastPid)) { e.preventDefault(); go(RAIL[+k.slice(5) - 1][0]); return; }
  const typing = e.target.matches('input[type=text],input[type=search],input:not([type]),textarea') && !e.target.dataset.tc;
  if (mod && !typing && (k === 'KeyZ' || k === 'KeyY')) { e.preventDefault(); (k === 'KeyY' || e.shiftKey) ? redo() : undo(); return; }
  if (e.key === '?' && !typing) { showKeys(); }
});

/* ---------------- app window lifetime ----------------
   The installed app has no console: it closes itself once no window is open. */
const ping = () => { if (!S.updating) fetch('/api/ping', { method: 'POST' }).catch(() => { }); };
ping(); setInterval(ping, 30 * 1000);
addEventListener('pagehide', () => { try { navigator.sendBeacon('/api/bye'); } catch (e) { } });

/* ---------------- updates ---------------- */
// installed app: newer screens can arrive from GitHub while the app runs (server/liveweb.py); offer a reload
let webRev;
setInterval(async () => {
  try {
    const r = (await api('/api/webrev')).rev;
    if (webRev === undefined) { webRev = r; return; }
    if (r === webRev || await busyNow()) return;
    webRev = r;
    if (await modal({ title: 'עדכון קטן מוכן', text: 'יש שיפורים חדשים במסכים. לרענן עכשיו? העבודה שלך שמורה.', ok: 'רענן עכשיו', cancel: 'אחר כך' })) location.reload();
  } catch (e) { }
}, 60 * 1000);
api('/api/webrev').then(r => { webRev = r.rev; }).catch(() => { });
setInterval(() => { if (!$('#updBtn')) checkUpdate(); }, 20 * 60 * 1000);  // look for updates every 20 min
async function busyNow() {  // an open dialog, a recording or a running job: don't interrupt with the update window
  if (document.querySelector('.modalbg') || $('#recIndicator')?.children.length) return true;
  try { return (await api('/api/jobs')).some(j => j.status === 'running' || j.status === 'queued'); } catch (e) { return false; }
}
async function checkUpdate(manual) {
  try {
    const v = await api('/api/version'); S.version = v.version;
    const u = await api('/api/update/check');
    if (!u.update) { if (manual) toast(`PodStudio ${v.version} – הגרסה העדכנית`); return; }
    if ($('#updBtn')) { if (manual) $('#updBtn').click(); return; }
    $('#recIndicator').insertAdjacentHTML('afterend', `<button class="btn sm on" id="updBtn">${ICON.dl} עדכון ${esc(u.available)} זמין</button>`);
    $('#updBtn').onclick = async () => {
      if (!await modal({ title: `עדכון לגרסה ${u.available}`, text: (u.notes || '').replace(/^#.*$/gm, '').replace(/^- /gm, '• ').replace(/\n{2,}/g, '\n').trim().slice(0, 600) || 'גרסה חדשה זמינה.', ok: 'עדכן עכשיו', cancel: 'אחר כך' })) return;
      const bg = document.createElement('div'); bg.className = 'modalbg'; bg.innerHTML = `<div class="modal"><div class="mb"><div class="row"><span class="spin"></span> <b id="updMsg">מוריד את העדכון…</b><span class="grow"></span><b dir="ltr" id="updNum"></b></div><div class="updbar"><i id="updBar"></i></div><div class="hint" id="updSub" style="margin-top:8px">החלון יחזור לבד כשההתקנה תסתיים. זה לוקח בדרך כלל דקה עד שתיים.</div></div></div>`; document.body.appendChild(bg);
      S.updating = true;
      const fail = e => { S.updating = false; bg.remove(); toast('העדכון נכשל: ' + e, 6000); };
      try { await api('/api/update/apply?bg=1', 'POST'); } catch (e) { return fail(e.message); }
      const bar = p => { $('#updBar').style.width = Math.max(2, Math.min(100, p)) + '%'; };
      const mb = n => (n / 1048576).toFixed(0);
      // 1) download: real percent from the server (the bar's first 40%)
      for (; ;) {
        let g; try { g = await (await fetch('/api/update/progress', { cache: 'no-store' })).json(); } catch (e) { break; }  // server already closed: installing
        if (g.stage === 'error') return fail(g.error || '');
        if (g.stage === 'admin') { $('#updMsg').textContent = 'Windows מבקש אישור להתקנה: לחץ "כן" בחלון שנפתח'; $('#updNum').textContent = ''; await new Promise(r => setTimeout(r, 500)); continue; }
        if (g.stage !== 'download') break;
        $('#updNum').textContent = g.total ? `${g.pct}%  ·  ${mb(g.done)} / ${mb(g.total)} MB` : `${mb(g.done)} MB`;
        bar(g.pct * 0.4);
        await new Promise(r => setTimeout(r, 500));
      }
      // 2) install + restart: the server is down, so the bar follows the typical install time (~90 s) and the clock shows it's alive
      bar(40);
      const t0 = Date.now();
      const wait = async () => {
        let up = false; try { up = (await fetch('/api/version', { cache: 'no-store' })).ok; } catch (e) { }  // fetch, not api(): no error toasts while the server is down
        const s = Math.round((Date.now() - t0) / 1000);
        if (up && s > 4) { bar(100); $('#updMsg').textContent = 'מפעיל מחדש…'; $('#updNum').textContent = ''; return setTimeout(() => location.reload(), 400); }
        bar(40 + 58 * (1 - Math.exp(-s / 45)));
        $('#updMsg').textContent = `מתקין את גרסה ${u.available}…`; $('#updNum').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
        if (s > 180) $('#updSub').innerHTML = 'ההתקנה לוקחת יותר מהרגיל. אפשר לסגור את החלון ולפתוח את PodStudio מחדש מתפריט התחל או מסמל שולחן העבודה.<br>אם הוא לא נפתח, מורידים את ההתקנה מחדש: <a href="https://github.com/Ohavprod/PodStudio-Download/releases/latest/download/PodStudio-Setup.exe" target="_blank">PodStudio-Setup.exe</a>';
        setTimeout(wait, 1000);
      };
      wait();
    };
    // pop the update window by itself once per new version (not while recording or exporting); the button stays
    const seen = localStorage.getItem('updSeen');
    if (!manual && seen !== u.available && !(await busyNow())) { localStorage.setItem('updSeen', u.available); $('#updBtn').click(); }
  } catch (e) { if (manual) toast('אין חיבור לבדיקת עדכונים'); }
}

/* ---------------- project shell ---------------- */
async function loadP(pid) { S.p = await api('/api/projects/' + pid); return S.p; }
const missingItems = p => ['cameras', 'audio', 'library'].flatMap(k => (p[k] || []).filter(x => x.missing));
async function relinkMedia(mid, path) {
  const p = S.p, it = [...p.cameras, ...p.audio, ...(p.library || [])].find(x => x.id === mid); if (!it) return;
  let r;
  try { r = await api(`/api/projects/${p.id}/relink`, 'POST', path ? { mid, path } : { mid }); } catch (e) { return toast(e.message, 6000); }
  if (r.error) {  // no native dialog on this machine: ask for the path instead
    const q = await modal({ title: `איפה נמצא "${it.name}"?`, text: 'הנתיב המלא לקובץ במחשב', input: '', ok: 'קישור' });
    return q ? relinkMedia(mid, q) : undefined;
  }
  if (!r.relinked) return;  // cancelled
  const q = r.project;
  for (const k of ['cameras', 'audio', 'library']) S.p[k] = q[k] || [];
  const n = r.relinked.length, left = missingItems(S.p).length;
  toast((n > 1 ? `${n} קבצים קושרו מחדש (השאר נמצאו באותה תיקייה)` : `"${it.name}" קושר מחדש`) + (left ? ` · עוד ${left} חסרים` : '')
    + (r.relinked.some(x => x.changed) ? '. האורך של הקובץ שונה מהקודם, כדאי לבדוק את הסנכרון' : ''), 6000);
  S.player?.seqChanged?.(); S.tl?.loadWaves?.(); S.tl?.draw?.();
  renderMissingTag();
  if ($('#lib')) renderLib();
  if (location.hash.endsWith('/media')) mediaTab();
  pollJobs();
}
function renderMissingTag() {
  const box = $('#missTag'); if (!box || !S.p) return;
  const m = missingItems(S.p);
  box.innerHTML = m.length ? `<button class="tag bad" title="לוחצים כדי לבחור מחדש את הקבצים מהמחשב">${ICON.alert} ${m.length === 1 ? 'קובץ אחד חסר' : m.length + ' קבצים חסרים'}</button>` : '';
  if (m.length) $('button', box).onclick = () => relinkMedia(m[0].id);
}
const saveP = debounce(async (fields) => { try { await api('/api/projects/' + S.p.id, 'PATCH', fields); } catch (e) { toast('שמירה נכשלה: ' + e.message); } }, 400);
const saveSet = (() => { let acc = {}; const f = debounce(() => { const a = acc; acc = {}; api('/api/projects/' + S.p.id, 'PATCH', { settings: a }).catch(e => toast('שמירה נכשלה: ' + e.message)); }, 300); return o => { Object.assign(S.p.settings, o); Object.assign(acc, o); f(); }; })();
const saveSpk = debounce(() => api('/api/projects/' + S.p.id, 'PATCH', { speakers: S.p.speakers }), 500);
const saveSegs = debounce(() => api('/api/projects/' + S.p.id, 'PATCH', { segments: S.p.segments }), 500);
const saveAct = debounce(() => api('/api/projects/' + S.p.id, 'PATCH', { activity_labels: S.p.activity.labels }), 500);
const saveHist = debounce(() => api('/api/projects/' + S.p.id, 'PATCH', { segments: S.p.segments, subtitles: S.p.subtitles, graphics: S.p.graphics || [] }), 300);
const saveGfx = debounce(() => api('/api/projects/' + S.p.id, 'PATCH', { graphics: S.p.graphics }), 400);
const saveSubs = debounce(() => api('/api/projects/' + S.p.id, 'PATCH', { subtitles: S.p.subtitles }), 600);

async function projectPage(pid, tab) {
  LINK.open(pid);
  loadGfxT().catch(() => { });
  if (tab === 'files') tab = 'media';
  if (!S.p || S.p.id !== pid) { S.inT = S.outT = null; S.undo = []; S.redo = []; }
  const p = await loadP(pid); S.lastPid = pid;
  if (S.proxChecked !== pid) { S.proxChecked = pid; api(`/api/projects/${pid}/ensure_proxies`, 'POST').then(r => { if (r.started) pollJobs(); }).catch(() => { }); }
  renderRail();
  $('#crumb').innerHTML = `<a href="#/" class="muted">פרויקטים</a><span class="dim">/</span><input id="pname" value="${esc(p.name)}">
    ${p.pod_path ? `<span class="tag ok" title="${esc(p.pod_path)} · נשמר אוטומטית בכל שינוי">${ICON.check.replace('class="icon"', 'class="icon" style="width:11px;height:11px"')}<span dir="ltr">${esc(p.pod_path.split(/[\\/]/).pop())}</span></span>`
      : `<span class="tag warn" title="קובץ > שמירה בשם">לא נשמר כקובץ</span>`}<span id="missTag"></span>`;
  renderMissingTag();
  { const m = missingItems(p); S.missWarned = S.missWarned || {};
    if (m.length && !S.missWarned[pid]) { S.missWarned[pid] = 1; toast(`${m.length === 1 ? `הקובץ "${m[0].name}" לא נמצא` : `${m.length} קבצים לא נמצאו`} במחשב. לוחצים על הסימון האדום כדי לבחור אותם מחדש`, 7000); } }
  $('#pname').onchange = e => { S.p.name = e.target.value; saveP({ name: e.target.value }); };
  $('#bartools').innerHTML = `<button class="btn sm ico ghost" id="bUndo" title="ביטול (Ctrl+Z)">${ICON.undo}</button><button class="btn sm ico ghost" id="bRedo" title="ביצוע מחדש (Ctrl+Y)">${ICON.redo}</button>
    <button class="btn sm" id="bSave" title="שמירה (Ctrl+S)">${ICON.save} שמירה</button>
    <button class="btn sm pri" id="autoBtn"></button>`;
  $('#bUndo').onclick = undo; $('#bRedo').onclick = redo; $('#bSave').onclick = saveNow;
  histButtons();
  $('#view').innerHTML = `<div class="ws"><div class="wsbody" id="tab"></div></div>`;
  autoButton();
  ({ media: mediaTab, edit: editTab, subs: subsTab, text: textTab, gfx: gfxTab, shorts: shortsTab, export: exportTab })[tab]?.();
  pollJobs();
  if ((S.p.timeline?.tracks || []).some(t => fxSig(t.fx))) fxEnsure();
  if (!FXV.open) api('/api/vst/editor').then(st => { if (st.open && st.pid === pid) { FXV.open = st; fxPoll(); } }).catch(() => { });
}

/* the main button of the top bar: the automatic edit, or in a sound-only project the sound improvement */
function autoButton() {
  const b = $('#autoBtn'); if (!b) return; const a = isAudio(S.p);
  b.innerHTML = `${ICON.wand} ${a ? 'שיפור השמע' : 'עריכה אוטומטית'}`;
  b.title = a ? 'ניקוי רעשים ושיפור האיכות של ההקלטה' : 'סנכרון, זיהוי דוברים, מולטיקאם וכתוביות';
  b.onclick = () => a ? enhDlg() : autoEdit();
}
async function autoEdit() { return runSteps(AUTO_STEPS(S.p)); }
async function runSteps(steps) {
  let p = S.p;
  if (isAudio(p) && !p.audio.length) {  // the recording becomes the main sound, so it can be transcribed
    const first = tlV1(p).map(c => libItem(p, c.src)).find(it => it?.kind === 'audio') || (p.library || []).find(x => x.kind === 'audio' && !x.missing);
    if (!first) return toast('קודם מייבאים הקלטה');
    const cut = tlOf(p).clips.filter(c => c.src === first.id);
    if (!await ask('תמלול ההקלטה', `"${first.name}" תתומלל, ואז אפשר לערוך אותה גם לפי הטקסט.${cut.length > 1 || cut.some(c => c.in > 0.05 || c.out < first.duration - 0.05) ? ' שימו לב: החיתוכים שנעשו בה יוחלפו בהקלטה המלאה, לכן כדאי לתמלל לפני שחותכים.' : ''}`)) return;
    try { S.p = p = await api(`/api/projects/${p.id}/promote`, 'POST', { lid: first.id }); } catch (e) { return toast(e.message); }
    S.undo = []; S.redo = [];
  } else if (isGeneral(p) && !isAudio(p) && !p.cameras.length) {  // the video was imported for free editing: make it the main video
    const vids = (p.library || []).filter(x => x.kind === 'video' && !x.missing);
    if (!vids.length) return toast('קודם מייבאים סרטון (בלשונית מדיה, או ל"מדיה לעריכה")');
    const first = tlV1(p).map(c => libItem(p, c.src)).find(it => it?.kind === 'video') || vids[0];
    if (!await ask('עריכה אוטומטית', `הסרטון "${first.name}" יהיה הסרטון הראשי: הוא יסונכרן לסאונד (אם יש קובץ סאונד), יתומלל ויקבל כתוביות, וייכנס לתחילת ציר הזמן.`)) return;
    try { S.p = p = await api(`/api/projects/${p.id}/promote`, 'POST', { lid: first.id }); } catch (e) { return toast(e.message); }
    S.undo = []; S.redo = [];
  }
  if (!p.cameras.length && !p.audio.length) return toast('קודם מייבאים קבצים');
  if (steps.includes('edit') && p.segments.length && !isGeneral(p) && !await ask('עריכה אוטומטית', 'העריכה האוטומטית תחליף את החיתוכים הקיימים בציר הזמן.')) return;
  try { await api(`/api/projects/${p.id}/run`, 'POST', { steps }); pollJobs(); } catch (e) { toast(e.message); }
}

/* ---------------- status bar / jobs ---------------- */
let pollT = null;
function renderStatus(jobs) {
  const run = jobs.filter(j => j.status === 'running' || j.status === 'queued');
  const err = jobs.find(j => j.status === 'error' && !S.jobsSeen[j.id + 'x']);
  run.sort((a, b) => (a.status === 'running' ? 0 : 1) - (b.status === 'running' ? 0 : 1) || a.created - b.created);  // the one working now first; the rest wait in line
  const cur = run[0];
  const dur = S.p?.sync?.duration;
  $('#status').innerHTML = `
    ${cur ? `<div class="job" id="jobBtn"><span class="spin"></span><b style="color:var(--text)">${esc(cur.title)}</b><span>${esc(cur.step || '')}</span><div class="pbar"><i style="width:${Math.round(cur.progress * 100)}%"></i></div><span class="mono">${Math.round(cur.progress * 100)}%</span>${run.length > 1 ? `<span class="dim">+${run.length - 1} ${run.some(j => j.status === 'queued') ? 'ממתינים בתור' : ''}</span>` : ''}</div>`
      : err ? `<div class="job err" id="jobBtn">${ICON.alert} ${esc(err.title)} נכשל – לחץ לפרטים</div>`
        : `<div class="job" id="jobBtn"><span class="dotok"></span>מוכן</div>`}
    <span class="spacer"></span>
    ${S.p ? `<span>${isAudio(S.p) ? `${S.p.audio.length + (S.p.library || []).length} הקלטות` : `${S.p.cameras.length} מצלמות · ${S.p.audio.length} אודיו`}</span>${dur ? `<span class="mono">${tc(dur, false)}</span>` : ''}${isAudio(S.p) ? '' : `<span>${S.p.settings.format}</span>`}` : ''}
    <span class="dim">PodStudio ${esc(S.version || '')}</span>`;
  $('#jobBtn').onclick = () => $('#pop').classList.toggle('on');
  $('#pop').innerHTML = jobs.length ? jobs.slice(0, 8).map(j => `<div class="it ${j.status}"><div class="h">${j.status === 'running' || j.status === 'queued' ? '<span class="spin"></span>' : j.status === 'done' ? ICON.check : ICON.alert}${esc(j.title)}<span class="spacer"></span>
      ${j.status === 'queued' ? '<span class="dim" style="font-size:calc(11px*var(--fk))">ממתין בתור</span>' : ''}${j.status === 'running' || j.status === 'queued' ? `<button class="btn sm" data-cancel="${j.id}">ביטול</button>` : ''}</div>
      <div class="pbar"><i style="width:${Math.round((j.status === 'done' ? 1 : j.progress) * 100)}%"></i></div>
      ${j.kind === 'youtube' && j.status === 'done' && j.result?.url ? `<div class="row" style="gap:6px;margin-top:4px"><a class="btn sm" href="${esc(j.result.url)}" target="_blank">${ICON.play} צפייה ביוטיוב</a><a class="btn sm ghost" href="${esc(j.result.studio)}" target="_blank">עריכה ב-YouTube Studio</a></div>` : ''}
      <div class="lg">${esc([j.error, ...j.log.slice(-6)].filter(Boolean).join('\n'))}</div></div>`).join('') : '<div class="it dim">אין משימות</div>';
  $$('[data-cancel]').forEach(b => b.onclick = () => api(`/api/jobs/${b.dataset.cancel}/cancel`, 'POST'));
  if (err) S.jobsSeen[err.id + 'x'] = 0;
}
document.addEventListener('mousedown', e => { if (!e.target.closest('#pop,#jobBtn')) $('#pop').classList.remove('on'); });

async function pollJobs() {
  clearTimeout(pollT);
  if (!S.p) return;
  const pid = S.p.id;
  let jobs = [];
  try { jobs = await api('/api/jobs?project=' + pid); } catch (e) { }
  if (!S.p || S.p.id !== pid) return;
  renderStatus(jobs);
  let refresh = false, libRefresh = false;
  const curTab = (location.hash.split('/')[3]) || 'media';
  for (const j of jobs) {
    const prev = S.jobsSeen[j.id];
    if (prev && prev !== 'done' && j.status === 'done' && j.kind === 'proxy' && curTab === 'edit') libRefresh = true;
    if (prev && prev !== 'done' && j.status === 'done') {
      if (j.kind === 'pipeline' || curTab === 'media' || (j.kind === 'export' && curTab === 'export')) refresh = true;
      if (j.kind === 'export') toast('הייצוא הסתיים');
      if (j.kind === 'fx') fxRefresh();
      if (j.kind === 'enhance') { if (j.result?.mix && curTab === 'edit') { S.seekTo = S.player?.t ?? null; refresh = true; } else if (curTab !== 'media') await enhDone(j.result?.mids || []); toast(j.result?.net === false ? 'השמע שופר בניקוי הבסיסי, כי הרכיב החכם עוד לא ירד. כשיש אינטרנט אפשר להחיל שוב לתוצאה טובה יותר' : 'השמע מוכן', 5000); }
      if (j.kind === 'youtube') { toast('הסרטון עלה ליוטיוב. הקישור בשורת הסטטוס למטה', 5000); $('#pop').classList.add('on'); }
    }
    if (prev && prev !== 'error' && j.status === 'error') toast('המשימה נכשלה – פרטים בשורת הסטטוס', 4000);
    S.jobsSeen[j.id] = j.status;
  }
  if (refresh) { if (S.player) { S.player.destroy(); S.player = null; } await projectPage(pid, curTab); return; }
  if (libRefresh) {
    try {
      const q = await api('/api/projects/' + pid);
      for (const it of q.library || []) { const o = libItem(S.p, it.id); if (o) Object.assign(o, it); }
      if (S.tl) S.tl.imgs = {}; renderLib(); S.tl?.draw();
    } catch (e) { }
  }
  const active = jobs.some(j => j.status === 'running' || j.status === 'queued');
  pollT = setTimeout(pollJobs, active ? 700 : 4000);
}

/* ---------------- media tab ---------------- */
function spkName(id) { if (id === 'wide') return 'שוט רחב'; return S.p.speakers.find(s => s.id === id)?.name || '—'; }
function syncTag(id) {
  const r = S.p.sync?.sources?.[id];
  if (!r) return '<span class="tag">לא מסונכרן</span>';
  if (r.reference) return '<span class="tag acc">ציר ראשי</span>';
  const off = `<span class="mono">${r.start >= 0 ? '+' : ''}${r.start.toFixed(3)}s</span>`;
  if (r.manual) return `<span class="tag warn">ידני ${off}</span>`;
  return `<span class="tag ${r.ok ? 'ok' : 'bad'}" title="ביטחון ${r.confidence}${r.drift ? ' · סטייה ' + (r.drift * 3600).toFixed(2) + ' שנ׳/שעה' : ''}">${r.ok ? ICON.check.replace('class="icon"', 'class="icon" style="width:11px;height:11px"') : '!'} ${off}</span>`;
}
const missBtn = it => `<div class="missrow">${it.missing ? `<span class="tag bad">הקובץ לא נמצא</span>` : ''}<button class="btn sm ${it.missing ? 'pri' : 'ghost'}" data-relink="${it.id}" title="${esc(it.file)}">${ICON.link} ${it.missing ? 'בחירת הקובץ מהמחשב' : 'החלפת קובץ'}</button></div>`;
const convTag = it => !it.conv ? '' : `<span class="tag" dir="ltr" title="${it.conv === 'wait' ? 'ההמרה ל-MP4 רצה ברקע' : 'הקובץ זוהה כפורמט פחות נפוץ והומר אוטומטית. המקור לא השתנה'}">${it.conv === 'wait' ? '→ MP4…' : esc(it.conv)}</span>`;
/* the editor's files (p.library) in the media tab, so both screens list the same files */
function libRows(p, kinds) {
  const L = (p.library || []).filter(it => kinds.includes(it.kind)); if (!L.length) return '';
  const uses = id => tlOf(p).clips.filter(c => c.src === id).length;
  return `<div class="libsec"><div class="lsh">${ICON.film} קבצים בעורך <span class="dim">${L.length}</span><span class="spacer"></span><button class="btn sm ghost" data-lgo>לעריכה</button></div>
    <table class="tbl"><tbody>${L.map(it => `<tr class="${it.missing ? 'miss' : ''}"><td style="width:60px"><div class="thumb" style="${it.thumb && !it.missing ? `background-image:url('/files/${p.id}/${encodeURI(it.thumb)}');` : ''}">${it.missing ? ICON.alert : it.kind === 'audio' ? ICON.wave : it.thumb ? '' : '<span class="spin"></span>'}</div></td>
      <td><b dir="auto">${esc(it.name)}</b> ${convTag(it)}${enhTag(it)}${it.missing ? missBtn(it) : ''}</td><td class="mono dim">${it.kind === 'image' ? 'תמונה' : tcs(it.duration)}</td>
      <td class="dim" style="font-size:calc(11.5px*var(--fk))">${uses(it.id) ? `בציר הזמן ×${uses(it.id)}` : 'לא בשימוש'}</td>
      <td style="width:1px;white-space:nowrap">${it.has_audio && !it.missing ? enhBtn(it) : ''}<button class="btn sm ico ghost danger" data-ldel="${it.id}" title="הסר">${ICON.trash}</button></td></tr>`).join('')}</tbody></table></div>`;
}
const enhTag = it => it.enh ? `<span class="tag ok" title="ניקוי רעשים ${Math.round(it.enh.nr * 100)}% · שיפור הקול ${Math.round(it.enh.q * 100)}%">שמע משופר</span>` : '';
const enhBtn = it => `<button class="btn sm ico ghost" data-enh="${it.id}" title="שיפור איכות השמע וניקוי רעשים">${ICON.wand}</button>`;
/* recordings imported in a sound-only project go straight to the timeline, one after the other */
function placeAudio(items) {
  const p = S.p, t = tlOf(p); let T = tlDur(p) + 1;
  for (const it of items) if (it.kind !== 'image' && it.duration) t.clips.push({ id: newId(), track: 'V1', src: it.id, start: T++, in: 0, out: r4(it.duration), vol: 1 });
  tlNorm(p); return api('/api/projects/' + p.id, 'PATCH', { timeline: p.timeline });
}
async function importAudio(files, done) {
  const before = new Set((S.p.library || []).map(x => x.id));
  const fin = async () => { const add = (S.p.library || []).filter(x => !before.has(x.id)); if (add.length) await placeAudio(add); done(add); };
  if (files) { await uploadFiles(files, 'clip', () => { }); return fin(); }
  let fb = false;
  await nativeImport('clip', () => { }, () => { fb = true; const f = document.createElement('input'); f.type = 'file'; f.multiple = true; f.accept = `audio/*,.wav,.mp3,.m4a,video/*,${RARE_A},${RARE_V}`; f.onchange = () => importAudio([...f.files], done); f.click(); });
  if (!fb) return fin();
}
/* the media screen of a sound-only project: one list of recordings */
function mediaAudio(p) {
  return `<div class="panel dropzone" data-kind="clip"><div class="ph"><span class="t">הקלטות ומוזיקה</span><span class="dim">${p.audio.length + (p.library || []).length}</span><span class="spacer"></span><button class="btn sm" data-imp="clip">${ICON.imp} ייבוא</button></div>
    <div class="pb">${p.audio.length ? `<table class="tbl"><tbody>${p.audio.map(a => `<tr class="${a.missing ? 'miss' : ''}"><td style="width:40px">${a.missing ? ICON.alert : `<button class="btn sm ico" data-listen="${a.id}" title="השמעה">${ICON.play}</button>`}</td><td><b dir="auto">${esc(a.name)}</b> ${convTag(a)}${enhTag(a)}${missBtn(a)}</td><td class="mono dim">${tcs(a.duration)}</td>
        <td class="dim" style="font-size:calc(11.5px*var(--fk))">הקלטה ראשית</td><td style="width:1px;white-space:nowrap">${a.missing ? '' : enhBtn(a)}<button class="btn sm ico ghost danger" data-del="${a.id}" title="הסר">${ICON.trash}</button></td></tr>`).join('')}</tbody></table>` : ''}
      ${p.audio.length || (p.library || []).length ? '' : `<div class="emptyp"><div>${ICON.wave}גוררים לכאן הקלטות ומוזיקה<br><span style="font-size:calc(12px*var(--fk))">MP3 · WAV · M4A · הודעות קוליות · הקלטות מהטלפון · גם סרטון, ולוקחים ממנו רק את הסאונד</span></div></div>`}${libRows(p, ['audio', 'video', 'image'])}</div><div id="mini"></div></div>`;
}
function mediaTab() {
  const p = S.p;
  const spkOpts = (sel, wide) => `<option value="">—</option>` + p.speakers.map(s => `<option value="${s.id}" ${s.id === sel ? 'selected' : ''}>${esc(s.name)}</option>`).join('') + (wide ? `<option value="wide" ${sel === 'wide' ? 'selected' : ''}>שוט רחב</option>` : '');
  $('#tab').innerHTML = `<div style="flex:1;display:grid;grid-template-rows:auto var(--gap) 1fr var(--gap) auto;min-height:0">
    <div class="panel"><div class="ph"><span class="t">סוג הפרויקט</span><div class="segc" id="pmode" style="width:340px">${MODES.map(([k, t, d, ic]) => `<button data-pm="${k}" class="${(p.settings.mode || 'podcast') === k ? 'on' : ''}" title="${d}">${ICON[ic]} ${t}</button>`).join('')}</div><select id="ptgt" ${isAudio(p) ? 'hidden' : ''} title="לאן הסרטון הולך: קובע את הפורמט ואת הגדרות הייצוא" style="height:28px;margin-inline-start:10px"><option value="">יעד: חופשי</option>${TARGETS.map(([g, gn, ico, L]) => `<optgroup label="${gn}">${L.map(([id, n, f]) => `<option value="${id}" ${p.settings.target === id ? 'selected' : ''}>${gn} · ${n} (${f})</option>`).join('')}</optgroup>`).join('')}</select>
      ${isGeneral(p) ? `<span class="dim" style="font-weight:400;margin-inline-start:10px">${isAudio(p) ? 'מייבאים הקלטות, עורכים בציר הזמן ומייצאים ל-MP3 או WAV' : `מייבאים סרטון (ואם יש, קובץ סאונד חיצוני) ולוחצים "עריכה אוטומטית": סנכרון, תמלול וכתוביות`}</span></div>` : `<span class="t" style="margin-inline-start:14px">משתתפים</span><span class="dim" style="font-weight:400">הצבע הוא צבע הכתוביות של כל דובר</span></div>`}
      <div style="padding:8px 10px" ${isGeneral(p) ? 'hidden' : ''}><div class="chips" id="spks">${p.speakers.map((s, i) => `<div class="chip"><input type="color" value="${s.color}" data-i="${i}" data-k="color"><input type="text" value="${esc(s.name)}" data-i="${i}" data-k="name">${p.speakers.length > 1 ? `<button class="btn sm ico ghost" data-rm="${i}" title="הסר">${ICON.x}</button>` : ''}</div>`).join('')}
        <button class="btn sm ghost" id="addSpk">${ICON.plus} דובר</button></div></div></div>
    <div class="gutter"></div>
    ${isAudio(p) ? mediaAudio(p) : `<div style="display:grid;grid-template-columns:1fr var(--gap) 1fr;min-height:0">
      <div class="panel dropzone" data-kind="camera"><div class="ph"><span class="t">וידאו</span><span class="dim">${p.cameras.length + (p.library || []).filter(x => x.kind !== 'audio').length}</span><span class="spacer"></span><button class="btn sm" data-imp="camera">${ICON.imp} ייבוא</button></div>
        <div class="pb">${p.cameras.length ? `<table class="tbl"><thead><tr><th></th><th>שם</th><th>משך</th><th>פורמט</th><th>במצלמה</th><th>סנכרון</th><th></th></tr></thead><tbody>
          ${p.cameras.map((c, i) => `<tr class="${c.missing ? 'miss' : ''}"><td style="width:60px"><div class="thumb" style="${c.thumb && !c.missing ? `background-image:url('/files/${p.id}/${c.thumb}');` : ''}box-shadow:inset 0 -2px 0 ${PAL[i % PAL.length]}">${c.missing ? ICON.alert : c.thumb ? '' : '<span class="spin"></span>'}</div></td>
            <td><b>${esc(c.name)}</b> ${convTag(c)}${missBtn(c)}</td><td class="mono dim">${tcs(c.duration)}</td><td class="mono dim" style="font-size:calc(11.5px*var(--fk))">${c.width}×${c.height} · ${Math.round(c.fps)}p</td>
            <td><select data-cam="${c.id}">${spkOpts(c.speaker, true)}</select></td><td>${syncTag(c.id)}</td>
            <td style="width:34px"><button class="btn sm ico ghost danger" data-del="${c.id}" title="הסר">${ICON.trash}</button></td></tr>`).join('')}</tbody></table>`
      : `<div class="emptyp ${libRows(p, ['video', 'image']) ? 'mini' : ''}"><div>${ICON.cam}${isGeneral(p) ? 'גוררים לכאן את הסרטון' : 'גוררים לכאן את קבצי המצלמות'}<br><span style="font-size:calc(12px*var(--fk))">MP4 · MOV · MTS</span></div></div>`}${libRows(p, ['video', 'image'])}</div></div>
      <div class="gutter"></div>
      <div class="panel dropzone" data-kind="audio"><div class="ph"><span class="t">אודיו</span><span class="dim">${p.audio.length + (p.library || []).filter(x => x.kind === 'audio').length}</span><span class="spacer"></span><button class="btn sm" data-imp="audio">${ICON.imp} ייבוא</button></div>
        <div class="pb">${p.audio.length ? `<table class="tbl"><thead><tr><th></th><th>שם</th><th>משך</th><th>ערוצים ושיוך לדובר</th><th>סנכרון</th><th></th></tr></thead><tbody>
          ${p.audio.map(a => `<tr class="${a.missing ? 'miss' : ''}"><td style="width:40px">${a.missing ? ICON.alert : `<button class="btn sm ico" data-listen="${a.id}" title="השמעה">${ICON.play}</button>`}</td><td><b>${esc(a.name)}</b> ${convTag(a)}${enhTag(a)}${missBtn(a)}</td><td class="mono dim">${tcs(a.duration)}</td>
            <td><label class="mixt" title="הקלטה אחת שבה שומעים את כולם (רקורדר, זום, מיקרופון אחד על השולחן). הדוברים יזוהו לפי הקול"><input type="checkbox" data-mixed="${a.id}" ${a.mixed ? 'checked' : ''}> כל הדוברים בקובץ הזה</label>
              ${a.mixed ? `<div class="dim mixn">${ICON.wave} זיהוי לפי הקול · ${p.speakers.length} דוברים</div>` : `<div class="chmap">${a.channel_map.map((m, ch) => `<label><span class="mono">${ch + 1}</span><select data-aud="${a.id}" data-ch="${ch}">${spkOpts(m)}</select></label>`).join('')}</div>`}</td>
            <td>${syncTag(a.id)}</td><td style="width:1px;white-space:nowrap">${a.missing ? '' : enhBtn(a)}<button class="btn sm ico ghost danger" data-del="${a.id}">${ICON.trash}</button></td></tr>`).join('')}</tbody></table>`
      : `<div class="emptyp ${libRows(p, ['audio']) ? 'mini' : ''}"><div>${ICON.mic}${isGeneral(p) ? 'סאונד חיצוני (לא חובה)' : 'גוררים לכאן את קבצי המיקרופונים'}<br><span style="font-size:calc(12px*var(--fk))">${isGeneral(p) ? 'הקלטה ממיקרופון או רקורדר שתסונכרן לסרטון. בלי קובץ כזה משתמשים בסאונד של הסרטון' : 'WAV מכרטיס הקול או מהרקורדר. ערוץ נפרד לכל דובר, או קובץ אחד שבו כל הדוברים'}</span></div></div>`}${libRows(p, ['audio'])}</div><div id="mini"></div></div>
    </div>`}
    <div class="gutter"></div>
    <div class="panel"><div style="display:flex;align-items:center;gap:8px;padding:6px 10px">${ICON.link}<span class="muted" style="white-space:nowrap">הוספה לפי נתיב</span>
      <input type="text" id="lpath" placeholder="D:\\צילומים\\פרק 3\\cam1.mp4" style="flex:1;direction:ltr;text-align:left;height:26px">
      <select id="lkind" style="height:26px" ${isAudio(p) ? 'hidden' : ''}><option value="camera">וידאו</option><option value="audio">אודיו</option></select><button class="btn sm" id="lbtn">הוסף</button>
      <span class="dim" style="font-size:calc(11.5px*var(--fk));white-space:nowrap">בלי להעתיק את הקובץ · Shift+קליק ימני ← "העתק כנתיב"</span></div></div>
  </div><input type="file" id="fpick" multiple hidden>`;

  $$('[data-pm]').forEach(b => b.onclick = () => setMode(b.dataset.pm));
  $('#ptgt').onchange = e => setTarget(e.target.value);
  $$('#spks input').forEach(inp => inp.onchange = () => { p.speakers[+inp.dataset.i][inp.dataset.k] = inp.value; saveP({ speakers: p.speakers }); });
  $$('[data-rm]').forEach(b => b.onclick = () => { p.speakers.splice(+b.dataset.rm, 1); api('/api/projects/' + p.id, 'PATCH', { speakers: p.speakers }).then(mediaTab); });
  $('#addSpk').onclick = () => {
    const ids = p.speakers.map(s => s.id); let n = 1; while (ids.includes('s' + n)) n++;
    p.speakers.push({ id: 's' + n, name: 'דובר ' + n, color: SUBCOLORS[p.speakers.length % 5] });
    api('/api/projects/' + p.id, 'PATCH', { speakers: p.speakers }).then(mediaTab);
  };
  $$('[data-cam]').forEach(s => s.onchange = () => { const c = p.cameras.find(c => c.id === s.dataset.cam); c.speaker = s.value; saveP({ cameras: [{ id: c.id, speaker: s.value }] }); });
  $$('[data-aud]').forEach(s => s.onchange = () => { const a = p.audio.find(a => a.id === s.dataset.aud); a.channel_map[+s.dataset.ch] = s.value || null; api('/api/projects/' + p.id, 'PATCH', { audio: [{ id: a.id, channel_map: a.channel_map }] }); });
  $$('[data-mixed]').forEach(c => c.onchange = async () => {
    const a = p.audio.find(a => a.id === c.dataset.mixed), on = c.checked;
    a.mixed = on; if (on) a.channel_map = a.channel_map.map(() => null);
    await api('/api/projects/' + p.id, 'PATCH', { audio: [{ id: a.id, mixed: on }] }); mediaTab();
    if (p.sync && p.activity && p.speakers.length >= 2) runSteps(['speakers', 'edit']);  /* detect again (asks before replacing cuts) */
  });
  $$('[data-del]').forEach(b => b.onclick = async () => { if (!await ask('הסרת קובץ', 'להסיר את הקובץ מהפרויקט?', 'הסר', true)) return; S.p = await api(`/api/projects/${p.id}/media/${b.dataset.del}`, 'DELETE'); mediaTab(); renderStatus([]); });
  $('#lbtn').onclick = async () => { try { const it = await api(`/api/projects/${p.id}/link`, 'POST', { path: $('#lpath').value, kind: isAudio(p) ? 'clip' : $('#lkind').value }); await loadP(p.id); if (isAudio(p)) await placeAudio([it]); mediaTab(); pollJobs(); } catch (e) { toast(e.message); } };
  $$('[data-enh]').forEach(b => b.onclick = () => enhDlg({ mid: b.dataset.enh }));
  const pick = kind => isAudio(p) ? importAudio(null, () => mediaTab()) : nativeImport(kind, null, () => { const f = $('#fpick'); f.accept = kind === 'camera' ? `video/*,.mov,${RARE_V}` : `audio/*,.wav,.mp3,.m4a,video/*,${RARE_A},${RARE_V}`; f.onchange = () => uploadFiles([...f.files], kind); f.click(); });
  $$('[data-imp]').forEach(b => b.onclick = () => pick(b.dataset.imp));
  $$('[data-listen]').forEach(b => b.onclick = () => miniPlayer(p.audio.find(a => a.id === b.dataset.listen)));
  $$('[data-relink]').forEach(b => b.onclick = () => relinkMedia(b.dataset.relink));
  $$('[data-ldel]').forEach(b => b.onclick = async () => {
    const it = libItem(p, b.dataset.ldel), n = tlOf(p).clips.filter(c => c.src === it.id).length;
    if (!await ask('הסרת קובץ', n ? `"${it.name}" מופיע ${n} פעמים בציר הזמן, והוא יוסר גם משם.` : `להסיר את "${it.name}" מהפרויקט?`, 'הסרה', true)) return;
    S.p = await api(`/api/projects/${p.id}/media/${it.id}`, 'DELETE'); S.undo = []; S.redo = []; mediaTab();
  });
  $$('[data-lgo]').forEach(b => b.onclick = () => { location.hash = `#/p/${p.id}/edit`; });
  $$('.emptyp').forEach(e => e.onclick = () => pick(e.closest('[data-kind]').dataset.kind));
  bindDrop($$('.dropzone'), (files, kind) => isAudio(p) ? importAudio(files, () => mediaTab()) : uploadFiles(files, kind));
}
function bindDrop(els, fn) {
  els.forEach(d => {
    d.ondragover = e => { e.preventDefault(); d.classList.add('hover'); };
    d.ondragleave = e => { if (!d.contains(e.relatedTarget)) d.classList.remove('hover'); };
    d.ondrop = e => { e.preventDefault(); d.classList.remove('hover'); fn([...e.dataTransfer.files], d.dataset.kind); };
  });
}
/* less common formats for the browser's own file picker (the native dialog has its list in server/convert.py) */
const RARE_A = '.ogg,.oga,.opus,.spx,.wma,.amr,.awb,.ac3,.eac3,.dts,.ape,.wv,.tta,.caf,.au,.mka,.mp2,.aac,.aif,.aiff,.flac';
const RARE_V = '.mts,.m2ts,.ts,.mxf,.mkv,.avi,.webm,.wmv,.asf,.flv,.f4v,.ogv,.ogm,.mpg,.mpeg,.m2v,.vob,.3gp,.3g2,.divx,.rm,.rmvb,.dv';
const RARE_I = '.webp,.gif,.apng,.tif,.tiff,.heic,.heif,.avif,.jxl,.jp2,.jfif,.tga,.psd';
async function uploadFiles(files, kind, after) {
  for (const f of files) {
    const st = $('#status'); const prevHTML = st.innerHTML;
    await new Promise(res => {
      const x = new XMLHttpRequest();
      x.open('POST', `/api/projects/${S.p.id}/upload?kind=${kind}`);
      x.upload.onprogress = e => { st.innerHTML = `<div class="job"><span class="spin"></span><b style="color:var(--text)">מייבא</b><span>${esc(f.name)}</span><div class="pbar"><i style="width:${e.loaded / e.total * 100}%"></i></div><span class="mono">${Math.round(e.loaded / e.total * 100)}%</span></div>`; };
      x.onload = () => { if (x.status >= 300) { let m; try { m = JSON.parse(x.responseText).detail; } catch (e) { } toast(m || `הייבוא נכשל (${x.status}) ${(x.responseText || '').slice(0, 160)}`, 8000); } res(); };
      x.onerror = () => { toast('הייבוא נכשל: אין חיבור לתוכנה. בודקים שהחלון השחור של PodStudio פתוח', 8000); res(); };
      const fd = new FormData(); fd.append('file', f); x.send(fd);
    });
    st.innerHTML = prevHTML;
  }
  if (kind === 'clip') { const q = await api('/api/projects/' + S.p.id); S.p.library = q.library || []; }
  else if (kind === 'lut') { const q = await api('/api/projects/' + S.p.id); S.p.luts = q.luts || []; }
  else await loadP(S.p.id);
  (after || mediaTab)(); pollJobs();
}

/* ---------------- mini player (media tab) ---------------- */
async function miniPlayer(a, ch = 'all') {
  const p = S.p, box = $('#mini'); if (!box) return;
  if (S.mini) { S.mini.pause(); S.mini.src = ''; }
  const opts = `<option value="all">כל הערוצים</option>` + a.channel_map.map((sid, i) => `<option value="${i}" ${String(i) === String(ch) ? 'selected' : ''}>ערוץ ${i + 1}${sid ? ' · ' + esc(spkName(sid)) : ''}</option>`).join('');
  box.innerHTML = `<div class="mini"><span class="spin"></span><span class="nm">${esc(a.name)}</span><span class="dim">מכין להשמעה…</span></div>`;
  let r; try { r = await api(`/api/projects/${p.id}/preview_audio?mid=${a.id}&ch=${ch}&aligned=0`); } catch (e) { box.innerHTML = `<div class="mini">${ICON.alert} ${esc(e.message)}</div>`; return; }
  const au = new Audio(r.url); S.mini = au;
  box.innerHTML = `<div class="mini"><button class="btn sm ico pri" id="mPlay">${ICON.pause}</button><span class="nm">${esc(a.name)}</span>
    <select id="mCh" style="height:24px">${opts}</select><span class="mono dim" id="mT">00:00</span>
    <input type="range" id="mSeek" min="0" max="1000" value="0" dir="ltr"><span class="mono dim">${tcs(a.duration)}</span>
    <button class="btn sm ico ghost" id="mClose" title="סגירה">${ICON.x}</button></div>`;
  au.play();
  const upd = () => { if (!$('#mT')) return; $('#mT').textContent = tcs(au.currentTime); $('#mSeek').value = au.currentTime / (au.duration || a.duration) * 1000; $('#mPlay').innerHTML = au.paused ? ICON.play : ICON.pause; };
  au.ontimeupdate = upd; au.onpause = upd; au.onplay = upd;
  $('#mPlay').onclick = () => au.paused ? au.play() : au.pause();
  $('#mSeek').oninput = e => { au.currentTime = e.target.value / 1000 * (au.duration || a.duration); };
  $('#mCh').onchange = e => { const t = au.currentTime; miniPlayer(a, e.target.value).then(() => { if (S.mini) S.mini.currentTime = t; }); };
  $('#mClose').onclick = () => { au.pause(); box.innerHTML = ''; S.mini = null; };
}

/* ---------------- free timeline: model ----------------
   p.timeline = {tracks: [{id, kind: video|audio, muted, hidden}], clips: [{id, track, src, start, in, out, vol, fit}]}
   V1 is the main track: its clips play back to back (magnetic). Higher video tracks cover what is below them,
   audio tracks add sound. src 'pod' = a range of the synced podcast (cameras, subtitles, graphics, cleaned mix);
   otherwise the id of a file in p.library. No p.timeline yet = the whole podcast as one clip on V1. */
const IMG_LEN = 5;
const newId = () => 'k' + Math.random().toString(36).slice(2, 9);
const r4 = v => Math.round(v * 10000) / 10000;
/* speed (sp) plays a clip faster or slower; a freeze frame (frz) holds the frame at `in` for out - in seconds */
/* speed ramp: clip.ramp = {id, pts: [[u, v], ...]} (u = 0..1 along the clip's source, v = speed), played as RAMP_N
   pieces of constant speed, exactly like the export (server/timeline.py ramp_segs) */
const RAMP_N = 24;
const rampV = (pts, u) => { const P = pts.slice().sort((a, b) => a[0] - b[0]); if (u <= P[0][0]) return P[0][1]; for (let i = 1; i < P.length; i++) if (u <= P[i][0]) { const [a, va] = P[i - 1], [b, vb] = P[i]; return va + (vb - va) * (b > a ? (u - a) / (b - a) : 0); } return P[P.length - 1][1]; };
const _rsc = new WeakMap();
function rampSegs(c) {
  if (!c.ramp?.pts?.length || c.frz || c.src === 'pod' || c.src === 'text') return null;
  const key = JSON.stringify(c.ramp.pts) + c.in + '/' + c.out, hit = _rsc.get(c); if (hit && hit.k === key) return hit.s;
  const D = Math.max(0, c.out - c.in), w = D / RAMP_N, segs = [];
  for (let i = 0; i < RAMP_N; i++) segs.push([i * w, w, Math.max(0.1, Math.min(10, rampV(c.ramp.pts, (i + 0.5) / RAMP_N)))]);
  _rsc.set(c, { k: key, s: segs }); return segs;
}
const rampF = (sg, x) => sg.reduce((t, [a, w, v]) => t + Math.min(Math.max(x - a, 0), w) / v, 0);
function rampFinv(sg, t) { for (const [a, w, v] of sg) { if (t <= w / v) return a + t * v; t -= w / v; } return sg.length ? sg[sg.length - 1][0] + sg[sg.length - 1][1] : 0; }
const clipSp = c => { if (c.frz || c.src === 'text') return 1; const sg = rampSegs(c); if (sg) { const L = rampF(sg, c.out - c.in); return L > 0 ? (c.out - c.in) / L : 1; } return Math.max(0.1, Math.min(10, c.sp || 1)); };
const clipLen = c => { const sg = rampSegs(c); return sg ? rampF(sg, c.out - c.in) : Math.max(0, c.out - c.in) / clipSp(c); };
const srcAt = (c, T) => { if (c.frz) return c.in; const sg = rampSegs(c); return sg ? c.in + rampFinv(sg, T - c.start) : c.in + (T - c.start) * clipSp(c); };
/* speed of a ramp clip at timeline time T */
const rampRate = (c, T) => { const sg = rampSegs(c), x = srcAt(c, T) - c.in; const g = sg.find(([a, w]) => x < a + w) || sg[sg.length - 1]; return g[2]; };
/* part u0..u1 of a ramp, as its own curve (used when a clip is split) */
const rampSlice = (r, u0, u1) => r && { ...r, id: 'custom', pts: Array.from({ length: 9 }, (_, i) => [r4(i / 8), r4(rampV(r.pts, u0 + (u1 - u0) * i / 8))]) };
const podDur = p => p.sync?.duration || 0;
const libItem = (p, id) => (p.library || []).find(x => x.id === id);
function tlDefault(p) {
  const t = { tracks: [{ id: 'V1', kind: 'video' }], clips: [] };
  if (podDur(p) > 0) t.clips.push({ id: 'pod1', track: 'V1', src: 'pod', start: 0, in: 0, out: podDur(p), vol: 1 });
  return t;
}
function tlOf(p) { if (!p.timeline) p.timeline = tlDefault(p); return p.timeline; }
function tlV1(p) { return tlOf(p).clips.filter(c => c.track === 'V1').sort((a, b) => a.start - b.start); }
function tlDur(p) { return Math.max(0, ...tlOf(p).clips.map(c => c.start + clipLen(c))); }
function tlNorm(p) {
  const t = tlOf(p), ids = new Set(t.tracks.map(x => x.id)), pd = podDur(p);
  t.clips = t.clips.filter(c => ids.has(c.track) && (c.src === 'pod' ? pd > 0 : c.src === 'text' ? c.track !== 'V1' : libItem(p, c.src)));
  for (const c of t.clips) if (c.src === 'pod') { c.in = Math.max(0, Math.min(c.in, pd)); if (!c.frz) c.out = Math.max(c.in, Math.min(c.out, pd)); }
  t.clips = t.clips.filter(c => clipLen(c) >= 0.02);
  let T = 0; for (const c of tlV1(p)) { c.start = r4(T); T += clipLen(c); }
}
/* edited beyond "the whole podcast on V1" (same test as the server's timeline.is_trivial) */
function tlCustom(p) {
  const t = p.timeline; if (!t) return false;
  if (t.clips.length !== 1) return t.clips.length > 0 || podDur(p) <= 0;
  const c = t.clips[0]; return !(c.src === 'pod' && c.in <= 0.01 && Math.abs(c.out - podDur(p)) < 0.01 && !c.frz && clipSp(c) === 1);
}
/* timeline time -> podcast (master) time, the inverse of m2T */
function T2m(p, T) { for (const c of tlV1(p)) if (c.src === 'pod' && !c.frz && T >= c.start && T < c.start + clipLen(c)) return { t: c.in + (T - c.start) * clipSp(c), c }; return null; }
/* SRT / VTT text -> [{start, end, text}] */
function parseSrt(txt) {
  const ts = s => { const m = s.trim().match(/(?:(\d+):)?(\d+):(\d+)[,.](\d+)/); return m ? (+(m[1] || 0)) * 3600 + +m[2] * 60 + +m[3] + +('0.' + m[4]) : NaN; };
  const out = [];
  for (const blk of txt.replace(/^\uFEFF/, '').replace(/\r/g, '').split(/\n\s*\n/)) {
    const L = blk.split('\n').map(x => x.trim()).filter(Boolean);
    const i = L.findIndex(x => x.includes('-->')); if (i < 0) continue;
    const [a, b] = L[i].split('-->'); const s = ts(a), e = ts(b);
    const text = L.slice(i + 1).join(' ').replace(/<[^>]+>/g, '').replace(/\{[^}]*\}/g, '').replace(/\s+/g, ' ').trim();
    if (!isNaN(s) && !isNaN(e) && e > s && text) out.push({ start: s, end: e, text });
  }
  return out.sort((x, y) => x.start - y.start);
}
async function importSrt(file) {
  const p = S.p, buf = await file.arrayBuffer();
  let txt; try { txt = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch (e) { txt = new TextDecoder('windows-1255').decode(buf); }  // old Hebrew SRT files
  let L = parseSrt(txt);
  if (!L.length) return toast('לא מצאתי כתוביות בקובץ. צריך קובץ SRT תקין', 5000);
  let mode = 'master';
  if (tlCustom(p)) {  // the SRT may follow the edited video or the original recording
    const r = await modal({ title: 'לפי מה הזמנים בקובץ?', text: 'בפרויקט יש עריכה בציר הזמן. אם ה-SRT נוצר מהסרטון הערוך (למשל אחרי ייצוא), בוחרים "הסרטון הערוך". אם הוא נוצר מההקלטה המלאה, בוחרים "ההקלטה המקורית".', ok: 'הסרטון הערוך', alt: 'ההקלטה המקורית', cancel: 'ביטול' });
    if (r !== true && r !== false) return;
    mode = r ? 'edit' : 'master';
  }
  if (mode === 'edit') {
    const M = [];
    for (const s of L) {
      const a = T2m(p, s.start); if (!a) continue;
      const b = T2m(p, Math.max(s.start, s.end - 0.001));
      const end = b && b.c === a.c ? b.t : a.c.out;
      if (end > a.t) M.push({ start: a.t, end, text: s.text });
    }
    if (!M.length) return toast('אף כתובית מהקובץ לא נופלת על קטע מההקלטה בציר הזמן', 5000);
    L = M;
  }
  const old = p.subtitles || [];
  if (old.length && !await ask('החלפת הכתוביות', `הקובץ מכיל ${L.length} כתוביות, והן יחליפו את ${old.length} הכתוביות שבפרויקט. אפשר לבטל עם Ctrl+Z.`, 'החלפה')) return;
  // keep each line's speaker (colour) and animation from the old subtitle it overlaps most
  const near = s => { let best = null, bo = 0; for (const o of old) { const ov = Math.min(o.end, s.end) - Math.max(o.start, s.start); if (ov > bo) { bo = ov; best = o; } } return best; };
  const def = p.speakers[0]?.id || 's1';
  pushUndo();
  p.subtitles = L.map(s => { const o = near(s), x = { start: +s.start.toFixed(2), end: +s.end.toFixed(2), text: s.text, speaker: o?.speaker || def }; if (o?.anim) x.anim = o.anim; return x; });
  await api('/api/projects/' + p.id, 'PATCH', { subtitles: p.subtitles });
  // the transcript (text tab, filler-word removal) follows the loaded subtitles
  const words = p.subtitles.flatMap(x => wordTimes(x).map(([text, a, b]) => ({ start: a, end: b, text })));
  try { await api(`/api/projects/${p.id}/words`, 'PUT', words); S.words = { pid: p.id, list: words }; } catch (e) { }
  toast(`נטענו ${p.subtitles.length} כתוביות מ-${file.name}, והתמלול עודכן לפיהן`, 4500);
  subsTab();
}
function m2T(p, t) { for (const c of tlV1(p)) if (c.src === 'pod' && !c.frz && t >= c.in && t < c.out) return c.start + (t - c.in) / clipSp(c); return null; }
/* colour of a clip: c.col = {br, ct, sat, tmp, tint, lut, li} (same maths as server/color.py). The preview uses
   an SVG colour matrix; an imported LUT is shown by its affine fit (lut.m) */
const COLK = ['br', 'ct', 'sat', 'tmp', 'tint'];
const colOn = c => !!c && (COLK.some(k => Math.abs(c[k] || 0) > 1e-4) || (!!c.lut && (c.li ?? 1) > 0));
function colMatrix(p, col) {
  const br = col.br || 0, ct = col.ct || 0, sat = col.sat || 0, tmp = col.tmp || 0, tint = col.tint || 0;
  const mul = (A, B) => A.map((r, i) => B[0].map((_, j) => r.reduce((s, v, k) => s + v * B[k][j], 0)));
  let A = [[1 + 0.12 * tmp, 0, 0], [0, 1 - 0.1 * tint, 0], [0, 0, 1 - 0.12 * tmp]], o = [0, 0, 0];
  const s = 1 + sat, Y = [0.2126, 0.7152, 0.0722], S2 = [0, 1, 2].map(i => [0, 1, 2].map(j => Y[j] * (1 - s) + (i === j ? s : 0)));
  A = mul(S2, A);
  const k = 1 + 0.7 * ct; A = A.map(r => r.map(v => v * k)); o = o.map(v => v * k + 0.5 * (1 - k) + 0.3 * br);
  const lut = col.lut && (p.luts || []).find(x => x.id === col.lut);
  if (lut) {
    const li = Math.max(0, Math.min(1, col.li ?? 1));
    const L = lut.m.map((r, i) => r.slice(0, 3).map((v, j) => v * li + (i === j ? 1 - li : 0))), lo = lut.m.map(r => r[3] * li);
    o = A.map((r, i) => r.reduce((s, v, j) => s + v * lo[j], 0) + o[i]); A = mul(A, L);
  }
  return A.map((r, i) => [...r, 0, o[i]].map(v => +v.toFixed(5)).join(' ')).join(' ') + ' 0 0 0 1 0';
}
const LOOKS = [['', 'ללא', {}], ['warm', 'חם', { tmp: 0.5, sat: 0.1 }], ['cool', 'קר', { tmp: -0.5 }], ['vivid', 'חי', { sat: 0.35, ct: 0.15 }],
  ['matte', 'דהוי', { ct: -0.25, br: 0.05, sat: -0.2 }], ['drama', 'דרמטי', { ct: 0.35, sat: -0.15, br: -0.03 }], ['vintage', 'וינטג׳', { tmp: 0.35, sat: -0.3, ct: -0.1, tint: -0.15 }], ['bw', 'שחור־לבן', { sat: -1, ct: 0.15 }]];
/* smart background removal (c.bgr = {on, soft}): MediaPipe's selfie segmenter in this window (WebAssembly).
   Live for the preview; once over the whole file for the export (server/matte.py keeps the mask video). */
const SEG = {};
let segTs = 0;
async function getSeg(kind = 'live') {
  if (SEG[kind]) return SEG[kind];
  SEG[kind + 'P'] ||= (async () => {
    const st = await api('/api/ai/bg');
    if (!st.ready) { toast('מוריד את רכיב הסרת הרקע (פעם אחת, כ-15MB)…', 9000); await api('/api/ai/bg/setup', 'POST'); }
    const mp = await import('/vendor/mp/vision_bundle.mjs');
    const fs = await mp.FilesetResolver.forVisionTasks('/vendor/mp');
    const opt = d => ({ baseOptions: { modelAssetPath: '/vendor/mp/selfie.tflite', delegate: d }, runningMode: 'VIDEO', outputConfidenceMasks: true, outputCategoryMask: false });
    let seg; try { seg = await mp.ImageSegmenter.createFromOptions(fs, opt('GPU')); } catch (e) { seg = await mp.ImageSegmenter.createFromOptions(fs, opt('CPU')); }
    return (SEG[kind] = seg);
  })().catch(e => { SEG[kind + 'P'] = null; toast('הסרת הרקע לא זמינה: ' + e.message, 8000); throw e; });
  return SEG[kind + 'P'];
}
/* person mask of a picture or video frame -> Uint8Array w*h (0 = background) */
function segFrame(seg, src, w, h) {
  let out = null;
  segTs = Math.max(segTs + 1, Math.round(performance.now()));
  seg.segmentForVideo(src, segTs, r => {
    const m = r.confidenceMasks?.[0]; if (!m) return;
    const f = m.getAsFloat32Array(), mw = m.width, mh = m.height; out = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) { const row = Math.min(mh - 1, Math.floor((y + 0.5) * mh / h)) * mw; for (let x = 0; x < w; x++) out[y * w + x] = Math.round(f[row + Math.min(mw - 1, Math.floor((x + 0.5) * mw / w))] * 255); }
  });
  return out;
}
/* auto reframe: MediaPipe face detector (same download as the background removal) */
async function getFace() {
  if (SEG.face) return SEG.face;
  SEG.faceP ||= (async () => {
    const st = await api('/api/ai/bg');
    if (!st.ready) { toast('מוריד את רכיב זיהוי הפנים (פעם אחת)…', 9000); await api('/api/ai/bg/setup', 'POST'); }
    const mp = await import('/vendor/mp/vision_bundle.mjs');
    const fs = await mp.FilesetResolver.forVisionTasks('/vendor/mp');
    const opt = d => ({ baseOptions: { modelAssetPath: '/vendor/mp/face.tflite', delegate: d }, runningMode: 'IMAGE', minDetectionConfidence: 0.45 });
    let f; try { f = await mp.FaceDetector.createFromOptions(fs, opt('GPU')); } catch (e) { f = await mp.FaceDetector.createFromOptions(fs, opt('CPU')); }
    return (SEG.face = f);
  })().catch(e => { SEG.faceP = null; toast('זיהוי הפנים לא זמין: ' + e.message, 8000); throw e; });
  return SEG.faceP;
}
/* the biggest face at each time: [[t, u, v] | null] with u, v = its centre as 0..1 of the picture.
   times(duration) gives the source times to look at. */
async function scanFaces(url, times, img = false, onProg = () => { }) {
  const fd = await getFace();
  const el = document.createElement(img ? 'img' : 'video');
  Object.assign(el.style, { position: 'fixed', left: '-10px', top: '-10px', width: '4px', height: '4px', opacity: '0', pointerEvents: 'none' });
  el.src = url; document.body.appendChild(el);
  try {
    if (img) await el.decode();
    else { el.muted = true; el.preload = 'auto'; await new Promise((res, rej) => { el.onloadeddata = res; el.onerror = () => rej(new Error('לא הצלחתי לפתוח את הקובץ')); }); }
    const vw = el.videoWidth || el.naturalWidth, vh = el.videoHeight || el.naturalHeight, T = img ? [0] : times(el.duration || 0), out = [];
    for (let i = 0; i < T.length; i++) {
      if (!img) await new Promise(res => { const to = setTimeout(res, 4000); el.onseeked = () => { clearTimeout(to); res(); }; el.currentTime = Math.min(T[i], Math.max(0, el.duration - 0.05)); });
      const r = fd.detect(el), d = (r.detections || []).map(x => x.boundingBox).sort((a, b) => b.width * b.height - a.width * a.height)[0];
      let hit = d ? [T[i], (d.originX + d.width / 2) / vw, (d.originY + d.height / 2) / vh] : null;
      if (!hit) {  // no face (too small, turned away): fall back to the person's head from the body outline
        const seg = await getSeg('build'), w = 96, h = Math.max(2, Math.round(96 * vh / vw)), m = segFrame(seg, el, w, h);
        if (m) {
          let n = 0, sx = 0, top = -1, bot = -1;
          for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (m[y * w + x] > 128) { n++; sx += x; if (top < 0) top = y; bot = y; }
          if (n > w * h * 0.01) {
            let hx = 0, hn = 0; const band = top + Math.max(1, Math.round((bot - top) * 0.12));
            for (let y = top; y <= band; y++) for (let x = 0; x < w; x++) if (m[y * w + x] > 128) { hx += x; hn++; }
            hit = [T[i], ((hn ? hx / hn : sx / n) + 0.5) / w, (top + (bot - top) * 0.08 + 0.5) / h];
          }
        }
      }
      out.push(hit);
      onProg((i + 1) / T.length);
    }
    return out;
  } finally { el.remove(); }
}
/* samples -> a calm path: gaps filled, jitter removed (median), then only the points that matter */
function facePath(sm) {
  const ok = sm.filter(Boolean); if (!ok.length) return null;
  const S0 = sm.map((x, i) => x || sm.slice(i).find(Boolean) || ok[ok.length - 1]).map((x, i) => [sm[i]?.[0] ?? x[0], x[1], x[2]]);
  const med = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1];
  const P = S0.map((x, i) => { const w = S0.slice(Math.max(0, i - 2), i + 3); return [x[0], med(w.map(y => y[1])), med(w.map(y => y[2]))]; });
  const mu = med(P.map(x => x[1])), mv = med(P.map(x => x[2]));
  if (P.every(x => Math.abs(x[1] - mu) < 0.03 && Math.abs(x[2] - mv) < 0.03)) return [[r4(P[0][0]), r4(mu), r4(mv)]];
  const keep = new Set([0, P.length - 1]);
  const rdp = (a, b) => {
    let m = 0, k = -1;
    for (let i = a + 1; i < b; i++) {
      const f = (P[i][0] - P[a][0]) / ((P[b][0] - P[a][0]) || 1);
      const e = Math.max(Math.abs(P[i][1] - (P[a][1] + (P[b][1] - P[a][1]) * f)), Math.abs(P[i][2] - (P[a][2] + (P[b][2] - P[a][2]) * f)));
      if (e > m) { m = e; k = i; }
    }
    if (m > 0.02) { keep.add(k); rdp(a, k); rdp(k, b); }
  };
  rdp(0, P.length - 1);
  return [...keep].sort((a, b) => a - b).map(i => [r4(P[i][0]), r4(P[i][1]), r4(P[i][2])]);
}
function faceAt(path, t) {
  if (!path?.length) return null;
  if (t <= path[0][0]) return [path[0][1], path[0][2]];
  for (let i = 1; i < path.length; i++) if (t < path[i][0]) { const a = path[i - 1], b = path[i], f = (t - a[0]) / ((b[0] - a[0]) || 1); return [a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]; }
  const z = path[path.length - 1]; return [z[1], z[2]];
}
/* object-position (px) that covers a W x H box with the picture and puts the face in the middle across and
   40% down, as far as the picture allows (server/render.py _fill) */
function faceCover(W, H, vw, vh, f) {
  const k = Math.max(W / vw, H / vh), sw = vw * k, sh = vh * k;
  const ox = Math.min(0, Math.max(W - sw, W / 2 - f[0] * sw)), oy = Math.min(0, Math.max(H - sh, H * 0.4 - f[1] * sh));
  return { pos: `${ox}px ${oy}px`, origin: `${ox + f[0] * sw}px ${oy + f[1] * sh}px` };
}
/* the mask of a whole library file, for the export */
async function buildMask(it, onProg = () => { }) {
  const p = S.p; if (S.maskJobs?.[it.id]) return S.maskJobs[it.id];
  S.maskJobs ||= {};
  return (S.maskJobs[it.id] = (async () => {
    const seg = await getSeg('build'), img = it.kind === 'image';
    const el = document.createElement(img ? 'img' : 'video');
    Object.assign(el.style, { position: 'fixed', left: '-10px', top: '-10px', width: '4px', height: '4px', opacity: '0', pointerEvents: 'none' });
    el.src = img ? `/files/${p.id}/media:${it.id}` : `/files/${p.id}/${it.proxy || 'media:' + it.id}`;
    document.body.appendChild(el);
    try {
      if (img) await el.decode(); else { el.muted = true; el.playsInline = true; el.preload = 'auto'; await new Promise((res, rej) => { el.oncanplay = res; el.onerror = () => rej(new Error('לא הצלחתי לפתוח את הקובץ')); }); }
      const vw = el.videoWidth || el.naturalWidth, vh = el.videoHeight || el.naturalHeight;
      const w = 256, h = Math.max(2, Math.round(256 * vh / vw / 2) * 2), frames = [], times = [];
      if (img) { frames.push(segFrame(seg, el, w, h)); times.push(0); }
      else await new Promise((res, rej) => {
        const step = (now, md) => {
          const m = segFrame(seg, el, w, h); if (m) { frames.push(m); times.push(md.mediaTime); }
          onProg(Math.min(0.99, md.mediaTime / (el.duration || 1)));
          if (!el.ended) el.requestVideoFrameCallback(step);
        };
        el.requestVideoFrameCallback(step);
        el.onended = () => setTimeout(res, 100); el.onerror = () => rej(new Error('הניגון נעצר'));
        el.playbackRate = 2; el.play().catch(rej);
      });
      if (!frames.length) throw new Error('לא התקבלה מסכה');
      const all = new Uint8Array(frames.length * w * h); frames.forEach((f, i) => all.set(f, i * w * h));
      const gz = await new Response(new Blob([all]).stream().pipeThrough(new CompressionStream('gzip'))).blob();
      const fd = new FormData(); fd.append('meta', JSON.stringify({ w, h, times })); fd.append('data', gz, 'mask.gz');
      const r = await fetch(`/api/projects/${p.id}/mask/${it.id}`, { method: 'POST', body: fd });
      if (!r.ok) { let d = r.statusText; try { d = (await r.json()).detail || d; } catch (e) { } throw new Error(d); }
      const q = await r.json(); p.library = q.library; onProg(1);
      return true;
    } finally { el.remove(); delete S.maskJobs[it.id]; }
  })());
}
/* before an export: masks for every clip that removes its background */
async function ensureMasks() {
  const p = S.p, need = [...new Set(tlOf(p).clips.filter(c => c.bgr?.on && !libItem(p, c.src)?.mask).map(c => c.src))];
  for (const id of need) { const it = libItem(p, id); toast(`מכין הסרת רקע: ${it.name}…`, 4000); await buildMask(it); }
}
/* keyframes: c.kf = [{t, x, y, s, op}], t = seconds from the clip's start; linear in between (as on the server).
   For a podcast clip, s >= 1 zooms the picture in around the point x, y. */
const KFK = ['x', 'y', 's', 'op'], KFD = { x: 0.5, y: 0.5, s: 1, op: 1 };
function kfAt(c, T) {
  const L = (c.kf || []).slice().sort((a, b) => a.t - b.t); if (!L.length) return null;
  const u = T - c.start, out = {};
  for (const k of KFK) {
    const base = c[k] ?? KFD[k], v = L.map(f => [f.t, f[k] ?? base]);
    if (u <= v[0][0]) out[k] = v[0][1];
    else if (u >= v[v.length - 1][0]) out[k] = v[v.length - 1][1];
    else for (let i = 0; i < v.length - 1; i++) if (u >= v[i][0] && u <= v[i + 1][0]) { out[k] = v[i][1] + (v[i + 1][1] - v[i][1]) * (u - v[i][0]) / Math.max(1e-6, v[i + 1][0] - v[i][0]); break; }
  }
  return out;
}
const effC = (c, T) => c?.kf?.length ? { ...c, ...kfAt(c, T) } : c;
/* a property change: with keyframes it goes into the keyframe at the playhead (made if needed) */
function setProp(c, k, v) {
  if (!c.kf?.length) { c[k] = v; return; }
  const T = S.player.T, u = r4(Math.max(0, Math.min(clipLen(c), T - c.start)));
  let f = c.kf.find(x => Math.abs(x.t - u) < 0.04);
  if (!f) { f = { t: u, ...kfAt(c, T) }; for (const kk of KFK) f[kk] = r4(f[kk]); c.kf.push(f); c.kf.sort((a, b) => a.t - b.t); }
  f[k] = v;
}
/* transitions between V1 clips: clip.tr = {t, d} on the incoming clip. The transition takes d/2 from each side
   of the cut, so nothing moves (same as timeline.transitions on the server) */
const TRANS = [['fade', 'עמעום'], ['black', 'דרך שחור'], ['white', 'דרך לבן'], ['slide', 'החלקה'], ['wipe', 'ניגוב'], ['zoom', 'זום'], ['circle', 'עיגול'], ['blur', 'טשטוש']];
function tlTrans(p) {
  const v = tlV1(p), out = []; let prevHead = 0;
  for (let k = 0; k < v.length; k++) {
    const c = v[k], pc = v[k - 1], t = c.tr?.t;
    let d = 0;
    if (pc && TRANS.some(x => x[0] === t)) d = Math.min(c.tr.d || 0.5, clipLen(pc) - prevHead, clipLen(c));
    if (d < 0.1) d = 0;
    if (d) out.push({ c, pc, t, d, at: c.start });
    prevHead = d / 2;
  }
  return out;
}
/* how a podcast piece maps podcast time into timeline time (Timeline.tToX / xToT) */
const pmap = c => ({ s: c.start, i: c.in, k: clipSp(c) });
const spLabel = c => rampSegs(c) ? '⤳ ' + (RAMPS.find(r => r[0] === c.ramp.id)?.[1] || 'רמפה') : clipSp(c) === 1 ? '' : (+clipSp(c).toFixed(2)) + '×';
/* ready speed ramps: [id, name, points] */
const RAMPS = [
  ['hero', 'גיבור', [[0, 2.5], [0.38, 0.3], [0.62, 0.3], [1, 2.5]]],
  ['bullet', 'רגע מוקפא', [[0, 1], [0.4, 1], [0.5, 0.15], [0.6, 1], [1, 1]]],
  ['montage', 'מונטאז׳', [[0, 1.5], [0.3, 0.5], [0.5, 2.5], [0.7, 0.5], [1, 1.5]]],
  ['jump', 'קפיצה', [[0, 0.5], [0.5, 3], [1, 0.5]]],
  ['in', 'האטה', [[0, 3], [1, 0.5]]],
  ['out', 'האצה', [[0, 0.5], [1, 3]]],
];
function clipAt(p, track, T) { return tlOf(p).clips.find(c => c.track === track && T >= c.start && T < c.start + clipLen(c)); }
function trackOf(p, id) { return tlOf(p).tracks.find(t => t.id === id); }
/* what a clip is: pod | text | video | image | audio, its display name and library file */
function clipInfo(p, c) {
  if (c.src === 'pod') return { kind: 'pod', name: 'פודקאסט', it: null };
  if (c.src === 'text') return { kind: 'text', name: (c.text || '').split('\n')[0] || 'טקסט', it: null };
  const it = libItem(p, c.src); return { kind: it?.kind || 'video', name: it?.name || '?', it };
}
/* box of a picture layer in a W x H frame: [w, h, left, top] (same as timeline.box on the server) */
function clipBox(W, H, c, it) {
  const s = Math.max(0.02, c.s ?? 1), iw = it?.width || W, ih = it?.height || H;
  let bw, bh;
  if (c.fit === 'fill') { bw = W * s; bh = H * s; } else { const k = Math.min(W / iw, H / ih) * s; bw = iw * k; bh = ih * k; }
  return [bw, bh, (c.x ?? 0.5) * W - bw / 2, (c.y ?? 0.5) * H - bh / 2];
}
/* the file a library clip plays from: the stabilized copy when it asks for one and it is ready */
const stabK = v => Math.max(1, Math.min(10, Math.round((+v || 0) * 10)));
function stabReady(it, c) { return !!(c?.stab && it?.stab?.includes(stabK(c.stab))); }
/* the improved sound of a file (server/enhance.py): sound clips play it, a video plays it next to its own muted picture */
const enhURL = (p, it) => it?.enh?.ok ? `/files/${p.id}/${it.enh.file.replace(/\.\w+$/, '.m4a')}` : null;
const isSnd = (p, c, it) => it?.kind === 'audio' || trackOf(p, c.track)?.kind === 'audio';
const clipKey = (p, c, it) => clipURL(p, c, it) + '|' + (enhURL(p, it) || '');
function clipURL(p, c, it = libItem(p, c.src)) { return fxURL(p, c, it) || (isSnd(p, c, it) && enhURL(p, it)) || `/files/${p.id}/${stabReady(it, c) ? `cache/stab_${it.id}_${stabK(c.stab)}.mp4` : it.proxy || 'media:' + it.id}`; }
function clipById(p, id) { return id ? tlOf(p).clips.find(c => c.id === id) : null; }
const saveTL = debounce(() => api('/api/projects/' + S.p.id, 'PATCH', { timeline: S.p.timeline }).then(() => fxEnsure()).catch(e => toast('שמירה נכשלה: ' + e.message)), 300);

/* ---------------- player ---------------- */
function fitStage(fmt, maxW, maxH) {
  const ar = fmt === '16:9' ? 16 / 9 : fmt === '1:1' ? 1 : fmt === '4:5' ? 4 / 5 : 9 / 16;
  let w = maxW, h = w / ar; if (h > maxH) { h = maxH; w = h * ar; }
  return [Math.floor(w), Math.floor(h)];
}
/* Plays the podcast (master time t: cameras follow the cleaned mix). With seq=true (edit tab) it plays the
   free timeline instead (timeline time T): podcast pieces, clips, overlays and audio tracks, one after the other. */
class Player {
  constructor(el, p, seq = false) {
    this.p = p; this.el = el; this.cbs = []; this.raf = null; this.lastHeavy = 0; this.seq = seq;
    const host = el.parentElement;
    const [w, h] = fitStage(p.settings.format, host.clientWidth - 40, host.clientHeight - 30); this.w = w; this.h = h;
    el.style.width = w + 'px'; el.style.height = h + 'px'; el.innerHTML = '';
    this.slots = {};
    p.cameras.forEach((c, i) => {
      const slot = document.createElement('div'); slot.className = 'slot';
      const v = document.createElement('video'); v.muted = true; v.preload = 'auto'; v.playsInline = true;
      v.src = `/files/${p.id}/${c.proxy || 'media:' + c.id}`;
      v.addEventListener('loadedmetadata', () => { this.lastKey = ''; });
      slot.appendChild(v); el.appendChild(slot); this.slots[c.id] = { slot, v, c, i };
    });
    this.ext = {};  // free-timeline clips: clip id -> {c, it, box, media}
    this.gfx = document.createElement('div'); this.gfx.className = 'gfxl'; el.appendChild(this.gfx);
    this.sub = document.createElement('div'); this.sub.className = 'sub'; el.appendChild(this.sub);
    this.hasPod = !!p.sync;
    this.audio = new Audio(); this.audio.preload = 'auto';
    if (this.hasPod) {
      this.audio.src = `/files/${p.id}/cache/mix.m4a?v=${Date.now()}`;
      this.audio.onerror = () => el.insertAdjacentHTML('beforeend', '<div class="nosrc">אין עדיין מיקס אודיו. מריצים "עריכה אוטומטית".</div>');
    }
    this._T = 0; this._playing = false; this._lastM = 0;
    this.dur = seq ? Math.max(0.1, tlDur(p)) : (p.sync?.duration || 0);
    this.audioOnly = seq ? (!!S.audioMode && this.hasPod) : (!p.cameras.length || !!S.audioMode);
    const loop = () => { this.frame(); this.raf = requestAnimationFrame(loop); }; loop();
  }
  /* master (podcast) time */
  get t() { return this.seq ? this.masterAt(this._T) : (this.audio.currentTime || 0); }
  /* timeline time in the edit tab (transport, ruler); elsewhere the podcast's own time */
  get T() { return this.seq ? this._T : this.t; }
  /* In/Out points are kept in timeline time */
  get ioT() { return this.seq ? this._T : (m2T(this.p, this.t) ?? this.t); }
  get playing() { return this.seq ? this._playing : !this.audio.paused; }
  masterAt(T) { const c = clipAt(this.p, 'V1', T); if (c && c.src === 'pod') this._lastM = srcAt(c, T); return this._lastM; }
  inPod() { if (!this.seq) return true; const c = clipAt(this.p, 'V1', this._T); return !!c && c.src === 'pod'; }
  seek(t) {
    if (this.seq) return this.seekT(m2T(this.p, t) ?? this._T);
    t = Math.max(0, Math.min(this.dur - 0.02, t)); this.audio.currentTime = t; if (!this.audioOnly) for (const s of Object.values(this.slots)) this.syncVid(s, t, true); this.frame(true);
  }
  seekT(T) {
    if (!this.seq) return this.seek(T);
    this._T = Math.max(0, Math.min(Math.max(0, this.dur - 0.02), T)); this._clk = [performance.now(), this._T];
    this.syncSeq(true); this.frame(true);
    if (S.tl && clipById(this.p, S.tl.clipSel)?.kf?.length) { clearTimeout(this._kfr); this._kfr = setTimeout(renderClipProps, 150); }
  }
  toggle() { this.playing ? this.pause() : this.play(); }
  play() {
    if (this.seq) {
      if (this._T >= this.dur - 0.05) this._T = 0;
      this._playing = true; this._clk = [performance.now(), this._T]; this.syncSeq(true); return;
    }
    this.audio.play(); if (this.audioOnly) return; for (const s of Object.values(this.slots)) { this.syncVid(s, this.t, true); s.v.play().catch(() => { }); }
  }
  setAudioOnly(v) {
    this.audioOnly = v;
    if (v) for (const s of Object.values(this.slots)) s.v.pause();
    else for (const s of Object.values(this.slots)) { this.syncVid(s, this.t, true); if (this.playing && this.inPod()) s.v.play().catch(() => { }); }
    if (this.seq) this.syncSeq(true);
    this.frame(true);
  }
  setSource(url) {
    const t = this.t, was = this.playing && this.inPod();
    this.audio.pause(); this.audio.src = url;
    this.audio.addEventListener('loadedmetadata', () => { this.audio.currentTime = t; if (was) this.audio.play(); }, { once: true });
  }
  pause() {
    this._playing = false;
    this.audio.pause(); for (const s of Object.values(this.slots)) s.v.pause();
    for (const e of Object.values(this.ext)) { e.media?.pause(); e.aud?.pause(); }
    this.frame(true);
  }
  srcTime(c, t) { const r = this.p.sync?.sources?.[c.id] || { start: 0, drift: 0 }; return (t - r.start) / (1 + (r.drift || 0)); }
  syncVid(s, t, hard) {
    const tt = this.srcTime(s.c, t);
    if (tt < 0 || tt > s.c.duration) { s.slot.style.opacity = 0; if (!s.v.paused) s.v.pause(); return; }
    s.slot.style.opacity = 1;
    const d = s.v.currentTime - tt;
    const R = this.rate || 1;
    if (hard || Math.abs(d) > 0.25) { s.v.currentTime = tt; s.v.playbackRate = R; }
    else if (this.playing) s.v.playbackRate = R * (Math.abs(d) > 0.04 * R ? (d > 0 ? 0.96 : 1.04) : 1);
    if (this.playing && !this.frozen && s.v.paused) s.v.play().catch(() => { });
  }
  /* the timeline changed (edit, undo): drop players of deleted clips, new length */
  seqChanged() {
    if (!this.seq) return;
    const ids = new Set(tlOf(this.p).clips.map(c => c.id));
    for (const [id, e] of Object.entries(this.ext)) if (!ids.has(id) || e.c !== clipById(this.p, id) || (e.url && e.it && e.url !== clipKey(this.p, e.c, libItem(this.p, e.c.src)))) { for (const m of [e.media, e.v, e.aud]) if (m) { m.pause(); m.src = ''; } e.box?.remove(); delete this.ext[id]; }
    this.dur = Math.max(0.1, tlDur(this.p)); if (this._T > this.dur) this._T = this.dur;
    this.lastKey = ''; this.syncSeq(true); this.frame(true);
  }
  extEl(c) {
    let e = this.ext[c.id]; if (e) return e;
    if (c.src === 'pod') {  // a podcast piece on an overlay track: the camera of the current shot, sound from the mix
      e = { c, it: null, pod: true, box: document.createElement('div'), v: document.createElement('video'), aud: new Audio(`/files/${this.p.id}/cache/mix.m4a`) };
      e.box.className = 'clipl'; e.box.style.inset = 'auto'; e.v.muted = true; e.v.preload = 'auto'; e.v.playsInline = true; e.aud.preload = 'auto';
      e.box.appendChild(e.v); this.el.insertBefore(e.box, this.gfx); return (this.ext[c.id] = e);
    }
    if (c.src === 'text') {
      e = { c, it: null, box: document.createElement('div') }; e.box.className = 'cliptx'; e.box.innerHTML = '<div><span></span></div>';
      this.el.insertBefore(e.box, this.gfx); return (this.ext[c.id] = e);
    }
    const it = libItem(this.p, c.src); if (!it) return null;
    const url = clipURL(this.p, c, it);
    e = { c, it, url: clipKey(this.p, c, it) };
    if (it.kind === 'audio' || trackOf(this.p, c.track)?.kind === 'audio') { e.media = new Audio(url); e.media.preload = 'auto'; }
    else {
      e.box = document.createElement('div'); e.box.className = 'clipl'; e.box.style.inset = 'auto';
      if (it.kind === 'video') { e.media = document.createElement('video'); e.media.preload = 'auto'; e.media.playsInline = true; e.media.src = url; e.box.appendChild(e.media); const u = enhURL(this.p, it); if (u) { e.aud = new Audio(u); e.aud.preload = 'auto'; } }
      else { const img = document.createElement('img'); img.src = `/files/${this.p.id}/media:${it.id}`; img.draggable = false; e.box.appendChild(img); }
      this.el.insertBefore(e.box, this.gfx);
    }
    return (this.ext[c.id] = e);
  }
  /* timeline clock: follows the element that plays the current V1 piece, so picture and sound stay together */
  advance() {
    const now = performance.now(), [n0, T0] = this._clk || [now, this._T];
    let T = T0 + (now - n0) / 1000;
    const c = clipAt(this.p, 'V1', this._T);
    const prim = !c || c.frz ? null : c.src === 'pod' ? (this.hasPod ? this.audio : null) : this.ext[c.id]?.media;
    if (prim && !prim.error && !prim.ended) {
      if (prim.readyState < 3 || prim.seeking || prim.paused) { T = this._T; }
      else { const Tp = c.start + (prim.currentTime - c.in) / clipSp(c); if (Math.abs(Tp - T) < 0.5) T = Tp; }
    }
    this._clk = [now, T];
    if (T >= this.dur) { this._T = this.dur; this.pause(); return; }
    this._T = Math.max(this._T, T);
  }
  syncSeq(hard) {
    const p = this.p, T = this._T, playing = this._playing, set = p.settings, tl = tlOf(p);
    ensureVoice(p);
    const c1 = clipAt(p, 'V1', T), inPod = !!c1 && c1.src === 'pod', v1 = trackOf(p, 'V1');
    if (this.hasPod) {
      if (inPod) {
        const mt = srcAt(c1, T), fz = !!c1.frz, R = clipSp(c1), changed = this._podClip !== c1;
        this._podClip = c1; this.rate = R; this.frozen = fz;
        if (hard || !this._wasPod || changed || (!fz && Math.abs(this.audio.currentTime - mt) > 0.3 * R)) this.audio.currentTime = mt;
        this.audio.playbackRate = R; this.audio.preservesPitch = true;
        audOut(this.audio, (c1.vol ?? 1) * duckGain(c1, T) * fadeG(c1, T), c1.vox); this.audio.muted = !!v1?.muted;
        if (playing && !fz && this.audio.paused) this.audio.play().catch(() => { });
        if ((!playing || fz) && !this.audio.paused) this.audio.pause();
        if (!this.audioOnly && (hard || !this._wasPod || changed)) for (const s of Object.values(this.slots)) { this.syncVid(s, mt, true); if (fz) s.v.pause(); }
      } else {
        if (!this.audio.paused) this.audio.pause();
        for (const s of Object.values(this.slots)) if (!s.v.paused) s.v.pause();
      }
    }
    this._wasPod = inPod;
    for (const s of Object.values(this.slots)) { this.colorEl(s.slot, inPod ? c1 : null); this.fxEl(s.slot, inPod ? c1 : null, T, s.v); }
    if (!this.veil) { this.veil = document.createElement('div'); Object.assign(this.veil.style, { position: 'absolute', inset: '0', background: '#000', zIndex: 3, pointerEvents: 'none', opacity: 0 }); this.el.appendChild(this.veil); }
    const vg = 1 - fadeG(c1, T); if (this.veil.style.opacity !== String(vg)) this.veil.style.opacity = vg;
    const order = tl.tracks.filter(t => t.kind === 'video').map(t => t.id), live = new Set();
    for (const c of tl.clips) {
      if (c.src === 'pod' && c.track === 'V1') continue;
      const len = clipLen(c), on = T >= c.start && T < c.start + len, soon = !on && c.start > T && c.start - T < 1.5;
      if (!on && !soon) continue;
      const e = this.extEl(c); if (!e) continue;
      live.add(c.id);
      if (e.pod) { this.syncPodLayer(e, c, T, on, playing, hard, order); continue; }
      const tr = trackOf(p, c.track), src = on ? srcAt(c, T) : c.in, R = rampSegs(c) ? Math.round(rampRate(c, on ? T : c.start) * 100) / 100 : clipSp(c);
      if (e.media) {
        if ((hard || !on || c.frz || Math.abs(e.media.currentTime - src) > 0.3 * R) && Math.abs(e.media.currentTime - src) > 0.04) e.media.currentTime = src;
        if (e.media.playbackRate !== R) { e.media.playbackRate = R; e.media.preservesPitch = true; }
        const snd = e.aud || e.media; audOut(snd, (c.vol ?? 1) * duckGain(c, T) * fadeG(c, T), c.vox, c.ch); snd.muted = !!tr?.muted;
        if (e.aud) {  // improved sound of a video: its own player, kept within 60 ms of the picture
          const a = e.aud, go = on && playing && !c.frz, at = e.media.currentTime; e.media.muted = true;
          if (a.playbackRate !== R) { a.playbackRate = R; a.preservesPitch = true; }
          if (Math.abs(a.currentTime - at) > (go && !hard ? 0.06 * Math.max(1, R) : 0.02) && !a.seeking) a.currentTime = at;
          if (go && !e.media.paused && e.media.readyState >= 3 && a.paused) a.play().catch(() => { });
          if ((!go || e.media.readyState < 3) && !a.paused) a.pause();
        }
        if (on && playing && !c.frz && e.media.paused) e.media.play().catch(() => { });
        if ((!on || !playing || c.frz) && !e.media.paused) e.media.pause();
      }
      if (e.box) {
        const vis = on && !tr?.hidden && !(c.track === 'V1' && set.video_off) && !this.audioOnly;
        e.box.style.display = vis ? 'block' : 'none';
        e.box.style.zIndex = 2 + 2 * Math.max(0, order.indexOf(c.track));
        if (vis) { this.styleLayer(e); this.faceLayer(e, c, on ? srcAt(c, T) : c.in); if (c.src !== 'text') this.fxEl(e.box, c, T); }
      }
    }
    for (const [id, e] of Object.entries(this.ext)) if (!live.has(id)) { for (const m of [e.media, e.v, e.aud]) if (m && !m.paused) m.pause(); if (e.box) e.box.style.display = 'none'; }
  }
  /* a podcast piece on V2+: shows the camera that the multicam edit picks at that moment */
  syncPodLayer(e, c, T, on, playing, hard, order) {
    const p = this.p, tr = trackOf(p, c.track), mt = on ? srcAt(c, T) : c.in, R = clipSp(c);
    const seg = (p.segments || []).find(s => mt >= s.start && mt < s.end);
    const cam = p.cameras.find(x => x.id === seg?.shot) || p.cameras.find(x => x.speaker === seg?.shot) || p.cameras[0];
    if (cam) {
      const url = `/files/${p.id}/${cam.proxy || 'media:' + cam.id}`;
      if (e.camId !== cam.id) { e.camId = cam.id; e.it = cam; e.v.src = url; e.key = ''; }
      const ct = this.srcTime(cam, mt);
      if ((hard || !on || c.frz || Math.abs(e.v.currentTime - ct) > 0.3 * R) && Math.abs(e.v.currentTime - ct) > 0.04) e.v.currentTime = Math.max(0, ct);
      if (e.v.playbackRate !== R) e.v.playbackRate = R;
      if (on && playing && !c.frz && e.v.paused) e.v.play().catch(() => { });
      if ((!on || !playing || c.frz) && !e.v.paused) e.v.pause();
    }
    const a = e.aud;
    if ((hard || !on || c.frz || Math.abs(a.currentTime - mt) > 0.3 * R) && Math.abs(a.currentTime - mt) > 0.04) a.currentTime = mt;
    if (a.playbackRate !== R) { a.playbackRate = R; a.preservesPitch = true; }
    audOut(a, (c.vol ?? 1) * duckGain(c, T) * fadeG(c, T), c.vox, c.ch); a.muted = !!tr?.muted;
    if (on && playing && !c.frz && a.paused) a.play().catch(() => { });
    if ((!on || !playing || c.frz) && !a.paused) a.pause();
    const vis = on && !tr?.hidden && !this.audioOnly;
    e.box.style.display = vis ? 'block' : 'none';
    e.box.style.zIndex = 2 + 2 * Math.max(0, order.indexOf(c.track));
    if (vis) { e.it = { width: this.w, height: this.h }; this.styleLayer(e); this.fxEl(e.box, c, T); }
  }
  /* preview of a transition: the outgoing picture leaves in the first half, the incoming one arrives in the
     second half (the export blends both for real) */
  applyTr() {
    const T = this._T, x = tlTrans(this.p).find(x => T >= x.at - x.d / 2 && T < x.at + x.d / 2);
    for (const [o, i] of this._trEls || []) { o.style.translate = o.style.scale = o.style.clipPath = ''; i.style.opacity = i.style.filter = ''; }
    this._trEls = []; this.el.style.background = '';
    if (!x || this.audioOnly) return;
    const q = (T - (x.at - x.d / 2)) / x.d, out = q < 0.5, c = out ? x.pc : x.c, h = out ? q * 2 : 2 - q * 2;  // h: 0 = untouched, 1 = at the cut
    const els = c.src === 'pod' ? Object.values(this.slots).filter(s => s.slot.style.display !== 'none').map(s => [s.slot, s.v]) : this.ext[c.id]?.box ? [[this.ext[c.id].box, this.ext[c.id].box.firstChild]] : [];
    for (const [o, i] of els) {
      switch (x.t) {
        case 'fade': i.style.opacity = 1 - h * 0.6; break;
        case 'black': i.style.opacity = 1 - h; break;
        case 'white': i.style.opacity = 1 - h; this.el.style.background = '#fff'; break;
        case 'slide': o.style.translate = `${(out ? -h : h) * 100}% 0`; break;
        case 'wipe': o.style.clipPath = out ? `inset(0 ${h * 100}% 0 0)` : `inset(0 0 0 ${h * 100}%)`; break;
        case 'zoom': o.style.scale = out ? 1 + h * 0.6 : 1 + h * 0.3; i.style.opacity = 1 - h * 0.7; break;
        case 'circle': o.style.clipPath = `circle(${(1 - h) * 75}% at 50% 50%)`; break;
        case 'blur': i.style.filter = `blur(${h * 24}px)`; i.style.opacity = 1 - h * 0.3; break;
      }
      this._trEls.push([o, i]);
    }
  }
  /* green / blue screen of a clip in the preview: the picture is drawn on a canvas and keyed there
     (same maths as ffmpeg colorkey + despill in the export, server/color.py key_filt) */
  keyAll() {
    for (const e of Object.values(this.ext)) {
      const k = e.c.key || {}, bg = e.c.bgr?.on, on = (!!k.on || bg) && e.box && e.box.style.display === 'block';
      const src = e.box?.firstChild?.tagName === 'CANVAS' ? e.box.children[1] : e.box?.firstChild;
      if (!on) { if (e.cv) { e.cv.remove(); e.cv = null; if (src) src.style.visibility = ''; } continue; }
      if (!e.cv) { e.cv = document.createElement('canvas'); e.cv.className = 'keycv'; e.box.insertBefore(e.cv, e.box.firstChild); }
      src.style.visibility = 'hidden';
      const dpr = Math.min(2, devicePixelRatio || 1), sc = Math.min(1, 520 / Math.max(1, e.box.clientWidth * dpr));
      const w = Math.max(2, Math.round(e.box.clientWidth * dpr * sc)), h = Math.max(2, Math.round(e.box.clientHeight * dpr * sc));
      const vw = src.videoWidth || src.naturalWidth, vh = src.videoHeight || src.naturalHeight; if (!vw) continue;
      const seg = bg && SEG.live; if (bg && !seg) getSeg('live').catch(() => { });
      const sig = [w, h, src.currentTime ?? 0, JSON.stringify(k), JSON.stringify(e.c.bgr || 0), !!seg].join('|'); if (sig === e.kSig) continue; e.kSig = sig;
      if (e.cv.width !== w || e.cv.height !== h) { e.cv.width = w; e.cv.height = h; }
      const g = e.cv.getContext('2d', { willReadFrequently: true }), f = Math.max(w / vw, h / vh), dx = (w - vw * f) / 2, dy = (h - vh * f) / 2;
      g.clearRect(0, 0, w, h); g.drawImage(src, dx, dy, vw * f, vh * f);
      if (seg) {
        const mw = 256, mh = Math.max(2, Math.round(256 * vh / vw)), m = segFrame(seg, src, mw, mh);
        if (m) {
          e.mcv ||= document.createElement('canvas'); e.mcv.width = mw; e.mcv.height = mh;
          const mg = e.mcv.getContext('2d'), md = mg.createImageData(mw, mh);
          for (let q = 0; q < m.length; q++) { md.data[q * 4] = md.data[q * 4 + 1] = md.data[q * 4 + 2] = 255; md.data[q * 4 + 3] = m[q]; }
          mg.putImageData(md, 0, 0);
          g.save(); g.globalCompositeOperation = 'destination-in'; g.filter = `blur(${(e.c.bgr.soft ?? 0.3) * 6 * w / 1000}px)`;
          g.drawImage(e.mcv, dx, dy, vw * f, vh * f); g.restore();
        }
      }
      if (!k.on) continue;
      const im = g.getImageData(0, 0, w, h), d = im.data, hex = (k.color || '#00ff00').replace('#', '');
      const kr = parseInt(hex.slice(0, 2), 16), kg = parseInt(hex.slice(2, 4), 16), kb = parseInt(hex.slice(4, 6), 16);
      const sim = Math.max(0.01, k.sim ?? 0.3), bl = k.blend ?? 0.1, sp = k.spill ?? 0.5, green = kg >= kb, N = 255 * 255 * 3;
      for (let i = 0; i < d.length; i += 4) {
        const r = d[i], gg = d[i + 1], b = d[i + 2], dr = r - kr, dg = gg - kg, db = b - kb;
        const diff = Math.sqrt((dr * dr + dg * dg + db * db) / N);
        const a = bl > 0.0001 ? Math.max(0, Math.min(1, (diff - sim) / bl)) : diff > sim ? 1 : 0;
        d[i + 3] = d[i + 3] * a;
        if (sp > 0.01) {
          if (green) { const m = Math.max(0, gg - 0.5 * r - 0.5 * b); d[i + 1] = Math.max(0, gg - sp * m); }
          else { const m = Math.max(0, b - 0.5 * r - 0.5 * gg); d[i + 2] = Math.max(0, b - sp * m); }
        }
      }
      g.putImageData(im, 0, 0);
    }
  }
  /* the colour under the mouse in a clip's own picture (eyedropper for the key colour) */
  pickColor(e, px, py) {
    const src = e.box.firstChild?.tagName === 'CANVAS' ? e.box.children[1] : e.box.firstChild, r = e.box.getBoundingClientRect();
    const vw = src.videoWidth || src.naturalWidth, vh = src.videoHeight || src.naturalHeight; if (!vw) return null;
    const f = Math.max(r.width / vw, r.height / vh), x = (px - r.left - (r.width - vw * f) / 2) / f, y = (py - r.top - (r.height - vh * f) / 2) / f;
    const cv = document.createElement('canvas'); cv.width = 1; cv.height = 1; const g = cv.getContext('2d');
    g.drawImage(src, Math.max(0, Math.min(vw - 1, x)), Math.max(0, Math.min(vh - 1, y)), 1, 1, 0, 0, 1, 1);
    const [R, G, B] = g.getImageData(0, 0, 1, 1).data;
    return '#' + [R, G, B].map(v => v.toString(16).padStart(2, '0')).join('');
  }
  /* zoom / pan of a podcast piece (keyframes or a fixed zoom): every camera slot scales around the same point */
  podZoom() {
    const c = clipAt(this.p, 'V1', this._T), z = c && c.src === 'pod' ? effC(c, this._T) : null, s = Math.max(1, z?.s ?? 1);
    for (const sl of Object.values(this.slots)) {
      const st = sl.slot.style;
      if (s <= 1.0001) { if (this._pz) { st.scale = ''; st.transformOrigin = ''; } continue; }
      st.transformOrigin = `${(z.x ?? 0.5) * this.w - sl.slot.offsetLeft}px ${(z.y ?? 0.5) * this.h - sl.slot.offsetTop}px`; st.scale = String(s);
    }
    this._pz = s > 1.0001;
  }
  /* colour look of a clip on a preview element (SVG colour matrix) */
  colorEl(el, c) {
    const on = colOn(c?.col), id = 'cf_' + c?.id, fx = fxOn(c) ? fxCSS(c.fx, el.clientWidth || this.w, el.clientHeight || this.h) : '';
    if (!on) { if (el.style.filter !== fx) el.style.filter = fx; return; }
    if (!this.svg) { this.svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); this.svg.setAttribute('width', 0); this.svg.setAttribute('height', 0); this.svg.style.position = 'absolute'; this.el.appendChild(this.svg); }
    let f = this.svg.querySelector('#' + id);
    if (!f) { f = document.createElementNS('http://www.w3.org/2000/svg', 'filter'); f.id = id; f.setAttribute('color-interpolation-filters', 'sRGB'); f.innerHTML = '<feColorMatrix type="matrix"/>'; this.svg.appendChild(f); }
    const m = colMatrix(this.p, c.col), fm = f.firstChild;
    if (fm.getAttribute('values') !== m) fm.setAttribute('values', m);
    const want = `url("#${id}")` + (fx ? ' ' + fx : '');
    if (el.style.filter !== want) el.style.filter = want;
  }
  /* effects that move or sit on top: vignette and grain overlays, camera shake (per frame) */
  fxEl(el, c, T, media) {
    const fx = fxOn(c) ? c.fx : null;
    let v = el._fxv, g = el._fxg;
    if (fx && (fx.vig || 0) > 0.005) {
      if (!v) { v = el._fxv = document.createElement('div'); Object.assign(v.style, { position: 'absolute', inset: '0', pointerEvents: 'none', zIndex: 5 }); el.appendChild(v); }
      const k = fx.vig, bg = `radial-gradient(ellipse at center, rgba(0,0,0,0) ${Math.round(62 - 30 * k)}%, rgba(0,0,0,${(0.35 + 0.6 * k).toFixed(2)}) 100%)`;
      if (v.style.background !== bg) v.style.background = bg; v.style.display = 'block';
    } else if (v) v.style.display = 'none';
    if (fx && (fx.grain || 0) > 0.005) {
      if (!g) { g = el._fxg = document.createElement('div'); Object.assign(g.style, { position: 'absolute', inset: '0', pointerEvents: 'none', zIndex: 6, backgroundImage: `url(${grainURL()})`, mixBlendMode: 'overlay' }); el.appendChild(g); }
      g.style.display = 'block'; g.style.opacity = (0.15 + 0.55 * fx.grain).toFixed(2);
      g.style.backgroundPosition = `${Math.floor(Math.random() * 192)}px ${Math.floor(Math.random() * 192)}px`;
    } else if (g) g.style.display = 'none';
    const sh = fx?.shake || 0, ms = media ? [media] : [...el.children].filter(x => x !== v && x !== g && x.tagName !== 'CANVAS');
    for (const m of ms) {
      if (sh > 0.005) {
        const a = 0.03 + 0.05 * sh, W = el.clientWidth, H = el.clientHeight;
        m.style.translate = `${(W * a / 2 * 0.9 * Math.sin(T * (9 + 14 * sh)) * Math.sin(T * 3.1)).toFixed(1)}px ${(H * a / 2 * 0.9 * Math.cos(T * (11 + 12 * sh)) * Math.sin(T * 2.3)).toFixed(1)}px`;
        m.style.scale = (1 / (1 - a)).toFixed(4);
      } else if (m.style.translate || m.style.scale) { m.style.translate = ''; m.style.scale = ''; }
    }
  }
  /* place a picture / text layer like the export does (timeline.box / text_ass) */
  styleLayer(e) {
    const c0 = e.c, c = effC(c0, this._T), sc = Math.min(this.w, this.h) / 1080;
    const fg = c0.track === 'V1' ? 1 : Math.round(fadeG(c0, this._T) * 50) / 50;
    const an = c0.src === 'text' && (c0.ain || c0.aout) && !c0.kf?.length ? textAnim(c0, this._T - c0.start) : null;
    const ak = an ? [an.op, an.s, an.dy, an.ch].map(v => Math.round(v * 200) / 200).join() : '';
    const key = JSON.stringify([c.x, c.y, c.s, c.op, c.rad, c.fit, c.text, c.font, c.size, c.color, c.bg, this.w, c.col, c.col && this.p.luts?.length, fg, ak, c.fx]);
    if (key === e.key) return; e.key = key;
    if (c.src === 'text') {
      const inner = e.box.firstChild, sp = inner.firstChild, size = (c.size || 90) * sc, f = fontCSS(c.font || 'Heebo Black');
      Object.assign(e.box.style, { left: (c.x ?? 0.5) * this.w + 'px', top: (c.y ?? 0.5) * this.h + 'px', opacity: (c.op ?? 1) * (an ? an.op : fg) });
      Object.assign(inner.style, { fontFamily: f.fontFamily, fontWeight: f.fontWeight, fontSize: size + 'px', color: c.color || '#fff', scale: c0.kf?.length ? String(c.s) : an && an.s !== 1 ? String(an.s) : '', translate: an?.dy ? `0 ${an.dy * this.h}px` : '' });
      const pad = Math.max(2, size * 0.25), bord = Math.max(1, size * 0.05);
      Object.assign(sp.style, c.bg ? { background: c.bg, padding: `${pad * 0.35}px ${pad}px`, webkitTextStroke: '0', textShadow: 'none' }
        : { background: 'none', padding: '0', webkitTextStroke: `${bord * 2}px #000`, textShadow: 'none' });
      if (an && an.ch < 1) { const ch = Array.from(c.text || ''), nn = ch.filter(x => x !== '\n').length, k = Math.round(nn * an.ch); let i = 0, cut = ch.length; for (let j = 0; j < ch.length; j++) { if (i === k) { cut = j; break; } if (ch[j] !== '\n') i++; } sp.innerHTML = esc(ch.slice(0, cut).join('')) + `<span style="visibility:hidden">${esc(ch.slice(cut).join(''))}</span>`; }
      else sp.textContent = c.text || '';
      return;
    }
    this.colorEl(e.box, c);
    const [bw, bh, l, t] = clipBox(this.w, this.h, c, e.it);
    Object.assign(e.box.style, { left: l + 'px', top: t + 'px', width: bw + 'px', height: bh + 'px', opacity: (c.op ?? 1) * fg, borderRadius: (c.rad || 0) * sc + 'px' });
    for (const ch of e.box.children) if (ch.tagName !== 'CANVAS') ch.style.objectFit = 'cover';
  }
  faceLayer(e, c, t) {
    const m = e.media && e.media.tagName === 'VIDEO' ? e.media : e.box.querySelector('video,img'); if (!m) return;
    const f = c.fit === 'fill' && c.face?.length ? faceAt(c.face, c.frz ? c.in : t) : null;
    if (!f) { if (m.dataset.face) { m.style.objectPosition = ''; m.dataset.face = ''; } return; }
    const vw = m.videoWidth || m.naturalWidth, vh = m.videoHeight || m.naturalHeight, W = parseFloat(e.box.style.width), H = parseFloat(e.box.style.height);
    if (!vw || !W) return;
    m.style.objectPosition = faceCover(W, H, vw, vh, f).pos; m.dataset.face = '1';
  }
  /* the selected layer gets a frame on the preview: drag to move, corner to resize */
  updHandle() {
    if (!this.seq) return;
    if (!this.hand) {
      this.hand = document.createElement('div'); this.hand.className = 'tfh'; this.hand.innerHTML = '<i class="hz"></i>'; this.el.appendChild(this.hand);
      this.el.addEventListener('mousedown', ev => this.stageDown(ev));
      this.el.addEventListener('wheel', ev => this.camWheel(ev), { passive: false });
    }
    const c = clipById(this.p, S.tl?.clipSel), e = c && this.ext[c.id];
    const show = e && e.box && e.box.style.display === 'block' && (c.src === 'text' || c.track !== 'V1' || (c.s ?? 1) !== 1 || c.x != null || c.kf?.length);
    this.hand.style.display = show ? 'block' : 'none';
    if (!show) return;
    const r0 = this.el.getBoundingClientRect(), r = (c.src === 'text' ? e.box.firstChild : e.box).getBoundingClientRect();
    Object.assign(this.hand.style, { left: r.left - r0.left + 'px', top: r.top - r0.top + 'px', width: r.width + 'px', height: r.height + 'px' });
  }
  /* click on the preview: pick the top layer under the mouse and drag it */
  stageDown(ev) {
    if (!S.tl || ev.button !== 0) return;
    const r0 = this.el.getBoundingClientRect(), px = ev.clientX, py = ev.clientY;
    if (S.pickKey) {
      const e = this.ext[S.pickKey], c = clipById(this.p, S.pickKey); S.pickKey = null; this.el.classList.remove('picking');
      ev.preventDefault(); ev.stopPropagation();
      const col = e && c && this.pickColor(e, px, py);
      if (col) tlEdit(() => { c.key = { ...(c.key || {}), on: 1, color: col }; });
      return;
    }
    let c = clipById(this.p, S.tl.clipSel);
    const inside = e => { const r = (e.c.src === 'text' ? e.box.firstChild : e.box).getBoundingClientRect(); return px >= r.left && px <= r.right && py >= r.top && py <= r.bottom; };
    const corner = ev.target.classList.contains('hz');
    if (!corner) {
      const hits = Object.values(this.ext).filter(e => e.box && e.box.style.display === 'block' && inside(e)).sort((a, b) => (+b.box.style.zIndex + (b.c.src === 'text' ? 100 : 0)) - (+a.box.style.zIndex + (a.c.src === 'text' ? 100 : 0)));
      if (!(c && hits.some(e => e.c === c))) c = hits[0]?.c;
      if (!c || (c.track === 'V1' && c.src !== 'text' && (c.s ?? 1) === 1 && c.x == null)) {
        if (S.tl.clipSel && !c) S.tl.selClip(null);
        if ((!c || c.src === 'pod') && this.inPod()) this.camPan(ev);
        return;
      }
      if (S.tl.clipSel !== c.id) S.tl.selClip(c.id);
    }
    if (!c) return;
    ev.preventDefault();
    const ce = effC(c, this._T), o = { x: ce.x ?? 0.5, y: ce.y ?? 0.5, s: ce.s ?? 1, size: c.size || 90 };
    const cx = r0.left + o.x * this.w, cy = r0.top + o.y * this.h, d0 = Math.hypot(px - cx, py - cy) || 1;
    let moved = false;
    const move = e2 => {
      if (!moved) { if (Math.hypot(e2.clientX - px, e2.clientY - py) < 3) return; pushUndo(); moved = true; }
      if (corner) {
        const k = Math.max(0.05, Math.hypot(e2.clientX - cx, e2.clientY - cy) / d0);
        if (c.src === 'text' && !c.kf?.length) c.size = Math.round(Math.max(12, Math.min(400, o.size * k))); else setProp(c, 's', r4(Math.max(0.05, Math.min(3, o.s * k))));
      } else {
        let x = o.x + (e2.clientX - px) / this.w, y = o.y + (e2.clientY - py) / this.h;
        if (Math.abs(x - 0.5) < 0.012) x = 0.5; if (Math.abs(y - 0.5) < 0.012) y = 0.5;
        setProp(c, 'x', r4(Math.max(-0.5, Math.min(1.5, x)))); setProp(c, 'y', r4(Math.max(-0.5, Math.min(1.5, y))));
      }
      this.syncSeq(false); this.updHandle();
    };
    const up = () => { removeEventListener('mousemove', move); removeEventListener('mouseup', up); if (moved) { saveTL(); renderClipProps(); } };
    addEventListener('mousemove', move); addEventListener('mouseup', up);
  }
  /* the podcast camera under the mouse (full shot or one half of a split) */
  camAt(px, py) {
    return Object.values(this.slots).find(s => { if (s.slot.style.display !== 'block') return false; const r = s.slot.getBoundingClientRect(); return px >= r.left && px <= r.right && py >= r.top && py <= r.bottom; });
  }
  /* drag the picture to move the camera's crop (fx/fy: 0..1 of the spare room around the frame) */
  camPan(ev) {
    const s = this.camAt(ev.clientX, ev.clientY); if (!s || !s.v.videoWidth) return;
    ev.preventDefault();
    const c = this.p.cameras.find(x => x.id === s.c.id) || s.c, sr = s.slot.getBoundingClientRect(), va = s.v.videoWidth / s.v.videoHeight;
    const seg = segAt(this.p.segments, this.t), z = (c.cz || 1) * (seg?.zoom && seg.shot === c.id ? this.p.settings.zoom : 1);
    const cw = Math.max(sr.width, sr.height * va) * z, ch = Math.max(sr.height, sr.width / va) * z;
    const spX = cw - sr.width, spY = ch - sr.height;
    if (spX < 2 && spY < 2) { toast('התמונה כבר מלאה ואין לאן להזיז. מגלגלים את העכבר על הווידאו כדי להגדיל, ואז גוררים', 4000); return; }
    const x0 = ev.clientX, y0 = ev.clientY, f0 = { x: c.fx ?? 0.5, y: c.fy ?? 0.4 };
    this.el.classList.add('campan');
    const move = e => {
      if (spX >= 2) c.fx = r4(Math.max(0, Math.min(1, f0.x - (e.clientX - x0) / spX)));
      if (spY >= 2) c.fy = r4(Math.max(0, Math.min(1, f0.y - (e.clientY - y0) / spY)));
      c.face = null; s.c = c; this.layoutShot(segAt(this.p.segments, this.t));
    };
    const up = () => { removeEventListener('mousemove', move); removeEventListener('mouseup', up); this.el.classList.remove('campan'); camSave(c); };
    addEventListener('mousemove', move); addEventListener('mouseup', up);
  }
  camWheel(ev) {
    if (!S.tl || !this.inPod()) return;
    const c0 = clipById(this.p, S.tl.clipSel); if (c0 && c0.src !== 'pod') return;
    const s = this.camAt(ev.clientX, ev.clientY); if (!s) return;
    ev.preventDefault();
    const c = this.p.cameras.find(x => x.id === s.c.id) || s.c;
    c.cz = r4(Math.max(1, Math.min(3, (c.cz || 1) * Math.exp(-ev.deltaY * 0.0015)))); if (c.cz < 1.005) c.cz = 1;
    c.face = null; s.c = c; this.layoutShot(segAt(this.p.segments, this.t));
    clearTimeout(this._czT); this._czT = setTimeout(() => camSave(c), 350);
  }
  layoutShot(seg) {
    const p = this.p, set = p.settings;
    for (const s of Object.values(this.slots)) s.slot.style.display = 'none';
    if (!seg || this.audioOnly) return;
    const place = (s, x, y, w, h, zoom) => {
      Object.assign(s.slot.style, { display: 'block', left: x + '%', top: y + '%', width: w + '%', height: h + '%' });
      const fx = (s.c.fx ?? 0.5) * 100, fy = (s.c.fy ?? 0.4) * 100;
      s.v.style.objectPosition = `${fx}% ${fy}%`; s.v.style.transformOrigin = `${fx}% ${fy}%`;
      if (s.c.face && s.v.videoWidth && s.slot.clientWidth) {
        const r = faceCover(s.slot.clientWidth, s.slot.clientHeight, s.v.videoWidth, s.v.videoHeight, s.c.face);
        s.v.style.objectPosition = r.pos; s.v.style.transformOrigin = r.origin;
      }
      const z = (s.c.cz || 1) * (zoom ? set.zoom : 1);
      s.v.style.transform = z !== 1 ? `scale(${z})` : '';
    };
    if (seg.shot === 'split') {
      const cams = splitCams(p), n = cams.length;
      cams.forEach((cid, i) => { const s = this.slots[cid]; if (!s) return; if (set.format === '9:16') place(s, 0, i * 100 / n, 100, 100 / n); else place(s, i * 100 / n, 0, 100 / n, 100); });
    } else if (this.slots[seg.shot]) place(this.slots[seg.shot], 0, 0, 100, 100, seg.zoom);
  }
  frame(force) {
    if (this.seq && this._playing) this.advance();
    const t = this.t, now = performance.now(), pod = this.inPod();
    const seg = pod ? segAt(this.p.segments, t) : null;
    const key = (seg ? seg.shot + seg.zoom + seg.start + this.p.settings.format + this.p.settings.zoom : '') + this.audioOnly + pod;
    if (force || key !== this.lastKey) { this.layoutShot(seg); this.lastKey = key; }
    if (this.playing && !this.audioOnly && pod && now - this.lastHeavy > 250) { this.lastHeavy = now; for (const s of Object.values(this.slots)) this.syncVid(s, t); }
    if (this.seq && this._playing) this.syncSeq(false);
    if (this.seq) { this.podZoom(); this.keyAll(); this.updHandle(); this.applyTr(); }
    this.drawSub(pod ? t : -1);
    this.drawGfx(t, pod);
    for (const cb of this.cbs) cb(t);
  }
  drawSub(t) {
    const set = this.p.settings, subs = this.p.subtitles; let cur = null;
    if (set.sub_enabled && subs.length) {
      let lo = 0, hi = subs.length - 1;
      while (lo <= hi) { const m = (lo + hi) >> 1; if (subs[m].end <= t) lo = m + 1; else hi = m - 1; }
      if (subs[lo] && subs[lo].start <= t) cur = subs[lo];
    }
    if (!cur) { this.sub.style.display = 'none'; this.curSub = null; this.subKey = ''; return; }
    const sc = Math.min(this.w, this.h) / 1080, col = this.p.speakers.find(s => s.id === cur.speaker)?.color || '#fff';
    const look = subLook(set, cur, col, sc, t);
    const key = look.html + JSON.stringify(look.css);
    const isNew = cur !== this.curSub;
    this.curSub = cur;
    if (key === this.subKey && !isNew) return;
    this.subKey = key;
    const m = 40 * sc;  // same side margins as the export, so lines break in the same place
    Object.assign(this.sub.style, { display: 'block', top: (set.sub_pos * 100) + '%', left: m + 'px', right: m + 'px', ...look.css });
    this.sub.innerHTML = look.html;
    const an = cur.anim || set.sub_anim;
    this.sub.classList.remove('a-pop', 'a-fade', 'a-bounce', 'a-slide');
    if (isNew && an && !['none', 'words'].includes(an)) { void this.sub.offsetWidth; this.sub.classList.add('a-' + an); }
  }
  drawGfx(t, pod = true) {
    const p = this.p, set = p.settings, T = S.gfxT; if (!T) return;
    this.el.classList.toggle('voff', !!set.video_off);
    const act = set.gfx_off || !pod ? [] : liveGfx(p).filter(g => t >= g.start && t < g.end);
    const logo = set.logo_on && set.logo_file ? `${set.logo_file}|${set.logo_pos}|${set.logo_size}|${set.logo_opacity}|${set.logo_fx}|${set.logo_fy}` : '';
    const key = act.map(g => JSON.stringify(g)).join('|') + logo + set.gfx_accent + set.gfx_bg + set.gfx_fg + set.gfx_font + (S.gfxSel || '');
    if (key !== this.gfxKey) {
      this.gfxKey = key; const sc = Math.min(this.w, this.h) / 1080;
      let h = act.map(g => gfxHTML(g, sc, set.gfx_accent, T, g.id === S.gfxSel)).join('');
      if (logo) { const m = Math.round(Math.min(this.w, this.h) * 0.045), pos = set.logo_pos || 'te';
        const free = set.logo_fx != null && set.logo_fy != null;
        h += `<img class="glogo ${S.gfxSel === 'logo' ? 'sel' : ''}" draggable="false" src="/files/${p.id}/${set.logo_file}" style="width:${this.w * (set.logo_size || 0.14)}px;opacity:${set.logo_opacity ?? 0.9};${free ? `left:${set.logo_fx * 100}%;top:${set.logo_fy * 100}%` : `${pos.endsWith('s') ? 'right' : 'left'}:${m}px;${pos.startsWith('t') ? 'top' : 'bottom'}:${m}px`}">`; }
      this.gfx.innerHTML = h;
    }
    $$('.gfxi', this.gfx).forEach((el, i) => { const g = act[i]; if (g) el.style.opacity = Math.max(0, Math.min(1, (t - g.start) / 0.25, (g.end - t) / 0.25)) * (g.op ?? 1); });
  }
  destroy() {
    cancelAnimationFrame(this.raf); this.audio.pause(); this.audio.src = ''; for (const s of Object.values(this.slots)) { s.v.pause(); s.v.src = ''; }
    for (const e of Object.values(this.ext)) if (e.media) { e.media.pause(); e.media.src = ''; }
  }
}
/* ---------------- fonts: bundled Heebo, Google Fonts, the user's own ---------------- */
async function loadFonts() {
  try { S.fonts = await api('/api/fonts'); } catch (e) { S.fonts = S.fonts || []; }
  let st = $('#userfonts'); if (!st) { st = document.createElement('style'); st.id = 'userfonts'; document.head.appendChild(st); }
  st.textContent = S.fonts.filter(f => !f.builtin).map(f => `@font-face{font-family:'${f.name.replace(/['"<>]/g, '')}';src:url(/userfonts/${encodeURIComponent(f.file)})}`).join('');
}
function fontCSS(name) { const w = SUB_FONTS[name]; return w ? { fontFamily: "'Heebo',sans-serif", fontWeight: w } : { fontFamily: `'${String(name).replace(/['"<>]/g, '')}','Heebo',sans-serif`, fontWeight: 400 }; }  // single quotes: also used inside style="" attributes
function fontK(name) { return (S.fonts || []).find(f => f.name === name)?.k || 1.46875; }
function fontOpts(cur, deflt) {
  const F = S.fonts || [], mine = F.filter(f => !f.builtin);
  if (cur && !F.some(f => f.name === cur) && !SUB_FONTS[cur]) mine.push({ name: cur, missing: 1 });
  return (deflt ? `<option value="" ${!cur ? 'selected' : ''}>${deflt}</option>` : '')
    + `<optgroup label="מובנים">${Object.keys(SUB_FONTS).map(f => `<option value="${f}" ${cur === f ? 'selected' : ''}>${f}</option>`).join('')}</optgroup>`
    + (mine.length ? `<optgroup label="הגופנים שלי">${mine.map(f => `<option value="${esc(f.name)}" ${cur === f.name ? 'selected' : ''}>${esc(f.name)}${f.missing ? ' (חסר במחשב)' : ''}</option>`).join('')}</optgroup>` : '')
    + `<optgroup label="עוד"><option value="__more">גופנים מ-Google Fonts…</option><option value="__up">העלאת גופן מהמחשב…</option></optgroup>`;
}
function bindFontSelect(sel, onPick) {
  let prev = sel.value;
  sel.onchange = async () => {
    const v = sel.value; sel.value = prev;
    if (v === '__more') { const n = await fontBrowser(); if (n) onPick(n); return; }
    if (v === '__up') { const n = await uploadFont(); if (n) onPick(n); return; }
    prev = v; sel.value = v; onPick(v);
  };
}
function uploadFont() {
  return new Promise(res => {
    const f = document.createElement('input'); f.type = 'file'; f.accept = '.ttf,.otf';
    f.onchange = async () => {
      const file = f.files[0]; if (!file) return res(null);
      const fd = new FormData(); fd.append('file', file);
      try { const r = await fetch('/api/fonts/upload', { method: 'POST', body: fd }); const j = await r.json(); if (!r.ok) throw new Error(j.detail); await loadFonts(); toast(`הגופן ${j.name} נוסף`); res(j.name); } catch (e) { toast(e.message, 5000); res(null); }
    };
    f.click();
  });
}
/* browse every Google Fonts family, preview it with the user's own text, install one weight */
async function fontBrowser() {
  return new Promise(async res => {
    const bg = document.createElement('div'); bg.className = 'modalbg';
    bg.innerHTML = `<div class="modal fontsm"><div class="fbh"><b>גופנים מ-Google Fonts</b><span class="dim" id="fbn"></span><span class="spacer"></span><button class="btn sm ico ghost" data-x>${ICON.x}</button></div>
      <div class="fbt"><input type="search" id="fbq" placeholder="חיפוש גופן"><input type="text" id="fbs" value="ככה זה נראה 123"><label class="chkl"><input type="checkbox" id="fbh" checked> רק עם עברית</label>
        <button class="btn sm" id="fbup">${ICON.imp} העלאה מהמחשב</button></div>
      <div class="fbl" id="fbl"><div class="emptyp"><div><span class="spin" style="margin:0 auto 10px"></span>טוען את רשימת הגופנים…</div></div></div></div>`;
    document.body.appendChild(bg);
    const close = v => { bg.remove(); res(v); };
    $('[data-x]', bg).onclick = () => close(null); bg.onmousedown = e => { if (e.target === bg) close(null); };
    bg.onkeydown = e => { if (e.key === 'Escape') close(null); };
    $('#fbup', bg).onclick = async () => { const n = await uploadFont(); if (n) close(n); };
    let cat = [];
    try { cat = await api('/api/fonts/catalog'); } catch (e) { $('#fbl', bg).innerHTML = `<div class="emptyp"><div>${ICON.alert}${esc(e.message)}</div></div>`; return; }
    const loaded = new Set();
    const draw = () => {
      const q = $('#fbq', bg).value.trim().toLowerCase(), heb = $('#fbh', bg).checked, sample = $('#fbs', bg).value || 'אבג';
      const list = cat.filter(x => (!heb || x.h) && (!q || x.f.toLowerCase().includes(q)));
      $('#fbn', bg).textContent = `${list.length} גופנים${cat[0]?.offline ? ' · אין חיבור, רשימה מקוצרת' : ''}`;
      const show = list.slice(0, 60);
      // previews straight from Google (only the letters of the sample text)
      for (const x of show) if (!loaded.has(x.f)) { loaded.add(x.f); const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(x.f)}&display=swap`; document.head.appendChild(l); }
      const inst = new Set((S.fonts || []).map(f => f.family));
      $('#fbl', bg).innerHTML = show.map(x => `<div class="fbr"><div class="fbp" style="font-family:'${x.f.replace(/'/g, '')}',sans-serif" dir="auto">${esc(sample)}</div>
        <div class="fbm"><b>${esc(x.f)}</b>${inst.has(x.f) ? `<span class="tag ok">${ICON.check} מותקן</span>` : ''}</div>
        <select data-w>${x.w.map(w => `<option value="${w}" ${w === (x.w.includes(700) ? 700 : x.w[x.w.length - 1]) ? 'selected' : ''}>${({ 100: 'Thin', 200: 'ExtraLight', 300: 'Light', 400: 'Regular', 500: 'Medium', 600: 'SemiBold', 700: 'Bold', 800: 'ExtraBold', 900: 'Black' })[w] || w}</option>`).join('')}</select>
        <button class="btn sm pri" data-f="${esc(x.f)}">${ICON.dl} הוספה</button></div>`).join('') + (list.length > 60 ? `<div class="dim" style="padding:12px;text-align:center;font-size:calc(12px*var(--fk))">מוצגים 60 הראשונים. מחפשים לפי שם כדי למצוא עוד.</div>` : '') || `<div class="emptyp"><div>לא נמצאו גופנים</div></div>`;
      $$('[data-f]', bg).forEach(b => b.onclick = async () => {
        const w = +b.parentElement.querySelector('[data-w]').value; b.disabled = true; b.innerHTML = '<span class="spin"></span> מוריד…';
        try { const f = await api('/api/fonts/google', 'POST', { family: b.dataset.f, weight: w }); await loadFonts(); toast(`הגופן ${f.name} נוסף`); close(f.name); }
        catch (e) { toast(e.message, 5000); b.disabled = false; b.innerHTML = `${ICON.dl} הוספה`; }
      });
    };
    ['#fbq', '#fbs'].forEach(k => $(k, bg).oninput = debounce(draw, 200)); $('#fbh', bg).onchange = draw;
    draw(); $('#fbq', bg).focus();
  });
}
/* a colour control: a few quick swatches + the full colour picker */
function colorCtl(key, val, sw = ['#FFFFFF', '#FFD84D', '#c6f432', '#7FE3FF', '#FF9EC7', '#FF6B4A', '#000000']) {
  return `<div class="colctl" data-col="${key}">${sw.map(c => `<button class="sw ${String(val).toLowerCase() === c.toLowerCase() ? 'on' : ''}" data-c="${c}" style="background:${c}" title="${c}"></button>`).join('')}<label class="cpick" title="כל הצבעים">${ICON.photo}<input type="color" value="${/^#[0-9a-f]{6}$/i.test(val) ? val : '#ffffff'}"></label></div>`;
}
function bindColors(root, onPick) {
  $$('.colctl', root).forEach(box => {
    const k = box.dataset.col, set = c => { $$('.sw', box).forEach(b => b.classList.toggle('on', b.dataset.c.toLowerCase() === c.toLowerCase())); onPick(k, c); };
    $$('.sw', box).forEach(b => b.onclick = () => set(b.dataset.c));
    $('input', box).oninput = e => set(e.target.value);
  });
}

/* ---------------- subtitle styles ---------------- */
const SUB_FONTS = { 'Heebo Black': 900, 'Heebo ExtraBold': 800, 'Heebo Bold': 700, 'Heebo Regular': 400 };
const SUB_PRESETS = [
  ['classic', 'קלאסי', { sub_font: 'Heebo ExtraBold', sub_outline: 5, sub_shadow: 0, sub_box: false, sub_box_mode: 'dark', sub_color: 'speaker', sub_hl: false, sub_size: 90, sub_pos: 0.70 }],
  ['shorts', 'שורטס', { sub_font: 'Heebo Black', sub_outline: 8, sub_shadow: 4, sub_box: false, sub_box_mode: 'dark', sub_color: 'white', sub_hl: true, sub_size: 108, sub_pos: 0.64 }],
  ['box', 'קופסה', { sub_font: 'Heebo Bold', sub_outline: 0, sub_shadow: 0, sub_box: true, sub_box_mode: 'dark', sub_color: 'speaker', sub_hl: false, sub_size: 78, sub_pos: 0.78 }],
  ['tag', 'תווית צבע', { sub_font: 'Heebo Black', sub_outline: 0, sub_shadow: 0, sub_box: true, sub_box_mode: 'speaker', sub_color: 'speaker', sub_hl: false, sub_size: 86, sub_pos: 0.72 }],
  ['minimal', 'מינימלי', { sub_font: 'Heebo Bold', sub_outline: 0, sub_shadow: 6, sub_box: false, sub_box_mode: 'dark', sub_color: 'white', sub_hl: false, sub_size: 66, sub_pos: 0.86 }],
];
const SUB_ANIMS = [['none', 'בלי'], ['fade', 'הופעה רכה'], ['pop', 'קפיצה'], ['bounce', 'קפיצה גדולה'], ['slide', 'החלקה מלמטה'], ['words', 'מילה אחרי מילה']];
function wordTimes(sub) {
  const words = sub.text.split(/\s+/).filter(Boolean); if (!words.length) return [];
  const w = words.map(x => x.length + 1), tot = w.reduce((a, b) => a + b, 0), dur = Math.max(0.01, sub.end - sub.start);
  let acc = 0; return words.map((x, i) => { const a = sub.start + dur * acc / tot; acc += w[i]; return [x, a, sub.start + dur * acc / tot]; });
}
function hlColor(col) { const h = (col || '#ffffff').replace('#', ''); const [r, g, b] = [0, 2, 4].map(i => parseInt(h.substr(i, 2), 16)); return Math.min(r, g, b) > 200 ? '#FFD84D' : '#' + h; }
function subLook(set, sub, col, sc, t) {
  const o = Math.max(0, (set.sub_outline || 0) * sc), sh = (set.sub_shadow || 0) * sc;
  const text = set.sub_color === 'white' ? '#fff' : set.sub_color === 'custom' ? (set.sub_fg || '#fff') : col;
  const css = { fontSize: (set.sub_size * sc) + 'px', ...fontCSS(set.sub_font || 'Heebo ExtraBold'), color: text, textShadow: 'none' };
  if (set.sub_box) {
    const bg = set.sub_box_mode === 'speaker' ? col : set.sub_box_mode === 'custom' ? (set.sub_box_col || '#000') : '#000000bf', fg = set.sub_box_mode === 'speaker' ? '#111' : text;
    return { css, html: `<span style="background:${bg};color:${fg};padding:.04em .32em .1em;border-radius:.18em;box-decoration-break:clone;-webkit-box-decoration-break:clone">${esc(sub.text)}</span>` };
  }
  const oc = set.sub_ol_col || '#000';
  const ring = o ? [...Array(12)].map((_, k) => { const a = k / 12 * Math.PI * 2; return `${(Math.cos(a) * o).toFixed(1)}px ${(Math.sin(a) * o).toFixed(1)}px 0 ${oc}`; }) : [];
  if (sh) ring.push(`0 ${(sh * 0.6).toFixed(1)}px ${(sh * 1.6).toFixed(1)}px #000d`);
  css.textShadow = ring.join(',') || 'none';
  const an = sub.anim || set.sub_anim;
  if (set.sub_hl || an === 'words') {
    const hc = set.sub_hl_col || hlColor(col);
    const ws = wordTimes(sub);
    let i = ws.findIndex(w => t < w[2]); if (i < 0) i = ws.length - 1;
    return { css, html: ws.map((w, k) => an === 'words' && k > i ? `<span style="visibility:hidden">${esc(w[0])}</span>` : set.sub_hl && k === i ? `<span style="color:${hc}">${esc(w[0])}</span>` : esc(w[0])).join(' ') };
  }
  return { css, html: esc(sub.text) };
}
function presetCard([id, label, v], set, sp) {
  const look = subLook({ ...set, ...v, sub_size: v.sub_size * 0.22, sub_outline: v.sub_outline * 0.4, sub_shadow: v.sub_shadow * 0.4 }, { start: 0, end: 1, text: 'ככה זה נראה' }, sp?.color || '#FFD84D', 1, 0.2);
  const st = Object.entries(look.css).map(([k, x]) => k.replace(/[A-Z]/g, m => '-' + m.toLowerCase()) + ':' + x).join(';');
  return `<button class="pcard ${set.sub_preset === id ? 'on' : ''}" data-preset="${id}"><div class="pv"><span style="${st}">${look.html}</span></div><b>${label}</b></button>`;
}

function camSave(c) {
  saveP({ cameras: [{ id: c.id, fx: c.fx ?? 0.5, fy: c.fy ?? 0.4, cz: c.cz || 1, face: c.face || null }] });
  $$(`[data-focus="${c.id}"]`).forEach(r => { const v = r.dataset.k === 'cz' ? (c.cz || 1) : (c[r.dataset.k] ?? (r.dataset.k === 'fx' ? 0.5 : 0.4)); r.value = v; r.nextElementSibling.textContent = Math.round(v * 100) + '%'; });
}
function segAt(segs, t) {
  let lo = 0, hi = segs.length - 1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (segs[m].end <= t) lo = m + 1; else if (segs[m].start > t) hi = m - 1; else return segs[m]; }
  return segs[segs.length - 1];
}
function segIndex(t) { const s = S.p.segments; for (let i = 0; i < s.length; i++) if (t < s[i].end) return i; return s.length - 1; }
function splitCams(p) { const out = []; for (const sp of p.speakers) { const c = p.cameras.find(c => c.speaker === sp.id); if (c && !out.includes(c.id)) out.push(c.id); } return out; }
function shotList(p) {
  const L = p.cameras.map((c, i) => ({ id: c.id, label: c.name, sub: spkName(c.speaker), color: PAL[i % PAL.length] }));
  if (splitCams(p).length >= 2) L.push({ id: 'split', label: 'מסך מפוצל', sub: 'כולם', color: SPLIT_COLOR });
  return L;
}
function shotColor(id) { if (id === 'split') return SPLIT_COLOR; const i = S.p.cameras.findIndex(c => c.id === id); return PAL[(i < 0 ? 0 : i) % PAL.length]; }
function shotName(id) { return id === 'split' ? 'מפוצל' : (S.p.cameras.find(c => c.id === id)?.name || '?'); }
function spkColor(sid) {
  if (sid === 'both') return '#80869a';
  const c = S.p.cameras.find(c => c.speaker === sid); if (c) return shotColor(c.id);
  const i = S.p.speakers.findIndex(s => s.id === sid); return PAL[(i + 3) % PAL.length];
}

/* ---------------- transport ---------------- */
function transportHTML() {
  return `<div class="transport">
    <div class="tcd" id="tcode">00:00:00:00</div>
    <div class="ctl"><button class="btn ghost" id="tStart" title="להתחלה (Home)">${ICON.start}</button><button class="btn ghost" id="tBack" title="5 שנ׳ אחורה">${ICON.back}</button>
      <button class="btn play" id="playBtn" title="ניגון (רווח)">${ICON.play}</button>
      <button class="btn ghost" id="tFwd" title="5 שנ׳ קדימה">${ICON.fwd}</button><button class="btn ghost" id="tEnd" title="לסוף (End)">${ICON.end}</button></div>
    <div class="rt" id="tright"></div></div>`;
}
function bindTransport() {
  const P = S.player;
  $('#playBtn').onclick = () => P.toggle();
  $('#tBack').onclick = () => P.seekT(P.T - 5); $('#tFwd').onclick = () => P.seekT(P.T + 5);
  $('#tStart').onclick = () => P.seekT(0); $('#tEnd').onclick = () => P.seekT(P.dur);
  let lastPlaying = null, lastIO = '';
  P.cbs.push(t => {
    $('#tcode').innerHTML = tc(P.T) + ` <span>/ ${tc(P.dur, false)}</span>`;
    if (P.playing !== lastPlaying) { lastPlaying = P.playing; $('#playBtn').innerHTML = P.playing ? ICON.pause : ICON.play; }
    const io = `${S.inT}|${S.outT}`;
    if (io !== lastIO) { lastIO = io; $('#tright').innerHTML = (S.inT != null || S.outT != null) ? `IN <b>${tc(S.inT ?? 0)}</b> OUT <b>${tc(S.outT ?? P.dur)}</b>` : ''; }
  });
}

/* ---------------- timeline ---------------- */
const TL = { ruler: 26, shotY: 34, shotH: 58, lanes: [], laneH: 30, gfxY: 100, gfxH: 20, actY: 128, actH: 20, subY: 156, subH: 34, audY: 198, audH: 34, audGap: 42, H: 198, rows: [], pod: true };
/* rows of the timeline, top to bottom: extra video tracks (highest first), V1, the podcast lanes
   (graphics, speakers, subtitles, microphones) when there is a podcast, then the audio tracks */
function tlLayout(p) {
  const t = tlOf(p), v = TL.vz = Math.max(0.6, Math.min(2.5, +localStorage.ps_vz || 1)), H = n => Math.round(n * v);  // vertical zoom
  TL.laneH = H(30); TL.subH = H(34); TL.audH = H(34); TL.audGap = TL.audH + 8;
  let y = 34; TL.rows = [];
  for (const tr of t.tracks.filter(x => x.kind === 'video' && x.id !== 'V1').reverse()) { TL.rows.push({ id: tr.id, kind: 'video', y, h: H(40) }); y += H(40) + 8; }
  TL.lanes = p.sync && p.cameras.length >= 2 && !p.settings.cam_lanes_off ? shotList(p).map(s => s.id) : [];
  TL.shotH = TL.lanes.length ? 18 + TL.lanes.length * (TL.laneH + 4) - 4 : H(58);
  TL.shotY = y; TL.rows.push({ id: 'V1', kind: 'video', y, h: TL.shotH, main: true }); y += TL.shotH + 8;
  TL.pod = !!p.sync;
  if (TL.pod) { TL.gfxY = y; y += 28; TL.actY = y; y += 28; TL.subY = y; y += TL.subH + 8; TL.audY = y; y += audTracks(p).length * TL.audGap; }
  else TL.gfxY = TL.actY = TL.subY = TL.audY = -9999;
  for (const tr of t.tracks.filter(x => x.kind === 'audio')) { TL.rows.push({ id: tr.id, kind: 'audio', y, h: H(44) }); y += H(44) + 8; }
  TL.H = Math.max(y + 2, 120);
}
/* each camera gets its own lane (row) under V1: a shot is drawn in its camera's lane */
/* vertical zoom of the timeline: track heights x v (0.6 - 2.5), remembered */
function setVZ(v) {
  v = Math.max(0.6, Math.min(2.5, v)); localStorage.ps_vz = v.toFixed(3);
  const r = $('#tlvz'); if (r) r.value = Math.round(v * 100);
  if (S.tl) { S.tl.relayout(); S.tl.draw(); }
}
function laneY(shot) { return TL.shotY + 18 + Math.max(0, TL.lanes.indexOf(shot)) * (TL.laneH + 4); }
function laneAt(y) { if (!TL.lanes.length || y < TL.shotY + 16) return null; const k = Math.floor((y - TL.shotY - 18 + 2) / (TL.laneH + 4)); return TL.lanes[Math.max(0, Math.min(TL.lanes.length - 1, k))]; }
/* audio tracks shown on the timeline: the imported audio files (or the camera that carries the reference sound) */
/* one row per microphone: each mapped channel of a multichannel file gets its own row */
function audTracks(p) {
  const out = [];
  for (const a of p.audio) {
    const cm = a.ch_muted || [], mapped = (a.channel_map || []).map((sid, ch) => [sid, ch]).filter(([sid]) => sid);
    if (mapped.length) for (const [sid, ch] of mapped) out.push({ a, ch, sid, key: a.id + ':' + ch, name: spkName(sid), sub: `CH ${ch + 1}`, muted: !!(a.muted || cm[ch]), color: spkColor(sid) });
    else out.push({ a, ch: -1, key: a.id, name: a.name, sub: '', muted: !!a.muted, color: '#2f8a7e' });
  }
  return out;
}
const CLIPCOL = { video: '#3c5f8f', image: '#7a5aa6', audio: '#2f8a7e', text: '#9a6b1f' };
const cssv = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
/* Two time spaces: X()/Tx() are timeline time (ruler, clips, playhead). tToX()/xToT() are podcast time inside the
   podcast piece being drawn or edited (this.map = that piece's start, in and speed), so the classic lanes work unchanged. */
class Timeline {
  constructor(host, player) {
    this.player = player; this.p = S.p; this.map = null;
    tlLayout(this.p);
    host.innerHTML = `<div class="tl"><div class="tlh"></div>
      <div class="tlscroll"><div class="sp"></div><canvas></canvas></div></div>`;
    this.hd = $('.tlh', host);
    this.sc = $('.tlscroll', host); this.cv = $('canvas', host); this.spc = $('.sp', host);
    this.cv.style.position = 'absolute'; this.cv.style.top = '0';
    this.zoom = 1; this.sel = -1; this.subSel = -1; this.clipSel = null; this.msel = new Set(); this.subMulti = new Set(); this.actSel = null; this.imgs = {};
    this.sizeRows(); this.head();
    this.resize();
    this.sc.onscroll = () => { this.cv.style.left = this.sc.scrollLeft + 'px'; this.draw(); };
    new ResizeObserver(() => this.resize()).observe(this.sc);
    this.cv.onmousedown = e => this.down(e);
    this.cv.onmousemove = e => this.hover(e);
    this.cv.oncontextmenu = e => { const r = this.micAt(e.offsetY); if (r) { e.preventDefault(); return micMenu(r, e.clientX, e.clientY); } if (this.withPod(e.offsetX, () => this.actMenu(e) || this.gfxMenu(e))) return; this.clipMenu(e); };
    this.cv.ondblclick = e => { if (e.offsetY < TL.ruler && this.markerHit(e.offsetX)) return editMarker(this.markerHit(e.offsetX)); this.withPod(e.offsetX, async () => {
      if (!this.inSubs(e.offsetY)) return; const h = this.subHit(e.offsetX); if (!h) return;
      const s = this.p.subtitles[h[0]]; const v = await modal({ title: 'עריכת כתובית', text: `${tc(s.start)} – ${tc(s.end)}`, input: s.text, ok: 'שמירה' });
      if (v == null || v === s.text) return; pushUndo(); s.text = v; saveSubs(); this.player.subKey = ''; this.player.frame(true); this.draw();
    }); };
    this.cv.addEventListener('wheel', e => { if ((e.ctrlKey || e.metaKey || e.altKey) && e.shiftKey) { e.preventDefault(); setVZ(TL.vz * (e.deltaY < 0 ? 1.15 : 0.87)); } else if (e.ctrlKey || e.metaKey || e.altKey) { e.preventDefault(); this.setZoom(this.zoom * (e.deltaY < 0 ? 1.25 : 0.8), e); } else if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { e.preventDefault(); this.sc.scrollLeft += e.deltaY; } }, { passive: false });
    this.cv.ondragover = e => { e.preventDefault(); this.dropAt = [e.offsetX, e.offsetY]; this.draw(); };
    this.cv.ondragleave = () => { this.dropAt = null; this.draw(); };
    this.cv.ondrop = e => { e.preventDefault(); this.dropAt = null; this.drop(e); };
    player.cbs.push(() => {  // repaint for the playhead only when it moved (the player ticks every frame, even paused)
      const T = this.player.T; if (T === this._lastT && !this.player.playing) return;
      this._lastT = T; this.follow(T); this.draw();
    });
  }
  sizeRows() {
    this.H = TL.H;
    this.hd.style.height = TL.H + 'px'; this.sc.style.height = TL.H + 'px'; this.spc.style.height = TL.H + 'px';
  }
  /* tracks were added / removed */
  relayout() { tlLayout(this.p); this.sizeRows(); this.head(); this.resize(); }
  /* track headers: name + hide / mute / delete, like a video editor */
  head() {
    const p = this.p, set = p.settings;
    const btn = (act, on, iconOn, iconOff, tip, danger) => `<button class="tb ${on ? '' : 'off'} ${danger ? 'danger' : ''}" data-tr="${act}" title="${tip}">${on ? iconOn : iconOff}</button>`;
    const fxb = (act, on, tip) => `<button class="tb ${on ? 'fxon' : ''}" data-tr="${act}" title="${tip}${on ? ' (פעילים)' : ''}">${ICON.fx}</button>`;
    const row = (y, h, icon, name, code, btns) => `<div style="top:${y - 3}px;height:${h + 6}px">${icon}<span class="tn">${name}</span><em>${code}</em><span class="tbs">${btns}</span></div>`;
    let h = `<div style="top:0;height:${TL.ruler}px"></div>`;
    for (const r of TL.rows) {
      const vbtn = btn('video', !set.video_off, ICON.eye, ICON.eyeoff, set.video_off ? 'הצגת הווידאו' : 'הסתרת הווידאו (מסך שחור, הסאונד נשאר)');
      if (r.main && TL.lanes.length) {
        h += `<div class="lanehd" style="top:${r.y - 3}px;height:20px">${ICON.film}<span class="tn">מצלמות</span><em>V1</em><span class="tbs">${vbtn}${btn('v1del', true, ICON.trash, ICON.trash, 'מחיקת כל מה שבערוץ הווידאו הראשי', 1)}</span></div>`;
        h += TL.lanes.map((id, k) => `<div class="lane" style="top:${laneY(id) - 2}px;height:${TL.laneH + 4}px" title="גוררים שוט למעלה או למטה כדי להחליף מצלמה"><i class="tdot" style="background:${shotColor(id)}"></i><span class="tn">${esc(shotName(id))}</span><em>C${k + 1}</em></div>`).join('');
        continue;
      }
      const v1del = btn('v1del', true, ICON.trash, ICON.trash, 'מחיקת כל מה שבערוץ הווידאו הראשי', 1);
      if (r.main && isAudio(p)) { const m = !!trackOf(p, 'V1')?.muted; h += row(r.y, TL.shotH, ICON.mic, 'הקלטה', 'ראשי', btn('tmute:V1', !m, ICON.vol, ICON.voloff, m ? 'החזרת הסאונד' : 'השתקת הערוץ') + btn('v1del', true, ICON.trash, ICON.trash, 'מחיקת כל מה שבערוץ הראשי', 1)); continue; }
      if (r.main) { h += row(r.y, TL.shotH, ICON.film, 'וידאו', 'V1', vbtn + v1del); continue; }
      const tr = trackOf(p, r.id), vid = r.kind === 'video';
      h += row(r.y, r.h, vid ? ICON.photo : ICON.wave, vid ? 'שכבה' : 'אודיו', r.id,
        (vid ? btn('hide:' + r.id, !tr.hidden, ICON.eye, ICON.eyeoff, tr.hidden ? 'הצגת הערוץ' : 'הסתרת הערוץ') : fxb('tfx:' + r.id, fxSig(tr.fx), 'אפקטים (VST) על הערוץ') + btn('tmute:' + r.id, !tr.muted, ICON.vol, ICON.voloff, tr.muted ? 'החזרת הסאונד' : 'השתקת הערוץ'))
        + btn('tdel:' + r.id, true, ICON.trash, ICON.trash, 'מחיקת הערוץ', 1));
    }
    if (TL.pod) h += row(TL.gfxY, TL.gfxH, ICON.type, 'גרפיקה', 'G', btn('gfx', !set.gfx_off, ICON.eye, ICON.eyeoff, set.gfx_off ? 'הצגת הגרפיקה' : 'הסתרת הגרפיקה') + btn('gfxdel', true, ICON.trash, ICON.trash, 'מחיקת כל הגרפיקה', 1))
      + row(TL.actY, TL.actH, ICON.users, 'דוברים', 'SP', '')
      + row(TL.subY, TL.subH, ICON.cc, 'כתוביות', 'ST', btn('subs', !!set.sub_enabled, ICON.eye, ICON.eyeoff, set.sub_enabled ? 'הסתרת הכתוביות' : 'הצגת הכתוביות') + btn('subdel', true, ICON.trash, ICON.trash, 'מחיקת כל הכתוביות', 1))
      + audTracks(p).map((r, k) => row(TL.audY + k * TL.audGap, TL.audH, `<i class="tdot" style="background:${r.color}"></i>`, esc(r.name) + (r.sub ? `<small>${r.sub}</small>` : ''), 'M' + (k + 1), fxb('micfx:' + k, fxSig((r.a.fx || {})[r.ch]), 'אפקטים (VST) על המיקרופון') + btn('micedit:' + k, true, ICON.cut, ICON.cut, 'עריכת האודיו של המיקרופון (פיצול, חיתוך, פיצול סטריאו)') + btn('mute:' + r.key, !r.muted, ICON.vol, ICON.voloff, r.muted ? 'החזרת הסאונד של המיקרופון' : 'השתקת המיקרופון') + btn('micdel:' + k, true, ICON.trash, ICON.trash, 'מחיקת ערוץ האודיו', 1))).join('');
    this.hd.innerHTML = h;
    this.loadWaves();
    $$('[data-tr]', this.hd).forEach(b => b.onclick = e => {
      if (b.dataset.tr.startsWith('micdel:')) { const r = audTracks(p)[+b.dataset.tr.slice(7)]; return r && micDelete(r); }
      if (b.dataset.tr.startsWith('micfx:')) { const r = audTracks(p)[+b.dataset.tr.slice(6)]; return r && fxPanel(`mic:${r.a.id}:${r.ch}`); }
      if (b.dataset.tr.startsWith('tfx:')) return fxPanel('track:' + b.dataset.tr.slice(4));
      if (b.dataset.tr.startsWith('micedit:')) { const r = audTracks(p)[+b.dataset.tr.slice(8)], q = b.getBoundingClientRect(); return r && micMenu(r, q.left, q.bottom + 4); }
      this.trackAct(b.dataset.tr);
    });
  }
  async trackAct(a) {
    const p = this.p, set = p.settings, P = this.player;
    const redraw = () => { this.head(); P.subKey = ''; P.gfxKey = ''; P.syncSeq?.(true); P.frame(true); this.draw(); };
    if (a === 'video') { saveSet({ video_off: !set.video_off }); return redraw(); }
    if (a === 'gfx') { saveSet({ gfx_off: !set.gfx_off }); return redraw(); }
    if (a === 'subs') { saveSet({ sub_enabled: !set.sub_enabled }); return redraw(); }
    if (a.startsWith('hide:') || a.startsWith('tmute:')) {
      const [k, id] = a.split(':'), tr = trackOf(p, id); if (!tr) return;
      pushUndo(); if (k === 'hide') tr.hidden = !tr.hidden; else tr.muted = !tr.muted; saveTL(); return redraw();
    }
    if (a === 'v1del') {
      const n = tlOf(p).clips.filter(c => c.track === 'V1').length;
      if (!n) return toast('הערוץ הראשי כבר ריק');
      if (!await ask('ניקוי הערוץ הראשי', `${n === 1 ? 'הקליפ' : `כל ${n} הקליפים`} בערוץ V1 יימחקו. הערוץ עצמו נשאר (הוא הערוץ הראשי). אפשר לבטל עם Ctrl+Z.`, 'מחיקה', true)) return;
      tlEdit(() => { const t = tlOf(p); t.clips = t.clips.filter(c => c.track !== 'V1'); }, true); return;
    }
    if (a.startsWith('tdel:')) {
      const id = a.slice(5), n = tlOf(p).clips.filter(c => c.track === id).length;
      if (n && !await ask('מחיקת ערוץ', `${n} קליפים בערוץ ${id} יימחקו. אפשר לבטל עם Ctrl+Z.`, 'מחיקה', true)) return;
      tlEdit(() => { const t = tlOf(p); t.tracks = t.tracks.filter(x => x.id !== id); }, true); return;
    }
    if (a === 'gfxdel') {
      if (!(p.graphics || []).length && !set.spk_on) return toast('אין גרפיקה למחוק');
      if (!await ask('מחיקת שכבת הגרפיקה', 'כל הכיתובים, התגיות וכרטיסי הדוברים יימחקו. אפשר לבטל עם Ctrl+Z.', 'מחיקה', true)) return;
      pushUndo(); p.graphics = []; saveGfx(); if (set.spk_on) saveSet({ spk_on: false }); return redraw();
    }
    if (a === 'subdel') {
      if (!p.subtitles.length) return toast('אין כתוביות למחוק');
      if (!await ask('מחיקת שכבת הכתוביות', `כל ${p.subtitles.length} הכתוביות יימחקו. אפשר לבטל עם Ctrl+Z.`, 'מחיקה', true)) return;
      pushUndo(); p.subtitles = []; saveSubs(); return redraw();
    }
    if (a.startsWith('mute:')) {
      const rows = audTracks(p), r = rows.find(x => x.key === a.slice(5)); if (!r) return;
      const t = r.a, patch = { id: t.id };
      if (r.ch < 0) { t.muted = patch.muted = !t.muted; }
      else { const cm = (t.ch_muted || []).slice(); while (cm.length <= r.ch) cm.push(false); cm[r.ch] = !cm[r.ch]; t.ch_muted = patch.ch_muted = cm; if (t.muted) t.muted = patch.muted = false; }
      this.head(); this.draw();
      const now = audTracks(p).find(x => x.key === r.key).muted;
      try { await api('/api/projects/' + p.id, 'PATCH', { audio: [patch] }); await api(`/api/projects/${p.id}/run`, 'POST', { steps: ['mix'] }); pollJobs(); toast(now ? `${r.name} הושתק. מעדכן את הסאונד…` : `${r.name} חזר. מעדכן את הסאונד…`); } catch (e) { toast(e.message); }
    }
  }
  /* waveform of every microphone row and every audio clip (cached on the server) */
  loadWaves() {
    this.waves = this.waves || {};
    const get = (key, mid, ch) => {
      if (this.waves[key] !== undefined) return; this.waves[key] = null;
      api(`/api/projects/${this.p.id}/waveform?mid=${mid}&rate=50&ch=${ch}`).then(w => { this.waves[key] = w; this.draw(); }).catch(() => { });
    };
    if (TL.pod) for (const r of audTracks(this.p)) get(r.key, r.a.id, r.ch);
    for (const c of tlOf(this.p).clips) { const it = libItem(this.p, c.src); if (it && it.has_audio) get('lib:' + it.id, it.id, -1); }
  }
  thumb(it) {
    if (!it.thumb) return null;
    let im = this.imgs[it.id];
    if (!im) { im = this.imgs[it.id] = new Image(); im.onload = () => this.draw(); im.src = `/files/${this.p.id}/${it.thumb}`; }
    return im.complete && im.naturalWidth ? im : null;
  }
  get dur() { return this._fixDur || Math.max(4, tlDur(this.p) * 1.04 + 1); }  // frozen while dragging, so the scale stays put
  get pps() { return ((this._cw ||= this.sc.clientWidth) / this.dur) * this.zoom; }  // clientWidth forces a layout: read it on resize only
  resize() {
    const dpr = window.devicePixelRatio || 1; this.W = this._cw = this.sc.clientWidth; if (!this.W) return;
    this.cv.width = this.W * dpr; this.cv.height = this.H * dpr; this.cv.style.width = this.W + 'px'; this.cv.style.height = this.H + 'px';
    this.ctx = this.cv.getContext('2d'); this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.spc.style.width = Math.max(this.W, this.dur * this.pps) + 'px'; this.draw();
  }
  setZoom(z, e) {
    const x = e ? e.offsetX : this.W / 2, t = this.Tx(x);
    this.zoom = Math.max(1, Math.min(400, z)); this.spc.style.width = (this.dur * this.pps) + 'px';
    this.sc.scrollLeft = t * this.pps - x; this.cv.style.left = this.sc.scrollLeft + 'px'; this.draw();
    const zr = $('#tlzoom'); if (zr) zr.value = Math.log(this.zoom) / Math.log(400) * 100;
  }
  X(T) { return T * this.pps - (this._sl ?? this.sc.scrollLeft); }  // _sl: read once per paint
  Tx(x) { return (x + (this._sl ?? this.sc.scrollLeft)) / this.pps; }
  xToT(x) { const m = this.map, T = this.Tx(x); return m ? m.i + (T - m.s) * m.k : T; }
  tToX(t) { const m = this.map; return this.X(m ? m.s + (t - m.i) / m.k : t); }
  follow(T) { if (!this.player.playing) return; const x = this.X(T); if (x > this.W * 0.9 || x < 0) this.sc.scrollLeft = T * this.pps - this.W * 0.1; }
  podAtX(x) { const c = clipAt(this.p, 'V1', this.Tx(x)); return c && c.src === 'pod' && !c.frz ? c : null; }
  /* run fn with the podcast-time mapping of the piece under x (nothing when x is not over the podcast) */
  withPod(x, fn) { const c = this.podAtX(x); if (!c) return false; this.map = pmap(c); try { return fn(); } finally { this.map = null; } }
  micAt(y) { if (!TL.pod) return null; const k = Math.floor((y - TL.audY + 4) / TL.audGap), AT = audTracks(this.p); return k >= 0 && k < AT.length && y >= TL.audY + k * TL.audGap - 4 && y <= TL.audY + k * TL.audGap + TL.audH + 4 ? AT[k] : null; }
  rowAt(y) { return TL.rows.find(r => y >= r.y - 4 && y <= r.y + r.h + 4); }
  inShots(y) { return y >= TL.shotY && y <= TL.shotY + TL.shotH; }
  boundaryAt(x) { const s = this.p.segments; for (let i = 1; i < s.length; i++) if (Math.abs(this.tToX(s[i].start) - x) < 5) return i; return -1; }
  inSubs(y) { return y >= TL.subY - 2 && y <= TL.subY + TL.subH + 2; }
  inAct(y) { return y >= TL.actY - 3 && y <= TL.actY + TL.actH + 3; }
  inGfx(y) { return y >= TL.gfxY - 3 && y <= TL.gfxY + TL.gfxH + 3; }
  /* a graphic on the graphics lane (inside a podcast piece): [graphic, 'start' | 'end' | 'move'] */
  gfxHit(x) {
    const t = this.xToT(x), gs = this.p.graphics || [];
    for (const g of gs.slice().reverse()) {
      const a = this.tToX(g.start), b = this.tToX(g.end);
      if (x < a - 6 || x > b + 6) continue;
      if (b - a > 14 && Math.abs(x - a) <= 6) return [g, 'start'];
      if (b - a > 14 && Math.abs(x - b) <= 6) return [g, 'end'];
      if (t >= g.start && t <= g.end) return [g, 'move'];
    }
    return null;
  }
  dragGfx(g, mode, e, loc) {
    const o = { ...g }, t0 = loc(e), dur = podDur(this.p);
    let moved = false;
    this.gSel = g.id; S.gfxSel = g.id; this.actSel = null; this.subSel = -1; this.sel = -1; this.selClip(null); refreshShotRows();
    const r2 = v => Math.round(v * 100) / 100;
    const move = ev => {
      const d = loc(ev) - t0; if (!moved && Math.abs(d * this.pps) < 3) return;
      if (!moved) { pushUndo(); moved = true; this.cv.style.cursor = mode === 'move' ? 'grabbing' : 'ew-resize'; }
      if (mode === 'start') g.start = r2(Math.max(0, Math.min(o.end - 0.3, o.start + d)));
      else if (mode === 'end') g.end = r2(Math.min(dur, Math.max(o.start + 0.3, o.end + d)));
      else { const len = o.end - o.start, st = Math.max(0, Math.min(dur - len, o.start + d)); g.start = r2(st); g.end = r2(st + len); }
      this.player.gfxKey = ''; this.player.seek(mode === 'end' ? g.end - 0.1 : g.start + 0.3); this.draw();
    };
    const up = () => { removeEventListener('mousemove', move); removeEventListener('mouseup', up); this.cv.style.cursor = ''; if (moved) { this.p.graphics.sort((a, b) => a.start - b.start); saveGfx(); } else this.player.seek(t0); this.draw(); };
    addEventListener('mousemove', move); addEventListener('mouseup', up);
  }
  gfxMenu(e) {
    if (!this.inGfx(e.offsetY)) return false;
    const h = this.gfxHit(e.offsetX); if (!h) return false;
    e.preventDefault();
    const g = h[0]; this.gSel = g.id; S.gfxSel = g.id; this.actSel = null; this.draw();
    this.player.seek(this.xToT(e.offsetX));
    closeFloat();
    const m = document.createElement('div'); m.className = 'menu float cmenu'; m.style.cssText = `display:block;position:fixed;left:${e.clientX}px;top:${e.clientY}px`;
    m.innerHTML = `<div class="dim" style="font-size:calc(11.5px*var(--fk));padding:4px 10px 6px" dir="auto">${esc((g.text || '').split('\n')[0])}</div>
      <button data-m="split">${ICON.cut}<span>פיצול בנקודת הניגון</span><kbd>B</kbd></button><button data-m="dup">${ICON.copy}<span>שכפול</span></button><button data-m="del">${ICON.trash}<span>מחיקה</span><kbd>Del</kbd></button>`;
    document.body.appendChild(m);
    m.onclick = ev => { const b = ev.target.closest('[data-m]'); if (!b) return; closeFloat(); ({ split: splitGfx, del: deleteGfx, dup: () => { pushUndo(); const c = { ...g, id: 'g' + Math.random().toString(36).slice(2, 8), start: g.end, end: Math.min(podDur(this.p), g.end + (g.end - g.start)) }; this.p.graphics.push(c); this.p.graphics.sort((a, b) => a.start - b.start); this.gSel = c.id; saveGfx(); this.draw(); this.player.gfxKey = ''; this.player.frame(true); } })[b.dataset.m](); };
    return true;
  }
  /* a clip edge under x on a row: [clip, 'in' | 'out'] (left of a boundary = end of the left clip) */
  edgeHit(rowId, x) {
    for (const c of tlOf(this.p).clips) {
      if (c.track !== rowId) continue;
      const a = this.X(c.start), b = this.X(c.start + clipLen(c));
      if (b - a < 16) continue;
      if (x - b >= -7 && x - b <= 2) return [c, 'out'];
      if (x - a >= -2 && x - a <= 7) return [c, 'in'];
    }
    return null;
  }
  subHit(x) {
    const subs = this.p.subtitles, t = this.xToT(x);
    for (let i = 0; i < subs.length; i++) {
      const a = this.tToX(subs[i].start), b = this.tToX(subs[i].end);
      if (x < a - 6 || x > b + 6) continue;
      if (b - a > 14 && Math.abs(x - a) <= 6) return [i, 'start'];
      if (b - a > 14 && Math.abs(x - b) <= 6) return [i, 'end'];
      if (t >= subs[i].start && t <= subs[i].end) return [i, 'move'];
    }
    return null;
  }
  runs() {
    const act = this.p.activity; if (!act) return [];
    if (this._runsFor === act.labels && this._runs) return this._runs;
    const L = act.labels, out = []; let st = 0;
    for (let i = 1; i <= L.length; i++) if (i === L.length || L[i] !== L[st]) { out.push({ a: st, b: i, l: L[st] }); st = i; }
    this._runsFor = L; return (this._runs = out);
  }
  actBoundary(x) { const act = this.p.activity; if (!act) return -1; const r = this.runs(); for (let k = 1; k < r.length; k++) if (Math.abs(this.tToX(r[k].a * act.hop) - x) < 5) return k; return -1; }
  hover(e) {
    const x = e.offsetX, y = e.offsetY; let c = 'default';
    const row = this.rowAt(y);
    if (row) {
      const hit = clipAt(this.p, row.id, this.Tx(x));
      if (this.edgeHit(row.id, x)) c = 'ew-resize';
      else if (hit && (hit.src !== 'pod' || y < row.y + 17)) c = 'grab';
      else if (hit && this.withPod(x, () => this.inShots(y) && this.boundaryAt(x) > 0)) c = 'ew-resize';
    } else this.withPod(x, () => {
      if (this.inSubs(y)) { const h = this.subHit(x); c = h ? (h[1] === 'move' ? 'grab' : 'ew-resize') : 'default'; }
      else if (this.inAct(y) && this.actBoundary(x) > 0) c = 'ew-resize';
      else if (this.inGfx(y)) { const h = this.gfxHit(x); c = h ? (h[1] === 'move' ? 'grab' : 'ew-resize') : 'default'; }
    });
    this.cv.style.cursor = c;
  }
  dragSub(i, mode, e, loc) {
    const subs = this.p.subtitles, s = subs[i], o = { ...s }, t0 = loc(e), dur = podDur(this.p);
    const prevEnd = subs[i - 1] ? subs[i - 1].end : 0, nextStart = subs[i + 1] ? subs[i + 1].start : dur;
    let moved = false;
    this.subSel = i; this.sel = -1; this.selClip(null); refreshShotRows();
    const r2 = v => Math.round(v * 100) / 100;
    const move = ev => {
      const d = loc(ev) - t0; if (!moved && Math.abs(d * this.pps) < 3) return;
      if (!moved) { pushUndo(); moved = true; this.cv.style.cursor = mode === 'move' ? 'grabbing' : 'ew-resize'; }
      if (mode === 'start') s.start = r2(Math.max(prevEnd, Math.min(o.end - 0.1, o.start + d)));
      else if (mode === 'end') s.end = r2(Math.min(nextStart, Math.max(o.start + 0.1, o.end + d)));
      else { const len = o.end - o.start; const st = Math.max(prevEnd, Math.min(nextStart - len, o.start + d)); s.start = r2(st); s.end = r2(st + len); }
      this.player.subKey = ''; this.player.seek(mode === 'end' ? s.end - 0.05 : s.start + 0.01);
    };
    const up = () => { removeEventListener('mousemove', move); removeEventListener('mouseup', up); if (moved) saveSubs(); else this.player.seek(t0); this.draw(); };
    addEventListener('mousemove', move); addEventListener('mouseup', up);
  }
  dragAct(k, e, loc) {
    const act = this.p.activity, r = this.runs(), hop = act.hop, orig = act.labels.slice();
    const lo = r[k - 1].a + 1, hi = r[k].b - 1, bi = r[k].a, left = r[k - 1].l, right = r[k].l;
    let moved = false;
    const move = ev => {
      const ni = Math.max(lo, Math.min(hi, Math.round(loc(ev) / hop)));
      if (!moved) { if (ni === bi) return; pushUndo(); moved = true; }
      const L = orig.slice();
      if (ni < bi) L.fill(right, ni, bi); else L.fill(left, bi, ni);
      act.labels = L; this.player.seek(ni * hop); this.draw();
    };
    const up = () => { removeEventListener('mousemove', move); removeEventListener('mouseup', up); if (moved) { saveAct(); spkEdited(); } };
    addEventListener('mousemove', move); addEventListener('mouseup', up);
  }
  actMenu(e) {
    const act = this.p.activity; if (!act || !this.inAct(e.offsetY)) return false;
    const i = Math.floor(this.xToT(e.offsetX) / act.hop), run = this.runs().find(r => i >= r.a && i < r.b); if (!run) return false;
    e.preventDefault();
    const opts = [...this.p.speakers.map(sp => [sp.id, sp.name, sp.color]), ['both', 'שניהם יחד', SPLIT_COLOR], ['', 'מחיקת הסימון (אף אחד לא מדבר)', '#3a4256']];
    closeFloat();
    const m = document.createElement('div'); m.className = 'menu float'; m.style.cssText = `display:block;position:fixed;left:${e.clientX}px;top:${e.clientY - 8}px;transform:translateY(-100%)`;
    this.actSel = run.l ? { a: run.a, b: run.b } : null; this.player.seek(this.xToT(e.offsetX)); this.draw();
    m.innerHTML = `${run.l ? `<button data-split>${ICON.cut}<span>פיצול בנקודת הניגון</span><kbd>B</kbd></button>` : ''}<div class="dim" style="font-size:calc(11.5px*var(--fk));padding:4px 10px 6px"><span dir="ltr">${tcs(run.a * act.hop)}–${tcs(run.b * act.hop)}</span> · מי מדבר כאן?</div>` + opts.map(([id, n, c]) => `<button data-l="${id}"><span style="width:12px;height:12px;border-radius:4px;background:${c};flex:none"></span><span>${esc(n)}</span>${id === run.l ? ICON.check : ''}</button>`).join('');
    document.body.appendChild(m);
    m.onclick = ev => { if (ev.target.closest('[data-split]')) { closeFloat(); return splitAct(); } const b = ev.target.closest('[data-l]'); if (!b) return; closeFloat(); if (b.dataset.l === run.l) return; pushUndo(); act.labels.fill(b.dataset.l, run.a, run.b); act.labels = act.labels.slice(); saveAct(); this.draw(); spkEdited(); };
    return true;
  }
  selClip(id, keep) {
    if (!keep && this.msel.size) { this.msel.clear(); if (this.clipSel === id) { updTlInfo(); this.draw(); } }
    if (this.clipSel === id) return; this.clipSel = id; renderClipProps(); updTlInfo(); this.draw();
  }
  isSel(id) { return id === this.clipSel || this.msel.has(id); }
  selSubs() { const subs = this.p.subtitles, out = this.subSel >= 0 && subs[this.subSel] ? [subs[this.subSel]] : []; for (const x of this.subMulti) if (subs.includes(x) && !out.includes(x)) out.push(x); return out; }
  /* all selected clips (the main one first) */
  selList() { const t = tlOf(this.p); return [this.clipSel, ...this.msel].map(id => t.clips.find(c => c.id === id)).filter((c, i, a) => c && a.indexOf(c) === i); }
  /* Shift / Ctrl + click: add or remove a clip from the selection */
  toggleSel(c) {
    if (this.isSel(c.id)) {
      if (c.id === this.clipSel) { const [n] = this.msel; if (n) this.msel.delete(n); this.clipSel = n || null; } else this.msel.delete(c.id);
    } else { if (this.clipSel) this.msel.add(this.clipSel); this.clipSel = c.id; }
    renderClipProps(); updTlInfo(); this.draw();
  }
  selectClips(list) { this.msel = new Set(list.slice(1).map(c => c.id)); this.clipSel = list[0]?.id || null; renderClipProps(); updTlInfo(); this.draw(); }
  /* drag in an empty part of the tracks: a box that selects every clip it touches */
  marquee(e) {
    const r0 = this.cv.getBoundingClientRect(), x0 = e.clientX - r0.left, y0 = e.clientY - r0.top, add = e.shiftKey || e.ctrlKey || e.metaKey;
    const base = add ? this.selList() : [];
    let on = false;
    const move = ev => {
      const r = this.cv.getBoundingClientRect(), x = ev.clientX - r.left, y = ev.clientY - r.top;
      if (!on && Math.hypot(x - x0, y - y0) < 5) return;
      on = true; this.box = [Math.min(x0, x), Math.min(y0, y), Math.abs(x - x0), Math.abs(y - y0)];
      const [bx, by, bw, bh] = this.box, Ta = this.Tx(bx), Tb = this.Tx(bx + bw);
      const hit = TL.rows.filter(rw => rw.y + rw.h >= by && rw.y <= by + bh).flatMap(rw => tlOf(this.p).clips.filter(c => c.track === rw.id && c.start < Tb && c.start + clipLen(c) > Ta));
      const list = [...base, ...hit.filter(c => !base.includes(c))];
      this.msel = new Set(list.slice(1).map(c => c.id)); this.clipSel = list[0]?.id || null; this.draw();
    };
    const up = ev => {
      removeEventListener('mousemove', move); removeEventListener('mouseup', up);
      if (!on) { if (!add) { this.selClip(null); this.sel = -1; this.subSel = -1; refreshShotRows(); } const r = this.cv.getBoundingClientRect(); this.player.seekT(this.Tx(ev.clientX - r.left)); return; }
      this.box = null; renderClipProps(); updTlInfo(); this.draw();
    };
    addEventListener('mousemove', move); addEventListener('mouseup', up);
  }
  /* drag several selected clips together (upper tracks move in time, the main track keeps its order) */
  dragGroup(c, e) {
    const r0 = this.cv.getBoundingClientRect(), x0 = e.clientX, T0 = this.Tx(e.clientX - r0.left);
    const list = this.selList().filter(k => k.track !== 'V1'), o = new Map(list.map(k => [k, k.start])), ids = new Set(list.map(k => k.id));
    if (!list.length) return this.scrub(e);
    const first = Math.min(...list.map(k => k.start));
    let moved = false; this._fixDur = this.dur;
    const free = (k, s) => s >= 0 && tlOf(this.p).clips.every(q => q.track !== k.track || ids.has(q.id) || s + clipLen(k) <= q.start + 1e-4 || s >= q.start + clipLen(q) - 1e-4);
    const move = ev => {
      if (!moved && Math.abs(ev.clientX - x0) < 4) return;
      if (!moved) { pushUndo(); moved = true; this.cv.style.cursor = 'grabbing'; }
      const r = this.cv.getBoundingClientRect(); let d = Math.max(-first, this.Tx(ev.clientX - r.left) - T0);
      const s = this.snapT(o.get(c) + d, c.id); if (s !== o.get(c) + d) d = s - o.get(c);
      if (list.every(k => free(k, o.get(k) + d))) { for (const k of list) k.start = r4(o.get(k) + d); this.player.seqChanged(); this.draw(); }
    };
    const up = () => { removeEventListener('mousemove', move); removeEventListener('mouseup', up); this.cv.style.cursor = ''; this._fixDur = null; this.resize(); if (moved) { tlNorm(this.p); saveTL(); renderClipProps(); updTlInfo(); } };
    addEventListener('mousemove', move); addEventListener('mouseup', up);
  }
  /* right click: the edit menu of the clip under the mouse (it gets selected first), or of the empty timeline */
  clipMenu(e) {
    e.preventDefault();
    const row = this.rowAt(e.offsetY), T = this.Tx(e.offsetX), c = row && clipAt(this.p, row.id, T);
    if (c && !this.isSel(c.id)) this.selClip(c.id);
    this.player.seekT(Math.max(0, T));
    const n = this.selList().length, pod = c && c.src === 'pod' && !c.frz && this.p.segments.length > 1;
    const it = (act, icon, label, key, off) => `<button data-m="${act}" ${off ? 'disabled' : ''}>${icon}<span>${label}</span>${key ? `<kbd>${key}</kbd>` : ''}</button>`;
    const items = [
      c ? it('split', ICON.cut, 'פיצול בנקודה הזו', 'B') : '',
      n ? it('copy', ICON.copy, n > 1 ? `העתקה (${n})` : 'העתקה', 'Ctrl+C') : '',
      n ? it('cut', ICON.cut, 'גזירה', 'Ctrl+X') : '',
      it('paste', ICON.copy, 'הדבקה כאן', 'Ctrl+V', !S.clipboard?.length),
      n ? it('dup', ICON.plus, 'שכפול', 'Ctrl+D') : '',
      c && c.src !== 'text' && !c.frz && enhFor(this.p, c).length ? it('enh', ICON.wand, 'שיפור איכות השמע וניקוי רעשים…', '') : '',
      c && !c.frz && !isAudio(this.p) && (c.src === 'pod' || clipInfo(this.p, c).kind === 'video') ? it('frz', ICON.snow, 'הקפאת פריים', 'F') : '',
      pod ? it('shots', ICON.film, 'הפרדה לקליפים לפי השוטים', '') : '',
      n > 1 && !this.selList().every(k => k.grp && k.grp === this.selList()[0].grp) ? it('grp', ICON.link || ICON.copy, `קיבוץ (${n}) – יזוזו יחד`, 'Ctrl+G') : '',
      this.selList().some(k => k.grp) ? it('ungrp', ICON.x, 'ביטול קיבוץ', 'Ctrl+Shift+G') : '',
      c && c.src !== 'pod' && c.src !== 'text' && ['video', 'image'].includes(clipInfo(this.p, c).kind) && trackOf(this.p, c.track)?.kind !== 'audio' ? it('gkey', ICON.wand, c.key?.on ? 'ביטול הסרת המסך הירוק' : 'הסרת מסך ירוק (רקע ירוק או כחול)', '') : '',
      c && c.src !== 'pod' && c.src !== 'text' && !c.frz && clipInfo(this.p, c).kind === 'video' && (libItem(this.p, c.src)?.has_audio ?? true) && trackOf(this.p, c.track)?.kind !== 'audio' && (c.vol ?? 1) > 0 ? it('detach', ICON.mic, 'הפרדת האודיו לערוץ נפרד', '') : '',
      c && c.src === 'pod' && !isAudio(this.p) && !c.frz && !rampSegs(c) && (c.vol ?? 1) > 0 && trackOf(this.p, c.track)?.kind !== 'audio' ? it('detachp', ICON.mic, 'הפרדת האודיו לערוץ נפרד', '') : '',
      c && c.src !== 'pod' && c.src !== 'text' && c.ch == null && trackOf(this.p, c.track)?.kind === 'audio' && (libItem(this.p, c.src)?.channels ?? 2) >= 2 ? it('chs', ICON.wave, 'פיצול הסטריאו לערוצי מונו', '') : '',
      n ? it('del', ICON.trash, n > 1 ? `מחיקה (${n})` : 'מחיקה', 'Del') : '',
      '<div class="sep"></div>',
      it('mk', ICON.marker, 'סמן כאן', 'M'),
      it('snap', ICON.magnet, S.snapOn ? 'הצמדה: פעילה (לכיבוי)' : 'הצמדה: כבויה (להפעלה)', 'N'),
      it('all', ICON.check, 'בחירת כל הקליפים', 'Ctrl+A'),
    ].join('');
    closeFloat();
    const m = document.createElement('div'); m.className = 'menu float cmenu';
    m.style.cssText = `display:block;position:fixed;left:${e.clientX}px;top:${e.clientY}px`;
    m.innerHTML = items; document.body.appendChild(m);
    const r = m.getBoundingClientRect(); if (r.bottom > innerHeight - 8) m.style.top = Math.max(8, e.clientY - r.height) + 'px'; if (r.right > innerWidth - 8) m.style.left = Math.max(8, e.clientX - r.width) + 'px';
    m.onclick = ev => {
      const b = ev.target.closest('[data-m]'); if (!b || b.disabled) return; closeFloat();
      ({ split: splitClip, copy: () => copyClips(), cut: () => copyClips(true), paste: () => pasteClips(), dup: duplicateClips, frz: () => freezeFrame(), shots: () => splitShots(c), del: deleteClip, grp: groupClips, ungrp: ungroupClips, detach: () => detachAudio(c), gkey: () => greenKey(c), detachp: () => detachPod(c), enh: () => enhDlg({ clip: c }), chs: () => splitChannels(c),
        mk: toggleMarker, snap: toggleSnap, all: () => this.selectClips(tlOf(this.p).clips.slice()) })[b.dataset.m]();
    };
    return true;
  }
  markerHit(x) { return (this.p.markers || []).find(m => Math.abs(this.X(m.t) - x) <= 6); }
  /* drag a marker along the ruler; a click without moving jumps to it, double-click edits it */
  dragMarker(m, e) {
    const x0 = e.clientX, t0 = m.t; let moved = false;
    const move = ev => {
      if (!moved && Math.abs(ev.clientX - x0) < 3) return;
      if (!moved) { pushUndo(); moved = true; }
      const r = this.cv.getBoundingClientRect(); m.t = r4(Math.max(0, Math.min(tlDur(this.p), t0 + this.Tx(ev.clientX - r.left) - this.Tx(x0 - r.left)))); this.draw();
    };
    const up = () => { removeEventListener('mousemove', move); removeEventListener('mouseup', up); if (moved) saveMk(); else this.player.seekT(m.t); };
    addEventListener('mousemove', move); addEventListener('mouseup', up);
  }
  /* snap a timeline time to the playhead and to clip edges (within 8px) */
  snapT(T, skip) {
    if (!S.snapOn) return T;
    const lim = 8 / this.pps; let best = T, bd = lim;
    const cand = [this.player.T, 0, ...(this.p.markers || []).map(m => m.t)];
    for (const c of tlOf(this.p).clips) if (c.id !== skip) cand.push(c.start, c.start + clipLen(c));
    for (const v of cand) { const d = Math.abs(v - T); if (d < bd) { bd = d; best = v; } }
    return best;
  }
  /* free spot for a clip of length len on a track (no overlap), as close to T as possible; null if none near */
  fits(track, T, len, skip) {
    const others = tlOf(this.p).clips.filter(c => c.track === track && c.id !== skip);
    const ok = s => s >= 0 && others.every(c => s + len <= c.start + 1e-4 || s >= c.start + clipLen(c) - 1e-4);
    if (ok(T)) return T;
    const opts = others.flatMap(c => [c.start - len, c.start + clipLen(c)]).filter(ok).sort((a, b) => Math.abs(a - T) - Math.abs(b - T));
    return opts.length && Math.abs(opts[0] - T) * this.pps < 60 ? opts[0] : null;
  }
  /* V1 is magnetic: put clip c at the slot nearest to T */
  insertV1(c, T) {
    const others = tlV1(this.p).filter(k => k !== c);
    let acc = 0, idx = others.length;
    for (let i = 0; i < others.length; i++) { const L = clipLen(others[i]); if (T < acc + L / 2) { idx = i; break; } acc += L; }
    others.splice(idx, 0, c); c.track = 'V1';
    let s = 0; for (const k of others) { k.start = s; s += clipLen(k); }
  }
  /* a main-track clip of a group: the clips of the group on other tracks keep their place relative to it */
  dragClipFollow(c, mates, e) {
    const s0 = c.start, o = new Map(mates.map(k => [k, k.start]));
    this.dragClip(c, e);
    const up = () => {
      removeEventListener('mouseup', up);
      setTimeout(() => {
        const d = c.start - s0; if (Math.abs(d) < 1e-4 || !mates.length) return;
        for (const k of mates) k.start = r4(Math.max(0, o.get(k) + d));
        tlNorm(this.p); saveTL(); this.player.seqChanged(); this.draw();
      }, 0);
    };
    addEventListener('mouseup', up);
  }
  dragClip(c, e) {
    const r0 = this.cv.getBoundingClientRect(), x0 = e.clientX, y0 = e.clientY, T0 = this.Tx(e.clientX - r0.left);
    const grab = T0 - c.start, isAud = clipInfo(this.p, c).kind === 'audio', isText = c.src === 'text';
    let moved = false;
    this._fixDur = this.dur;
    this.selClip(c.id); this.sel = -1; this.subSel = -1; refreshShotRows();
    const move = ev => {
      const r = this.cv.getBoundingClientRect(), x = ev.clientX - r.left, y = ev.clientY - r.top, T = this.Tx(x);
      if (!moved && Math.abs(ev.clientX - x0) < 4 && Math.abs(ev.clientY - y0) < 6) return;
      if (!moved) { pushUndo(); moved = true; this.cv.style.cursor = 'grabbing'; }
      const row = this.rowAt(y);
      const target = row && ((row.kind === 'audio') === isAud || row.main && isAud && isAudio(this.p)) && !(isText && row.main) ? row.id : c.track;
      if (target === 'V1') this.insertV1(c, T);
      else {
        const len = clipLen(c);
        const raw = Math.max(0, T - grab);
        let st = this.snapT(raw, c.id);
        if (st === raw) st = Math.max(0, this.snapT(raw + len, c.id) - len);
        const f = this.fits(target, st, len, c.id);
        if (f != null) { c.track = target; c.start = r4(f); }
      }
      tlNorm(this.p); this.player.seqChanged(); this.draw();
    };
    const up = () => { removeEventListener('mousemove', move); removeEventListener('mouseup', up); this.cv.style.cursor = ''; this._fixDur = null; this.resize(); if (moved) { saveTL(); renderClipProps(); updTlInfo(); } };
    addEventListener('mousemove', move); addEventListener('mouseup', up);
  }
  dragTrim(c, side, e) {
    const r0 = this.cv.getBoundingClientRect(), T0 = this.Tx(e.clientX - r0.left), o = { ...c }, it = libItem(this.p, c.src);
    const stretch = c.src === 'text' || it?.kind === 'image' || !!c.frz;  // pictures, text, freeze frames: any length, both ways
    const k = stretch ? 1 : clipSp(c);  // timeline seconds -> source seconds
    const maxSrc = c.src === 'pod' ? podDur(this.p) : stretch ? 36000 : it.duration;
    const nb = tlOf(this.p).clips.filter(k => k.track === c.track && k.id !== c.id);
    const prevEnd = c.track === 'V1' ? 0 : Math.max(0, ...nb.filter(k => k.start + clipLen(k) <= o.start + 1e-4).map(k => k.start + clipLen(k)));
    const nextStart = c.track === 'V1' ? 1e9 : Math.min(1e9, ...nb.filter(k => k.start >= o.start + clipLen(o) - 1e-4).map(k => k.start));
    let moved = false;
    this._fixDur = this.dur;
    this.selClip(c.id);
    const move = ev => {
      const r = this.cv.getBoundingClientRect(), T = this.Tx(ev.clientX - r.left);
      let d = T - T0; if (!moved && Math.abs(d * this.pps) < 2) return;
      if (!moved) { pushUndo(); moved = true; }
      if (side === 'out') {
        if (c.track !== 'V1') d = this.snapT(o.start + clipLen(o) + d, c.id) - (o.start + clipLen(o));
        c.out = r4(Math.max(o.in + 0.1 * k, Math.min(maxSrc, o.out + d * k, o.in + (nextStart - o.start) * k)));
        this.player.seekT(c.start + clipLen(c) - 0.04);
      } else {
        if (c.track !== 'V1') d = this.snapT(o.start + d, c.id) - o.start;
        if (!stretch) d = Math.max(d, -o.in / k);
        if (c.track !== 'V1') d = Math.max(d, prevEnd - o.start);
        d = Math.min(d, clipLen(o) - 0.1);
        if (stretch) c.out = r4(o.out - d); else c.in = r4(o.in + d * k);
        if (c.track !== 'V1') c.start = r4(o.start + d);
        tlNorm(this.p); this.player.seekT(c.start);
      }
      tlNorm(this.p); this.player.seqChanged(); this.draw();
    };
    const up = () => { removeEventListener('mousemove', move); removeEventListener('mouseup', up); this._fixDur = null; this.resize(); if (moved) { saveTL(); renderClipProps(); updTlInfo(); } };
    addEventListener('mousemove', move); addEventListener('mouseup', up);
  }
  scrub(e) {
    const r0 = this.cv.getBoundingClientRect();
    this.player.seekT(this.Tx(e.clientX - r0.left));
    const move = ev => { const r = this.cv.getBoundingClientRect(); this.player.seekT(this.Tx(ev.clientX - r.left)); };
    const up = () => { removeEventListener('mousemove', move); removeEventListener('mouseup', up); };
    addEventListener('mousemove', move); addEventListener('mouseup', up);
  }
  down(e) {
    if (e.button !== 0) return;
    const y = e.offsetY, x = e.offsetX, T = this.Tx(x), row = this.rowAt(y);
    if (row?.main && y > row.y + row.h - 17) {
      const hit = tlTrans(this.p).find(t => Math.abs(x - this.X(t.at)) <= Math.max(9, t.d / 2 * this.pps));
      if (hit) { e.preventDefault(); this.selClip(hit.c.id); this.player.seekT(hit.at - hit.d / 2); setTimeout(() => $('#cTrSec')?.scrollIntoView({ block: 'nearest' }), 30); return; }
    }
    if (row && this.clipSel) {
      const k = clipById(this.p, this.clipSel);
      if (k && k.track === row.id && Math.abs(y - (row.y + 5)) <= 7) {
        const [[a], [b]] = this.fadeHandles(k);
        if (Math.abs(x - a) <= 7) { e.preventDefault(); return this.dragFade(k, 'fi', e); }
        if (Math.abs(x - b) <= 7) { e.preventDefault(); return this.dragFade(k, 'fo', e); }
      }
    }
    if (y < TL.ruler) { const m = this.markerHit(x); if (m) { e.preventDefault(); return this.dragMarker(m, e); } }
    if (row) {
      const mod = e.shiftKey || e.ctrlKey || e.metaKey;
      const edge = !mod && this.edgeHit(row.id, x);
      if (edge) { e.preventDefault(); this.sel = -1; return this.dragTrim(edge[0], edge[1], e); }
      const c = clipAt(this.p, row.id, T);
      if (c && (c.src !== 'pod' || c.frz || y < row.y + 17)) {
        e.preventDefault();
        if (mod) return this.toggleSel(c);
        if (c.grp) {
          const mates = tlOf(this.p).clips.filter(k => k.grp === c.grp);
          this.selectClips([c, ...mates.filter(k => k !== c)]);
          if (c.track !== 'V1') return this.dragGroup(c, e);
          return this.dragClipFollow(c, mates.filter(k => k.track !== 'V1'), e);
        }
        if (this.msel.size && this.isSel(c.id)) return this.dragGroup(c, e);
        return this.dragClip(c, e);
      }
      if (c && c.src === 'pod') { if (mod) { e.preventDefault(); return this.toggleSel(c); } return this.podDown(e, c); }
      e.preventDefault(); return this.marquee(e);
    }
    const pod = this.podAtX(x);
    if (pod && y > TL.ruler) return this.podDown(e, pod);
    this.selClip(null); this.sel = -1; this.subSel = -1; refreshShotRows();
    this.scrub(e);
  }
  /* the classic podcast editing (camera cuts, subtitles, speakers) inside one podcast piece */
  podDown(e, pod) {
    const y = e.offsetY, x = e.offsetX, segs = this.p.segments, m = pmap(pod);
    const loc = ev => { const r = this.cv.getBoundingClientRect(); return m.i + (this.Tx(ev.clientX - r.left) - m.s) * m.k; };
    this.map = m;
    try {
      if (this.inSubs(y)) {
        const h = this.subHit(x);
        if (h) {
          e.preventDefault();
          if (e.shiftKey || e.ctrlKey || e.metaKey) { const subs = this.p.subtitles, sb = subs[h[0]]; if (this.subSel >= 0 && subs[this.subSel] !== sb) this.subMulti.add(subs[this.subSel]); if (this.subMulti.has(sb)) this.subMulti.delete(sb); else this.subMulti.add(sb); this.subSel = -1; this.selClip(null); this.draw(); return; }
          this.subMulti.clear(); return this.dragSub(h[0], h[1], e, loc);
        }
      }
      if (this.inGfx(y)) { const h = this.gfxHit(x); if (h) { e.preventDefault(); return this.dragGfx(h[0], h[1], e, loc); } this.gSel = null; }
      else this.gSel = null;
      if (this.inAct(y)) { const k = this.actBoundary(x); if (k > 0) { e.preventDefault(); return this.dragAct(k, e, loc); } }
      const b = this.inShots(y) ? this.boundaryAt(x) : -1;
      if (b > 0) {
        pushUndo();
        const move = ev => { let t = Math.max(segs[b - 1].start + 0.2, Math.min(segs[b].end - 0.2, loc(ev))); segs[b - 1].end = segs[b].start = Math.round(t * 100) / 100; this.player.seek(t); };
        const up = () => { removeEventListener('mousemove', move); removeEventListener('mouseup', up); saveSegs(); };
        addEventListener('mousemove', move); addEventListener('mouseup', up); return;
      }
      const t = this.xToT(x);
      if (this.inShots(y) && laneAt(y) && !(e.shiftKey || e.ctrlKey || e.metaKey)) {  // camera lanes: drag a shot up / down = other camera
        e.preventDefault();
        const i = segIndex(t), top = this.cv.getBoundingClientRect().top;
        this.sel = i; this.subSel = -1; this.subMulti.clear(); this.actSel = null; this.selClip(pod.id); refreshShotRows();
        this.laneDrag = { i, lane: segs[i].shot };
        const move = ev => { const l = laneAt(ev.clientY - top); if (l && l !== this.laneDrag.lane) { this.laneDrag.lane = l; this.draw(); } };
        const up = () => {
          removeEventListener('mousemove', move); removeEventListener('mouseup', up);
          const d = this.laneDrag; this.laneDrag = null;
          if (d && d.lane !== segs[d.i].shot) { pushUndo(); segs[d.i].shot = d.lane; segs[d.i].zoom = 0; const st = segs[d.i].start; mergeSegs(); this.sel = S.p.segments.findIndex(x => x.start <= st + 0.001 && x.end > st + 0.001); afterEdit(false); }
          else this.draw();
        };
        addEventListener('mousemove', move); addEventListener('mouseup', up);
        this.scrub(e); return;
      }
      if (this.inAct(y)) { const act = this.p.activity, i = Math.floor(t / act.hop), run = this.runs().find(r => i >= r.a && i < r.b); this.actSel = run && run.l ? { a: run.a, b: run.b } : null; } else this.actSel = null;
      if (this.inShots(y) && tlV1(this.p).length > 1 && !(e.shiftKey || e.ctrlKey || e.metaKey)) {  // separate pieces: drag them like any clip
        e.preventDefault(); this.subMulti.clear(); this.actSel = null; this.dragClip(pod, e); return;
      }
      this.sel = this.inShots(y) ? segIndex(t) : -1; this.subSel = -1; this.subMulti.clear(); this.selClip(pod.id); refreshShotRows();
    } finally { this.map = null; }
    this.scrub(e);
  }
  /* a file from the media bin, or files from the computer, dropped on the timeline */
  async drop(e) {
    const r = this.cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, T = Math.max(0, this.Tx(x));
    const row = this.rowAt(y), lib = e.dataTransfer.getData('text/x-lib');
    const place = it => {
      const aud = it.kind === 'audio';
      let track = row && ((row.kind === 'audio') === aud || row.main && isAudio(this.p)) ? row.id : null;
      if (!track && !aud && y < TL.shotY) track = '+video';
      addClip(it, track, T);
    };
    if (lib) { const it = libItem(this.p, lib); if (it) place(it); return; }
    const pods = e.dataTransfer.getData('text/x-pods');
    if (pods) { const it = await podToLib(pods); if (it) place(it); return; }
    const files = [...e.dataTransfer.files]; if (!files.length) return;
    const added = await importClips(files); for (const it of added) place(it);
  }
  /* redraws are batched: many calls in one frame (wheel, scroll, playback) cost one paint */
  draw() {
    if (this._q) return; this._q = true;
    requestAnimationFrame(() => { this._q = false; this._sl = this.sc.scrollLeft; try { this._draw(); } finally { this._sl = null; } });
  }
  _draw() {
    const c = this.ctx, W = this.W, p = this.p; if (!c) return;
    const pps = this.pps, T0 = this.Tx(0), T1 = this.Tx(W);
    c.clearRect(0, 0, W, this.H);
    // track lanes
    const COL = this.col || (this.col = { lane: cssv('--bg2'), line: cssv('--line'), acc: cssv('--acc'), ph: cssv('--ph'), dim: cssv('--dim'), mute: cssv('--mute') });
    const AT = TL.pod ? audTracks(p) : [];
    const lanes = TL.rows.map(r => [r.y - 3, r.h + 6]);
    if (TL.pod) lanes.push([TL.gfxY - 3, TL.gfxH + 6], [TL.actY - 3, TL.actH + 6], [TL.subY - 3, TL.subH + 6], ...AT.map((_, k) => [TL.audY + k * TL.audGap - 3, TL.audH + 6]));
    c.fillStyle = COL.lane; lanes.forEach(([y, h]) => { rr(c, 2, y, W - 4, h, 8); c.fill(); });
    // ruler
    c.fillStyle = COL.line; c.fillRect(0, TL.ruler - 1, W, 1);
    const steps = [1 / 30 * 5, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900]; const st = steps.find(s => s * pps > 80) || 1800;
    c.font = '10px ' + (this._mono ||= getComputedStyle(document.body).getPropertyValue('--mono')); c.textBaseline = 'middle'; c.textAlign = 'left';
    for (let t = Math.floor(T0 / st) * st; t < T1; t += st) {
      const x = Math.round(this.X(t)) + 0.5; c.fillStyle = COL.dim; c.fillRect(x, 13, 1, 12);
      for (let k = 1; k < 5; k++) { const xm = Math.round(this.X(t + st * k / 5)); c.fillRect(xm, 19, 1, 5); }
      c.fillStyle = COL.mute; c.fillText(tc(t, st < 1), x + 4, 9);
    }
    // chapters: small flags on the ruler
    for (const ch of p.chapters || []) {
      const x = Math.round(this.X(ch.t)) + 0.5; if (x < -2 || x > W + 2) continue;
      c.fillStyle = '#7FE3FF'; c.fillRect(x, 0, 1.5, TL.ruler); c.beginPath(); c.moveTo(x, 0); c.lineTo(x + 7, 3.5); c.lineTo(x, 7); c.fill();
    }
    // markers (M): coloured pins on the ruler, with their note
    for (const m of p.markers || []) {
      const x = Math.round(this.X(m.t)) + 0.5; if (x < -60 || x > W + 4) continue;
      c.fillStyle = m.c || '#ffb02e'; c.fillRect(x - 0.5, TL.ruler - 8, 1.5, 8);
      c.beginPath(); c.moveTo(x - 5, 13); c.lineTo(x + 5, 13); c.lineTo(x + 5, 20); c.lineTo(x, 25); c.lineTo(x - 5, 20); c.closePath(); c.fill();
      if (m.n && this.pps > 2) { c.font = '700 10px Heebo'; const tw = c.measureText(m.n).width; rr(c, x + 7, 12, tw + 10, 14, 4); c.fill(); c.fillStyle = '#10140a'; c.textAlign = 'left'; c.direction = 'rtl'; c.fillText(m.n, x + 12, 19.5); c.direction = 'ltr'; }
    }
    // in/out
    if (S.inT != null || S.outT != null) {
      const a = this.X(S.inT ?? 0), b = this.X(S.outT ?? tlDur(p));
      c.fillStyle = COL.acc + '18'; c.fillRect(a, TL.ruler, b - a, this.H); c.fillStyle = COL.acc; rr(c, a, 0, b - a, 4, 2); c.fill();
    }
    // podcast pieces: the classic lanes, mapped into timeline time
    for (const pc of tlV1(p)) {
      if (pc.src !== 'pod' || pc.frz) continue;
      const xa = this.X(pc.start), xb = this.X(pc.start + clipLen(pc));
      if (xb < 0 || xa > W) continue;
      this.map = pmap(pc);
      c.save(); c.beginPath(); c.rect(xa, 0, xb - xa, this.H); c.clip();
      this.drawPod(pc, COL, AT);
      c.restore(); this.map = null;
    }
    // clips of the free timeline
    for (const r of TL.rows) for (const k of tlOf(p).clips) if (k.track === r.id && (k.src !== 'pod' || k.frz || isAudio(p) && r.main)) this.drawClip(k, r, COL);
    for (const r of TL.rows) for (const k of tlOf(p).clips) if (k.track === r.id) this.drawFade(k, r);
    // separators between V1 pieces + selection of a podcast piece
    for (const k of tlV1(p)) {
      const xa = this.X(k.start), xb = this.X(k.start + clipLen(k));
      if (xb < -4 || xa > W + 4) continue;
      if (k.src === 'pod' && !k.frz) {
        if (clipSp(k) !== 1 && xb - xa > 40) { c.fillStyle = COL.acc; c.font = '800 10.5px Heebo'; c.textAlign = 'left'; c.fillText(spLabel(k), xa + 6, TL.shotY - 4); }
        c.save(); rr(c, xa + 1, TL.shotY, xb - xa - 2, 16, 8); c.clip(); c.fillStyle = '#00000045'; c.fillRect(xa, TL.shotY, xb - xa, 16); c.restore();
        if (this.isSel(k.id)) { c.strokeStyle = COL.acc; c.lineWidth = 2.5; rr(c, xa + 1.25, TL.shotY + 1.25, xb - xa - 2.5, TL.shotH - 2.5, 7); c.stroke(); }
      }
      if (k.start > 0.001) { c.fillStyle = COL.lane; c.fillRect(Math.round(xa) - 1, TL.shotY - 2, 2, TL.shotH + 4); }
    }
    // keyframes
    for (const r of TL.rows) for (const k of tlOf(p).clips) {
      if (k.track !== r.id || !k.kf?.length) continue;
      for (const f of k.kf) {
        const x = this.X(k.start + f.t), y = r.y + (r.main ? 26 : r.h - 9);
        if (x < -6 || x > W + 6) continue;
        c.fillStyle = '#fff'; c.strokeStyle = '#10140a'; c.lineWidth = 1.5;
        c.beginPath(); c.moveTo(x, y - 5); c.lineTo(x + 5, y); c.lineTo(x, y + 5); c.lineTo(x - 5, y); c.closePath(); c.stroke(); c.fill();
      }
    }
    // transitions on the main track
    const v1r = TL.rows.find(r => r.main);
    for (const x of tlTrans(p)) {
      const xa = this.X(x.at - x.d / 2), xb = this.X(x.at + x.d / 2), w = Math.max(14, xb - xa), cx = this.X(x.at), y = v1r.y + v1r.h - 15;
      if (cx < -20 || cx > W + 20) continue;
      const sel = x.c.id === this.clipSel;
      c.fillStyle = sel ? COL.acc : '#c6f432d0'; rr(c, cx - w / 2, y, w, 12, 6); c.fill();
      c.fillStyle = '#10140a'; c.beginPath(); c.moveTo(cx - 5, y + 2.5); c.lineTo(cx + 5, y + 9.5); c.lineTo(cx + 5, y + 2.5); c.lineTo(cx - 5, y + 9.5); c.closePath(); c.fill();
    }
    // drop target
    if (this.dropAt) { const [dx, dy] = this.dropAt, r = this.rowAt(dy); c.fillStyle = COL.acc; c.fillRect(dx - 1, r ? r.y - 3 : TL.ruler, 2, r ? r.h + 6 : this.H); }
    // silences / fillers found (to be cut)
    if (S.sil?.length) for (const r of S.sil) {
      const a = this.X(r.a), b = this.X(r.b); if (b < 0 || a > W) continue;
      c.fillStyle = r.kind === 'silence' ? '#ff4a4a38' : '#ffb02e40'; c.fillRect(a, TL.ruler, Math.max(1, b - a), this.H);
      c.fillStyle = r.kind === 'silence' ? '#ff4a4a' : '#ffb02e'; c.fillRect(a, TL.ruler, Math.max(1, b - a), 3);
    }
    // selection box
    if (this.box) { const [bx, by, bw, bh] = this.box; c.fillStyle = COL.acc + '1c'; c.fillRect(bx, by, bw, bh); c.strokeStyle = COL.acc; c.lineWidth = 1; c.setLineDash([4, 3]); c.strokeRect(bx + 0.5, by + 0.5, bw, bh); c.setLineDash([]); }
    // the subtitle panel follows the subtitle selection
    const sk = this.selSubs().map(x => p.subtitles.indexOf(x)).join(',');
    if (sk !== this._subKey) { this._subKey = sk; renderSubProps(); }
    // playhead
    const px = Math.round(this.X(this.player.T)) + 0.5;
    c.fillStyle = '#fff'; c.fillRect(px - 0.5, 4, 1.5, this.H);
    rr(c, px - 5, 2, 11, 13, 4); c.fill();
  }
  /* fade ramps on a clip, and on the selected clip the two round handles to drag them (CapCut style) */
  drawFade(k, r) {
    const c = this.ctx, fi = k.fi || 0, fo = k.fo || 0, sel = k.id === this.clipSel;
    if (!fi && !fo && !sel) return;
    const x = this.X(k.start), w = clipLen(k) * this.pps, y = r.y, h = r.h;
    if (x + w < 0 || x > this.W) return;
    c.save(); rr(c, x, y, w, h, 8); c.clip();
    c.fillStyle = '#00000070'; c.strokeStyle = '#ffffffc0'; c.lineWidth = 1.2;
    if (fi) { const a = fi * this.pps; c.beginPath(); c.moveTo(x, y); c.lineTo(x + a, y); c.lineTo(x, y + h); c.fill(); c.beginPath(); c.moveTo(x, y + h); c.lineTo(x + a, y); c.stroke(); }
    if (fo) { const a = fo * this.pps; c.beginPath(); c.moveTo(x + w, y); c.lineTo(x + w - a, y); c.lineTo(x + w, y + h); c.fill(); c.beginPath(); c.moveTo(x + w, y + h); c.lineTo(x + w - a, y); c.stroke(); }
    c.restore();
    if (sel && w > 26) for (const [hx, on] of this.fadeHandles(k)) { c.beginPath(); c.arc(hx, y + 5, 4.5, 0, 7); c.fillStyle = on ? '#fff' : '#ffffffa0'; c.fill(); c.strokeStyle = '#000'; c.lineWidth = 1.5; c.stroke(); }
  }
  fadeHandles(k) { const x = this.X(k.start), w = clipLen(k) * this.pps; return [[x + Math.max((k.fi || 0) * this.pps, 8), !!k.fi], [x + w - Math.max((k.fo || 0) * this.pps, 8), !!k.fo]]; }
  dragFade(k, key, e) {
    pushUndo();
    const r0 = this.cv.getBoundingClientRect(), L = clipLen(k);
    const move = ev => {
      const T = this.Tx(ev.clientX - r0.left), d = key === 'fi' ? T - k.start : k.start + L - T;
      const v = Math.round(Math.max(0, Math.min(L / 2, 10, d)) * 20) / 20;
      k[key] = v >= 0.05 ? v : undefined; this.draw(); this.player.frame(true);
      const el = $(`[data-cp="${key}"]`); if (el) { el.value = v; const o = $(`[data-cpv="${key}"]`); if (o) o.textContent = v >= 0.05 ? v.toFixed(2) + 's' : 'כבוי'; }
    };
    const up = () => { removeEventListener('mousemove', move); removeEventListener('mouseup', up); saveTL(); renderClipProps(); };
    addEventListener('mousemove', move); addEventListener('mouseup', up);
  }
  drawClip(k, r, COL) {
    const c = this.ctx, snd = k.src === 'pod' && isAudio(this.p), { kind, name } = snd ? { kind: 'audio', name: 'הקלטה' } : clipInfo(this.p, k), it0 = libItem(this.p, k.src) || { kind, name, has_audio: snd };
    const x = this.X(k.start), w = Math.max(2, clipLen(k) * this.pps - 1), y = r.y, h = r.h;
    if (x + w < 0 || x > this.W) return;
    const tr = trackOf(this.p, k.track), it = tr?.kind === 'audio' && it0.kind !== 'audio' ? { ...it0, kind: 'audio' } : it0, dimmed = tr?.hidden || tr?.muted || (k.track === 'V1' && this.p.settings.video_off);
    c.globalAlpha = dimmed ? 0.35 : 1;
    c.fillStyle = k.frz ? '#3d6f8f' : CLIPCOL[it.kind] || CLIPCOL.video; rr(c, x, y, w, h, 8); c.fill();
    c.save(); rr(c, x, y, w, h, 8); c.clip();
    const im = it.kind !== 'audio' && this.thumb(it);
    if (im) {
      const th = h - 16, tw = Math.max(8, th * im.naturalWidth / im.naturalHeight);
      c.globalAlpha *= 0.8;
      for (let q = Math.max(x, x + Math.floor((0 - x) / tw) * tw); q < Math.min(x + w, this.W); q += tw) c.drawImage(im, q, y + 16, tw, th);
      c.globalAlpha = dimmed ? 0.35 : 1;
    }
    const wv = !k.frz && it.has_audio && (snd ? audioView.wave : this.waves?.['lib:' + it.id]), ksp = clipSp(k);
    if (wv && wv.peaks.length && (it.kind === 'audio' || !im || h > 50)) {
      const pk = wv.peaks, rate = wv.rate, mid = it.kind === 'audio' ? y + h / 2 + 6 : y + h - 8, amp = it.kind === 'audio' ? (h - 18) / 2 : 6;
      c.fillStyle = '#ffffffb0';
      for (let px = Math.floor(Math.max(x, 0)); px < Math.min(x + w, this.W); px++) {
        const sa = srcAt(k, this.Tx(px)), sb = srcAt(k, this.Tx(px + 1));
        let i0 = Math.floor(sa * rate), i1 = Math.max(i0 + 1, Math.ceil(sb * rate)), m = 0;
        for (let i = Math.max(0, i0); i < Math.min(pk.length, i1); i++) if (pk[i] > m) m = pk[i];
        const hh = Math.max(0.5, m / 255 * amp * (k.vol ?? 1) * duckGain(k, this.Tx(px))); c.fillRect(px, mid - hh, 1, hh * 2);
      }
    }
    if (k.duck > 0 && S.voice && w > 4) {  // the ducking curve
      const top = y + 20, hh = h - 24;
      c.strokeStyle = '#ffd84d'; c.lineWidth = 2; c.beginPath();
      for (let px = Math.floor(Math.max(x, 0)); px < Math.min(x + w, this.W); px += 2) {
        const yy = top + (1 - duckGain(k, this.Tx(px))) / (1 - Math.pow(10, -24 / 20)) * hh;
        px === Math.floor(Math.max(x, 0)) ? c.moveTo(px, yy) : c.lineTo(px, yy);
      }
      c.stroke();
    }
    c.fillStyle = '#00000045'; c.fillRect(x, y, w, 16);
    if (kind === 'text' && w > 20) { c.fillStyle = '#fff'; c.font = '800 13px Heebo'; c.textAlign = 'left'; c.direction = 'rtl'; c.fillText('T  ' + (k.text || '').replace(/\n/g, ' '), x + 8, y + 16 + (h - 16) / 2); c.direction = 'ltr'; }
    if (w > 30) { c.fillStyle = '#fff'; c.font = '600 10.5px Heebo'; c.textAlign = 'left'; c.direction = 'rtl'; c.fillText(`${k.grp ? '🔗 ' : ''}${k.frz ? '❄ הקפאה' : kind === 'text' ? 'טקסט' : name} · ${tcs(clipLen(k))}${spLabel(k) ? ' · \u2066' + spLabel(k) + '\u2069' : ''}`, x + 8, y + 8.5); c.direction = 'ltr'; }
    c.restore();
    if (this.isSel(k.id)) { c.strokeStyle = COL.acc; c.lineWidth = 2.5; rr(c, x + 1.25, y + 1.25, w - 2.5, h - 2.5, 7); c.stroke(); } if (k.id === this.clipSel) { c.fillStyle = COL.acc; rr(c, x + 3, y + h / 2 - 8, 3, 16, 1.5); c.fill(); rr(c, x + w - 6, y + h / 2 - 8, 3, 16, 1.5); c.fill(); }
    c.globalAlpha = 1;
  }
  /* the classic lanes of one podcast piece (this.map is set; drawing is clipped to the piece) */
  drawPod(pc, COL, AT) {
    const c = this.ctx, W = this.W, p = this.p, pps = this.pps / (this.map?.k || 1);
    const t0 = Math.max(pc.in, this.xToT(0)), t1 = Math.min(pc.out, this.xToT(W));
    // graphics (dragged cards + speaker name cards)
    c.globalAlpha = p.settings.gfx_off ? 0.3 : 1; c.font = '600 10.5px Heebo';
    for (const g of liveGfx(p)) {
      if (g.end < t0 || g.start > t1) continue;
      const x = this.tToX(g.start), w = Math.max(2, (g.end - g.start) * pps - 1);
      c.fillStyle = g.spk ? (spkColor(g.spk) + '99') : COL.acc; rr(c, x, TL.gfxY + 1, w, TL.gfxH - 2, 5); c.fill();
      if (g.id && g.id === this.gSel) { c.strokeStyle = '#fff'; c.lineWidth = 2; rr(c, x + 1, TL.gfxY + 2, w - 2, TL.gfxH - 4, 4); c.stroke(); c.fillStyle = '#fff'; c.fillRect(x + 2, TL.gfxY + 5, 2, TL.gfxH - 10); c.fillRect(x + w - 4, TL.gfxY + 5, 2, TL.gfxH - 10); }
      if (w > 30) { c.save(); c.beginPath(); c.rect(x + 3, TL.gfxY, w - 6, TL.gfxH); c.clip(); c.fillStyle = g.spk ? '#fff' : '#11160a'; c.textAlign = 'right'; c.direction = 'rtl'; c.fillText((g.text || '').split('\n')[0], x + w - 6, TL.gfxY + TL.gfxH / 2 + 0.5); c.restore(); c.direction = 'ltr'; }
    }
    c.globalAlpha = 1;
    // microphones: one row each, with its waveform
    const pd = podDur(p);
    AT.forEach((r, k) => {
      const a = r.a, st = p.sync?.sources?.[a.id]?.start || 0, dr = p.sync?.sources?.[a.id]?.drift || 0, y = TL.audY + k * TL.audGap, h = TL.audH;
      const x = this.tToX(Math.max(0, st)), w = Math.max(2, (Math.min(pd, st + (a.duration || pd)) - Math.max(0, st)) * pps - 1);
      c.fillStyle = r.muted ? '#2a3040' : '#1f2a3d'; rr(c, x, y, w, h, 6); c.fill();
      const wv = this.waves?.[r.key];
      c.save(); rr(c, x, y, w, h, 6); c.clip();
      if (wv && wv.peaks.length) {
        const pk = wv.peaks, rate = wv.rate, mid = y + h / 2, x0 = Math.max(x, 0), x1 = Math.min(x + w, W);
        c.fillStyle = r.muted ? '#5b6270' : r.color; c.globalAlpha = r.muted ? 0.5 : 0.85;
        for (let px = Math.floor(x0); px < x1; px++) {
          const ta = (this.xToT(px) - st) / (1 + dr), tb = (this.xToT(px + 1) - st) / (1 + dr);
          let i0 = Math.floor(ta * rate), i1 = Math.max(i0 + 1, Math.ceil(tb * rate)), m = 0;
          if (i1 <= 0 || i0 >= pk.length) continue;
          for (let i = Math.max(0, i0); i < Math.min(pk.length, i1); i++) if (pk[i] > m) m = pk[i];
          const hh = Math.max(0.5, m / 255 * (h / 2 - 3)); c.fillRect(px, mid - hh, 1, hh * 2);
        }
        c.globalAlpha = 1;
      } else { c.fillStyle = r.muted ? '#3a4256' : r.color; c.globalAlpha = 0.35; c.fillRect(x, y + h / 2 - 1, w, 2); c.globalAlpha = 1; }
      if (r.muted) { c.strokeStyle = '#ffffff14'; for (let q = x - 40; q < x + w; q += 9) { c.beginPath(); c.moveTo(q, y + h); c.lineTo(q + h, y); c.stroke(); } }
      c.restore();
    });
    // camera shots
    c.globalAlpha = p.settings.video_off ? 0.3 : 1;
    const segs = p.segments;
    c.font = '600 11px Heebo';
    const xa = this.X(pc.start), xb = this.X(pc.start + clipLen(pc));
    const lanes = TL.lanes.length > 0;
    if (lanes) { c.fillStyle = '#ffffff07'; for (const id of TL.lanes) { rr(c, xa + 2, laneY(id), xb - xa - 4, TL.laneH, 6); c.fill(); } }
    segs.forEach((g, i) => {
      if (g.end < t0 || g.start > t1) return;
      const x = Math.round(this.tToX(g.start)) + 1, w = Math.max(1, Math.round((g.end - g.start) * pps) - 1), y = lanes ? laneY(g.shot) : TL.shotY, h = lanes ? TL.laneH : TL.shotH;
      const col = shotColor(g.shot);
      c.fillStyle = col; c.globalAlpha = (p.settings.video_off ? 0.3 : 1) * 0.9; rr(c, x, y, w, h, lanes ? 6 : 8); c.fill(); c.globalAlpha = p.settings.video_off ? 0.3 : 1;
      if (!lanes) { c.save(); rr(c, x, y, w, h, 8); c.clip(); c.fillStyle = '#00000030'; c.fillRect(x, y, w, 18); c.restore(); }
      if (this.laneDrag && this.laneDrag.i === i && this.laneDrag.lane !== g.shot) { const gy = laneY(this.laneDrag.lane); c.save(); c.setLineDash([5, 4]); c.strokeStyle = '#fff'; c.lineWidth = 2; rr(c, x + 1, gy + 1, w - 2, TL.laneH - 2, 6); c.stroke(); c.restore(); }
      const zt = lanes ? 0 : 16;
      if (g.zoom) { c.save(); rr(c, x, y + zt, w, h - zt, 0); c.clip(); c.strokeStyle = '#ffffff22'; c.lineWidth = 1; for (let k = x - h; k < x + w; k += 7) { c.beginPath(); c.moveTo(k, y + h); c.lineTo(k + h, y + zt); c.stroke(); } c.restore(); }
      if (i === this.sel) { c.strokeStyle = COL.acc; c.lineWidth = 2.5; rr(c, x + 1.25, y + 1.25, w - 2.5, h - 2.5, lanes ? 5 : 7); c.stroke(); }
      const lx = Math.max(x, xa), lw = Math.min(x + w, xb) - lx;
      if (lw > 34) { c.save(); c.beginPath(); c.rect(lx + 4, y, lw - 8, h); c.clip(); c.fillStyle = '#fff'; c.textAlign = 'left'; c.direction = 'rtl'; c.fillText(lanes ? (g.zoom ? 'תקריב' : '') : shotName(g.shot) + (g.zoom ? ' · תקריב' : ''), lx + 8, lanes ? y + h / 2 + 0.5 : y + 9.5); c.restore(); c.direction = 'ltr'; }
    });
    c.globalAlpha = 1;
    // activity
    const act = p.activity;
    if (act) {
      const hop = act.hop, a = Math.max(0, Math.floor(t0 / hop)), b = Math.min(act.labels.length, Math.ceil(t1 / hop));
      const stepI = Math.max(1, Math.floor(1 / (pps * hop)));
      if (stepI > 1) { for (let i = a; i < b; i += stepI) { const l = act.labels[i]; if (!l) continue; c.fillStyle = spkColor(l); c.fillRect(this.tToX(i * hop), TL.actY + 3, Math.max(1, hop * pps * stepI + 0.5), TL.actH - 6); } }
      else for (const r of this.runs()) { if (!r.l || r.b < a || r.a > b) continue; const x0 = this.tToX(r.a * hop), w = Math.max(1, (r.b - r.a) * hop * pps - 1); c.fillStyle = spkColor(r.l); rr(c, x0, TL.actY + 2, w, TL.actH - 4, 4); c.fill(); if (this.actSel && this.actSel.a === r.a && this.actSel.b === r.b) { c.strokeStyle = '#fff'; c.lineWidth = 2; rr(c, x0 + 1, TL.actY + 3, w - 2, TL.actH - 6, 4); c.stroke(); } }
    }
    // subs
    c.font = '500 11px Heebo'; c.globalAlpha = p.settings.sub_enabled ? 1 : 0.3;
    p.subtitles.forEach((s, si) => {
      if (s.end < t0 || s.start > t1) return;
      const x = this.tToX(s.start), w = Math.max(1, (s.end - s.start) * pps - 1);
      const ssel = si === this.subSel || this.subMulti.has(s);
      if (w < 8 && !ssel) { c.fillStyle = '#2a3347'; c.fillRect(x, TL.subY, w, TL.subH); return; }  // zoomed out: plain blocks are much cheaper
      c.fillStyle = ssel ? '#34405a' : '#2a3347'; rr(c, x, TL.subY, w, TL.subH, 7); c.fill();
      if (ssel) { c.strokeStyle = COL.acc; c.lineWidth = 2; rr(c, x + 1, TL.subY + 1, w - 2, TL.subH - 2, 6); c.stroke(); }
      c.save(); rr(c, x, TL.subY, w, TL.subH, 7); c.clip(); c.fillStyle = p.speakers.find(sp => sp.id === s.speaker)?.color || '#ccc'; c.fillRect(x + w - 3, TL.subY, 3, TL.subH); c.restore();
      if (w > 26) { c.save(); c.beginPath(); c.rect(x + 3, TL.subY, w - 5, TL.subH); c.clip(); c.fillStyle = '#d3d8e4'; c.textAlign = 'right'; c.direction = 'rtl'; c.fillText(s.text, x + w - 8, TL.subY + TL.subH / 2); c.restore(); c.direction = 'ltr'; }
    });
    c.globalAlpha = 1;
  }
}
function rr(c, x, y, w, h, r) { r = Math.min(r, w / 2, h / 2); c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }

/* ---------------- edit operations ---------------- */
function rle(a) { const o = []; for (const x of a) { const l = o[o.length - 1]; if (l && l[0] === x) l[1]++; else o.push([x, 1]); } return o; }
function unrle(o) { const a = []; for (const [x, n] of o) for (let i = 0; i < n; i++) a.push(x); return a; }
function snap() { return JSON.stringify({ segments: S.p.segments, subtitles: S.p.subtitles, graphics: S.p.graphics || [], act: S.p.activity ? rle(S.p.activity.labels) : null, tl: S.p.timeline || null, ch: S.p.chapters || [], mk: S.p.markers || [] }); }
function pushUndo() { if (!S.p) return; S.undo.push(snap()); if (S.undo.length > 150) S.undo.shift(); S.redo = []; histButtons(); }
function histButtons() { const u = $('#bUndo'), r = $('#bRedo'); if (u) u.disabled = !S.undo.length; if (r) r.disabled = !S.redo.length; }
function restore(json) {
  const o = JSON.parse(json); S.p.segments = o.segments; S.p.subtitles = o.subtitles; S.p.graphics = o.graphics || [];
  const tlChanged = JSON.stringify(o.tl ?? null) !== JSON.stringify(S.p.timeline ?? null);
  if (o.mk && JSON.stringify(o.mk) !== JSON.stringify(S.p.markers || [])) { S.p.markers = o.mk; saveMk(); }
  if (tlChanged) { S.p.timeline = o.tl; saveTL(); if (S.tl) { S.tl.clipSel = null; S.tl.msel.clear(); } S.player?.seqChanged(); S.tl?.relayout(); renderClipProps(); }
  if (o.ch && JSON.stringify(o.ch) !== JSON.stringify(S.p.chapters || [])) { S.p.chapters = o.ch; saveCh(); if ($('#chBox')) renderChapters(); }
  if (o.act && S.p.activity) { const l = unrle(o.act); if (l.join() !== S.p.activity.labels.join()) { S.p.activity.labels = l; saveAct(); } }
  saveHist(); histButtons();
  if (S.tl && S.player) { S.tl.sel = -1; S.player.frame(true); S.tl.draw(); refreshShotRows(); }
  else if (S.player) { S.player.subKey = ''; S.player.frame(true); if ($('#sublist')) renderSubList(); if ($('#gfxlist')) gfxList(); if ($('#tx')) renderTx(); }
}
function undo() { if (!S.p) return; const s = S.undo.pop(); if (!s) return toast('אין מה לבטל'); S.redo.push(snap()); restore(s); }
function redo() { if (!S.p) return; const s = S.redo.pop(); if (!s) return toast('אין מה לבצע מחדש'); S.undo.push(snap()); restore(s); }
function mergeSegs() { const out = []; for (const g of S.p.segments) { const l = out[out.length - 1]; if (l && l.shot === g.shot && (l.zoom || 0) === (g.zoom || 0)) l.end = g.end; else out.push(g); } S.p.segments = out; }
function applyShot(shot) {
  const P = S.player, segs = S.p.segments; if (!segs.length) return;
  if (!P.inPod()) return toast('המצלמות מתחלפות רק בתוך קטע של הפודקאסט');
  pushUndo();
  const t = P.t, i = segIndex(t), g = segs[i];
  let target;
  if (P.playing && t - g.start > 0.2 && g.end - t > 0.2) { target = { start: Math.round(t * 100) / 100, end: g.end, shot, zoom: 0 }; segs.splice(i + 1, 0, target); g.end = target.start; }
  else { const j = S.tl.sel >= 0 && !P.playing ? S.tl.sel : i; target = segs[j]; target.shot = shot; target.zoom = 0; }
  mergeSegs(); S.tl.sel = S.p.segments.findIndex(x => x.start <= target.start + 0.001 && x.end > target.start + 0.001); afterEdit();
}
function cutHere() { if (!S.player.inPod()) return; const t = S.player.t, segs = S.p.segments, i = segIndex(t), g = segs[i]; if (t - g.start < 0.2 || g.end - t < 0.2) return; pushUndo(); segs.splice(i + 1, 0, { ...g, start: Math.round(t * 100) / 100 }); g.end = Math.round(t * 100) / 100; S.tl.sel = i + 1; afterEdit(false); }
function toggleZoom() { const i = S.tl.sel >= 0 ? S.tl.sel : segIndex(S.player.t); const g = S.p.segments[i]; if (!g || g.shot === 'split') return; pushUndo(); g.zoom = g.zoom ? 0 : 1; afterEdit(false); }
function removeCut() { const segs = S.p.segments; const i = S.tl.sel >= 0 ? S.tl.sel : segIndex(S.player.t); if (i <= 0) return; pushUndo(); segs[i - 1].end = segs[i].end; segs.splice(i, 1); S.tl.sel = i - 1; afterEdit(); }
function afterEdit(merge = true) { if (merge) mergeSegs(); S.player.frame(true); S.tl.draw(); refreshShotRows(); saveSegs(); }
function refreshShotRows() { const g = S.tl && S.tl.sel >= 0 ? S.p.segments[S.tl.sel] : segAt(S.p.segments, S.player?.t || 0); $$('.shotrow').forEach(b => b.classList.toggle('on', !!g && b.dataset.shot === g.shot)); }

document.addEventListener('keydown', e => {
  if (e.target.matches('input,textarea,select') || $('.modalbg')) return;
  const P = S.player; if (!P) return;
  const k = keyCode(e);
  if (k === 'Space' || e.code === 'Numpad0') { e.preventDefault(); P.toggle(); return; }
  if ((e.ctrlKey || e.metaKey) && k === 'KeyB' && S.tl) { e.preventDefault(); return splitClip(); }
  if ((e.ctrlKey || e.metaKey) && S.tl && !$('#tx') && !e.altKey) {
    if (k === 'KeyC') { e.preventDefault(); return copyClips(); }
    if (k === 'KeyX') { e.preventDefault(); return copyClips(true); }
    if (k === 'KeyV') { e.preventDefault(); return pasteClips(); }
    if (k === 'KeyD') { e.preventDefault(); return duplicateClips(); }
    if (k === 'KeyA') { e.preventDefault(); return S.tl.selectClips(tlOf(S.p).clips.slice()); }
    if (k === 'KeyG') { e.preventDefault(); return e.shiftKey ? ungroupClips() : groupClips(); }
  }
  if (e.ctrlKey || e.metaKey) return;
  if (k === 'ArrowLeft' || k === 'ArrowRight') { e.preventDefault(); P.seekT(P.T + (e.shiftKey ? 5 : 1 / 30) * (k === 'ArrowRight' ? 1 : -1)); return; }
  if (k === 'Home') return P.seekT(0); if (k === 'End') return P.seekT(P.dur);
  if (k === 'KeyJ') return P.seekT(P.T - 2); if (k === 'KeyL') return P.seekT(P.T + 2); if (k === 'KeyK') return P.pause();
  if ((k === 'BracketLeft' || k === 'BracketRight') && S.p.subtitles.length) {
    const subs = S.p.subtitles; let i = subs.indexOf(P.curSub);
    if (i < 0) i = k === 'BracketLeft' ? subs.findIndex(x => x.start > P.t) : subs.findLastIndex(x => x.end <= P.t);
    if (i < 0) return; pushUndo(); setSubTime(i, k === 'BracketLeft' ? 'start' : 'end', P.t); saveSubs(); if ($('#sublist')) renderSubList(); P.subKey = ''; P.frame(true); S.tl?.draw(); return;
  }
  if (k === 'Enter' && $('#sublist') && S.p.subtitles.length) { e.preventDefault(); const i = S.p.subtitles.indexOf(P.curSub); playLine(i >= 0 ? i : Math.max(0, S.p.subtitles.findIndex(x => x.start > P.t))); return; }
  if (k === 'KeyI') { S.inT = P.ioT; S.tl?.draw(); return; }
  if (k === 'KeyO') { S.outT = P.ioT; S.tl?.draw(); return; }
  if ((k === 'Delete' || k === 'Backspace') && $('#tx')) { e.preventDefault(); return txDelete(); }
  if (!S.tl) return;
  if (/^Digit[1-9]$/.test(k)) { const s = shotList(S.p)[+k.slice(5) - 1]; if (s && P.inPod()) applyShot(s.id); return; }
  if (k === 'KeyB' || (k === 'KeyS' && !P.inPod())) return splitClip();  // B: split the clip (S: camera cut inside the podcast)
  if (k === 'KeyS') return cutHere();
  if (k === 'KeyZ') return toggleZoom();
  if (k === 'KeyM') return toggleMarker();
  if (k === 'KeyN') return toggleSnap();
  if (k === 'ArrowUp' || k === 'ArrowDown') { e.preventDefault(); return jumpEdit(k === 'ArrowDown' ? 1 : -1); }
  if (k === 'Escape' && (S.tl.clipSel || S.tl.msel.size)) return S.tl.selClip(null);
  if (k === 'KeyF') return freezeFrame();
  if (k === 'Delete' || k === 'Backspace') {
    e.preventDefault();
    if (S.tl.actSel) return clearActRun();
    if (S.tl.gSel && deleteGfx()) return;
    if (S.tl.msel.size || (S.tl.clipSel && S.tl.sel < 0)) return deleteClip();
    return removeCut();
  }
  if (k === 'Equal' || k === 'NumpadAdd') return S.tl.setZoom(S.tl.zoom * 1.5);
  if (k === 'Minus' || k === 'NumpadSubtract') return S.tl.setZoom(S.tl.zoom / 1.5);
});

/* ---------------- free timeline: edit operations ---------------- */
function tlEdit(fn) {
  const p = S.p, n0 = tlOf(p).tracks.length;
  pushUndo(); fn(); tlNorm(p); saveTL();
  S.player?.seqChanged(); audioView.check();
  if (S.tl) { if (tlOf(p).tracks.length !== n0) S.tl.relayout(); else { S.tl.loadWaves(); S.tl.resize(); } }
  renderClipProps(); updTlInfo();
}
function newTrack(kind) {
  const t = tlOf(S.p), pre = kind === 'video' ? 'V' : 'A'; let n = pre === 'V' ? 2 : 1;
  while (t.tracks.some(x => x.id === pre + n)) n++;
  t.tracks.push({ id: pre + n, kind }); return pre + n;
}
function addTrack(kind) { tlEdit(() => newTrack(kind)); }
/* a library file onto the timeline. Pictures/videos: V1 (at T, or at the end) or an overlay track; sound: an audio track */
function addClip(it, track, T) {
  const p = S.p, len = it.kind === 'image' ? IMG_LEN : it.duration;
  if (!len) return toast('הקובץ עוד לא מוכן');
  if (T == null) T = S.player.T;
  tlEdit(() => {
    const c = { id: newId(), track: 'V1', src: it.id, start: 0, in: 0, out: r4(len), vol: 1 };
    const free = id => S.tl.fits(id, T, len, c.id) === T;
    if (it.kind === 'audio' && isAudio(p) && (!track || track === 'V1')) {  // sound-only project: the main track holds recordings
      tlOf(p).clips.push(c); S.tl.insertV1(c, track ? T : 1e9); S.tl.clipSel = c.id; return;
    }
    if (it.kind === 'audio') {
      c.duck = 12;  // music goes down by itself when someone talks
      if (!(track && trackOf(p, track)?.kind === 'audio' && free(track))) track = tlOf(p).tracks.find(x => x.kind === 'audio' && free(x.id))?.id || newTrack('audio');
    } else if (!track || track === 'V1') {
      c.fit = 'fit'; tlOf(p).clips.push(c); S.tl.insertV1(c, track ? T : 1e9); S.tl.clipSel = c.id; return;
    } else {
      c.fit = 'fit';
      if (track === '+video' || !free(track)) track = tlOf(p).tracks.find(x => x.kind === 'video' && x.id !== 'V1' && free(x.id))?.id || newTrack('video');
    }
    c.track = track; c.start = r4(T); tlOf(p).clips.push(c); S.tl.clipSel = c.id;
  });
}
/* B / Ctrl+B: split the selected clip (or the main-track clip) at the playhead */
/* split the selected speaker run at the playhead: a tiny gap makes two parts, each with its own edges */
function splitAct() {
  const act = S.p.activity, tl = S.tl, r = tl?.actSel; if (!act || !r) return false;
  const i = Math.round(S.player.t / act.hop);
  if (i <= r.a + 1 || i >= r.b - 1) { toast('מזיזים את נקודת הניגון לתוך הקטע של הדובר ואז מפצלים'); return true; }
  pushUndo(); act.labels[i] = ''; act.labels = act.labels.slice(); tl.actSel = { a: i + 1, b: r.b }; saveAct(); tl.draw(); spkEdited(); S.player.gfxKey = ''; S.player.frame(true);
  return true;
}
function splitGfx() {
  const p = S.p, tl = S.tl, g = (p.graphics || []).find(x => x.id === tl?.gSel); if (!g) return false;
  const t = +S.player.t.toFixed(2);
  if (t <= g.start + 0.2 || t >= g.end - 0.2) { toast('מזיזים את נקודת הניגון לתוך הכיתוב ואז מפצלים'); return true; }
  pushUndo(); const n = { ...g, id: 'g' + Math.random().toString(36).slice(2, 8), start: t }; g.end = t; p.graphics.push(n); p.graphics.sort((a, b) => a.start - b.start);
  tl.gSel = n.id; S.gfxSel = n.id; saveGfx(); tl.draw(); S.player.gfxKey = ''; S.player.frame(true);
  return true;
}
function deleteGfx() {
  const p = S.p, tl = S.tl, i = (p.graphics || []).findIndex(x => x.id === tl?.gSel); if (i < 0) return false;
  pushUndo(); p.graphics.splice(i, 1); tl.gSel = null; S.gfxSel = null; saveGfx(); tl.draw(); S.player.gfxKey = ''; S.player.frame(true);
  return true;
}
function splitClip() {
  const p = S.p, tl = S.tl; if (!tl) return;
  if (tl.gSel && splitGfx()) return;
  if (tl.actSel && splitAct()) return;
  const T = S.player.T, inside = k => k && T > k.start + 0.05 && T < k.start + clipLen(k) - 0.05;
  let c = clipById(p, tl.clipSel);
  if (!inside(c)) c = clipAt(p, 'V1', T);
  if (!inside(c)) return toast('אין כאן קליפ לפיצול');
  tlEdit(() => {
    if (c.frz) { const a = T - c.start, n = { ...c, id: newId(), start: r4(T), out: r4(c.in + clipLen(c) - a), tr: undefined }; c.out = r4(c.in + a); tlOf(p).clips.push(n); tl.clipSel = n.id; return; }
    const cut = r4(srcAt(c, T)), n = { ...c, id: newId(), start: r4(T), in: cut, tr: undefined };
    if (rampSegs(c)) { const u = (cut - c.in) / (c.out - c.in); n.ramp = rampSlice(c.ramp, u, 1); c.ramp = rampSlice(c.ramp, 0, u); }
    c.out = cut; tlOf(p).clips.push(n); tl.clipSel = n.id;
  });
}
/* speed of a clip: the timeline length follows; on an upper track it stops before the next clip */
function setSpeed(c, v) {
  v = Math.max(0.1, Math.min(10, +v || 1));
  const len = (c.out - c.in) / v;
  if (c.track !== 'V1') {
    const nx = Math.min(1e9, ...tlOf(S.p).clips.filter(k => k.track === c.track && k !== c && k.start >= c.start + 1e-4).map(k => k.start));
    if (c.start + len > nx) c.out = r4(c.in + (nx - c.start) * v);
  }
  c.sp = Math.abs(v - 1) < 1e-4 ? undefined : r4(v);
}
/* play the transition once: from just before it to just after it */
function previewTr(c) {
  const P = S.player, d = c.tr?.d || 0.6, a = Math.max(0, c.start - d / 2 - 0.5);
  P.seekT(a); P.play(); clearTimeout(S._trPrev);
  S._trPrev = setTimeout(() => { if (P.playing) P.pause(); }, (d + 1) * 1000);
}
/* a transition at the main-track cut nearest the playhead (or into the selected clip) */
function addTransition(t = 'fade') {
  const p = S.p, v = tlV1(p); if (!S.tl) return;
  if (v.length < 2) return toast('צריך לפחות שני קליפים בערוץ הראשי');
  let c = clipById(p, S.tl.clipSel);
  if (!(c && c.track === 'V1' && v.indexOf(c) > 0)) c = v.slice(1).sort((a, b) => Math.abs(a.start - S.player.T) - Math.abs(b.start - S.player.T))[0];
  tlEdit(() => { if (!c.tr) c.tr = { t, d: 0.6 }; S.tl.clipSel = c.id; });
  S.player.seekT(Math.max(0, c.start - 0.6));
}
/* F: hold the frame at the playhead for 2 seconds (the clip is split there and the rest moves on) */
function freezeFrame(len = 2) {
  const p = S.p, tl = S.tl; if (!tl) return;
  const T = S.player.T, on = k => k && !k.frz && T >= k.start - 1e-4 && T < k.start + clipLen(k) && (k.src === 'pod' || clipInfo(p, k).kind === 'video');
  let c = clipById(p, tl.clipSel);
  if (!on(c)) c = clipAt(p, 'V1', T);
  if (!on(c)) return toast('מעמידים את נקודת הניגון על סרטון כדי להקפיא פריים');
  tlEdit(() => {
    const t = tlOf(p), at = Math.min(Math.max(T, c.start), c.start + clipLen(c) - 0.02), src = r4(srcAt(c, at));
    const fz = { ...c, id: newId(), in: src, out: r4(src + len), frz: 1, start: r4(at), sp: undefined, tr: undefined };
    if (c.track !== 'V1') for (const k of t.clips) if (k.track === c.track && k !== c && k.start >= at - 1e-4) k.start = r4(k.start + len);
    if (at > c.start + 0.03) {
      const rest = { ...c, id: newId(), start: r4(at + (c.track === 'V1' ? 2e-4 : len)), in: src, tr: undefined };
      c.out = src;
      if (rest.out - rest.in > 0.02) t.clips.push(rest);
    } else {
      c.start = r4(c.track === 'V1' ? at + 2e-4 : at + len);
      fz.start = r4(at - (c.track === 'V1' ? 1e-4 : 0));
    }
    t.clips.push(fz); tl.clipSel = fz.id;
  });
}
function clearActRun() {
  const act = S.p.activity, r = S.tl?.actSel; if (!act || !r) return;
  pushUndo(); act.labels.fill('', r.a, r.b); act.labels = act.labels.slice(); S.tl.actSel = null; saveAct(); S.tl.draw(); spkEdited(); S.player.gfxKey = ''; S.player.frame(true);
  toast('הסימון נמחק. התגיות והמצלמות מתעדכנות לפי מה שנשאר');
}
function deleteClip() {
  const p = S.p, list = S.tl?.selList() || []; if (!list.length) return toast('לא נבחר קליפ');
  tlEdit(() => { tlOf(p).clips = tlOf(p).clips.filter(k => !list.includes(k)); S.tl.clipSel = null; S.tl.msel.clear(); });
}
/* the ramp curve editor: x = along the clip, y = speed on a log scale (0.1× bottom, 10× top) */
function rampEditor(svg, c) {
  const W = 260, H = 112, X = u => 8 + u * (W - 16), Y = v => H / 2 - Math.log10(v) * (H / 2 - 8), V = y => Math.pow(10, (H / 2 - y) / (H / 2 - 8)), U = x => (x - 8) / (W - 16);
  const draw = () => {
    const P = c.ramp.pts.slice().sort((a, b) => a[0] - b[0]);
    let path = ''; for (let i = 0; i <= 80; i++) { const u = i / 80; path += (i ? 'L' : 'M') + X(u).toFixed(1) + ' ' + Y(rampV(P, u)).toFixed(1); }
    svg.innerHTML = `${[10, 4, 2, 1, 0.5, 0.25, 0.1].map(v => `<line x1="8" x2="${W - 8}" y1="${Y(v)}" y2="${Y(v)}" class="${v === 1 ? 'one' : 'g'}"/><text x="${W - 6}" y="${Y(v) + 3}">${v}×</text>`).join('')}
      <path d="${path} L${X(1)} ${H} L${X(0)} ${H}Z" class="fill"/><path d="${path}" class="ln"/>
      ${c.ramp.pts.map((q, i) => `<circle cx="${X(q[0])}" cy="${Y(q[1])}" r="6" data-i="${i}"/>`).join('')}`;
    const l = $('#cRampLen'); if (l) l.textContent = tcs(clipLen(c));
  };
  const live = () => { c.ramp.id = 'custom'; tlNorm(S.p); S.player.seqChanged(); S.tl.resize(); updTlInfo(); draw(); };
  const pt = e => { const r = svg.getBoundingClientRect(); return [(e.clientX - r.left) * W / r.width, (e.clientY - r.top) * H / r.height]; };
  svg.onpointerdown = e => {
    const ci = e.target.closest('circle'); if (!ci) return;
    e.preventDefault(); pushUndo(); const i = +ci.dataset.i, q = c.ramp.pts[i], P = c.ramp.pts;
    const ends = q[0] <= 0 || q[0] >= 1, lo = Math.max(0, ...P.filter(x => x[0] < q[0]).map(x => x[0])) + 0.02, hi = Math.min(1, ...P.filter(x => x[0] > q[0]).map(x => x[0])) - 0.02;
    svg.setPointerCapture(e.pointerId);
    svg.onpointermove = ev => { const [x, y] = pt(ev); q[1] = r4(Math.max(0.1, Math.min(10, V(y)))); if (!ends) q[0] = r4(Math.max(lo, Math.min(hi, U(x)))); live(); };
    svg.onpointerup = () => { svg.onpointermove = svg.onpointerup = null; saveTL(); $$('#cRamp button').forEach(b => b.classList.toggle('on', false)); };
  };
  svg.ondblclick = e => {
    const ci = e.target.closest('circle'), P = c.ramp.pts;
    pushUndo();
    if (ci) { const q = P[+ci.dataset.i]; if (q[0] <= 0 || q[0] >= 1 || P.length <= 2) return; P.splice(+ci.dataset.i, 1); }
    else { const [x] = pt(e), u = r4(Math.max(0.02, Math.min(0.98, U(x)))); P.push([u, r4(rampV(P, u))]); P.sort((a, b) => a[0] - b[0]); }
    live(); saveTL();
  };
  draw();
}
/* stabilize a library video at the clip's strength (server job), then play/export from the stabilized copy */
async function stabilizeClip(c, it) {
  const p = S.p, k = stabK(c.stab), id = it.id + '_' + k; S.stabJobs ||= {};
  if (S.stabJobs[id]) return;
  const st = () => $('#cStabSt'), btn = $('#cStab'); if (btn) btn.disabled = true;
  let j;
  try { j = await api(`/api/projects/${p.id}/stabilize`, 'POST', { lid: it.id, s: c.stab }); } catch (e) { if (st()) st().textContent = 'הייצוב נכשל: ' + e.message; if (btn) btn.disabled = false; return; }
  S.stabJobs[id] = j.id; pollJobs();
  while (true) {
    await new Promise(r => setTimeout(r, 800));
    if (S.p !== p) return;
    const jj = (await api('/api/jobs?project=' + p.id).catch(() => [])).find(x => x.id === j.id);
    if (!jj) continue;
    if (jj.status === 'running' || jj.status === 'queued') { if (st()) st().textContent = `${jj.step || 'מייצב'}… ${Math.round((jj.progress || 0) * 100)}%`; continue; }
    delete S.stabJobs[id];
    if (jj.status !== 'done') { if (st()) st().textContent = 'הייצוב נכשל: ' + (jj.error || ''); renderClipProps(); return; }
    const q = await api('/api/projects/' + p.id); const o = libItem(p, it.id), n = (q.library || []).find(x => x.id === it.id);
    if (o && n) o.stab = n.stab;
    S.player?.seqChanged(); renderClipProps(); toast('הקליפ יוצב'); return;
  }
}
function splitShots(c) {
  const p = S.p, tl = S.tl; c = c || clipById(p, tl.clipSel);
  if (!c || c.src !== 'pod' || c.frz) return toast('בוחרים קודם קטע של הפודקאסט');
  const cuts = p.segments.map(g => g.start).filter(t => t > c.in + 0.15 && t < c.out - 0.15);
  if (!cuts.length) return toast('אין חיתוכי מצלמה בקטע הזה');
  tlEdit(() => {
    const t = tlOf(p), edges = [c.in, ...cuts, c.out], out = [];
    for (let i = 0; i < edges.length - 1; i++) out.push(i === 0 ? c : { ...c, id: newId(), in: r4(edges[i]), tr: undefined, kf: undefined });
    for (let i = 0; i < out.length; i++) out[i].out = r4(edges[i + 1]);
    const v = tlV1(p), at = v.indexOf(c);
    t.clips.push(...out.slice(1));
    // keep the main-track order: the new pieces follow the original one
    let s0 = c.start; for (const k of out) { k.start = r4(s0 + 1e-4 * out.indexOf(k)); s0 += clipLen(k); }
    tl.msel = new Set(out.slice(1).map(k => k.id)); tl.clipSel = c.id;
  });
  toast(`הקטע הופרד ל-${cuts.length + 1} קליפים. גוררים כל אחד מהפס העליון שלו`);
}
/* copy / cut / paste / duplicate (Ctrl+C / X / V / D). Clips keep their spacing and tracks; the main track
   gets its pieces inserted at the playhead, upper tracks use the same track if free, else a new one */
function copyClips(cut) {
  const list = S.tl.selList(); if (!list.length) return toast('בוחרים קודם קליפ (Shift+קליק לכמה)');
  const t0 = Math.min(...list.map(c => c.start));
  S.clipboard = list.slice().sort((a, b) => a.start - b.start).map(c => ({ ...JSON.parse(JSON.stringify(c)), off: r4(c.start - t0) }));
  if (cut) deleteClip(); else toast(list.length > 1 ? `הועתקו ${list.length} קליפים` : 'הקליפ הועתק');
}
function pasteClips(T) {
  const p = S.p, cb = S.clipboard, tl = S.tl; if (!cb?.length) return toast('אין מה להדביק (Ctrl+C על קליפ)');
  if (T == null) T = S.player.T;
  const out = [];
  tlEdit(() => {
    const t = tlOf(p); let v1 = T; const gmap = {};
    for (const o of cb) {
      const c = { ...JSON.parse(JSON.stringify(o)), id: newId() }; delete c.off;
      if (c.grp) c.grp = gmap[c.grp] ||= 'g' + Math.random().toString(36).slice(2, 7);
      if (c.src !== 'pod' && c.src !== 'text' && !libItem(p, c.src)) continue;
      if (c.track === 'V1' || !trackOf(p, c.track)) {
        if (c.track === 'V1' || clipInfo(p, c).kind !== 'audio') {
          if (c.src === 'text') { c.track = newTrack('video'); c.start = r4(T + o.off); t.clips.push(c); out.push(c); continue; }
          t.clips.push(c); tl.insertV1(c, v1 + 1e-3); v1 = c.start + clipLen(c); out.push(c); continue;
        }
        c.track = newTrack('audio');
      }
      const s = r4(T + o.off), len = clipLen(c), kind = trackOf(p, c.track).kind;
      const free = id => t.clips.every(q => q.track !== id || s + len <= q.start + 1e-4 || s >= q.start + clipLen(q) - 1e-4);
      if (!free(c.track)) c.track = t.tracks.find(x => x.kind === kind && x.id !== 'V1' && free(x.id))?.id || newTrack(kind);
      c.start = s; t.clips.push(c); out.push(c);
    }
    tl.msel = new Set(out.slice(1).map(c => c.id)); tl.clipSel = out[0]?.id || null;
  });
  if (out.length) toast(out.length > 1 ? `הודבקו ${out.length} קליפים` : 'הקליפ הודבק');
}
/* groups: clips with the same c.grp are selected and moved together (also across tracks) */
function groupClips() {
  const list = S.tl.selList(); if (list.length < 2) return toast('בוחרים כמה קליפים (Shift+קליק או גרירת מלבן) ואז Ctrl+G');
  const g = 'g' + Math.random().toString(36).slice(2, 7);
  tlEdit(() => list.forEach(c => { c.grp = g; }));
  toast(`${list.length} קליפים בקבוצה אחת. לחיצה על אחד בוחרת את כולם וגוררת אותם יחד`);
}
function ungroupClips() {
  const list = S.tl.selList().filter(c => c.grp); if (!list.length) return;
  const gs = new Set(list.map(c => c.grp));
  tlEdit(() => tlOf(S.p).clips.forEach(c => { if (gs.has(c.grp)) delete c.grp; }));
  toast('הקבוצה בוטלה');
}
/* the sound of a video clip goes to a clip of its own on an audio track (same timing); the video clip is
   muted, and both are grouped so they stay together */
function detachAudio(c) {
  const p = S.p;
  tlEdit(() => {
    const t = tlOf(p), free = t.tracks.find(tr => tr.kind === 'audio' && !t.clips.some(k => k.track === tr.id && k.start < c.start + clipLen(c) - 1e-3 && k.start + clipLen(k) > c.start + 1e-3));
    const a = JSON.parse(JSON.stringify(c));
    Object.assign(a, { id: newId(), track: free ? free.id : newTrack('audio'), vol: c.vol ?? 1 });
    for (const k of ['x', 'y', 's', 'op', 'rad', 'fit', 'kf', 'col', 'fx', 'key', 'bgr', 'face', 'stab', 'tr']) delete a[k];
    c.vol = 0; const g = c.grp || 'g' + Math.random().toString(36).slice(2, 7); c.grp = g; a.grp = g;
    a.start = r4(c.start); t.clips.push(a); S.tl.clipSel = a.id;
  });
  toast('האודיו הופרד לערוץ משלו. הוא מקובץ עם הווידאו (Ctrl+Shift+G מבטל)');
}
/* green screen in one click: the backdrop colour is read from the edges of the clip's picture */
async function keyColor(p, it) {
  const src = it.thumb ? `/files/${p.id}/${encodeURI(it.thumb)}` : null; if (!src) return '#00ff00';
  const im = new Image(); im.src = src;
  try { await im.decode(); } catch (e) { return '#00ff00'; }
  const cv = document.createElement('canvas'), W = cv.width = 64, H = cv.height = 36, x = cv.getContext('2d');
  x.drawImage(im, 0, 0, W, H); const d = x.getImageData(0, 0, W, H).data;
  let r = 0, g = 0, b = 0, n = 0;
  for (let y = 0; y < H; y++) for (let i = 0; i < W; i++) {
    if (y > 3 && y < H - 4 && i > 5 && i < W - 6) continue;  // the border only: the person is in the middle
    const k = (y * W + i) * 4, R = d[k], G = d[k + 1], B = d[k + 2];
    if (G > R * 1.25 && G > B * 1.1 || B > R * 1.25 && B > G * 1.1) { r += R; g += G; b += B; n++; }
  }
  if (n < 20) return '#00ff00';
  const h = v => Math.round(v / n).toString(16).padStart(2, '0'); return '#' + h(r) + h(g) + h(b);
}
async function greenKey(c) {
  const p = S.p;
  if (c.key?.on) { tlEdit(() => { c.key = { ...c.key, on: 0 }; }); return toast('המסך הירוק חזר'); }
  const color = await keyColor(p, libItem(p, c.src) || {});
  tlEdit(() => { c.key = { sim: 0.3, blend: 0.1, spill: 0.5, ...(c.key || {}), color, on: 1 }; S.tl.clipSel = c.id; });
  renderClipProps(); $('#cKeySec')?.scrollIntoView({ block: 'nearest' });
  toast(c.track === 'V1' ? 'הרקע הוסר. כדי לשים משהו מאחוריו, גוררים את הקליפ לערוץ V2 ושמים רקע ב-V1. עוצמה וריכוך שוליים בפאנל "קליפ נבחר"' : 'הרקע הוסר. עוצמה, ריכוך שוליים וניקוי הצבע מהשוליים בפאנל "קליפ נבחר"', 6000);
}
/* the sound of the main video (a synced podcast / video piece) -> clips of its sound files on audio tracks,
   cut and placed exactly like the piece. The piece itself is muted; all of them are grouped. */
async function detachPod(c) {
  const p = S.p, src = p.audio.length ? p.audio.filter(a => !a.muted) : p.cameras.filter(x => x.has_audio !== false).slice(0, 1);
  if (!src.length) return toast('אין לסרטון הזה סאונד');
  const items = [];
  for (const a of src) { const it = await podToLib(a.id); if (!it) return; items.push([a, it]); }
  const sp = clipSp(c);
  tlEdit(() => {
    const t = tlOf(p), g = c.grp || 'g' + Math.random().toString(36).slice(2, 7);
    let first = null;
    for (const [a, it] of items) {
      const r = p.sync?.sources?.[a.id] || {}, st = r.start || 0, dr = r.drift || 0;
      let i0 = (c.in - st) / (1 + dr), i1 = (c.out - st) / (1 + dr), T = c.start;
      if (i0 < 0) { T += -i0 * (1 + dr) / sp; i0 = 0; }
      i1 = Math.min(i1, it.duration || i1); if (i1 - i0 < 0.05) continue;
      const k = { id: newId(), track: newTrack('audio'), src: it.id, start: r4(T), in: r4(i0), out: r4(i1), vol: c.vol ?? 1, grp: g };
      if (sp !== 1) k.sp = sp;
      t.clips.push(k); first ||= k;
    }
    if (!first) return;
    c.vol = 0; c.grp = g; S.tl.clipSel = first.id;
  });
  toast(items.length > 1 ? `האודיו הופרד ל-${items.length} ערוצים, קובץ סאונד בכל ערוץ. הם מקובצים עם הווידאו (Ctrl+Shift+G מבטל)` : 'האודיו הופרד לערוץ משלו. הוא מקובץ עם הווידאו (Ctrl+Shift+G מבטל)', 5000);
}
/* a stereo (or multichannel) sound clip -> one mono clip per channel, each on its own audio track, grouped */
function splitChannels(c) {
  const p = S.p, it = libItem(p, c.src), n = Math.min(8, it?.channels || 2);
  if (n < 2) return toast('הקובץ הזה כבר מונו');
  tlEdit(() => {
    const t = tlOf(p), g = c.grp || 'g' + Math.random().toString(36).slice(2, 7);
    c.ch = 0; c.grp = g;
    for (let k = 1; k < n; k++) t.clips.push({ ...JSON.parse(JSON.stringify(c)), id: newId(), ch: k, track: newTrack('audio') });
    S.tl.clipSel = c.id;
  });
  toast(`הקליפ פוצל ל-${n} ערוצי מונו, כל אחד בערוץ משלו. הם מקובצים (Ctrl+Shift+G מבטל)`);
}
/* a podcast microphone (row M1, M2...) -> sound clips on an audio track, cut like the podcast pieces,
   so it can be split, trimmed and moved freely. The mic itself is muted in the podcast mix. */
async function micToClips(r) {
  const p = S.p, a = r.a;
  if (!p.sync) return toast('קודם מסנכרנים');
  let it; try { it = await api(`/api/projects/${p.id}/lib_from`, 'POST', { mid: a.id }); } catch (e) { return toast(e.message); }
  if (!libItem(p, it.id)) (p.library ||= []).push(it);
  const st = p.sync.sources?.[a.id]?.start || 0, D = it.duration || a.duration;
  let n = 0, tid;
  tlEdit(() => {
    const t = tlOf(p); tid = newTrack('audio');
    for (const pc of tlV1(p)) {
      if (pc.src !== 'pod' || pc.frz || rampSegs(pc)) continue;
      const sp = clipSp(pc), i0 = Math.max(0, pc.in - st), i1 = Math.min(D, pc.out - st);
      if (i1 - i0 < 0.05) continue;
      const k = { id: newId(), src: it.id, track: tid, start: r4(pc.start + (i0 - (pc.in - st)) / sp), in: r4(i0), out: r4(i1), vol: 1 };
      if (sp !== 1) k.sp = sp;
      if (r.ch >= 0) k.ch = r.ch;
      t.clips.push(k); n++;
    }
  });
  if (!n) return toast('המיקרופון לא נשמע באף קטע של הפודקאסט');
  const patch = { id: a.id };
  if (r.ch >= 0) { const cm = (a.ch_muted || []).slice(); cm[r.ch] = true; patch.ch_muted = a.ch_muted = cm; } else patch.muted = a.muted = true;
  try { await api('/api/projects/' + p.id, 'PATCH', { audio: [patch] }); await api(`/api/projects/${p.id}/run`, 'POST', { steps: ['mix'] }); pollJobs(); } catch (e) { toast(e.message); }
  S.tl.relayout(); S.tl.draw();
  toast(`${r.name} עבר לערוץ ${tid} לעריכה חופשית: פיצול (B), חיתוך מהקצוות, הזזה ומחיקה. ההשתקה שלו במיקס נשמרת`, 7000);
}
/* a podcast mic file with two (or more) channels and no speaker per channel -> one row per channel */
async function micSplit(r) {
  const p = S.p, a = r.a, n = a.channels || 1;
  if (n < 2) return toast('הקובץ הזה מונו');
  const map = a.channel_map.map((_, i) => p.speakers[i]?.id || p.speakers[p.speakers.length - 1]?.id || null);
  a.channel_map = map; a.mixed = false;
  try { await api('/api/projects/' + p.id, 'PATCH', { audio: [{ id: a.id, channel_map: map, mixed: false }] }); } catch (e) { return toast(e.message); }
  S.tl.relayout(); S.tl.draw();
  runSteps(['speakers', 'mix']);
  toast(`פוצל ל-${n} ערוצי מונו: ${map.map((sid, i) => `ערוץ ${i + 1} = ${spkName(sid)}`).join(', ')}. משנים את השיוך במסך המדיה`, 7000);
}
/* delete a microphone row: one channel of a multichannel file stops being used, a whole file leaves the project
   (the file on the computer stays) */
async function micDelete(r) {
  const p = S.p, a = r.a, mapped = (a.channel_map || []).filter(Boolean).length;
  const chOnly = r.ch >= 0 && mapped > 1;
  if (!await ask('מחיקת ערוץ אודיו', chOnly ? `ערוץ ${r.ch + 1} של "${a.name}" (${r.name}) יוצא מהמיקס ומציר הזמן.` : `"${a.name}" יוסר מהפרויקט ומהמיקס. הקובץ עצמו במחשב לא נמחק.`, 'מחיקה', true)) return;
  try {
    if (chOnly) { a.channel_map[r.ch] = null; await api('/api/projects/' + p.id, 'PATCH', { audio: [{ id: a.id, channel_map: a.channel_map }] }); }
    else S.p = await api(`/api/projects/${p.id}/media/${a.id}`, 'DELETE');
    if (S.p.audio.length || S.p.cameras.length) { await api(`/api/projects/${S.p.id}/run`, 'POST', { steps: ['mix'] }); pollJobs(); }
  } catch (e) { return toast(e.message); }
  toast('הערוץ נמחק. מעדכן את הסאונד…');
  if (chOnly) { S.tl.waves = {}; S.tl.relayout(); S.tl.draw(); } else route();  // a file left the project: rebuild the screen
}
function micMenu(r, x, y) {
  const mapped = r.ch >= 0, n = r.a.channels || 1;
  const it = (act, icon, label) => `<button data-m="${act}">${icon}<span>${label}</span></button>`;
  closeFloat();
  const m = document.createElement('div'); m.className = 'menu float cmenu';
  m.style.cssText = `display:block;position:fixed;left:${x}px;top:${y}px`;
  m.innerHTML = it('enh', ICON.wand, 'שיפור איכות השמע וניקוי רעשים…') + it('free', ICON.cut, 'עריכת האודיו: פיצול, חיתוך והזזה') + (!mapped && n >= 2 ? it('split', ICON.wave, `פיצול הסטריאו ל-${n} ערוצי מונו (דובר בכל ערוץ)`) : '')
    + it('fx', ICON.fx, 'אפקטים (VST)…') + it('mute', r.muted ? ICON.vol : ICON.voloff, r.muted ? 'החזרת הסאונד' : 'השתקה') + it('del', ICON.trash, 'מחיקת הערוץ');
  document.body.appendChild(m);
  const b = m.getBoundingClientRect(); if (b.bottom > innerHeight - 8) m.style.top = Math.max(8, y - b.height) + 'px'; if (b.right > innerWidth - 8) m.style.left = Math.max(8, x - b.width) + 'px';
  m.onclick = ev => { const q = ev.target.closest('[data-m]'); if (!q) return; closeFloat(); ({ enh: () => enhDlg({ mid: r.a.id }), free: () => micToClips(r), split: () => micSplit(r), fx: () => fxPanel(`mic:${r.a.id}:${r.ch}`), mute: () => S.tl.trackAct('mute:' + r.key), del: () => micDelete(r) })[q.dataset.m](); };
}
/* ---------------- better sound for a recording (server/enhance.py) ----------------
   item.enh = {nr, q, pre, file, ok} on a media file: every clip made from the file, and the podcast mix, use the
   improved copy. The original file never changes. */
const ENH = [['clean', 'ניקוי רעשים', 'מסיר רעש רקע והד. הקול עצמו נשאר כמו שהוקלט', 0.8, 0, 'wave'],
  ['phone', 'הקלטה מטלפון', 'ניקוי רעשים, וקול מלא, ברור וחזק יותר. גם להודעות קוליות', 0.8, 0.8, 'mic'],
  ['strong', 'רעש חזק', 'רחוב, רוח, מזגן או אולם. ניקוי מלא ושיפור עדין של הקול', 1, 0.5, 'bolt']];
/* the files a clip's sound comes from */
function enhFor(p, c) {
  if (c.src === 'pod') return p.audio.length ? p.audio.filter(a => !a.missing) : p.cameras.filter(x => x.id === p.sync?.reference && x.has_audio !== false && !x.missing);
  const it = libItem(p, c.src); return it && it.has_audio && !it.missing ? [it] : [];
}
function enhFiles(p) {
  const ref = p.audio.length ? [] : p.cameras.filter(x => x.has_audio !== false && (!p.sync || x.id === p.sync.reference));
  return [...p.audio, ...ref, ...(p.library || []).filter(x => x.kind !== 'image' && x.has_audio)].filter(x => !x.missing);
}
function enhDlg({ clip = null, mid = null } = {}) {
  const p = S.p, all = enhFiles(p);
  if (!clip && !mid && S.tl?.clipSel) { const c = clipById(p, S.tl.clipSel); if (c && c.src !== 'text' && enhFor(p, c).length) clip = c; }
  const from = clip ? enhFor(p, clip) : mid ? all.filter(x => x.id === mid) : [];
  for (const x of from) if (!all.includes(x)) all.push(x);
  if (!all.length) return toast('קודם מייבאים קובץ עם סאונד');
  S.player?.pause(); S.mini?.pause();
  let sel = from.length > 1 ? 'from' : (from[0] || all[0]).id;
  const targets = () => sel === 'all' ? all : sel === 'from' ? from : all.filter(x => x.id === sel), main = () => targets()[0];
  const init = main().enh, st = init ? { nr: init.nr, q: init.q, pre: init.pre } : { nr: ENH[1][3], q: ENH[1][4], pre: 'phone' };
  const bg = dlg(`<div class="mh">${ICON.wand} שיפור איכות השמע</div><div class="mb">
    ${all.length > 1 ? `<label class="dim">קובץ</label><select id="enF" style="width:100%;margin:4px 0 12px">${from.length > 1 ? `<option value="from">כל המיקרופונים (${from.length})</option>` : ''}${all.map(x => `<option value="${x.id}" ${x.id === sel ? 'selected' : ''}>${esc(x.name)}${x.enh ? ' ✓' : ''}</option>`).join('')}<option value="all">כל קבצי השמע בפרויקט (${all.length})</option></select>` : `<div style="margin-bottom:10px"><b dir="auto" style="color:var(--text)">${esc(all[0].name)}</b></div>`}
    <div class="modec">${ENH.map(([k, t, d, , , ic]) => `<button type="button" class="mcard" data-en="${k}">${ICON[ic]}<b>${t}</b><span>${d}</span></button>`).join('')}</div>
    <div style="margin-top:12px"><div class="prop"><label>ניקוי רעשים</label><input type="range" min="0" max="1" step="0.05" data-ek="nr"><span class="v" data-ev="nr"></span></div>
      <div class="prop"><label>שיפור הקול</label><input type="range" min="0" max="1" step="0.05" data-ek="q"><span class="v" data-ev="q"></span></div></div>
    <div class="enab"><div class="segc"><button type="button" data-ab="before">${ICON.play} לפני</button><button type="button" data-ab="after">${ICON.play} אחרי</button></div><div class="pbar"><i id="enP" style="width:0"></i></div><span class="dim" id="enS">שומעים 12 שניות לפני שמחליטים</span></div>
    <div class="note" style="margin-top:12px">חל על כל הקובץ, בכל הקליפים שלו. הקובץ המקורי במחשב לא משתנה. מיועד לדיבור: על מוזיקה לא כדאי להפעיל, כי היא נשמעת לתוכנה כמו רעש.</div></div>
    <div class="mf"><button class="btn ghost" data-off style="margin-inline-end:auto" hidden>חזרה למקור</button><button class="btn" data-c>ביטול</button><button class="btn pri" data-o>החלה</button></div>`, 'enhm');
  const au = {}; let playing = null, seq = 0;
  const stop = () => { for (const a of Object.values(au)) a.pause(); playing = null; ab(); };
  const ab = () => $$('[data-ab]', bg).forEach(b => { const on = playing === b.dataset.ab; b.classList.toggle('on', on); b.innerHTML = `${on ? ICON.pause : ICON.play} ${b.dataset.ab === 'before' ? 'לפני' : 'אחרי'}`; });
  const show = () => {
    $$('[data-en]', bg).forEach(b => b.classList.toggle('on', b.dataset.en === st.pre));
    for (const k of ['nr', 'q']) { $(`[data-ek="${k}"]`, bg).value = st[k]; $(`[data-ev="${k}"]`, bg).textContent = st[k] > 0 ? Math.round(st[k] * 100) + '%' : 'כבוי'; }
    $('[data-off]', bg).hidden = !targets().some(x => x.enh); $('[data-o]', bg).disabled = !(st.nr > 0 || st.q > 0);
  };
  const where = it => {  // the place in the file to listen to: the playhead, when it is on this file
    const P = S.player, T = P?.T ?? 0;
    if (!P) return 0;
    const c = clip && clip.src === it.id ? clip : tlOf(p).clips.find(k => k.src === it.id && T >= k.start && T < k.start + clipLen(k));
    if (c) return srcAt(c, Math.max(c.start, Math.min(T, c.start + clipLen(c))));
    return p.sync?.sources?.[it.id] ? Math.max(0, P.srcTime(it, P.t)) : 0;
  };
  const listen = async k => {
    if (playing === k) return stop();
    const at = playing ? au[playing].currentTime : 0, me = ++seq, it = main(), key = [it.id, st.nr, st.q].join();
    if (au.key !== key) {
      stop(); $('#enS', bg).innerHTML = '<span class="spin"></span> מכין להשמעה…';
      let r; try { r = await api(`/api/projects/${p.id}/enhance_try`, 'POST', { mid: it.id, t: where(it), nr: st.nr, q: st.q }); } catch (e) { if (bg.isConnected && me === seq) $('#enS', bg).textContent = e.message; return; }
      if (!bg.isConnected || me !== seq) return;
      for (const n of ['before', 'after']) { const a = new Audio(r[n]); a.preload = 'auto'; a.onended = stop; a.ontimeupdate = () => { if (playing === n) $('#enP', bg).style.width = a.currentTime / (a.duration || 12) * 100 + '%'; }; Object.defineProperty(au, n, { value: a, enumerable: true, configurable: true, writable: true }); }
      Object.defineProperty(au, 'key', { value: key, enumerable: false, configurable: true, writable: true });
      $('#enS', bg).textContent = r.net === false && st.nr > 0 ? 'ניקוי בסיסי: הרכיב החכם צריך אינטרנט בפעם הראשונה' : `מ-${tcs(r.t)} בהקלטה`;
    }
    for (const n of ['before', 'after']) if (n !== k) au[n].pause();
    playing = k; au[k].currentTime = at; au[k].play().catch(() => { }); ab();
  };
  const close = () => { seq++; stop(); mo.disconnect(); bg.remove(); };
  const mo = new MutationObserver(() => { if (!bg.isConnected) { seq++; for (const a of Object.values(au)) a.pause(); mo.disconnect(); } }); mo.observe(document.body, { childList: true });
  const changed = () => { seq++; if (playing) stop(); show(); };
  $$('[data-en]', bg).forEach(b => b.onclick = () => { const x = ENH.find(e => e[0] === b.dataset.en); Object.assign(st, { pre: x[0], nr: x[3], q: x[4] }); changed(); });
  $$('[data-ek]', bg).forEach(r => r.oninput = () => { st[r.dataset.ek] = +r.value; st.pre = ENH.find(e => e[3] === st.nr && e[4] === st.q)?.[0] || ''; changed(); });
  $$('[data-ab]', bg).forEach(b => b.onclick = () => listen(b.dataset.ab));
  if ($('#enF', bg)) $('#enF', bg).onchange = e => { sel = e.target.value; const o = main().enh; if (o) Object.assign(st, { nr: o.nr, q: o.q, pre: o.pre }); changed(); };
  const send = async off => {
    const files = new Set(targets().map(x => x.file)), mids = all.filter(x => files.has(x.file)).map(x => x.id);  // the same recording may be both a mic and an editor file
    close();
    try {
      const j = await api(`/api/projects/${p.id}/enhance`, 'POST', off ? { mids, off: true } : { mids, nr: st.nr, q: st.q, pre: st.pre });
      S.jobsSeen[j.id] = 'queued'; pollJobs(); toast(off ? 'חוזרים לסאונד המקורי…' : 'משפר את השמע ברקע. אפשר להמשיך לעבוד, וזה יתחלף לבד כשיהיה מוכן', 5000);
    } catch (e) { toast(e.message, 6000); }
  };
  $('[data-c]', bg).onclick = close; $('[data-o]', bg).onclick = () => send(false); $('[data-off]', bg).onclick = () => send(true);
  show();
}
/* a file's sound was replaced: new players and waveforms */
async function enhDone(mids) {
  const p = S.p, q = await api('/api/projects/' + p.id).catch(() => null); if (!q || S.p !== p) return;
  for (const k of ['cameras', 'audio', 'library']) for (const o of p[k] || []) if (mids.includes(o.id)) o.enh = (q[k] || []).find(x => x.id === o.id)?.enh;
  if (S.tl) { for (const id of mids) for (const w of Object.keys(S.tl.waves || {})) if (w === 'lib:' + id || w === id || w.startsWith(id + ':')) delete S.tl.waves[w]; S.tl.loadWaves(); S.tl.draw(); }
  S.voice = null; S.player?.seqChanged?.(); renderClipProps(); fxEnsure();
}
/* ---------------- VST effects on audio channels ----------------
   A chain = [{id, path, plugin, name, vendor, on, state}] on a microphone channel (p.audio[i].fx["<ch>"], -1 =
   the whole file) or on an audio track of the timeline (track.fx). The server renders the sound through the
   plugins (a separate program, server/vst.py): the mix of the mics is rebuilt, and audio tracks play a processed
   copy (S.fxReady). A plugin's own window opens on the computer; its settings come back when it closes. */
function fxActive(ch) { return (ch || []).filter(x => x.on !== false && x.path); }
function fxSig(ch) {
  const a = fxActive(ch).map(x => [x.path, x.plugin || '', x.state || '']); if (!a.length) return '';
  const s = JSON.stringify(a); let h = 5381; for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(36) + s.length.toString(36);
}
function fxURL(p, c, it) {
  const tr = trackOf(p, c.track); if (!tr || tr.kind !== 'audio') return null;
  const sig = fxSig(tr.fx); if (!sig || !it) return null;
  const e = S.fxReady?.[`${c.track}|${it.id}|${c.ch ?? ''}`];
  return e && e.sig === sig ? `/files/${p.id}/${e.url}` : null;
}
async function fxRefresh() {
  const p = S.p; if (!p) return;
  const sigs = {}; for (const t of (p.timeline?.tracks || [])) sigs[t.id] = fxSig(t.fx);
  let r = {}; try { r = await api(`/api/projects/${p.id}/fx/status`); } catch (e) { return; }
  if (S.p !== p) return;
  const ready = {};
  for (const [k, url] of Object.entries(r)) { const tid = k.split('|')[0]; if (sigs[tid] && sigs[tid] === fxSig(trackOf(p, tid)?.fx)) ready[k] = { url, sig: sigs[tid] }; }
  const changed = JSON.stringify(ready) !== JSON.stringify(S.fxReady || {});
  S.fxReady = ready; if (changed) S.player?.seqChanged?.();
}
/* the timeline was saved: files on tracks with effects need their processed copy (cached on the server) */
const fxEnsure = debounce(async () => {
  const p = S.p; if (!p) return;
  const any = (p.timeline?.tracks || []).some(t => t.kind === 'audio' && fxSig(t.fx));
  if (!any) { if (S.fxReady && Object.keys(S.fxReady).length) { S.fxReady = {}; S.player?.seqChanged?.(); } return; }
  try { const r = await api(`/api/projects/${p.id}/fx/apply`, 'POST'); if (r.id) pollJobs(); }
  catch (e) { toast(e.message, 5000); }
  fxRefresh();
}, 800);

function fxTarget(target) {
  const p = S.p;
  if (target.startsWith('mic:')) {
    const [, aid, chs] = target.split(':'), ch = +chs, a = p.audio.find(x => x.id === aid); if (!a) return null;
    const r = audTracks(p).find(x => x.a === a && x.ch === ch);
    return {
      name: r ? r.name + (r.sub ? ' · ' + r.sub : '') : a.name, what: 'המיקרופון',
      chain: () => (a.fx || {})[chs] || [],
      async save(chain) {
        const before = fxSig((a.fx || {})[chs]), fx = { ...(a.fx || {}) };
        if (chain.length) fx[chs] = chain; else delete fx[chs];
        a.fx = fx;
        await api('/api/projects/' + p.id, 'PATCH', { audio: [{ id: a.id, fx }] });
        S.tl?.head();
        if (fxSig(chain) !== before) { await api(`/api/projects/${p.id}/run`, 'POST', { steps: ['mix'] }); pollJobs(); toast('מעדכן את הסאונד עם האפקטים…'); }
      }
    };
  }
  if (target.startsWith('track:')) {
    const id = target.slice(6);
    return {
      name: 'ערוץ ' + id, what: 'הערוץ',
      chain: () => trackOf(p, id)?.fx || [],
      async save(chain) {
        const tr = trackOf(p, id); if (!tr) return;
        pushUndo(); if (chain.length) tr.fx = chain; else delete tr.fx;
        await api('/api/projects/' + p.id, 'PATCH', { timeline: p.timeline });
        S.tl?.head(); fxEnsure();
      }
    };
  }
  return null;
}
const FXV = { list: null, open: null };
async function fxPlugins(rescan) {
  if (!FXV.list || rescan) FXV.list = await api('/api/vst/plugins' + (rescan ? '?rescan=1' : ''));
  return FXV.list;
}
async function fxPanel(target) {
  const T = fxTarget(target); if (!T) return;
  closeFloat(); $('.modalbg.fxm')?.remove();
  const bg = document.createElement('div'); bg.className = 'modalbg fxm';
  bg.innerHTML = `<div class="modal fxmodal"><div class="mh">${ICON.fx}&nbsp; אפקטים (VST) · ${esc(T.name)}</div><div class="mb fxbody"></div>
    <div class="mf"><span class="fxnote">הסאונד של ${T.what} עובר דרך האפקטים מלמעלה למטה, בתצוגה ובייצוא</span><button class="btn pri" data-c>סגירה</button></div></div>`;
  document.body.appendChild(bg);
  const close = () => { bg.remove(); document.removeEventListener('keydown', esck, true); };
  const esck = e => { if (e.key === 'Escape' && !$('input:focus', bg) && !$('.modalbg:not(.fxm)')) { e.stopPropagation(); close(); } };
  document.addEventListener('keydown', esck, true);
  $('[data-c]', bg).onclick = close;
  bg.onmousedown = e => { if (e.target === bg) close(); };
  const body = $('.fxbody', bg);
  let picking = false, q = '', busy = '';
  const save = async chain => { try { await T.save(chain); } catch (e) { toast(e.message, 5000); } draw(); };
  const draw = async () => {
    const chain = T.chain().map(x => ({ ...x }));
    let info = null; try { info = await fxPlugins(); } catch (e) { }
    if (!bg.isConnected) return;
    const ed = FXV.open?.open && FXV.open.target === target ? FXV.open.item : null;
    let h = '';
    if (info && !info.available) h += `<div class="fxwarn">רכיב ה-VST לא מותקן במחשב הזה. מעדכנים את PodStudio לגרסה האחרונה (או מריצים שוב את install.bat)</div>`;
    h += chain.length ? `<div class="fxchain">${chain.map((x, i) => `<div class="fxit ${x.on === false ? 'off' : ''} ${ed === x.id ? 'ed' : ''}" data-i="${i}">
        <span class="fxn">${i + 1}</span>
        <label class="fxsw" title="${x.on === false ? 'הפעלת האפקט' : 'עקיפה (bypass)'}"><input type="checkbox" data-a="on" ${x.on === false ? '' : 'checked'}><i></i></label>
        <div class="fxname"><b>${esc(x.name)}</b><small>${esc(x.vendor || '')}${x.state ? '' : (x.vendor ? ' · ' : '') + 'הגדרות ברירת מחדל'}</small></div>
        <button class="btn sm ${ed === x.id ? 'on' : ''}" data-a="edit" title="פתיחת החלון של הפלאגין לשינוי ההגדרות">${ICON.fx}<span>${ed === x.id ? 'פתוח' : 'הגדרות'}</span></button>
        <button class="btn sm ico ghost" data-a="up" title="למעלה" ${i ? '' : 'disabled'}>▲</button>
        <button class="btn sm ico ghost" data-a="down" title="למטה" ${i < chain.length - 1 ? '' : 'disabled'}>▼</button>
        <button class="btn sm ico ghost danger" data-a="del" title="הסרת האפקט">${ICON.trash}</button></div>`).join('')}</div>`
      : `<div class="fxempty">אין עדיין אפקטים על ${T.what}. מוסיפים פלאגין מתוך מה שמותקן במחשב (VST3 או VST2), למשל EQ, קומפרסור או דה-אסר</div>`;
    if (!picking) h += `<button class="btn fxadd" data-a="pick" ${info && !info.available ? 'disabled' : ''}>${ICON.plus}<span>הוספת אפקט</span></button>`;
    else {
      const all = info?.plugins || [], qq = q.trim().toLowerCase();
      const list = qq ? all.filter(x => (x.name + ' ' + x.vendor).toLowerCase().includes(qq)) : all;
      h += `<div class="fxpick"><div class="row"><input type="text" class="grow" placeholder="חיפוש פלאגין או יצרן…" value="${esc(q)}" data-a="q">
          <button class="btn sm" data-a="rescan" title="סריקה מחדש של תיקיות הפלאגינים">סריקה</button><button class="btn sm" data-a="adddir" title="תיקייה נוספת עם פלאגינים">${ICON.folder}<span>תיקייה</span></button><button class="btn sm ghost" data-a="nopick">ביטול</button></div>
        <div class="fxlist">${busy ? `<div class="fxempty">${esc(busy)}</div>` : list.length ? list.map((x, i) => `<button data-p="${all.indexOf(x)}"><b>${esc(x.name)}</b><small>${esc(x.vendor)}${x.fmt !== 'VST3' ? ' · ' + x.fmt : ''}</small></button>`).join('')
          : `<div class="fxempty">${all.length ? 'לא נמצא פלאגין בשם הזה' : 'לא נמצאו פלאגינים (VST3 / VST2) בתיקיות:<br>' + (info?.dirs || []).map(d => `<span class="mono">${esc(d.path)}</span>`).join('<br>')}</div>`}</div>
        <div class="fxdirs">${info ? `${all.length} פלאגינים (VST3 ו-VST2)${info.vst2_32 ? ` · ${info.vst2_32} פלאגינים של 32 ביט לא נטענים בתוכנה של 64 ביט` : ''}` : ''}
          ${(info?.dirs || []).filter(d => d.custom).map(d => `<span class="tag">${esc(d.path)} <a data-rmdir="${esc(d.path)}" title="הסרת התיקייה">✕</a></span>`).join(' ')}</div></div>`;
    }
    body.innerHTML = h;
    const inp = $('[data-a="q"]', body);
    if (inp) { inp.oninput = () => { q = inp.value; const pos = inp.selectionStart; draw().then(() => { const n = $('[data-a="q"]', body); if (n) { n.focus(); n.setSelectionRange(pos, pos); } }); }; if (!busy) inp.focus(); }
    $$('[data-rmdir]', body).forEach(a => a.onclick = async () => { FXV.list = await api('/api/vst/dirs', 'POST', { remove: a.dataset.rmdir }); draw(); });
    body.onclick = async ev => {
      const b = ev.target.closest('[data-a],[data-p]'); if (!b || b.dataset.a === 'q') return;
      const row = b.closest('[data-i]'), i = row ? +row.dataset.i : -1, a = b.dataset.a;
      if (b.dataset.p !== undefined) return fxAdd(info.plugins[+b.dataset.p]);
      if (a === 'pick') { picking = true; return draw(); }
      if (a === 'nopick') { picking = false; q = ''; return draw(); }
      if (a === 'rescan') { busy = 'סורק את תיקיות הפלאגינים…'; draw(); try { await fxPlugins(true); } catch (e) { toast(e.message); } busy = ''; return draw(); }
      if (a === 'adddir') { try { FXV.list = await api('/api/vst/dirs', 'POST', { add: true }); } catch (e) { toast(e.message); } return draw(); }
      if (a === 'on') { chain[i].on = b.checked; return save(chain); }
      if (a === 'up' && i > 0) { [chain[i - 1], chain[i]] = [chain[i], chain[i - 1]]; return save(chain); }
      if (a === 'down' && i < chain.length - 1) { [chain[i + 1], chain[i]] = [chain[i], chain[i + 1]]; return save(chain); }
      if (a === 'del') { chain.splice(i, 1); return save(chain); }
      if (a === 'edit') return fxOpen(target, chain, i);
    };
  };
  const fxAdd = async pl => {
    busy = `טוען את ${pl.name}…`; draw();
    let r;
    try { r = await api('/api/vst/probe', 'POST', { path: pl.path }); }
    catch (e) { busy = ''; draw(); return toast(`${pl.name} לא נטען: ${e.message}`, 6000); }
    busy = '';
    let sub = null;
    if ((r.names || []).length > 1) {  // a file with several plugins inside (e.g. WaveShell)
      sub = await fxChoose(pl.name, r.names); if (!sub) return draw();
    }
    if (r.instrument && !r.effect) toast('זה כלי נגינה (VSTi), לא אפקט. הוא כנראה לא ישנה את הסאונד', 5000);
    const chain = T.chain().map(x => ({ ...x }));
    chain.push({ id: newId(), path: pl.path, plugin: sub || undefined, name: sub || r.name || pl.name, vendor: r.vendor || pl.vendor, on: true, state: null });
    picking = false; q = '';
    await save(chain);
    fxOpen(target, T.chain(), T.chain().length - 1);  // straight to its window
  };
  FXV.redraw = () => bg.isConnected && draw();
  draw();
}
function fxChoose(file, names) {
  return new Promise(res => {
    const bg = document.createElement('div'); bg.className = 'modalbg';
    bg.innerHTML = `<div class="modal fxmodal"><div class="mh">איזה פלאגין מתוך ${esc(file)}?</div><div class="mb"><input type="text" placeholder="חיפוש…"><div class="fxlist"></div></div>
      <div class="mf"><button class="btn" data-c>ביטול</button></div></div>`;
    document.body.appendChild(bg);
    const inp = $('input', bg), list = $('.fxlist', bg);
    const fill = () => { const qq = inp.value.trim().toLowerCase(); list.innerHTML = names.filter(n => n.toLowerCase().includes(qq)).map(n => `<button data-n="${esc(n)}"><b>${esc(n)}</b></button>`).join(''); };
    const done = v => { bg.remove(); res(v); };
    inp.oninput = fill; fill(); inp.focus();
    list.onclick = e => { const b = e.target.closest('[data-n]'); if (b) done(b.dataset.n); };
    $('[data-c]', bg).onclick = () => done(null);
    bg.onkeydown = e => { if (e.key === 'Escape') done(null); };
  });
}
/* the plugin's own window, on the computer. While it's open, "listen" plays the channel through the effects */
async function fxCloseOpen() {  // one plugin window at a time: the open one closes first and keeps its settings
  if (!FXV.open?.open) return;
  try { await api('/api/vst/editor', 'POST', { close: true }); } catch (e) { }
  for (let k = 0; k < 40 && FXV.open; k++) { await new Promise(r => setTimeout(r, 250)); await fxPoll(); }
}
async function fxOpen(target, chain, i) {
  await fxCloseOpen();
  const T0 = fxTarget(target); if (T0) chain = T0.chain();
  const p = S.p, P = S.player;
  let mt = 0;
  if (P) { const c1 = clipAt(p, 'V1', P.T); mt = c1 && c1.src === 'pod' ? srcAt(c1, P.T) : 0; }
  try {
    const st = await api(`/api/projects/${p.id}/vst/edit`, 'POST', { target, chain, index: i, mt, T: P?.T || 0 });
    FXV.open = { ...st, target }; FXV.done = false;
    toast(`פותח את החלון של ${chain[i].name} במחשב (אם הוא לא קופץ, הוא מאחורי PodStudio)`, 4500);
  } catch (e) { return toast(e.message, 6000); }
  fxBar(); FXV.redraw?.();
  fxPoll();
}
async function fxPoll() {
  clearTimeout(FXV.t);
  let st; try { st = await api('/api/vst/editor'); } catch (e) { FXV.t = setTimeout(fxPoll, 1500); return; }
  const cur = FXV.open; if (!cur || st.sid !== cur.sid) { fxBar(); return; }
  FXV.open = { ...st, target: cur.target };
  if (st.listen_error && st.listen_error !== cur.listen_error) toast(st.listen_error, 6000);
  if (st.open) { fxBar(); FXV.t = setTimeout(fxPoll, 700); return; }
  // the window closed: keep the settings it had
  FXV.open = null; fxBar(); FXV.redraw?.();
  if (st.error) return toast(st.error, 7000);
  const T = fxTarget(cur.target); if (!T || !S.p || S.p.id !== st.pid) return;
  const chain = T.chain().map(x => ({ ...x })); let changed = false;
  for (const s of st.states || []) { const x = chain.find(y => y.id === s.id); if (x && s.state && x.state !== s.state) { x.state = s.state; changed = true; } }
  if (changed) { await T.save(chain); FXV.redraw?.(); }
}
function fxBar() {
  let el = $('#fxbar'); const o = FXV.open;
  if (!o || !o.open) { el?.remove(); return; }
  if (!el) { el = document.createElement('div'); el.id = 'fxbar'; document.body.appendChild(el); }
  el.innerHTML = `<span class="fxdot"></span><b>${esc(o.name)}</b><span class="fxmute">החלון פתוח במחשב · ההגדרות נשמרות כשסוגרים אותו</span>
    ${o.can_listen ? `<button class="btn sm ${o.playing ? 'on' : ''}" data-l>${o.playing ? ICON.pause + '<span>עצירה</span>' : ICON.play + '<span>האזנה עם האפקטים</span>'}</button>` : ''}
    <button class="btn sm" data-x>סגירת החלון</button>`;
  const l = $('[data-l]', el);
  if (l) l.onclick = async () => { if (!o.playing) S.player?.pause?.(); try { FXV.open = { ...(await api('/api/vst/editor', 'POST', { play: !o.playing })), target: o.target }; } catch (e) { toast(e.message); } fxBar(); };
  $('[data-x]', el).onclick = () => api('/api/vst/editor', 'POST', { close: true }).then(fxPoll).catch(e => toast(e.message));
}
function duplicateClips() {
  const list = S.tl.selList(); if (!list.length) return toast('בוחרים קודם קליפ');
  const keep = S.clipboard; copyClips(); const end = Math.max(...list.map(c => c.start + clipLen(c)));
  const v1 = list.filter(c => c.track === 'V1'); pasteClips(v1.length ? Math.max(...v1.map(c => c.start + clipLen(c))) - 2e-3 : end); S.clipboard = keep;
}
/* markers: p.markers = [{t, n (note), c (colour)}] in timeline time. M adds one at the playhead (or removes it) */
const saveMk = debounce(() => api('/api/projects/' + S.p.id, 'PATCH', { markers: S.p.markers || [] }).catch(e => toast('שמירה נכשלה: ' + e.message)), 400);
const MK_COLS = ['#ffb02e', '#ff5470', '#7FE3FF', '#c6f432', '#b48cff'];
function toggleMarker() {
  const p = S.p, T = r4(S.player.T), M = (p.markers ||= []), near = M.find(m => Math.abs(m.t - T) * (S.tl?.pps || 50) < 5);
  pushUndo();
  if (near) M.splice(M.indexOf(near), 1); else { M.push({ t: T, c: MK_COLS[0] }); M.sort((a, b) => a.t - b.t); }
  saveMk(); S.tl?.draw(); updTlInfo();
}
async function editMarker(m) {
  const v = await modal({ title: 'סמן ב־' + tc(m.t), text: 'הערה קצרה שתופיע ליד הסמן', input: m.n || '', ok: 'שמירה', alt: 'מחיקת הסמן' });
  if (v == null) return;
  pushUndo();
  if (v === false) S.p.markers.splice(S.p.markers.indexOf(m), 1); else m.n = v.trim() || undefined;
  saveMk(); S.tl?.draw();
}
/* Up / Down: jump to the previous / next cut, clip edge or marker */
function jumpEdit(dir) {
  const P = S.player, T = P.T, pts = new Set([0, tlDur(S.p)]);
  for (const c of tlOf(S.p).clips) { pts.add(r4(c.start)); pts.add(r4(c.start + clipLen(c))); }
  for (const m of S.p.markers || []) pts.add(m.t);
  const L = [...pts].sort((a, b) => a - b), to = dir > 0 ? L.find(x => x > T + 0.01) : L.findLast(x => x < T - 0.01);
  if (to != null) P.seekT(to);
}
function toggleSnap() { S.snapOn = !S.snapOn; localStorage.setItem('ps_snap', S.snapOn ? '1' : '0'); $('#tSnap')?.classList.toggle('on', S.snapOn); toast(S.snapOn ? 'הצמדה פעילה' : 'הצמדה כבויה: גוררים בחופשיות'); }
/* ducking: where someone talks (sound of the video tracks minus silences, found by the server), and the gain
   of a ducked clip at timeline time T. Same ramps as the export (server/voice.py). */
const DUCK = { att: 0.15, rel: 0.6 };
function voiceKey(p) {
  const t = tlOf(p), vid = new Set(t.tracks.filter(x => x.kind === 'video' && !x.muted).map(x => x.id));
  if (!t.clips.some(c => c.duck > 0)) return '';
  return JSON.stringify(t.clips.filter(c => vid.has(c.track) && !c.duck).map(c => [c.src, c.start, c.in, c.out, c.sp, c.frz, c.vol > 0]));
}
function ensureVoice(p) {
  const k = voiceKey(p); if (!k || S.voice?.key === k || S.voiceBusy === k) return;
  S.voiceBusy = k;
  clearTimeout(S.voiceT);
  S.voiceT = setTimeout(async () => {
    try { const r = await api(`/api/projects/${p.id}/voice`, 'POST', { timeline: tlOf(p) }); S.voice = { key: k, ranges: r.ranges }; }
    catch (e) { }
    S.voiceBusy = null; S.tl?.draw(); if (voiceKey(p) !== k) ensureVoice(p);
  }, 400);
}
function talkAt(T) {
  let d = 0;
  for (const [a, b] of S.voice?.ranges || []) {
    if (a - DUCK.att > T) break;
    d = Math.max(d, Math.min(1, Math.max(0, (T - (a - DUCK.att)) / DUCK.att), Math.max(0, (b + DUCK.rel - T) / DUCK.rel)));
  }
  return d;
}
/* video effects: c.fx = {blur, vig, grain, sharp, glitch, shake: 0..1, bw} (server/effects.py) */
const FXK = [['blur', 'טשטוש'], ['vig', 'וינייטה (שוליים כהים)'], ['grain', 'גרעיניות (פילם)'], ['sharp', 'חידוד'], ['glitch', 'הפרדת צבעים (גליץ\')'], ['shake', 'רעידת מצלמה']];
const fxOn = c => !!c?.fx && (!!c.fx.bw || FXK.some(([k]) => (c.fx[k] || 0) > 0.005));
const FX_LOOKS = [['', 'בלי', {}], ['film', 'פילם', { grain: 0.45, vig: 0.4 }], ['bw', 'שחור-לבן', { bw: 1, sharp: 0.3, vig: 0.3 }], ['dream', 'חלום', { blur: 0.15, vig: 0.5 }], ['glitch', 'גליץ\'', { glitch: 0.6, grain: 0.3 }], ['action', 'אקשן', { shake: 0.5, sharp: 0.4 }]];
function fxCSS(fx, w, h) {
  const f = [], m = Math.min(w, h);
  if ((fx.blur || 0) > 0.005) f.push(`blur(${(m * 0.035 * fx.blur * 0.75).toFixed(2)}px)`);
  if ((fx.sharp || 0) > 0.005) f.push(`contrast(${(1 + 0.12 * fx.sharp).toFixed(3)})`, `saturate(${(1 + 0.08 * fx.sharp).toFixed(3)})`);
  if (fx.bw) f.push('grayscale(1)');
  if ((fx.glitch || 0) > 0.005) { const n = ((2 + 14 * fx.glitch) * w / 1280).toFixed(1); f.push(`drop-shadow(-${n}px 0 rgba(255,0,0,.55))`, `drop-shadow(${n}px 0 rgba(0,170,255,.55))`); }
  return f.join(' ');
}
let GRAIN = null;
function grainURL() {
  if (GRAIN) return GRAIN;
  const cv = document.createElement('canvas'); cv.width = cv.height = 192; const g = cv.getContext('2d'), d = g.createImageData(192, 192);
  for (let i = 0; i < d.data.length; i += 4) { const v = Math.random() * 255; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; }
  g.putImageData(d, 0, 0); return (GRAIN = cv.toDataURL());
}
/* text animations (server/timeline.py text_anim): c.ain / c.aout in TANIMS, c.ad seconds */
const TANIMS = [['', 'בלי'], ['fade', 'הופעה'], ['pop', 'קפיצה'], ['slide', 'החלקה'], ['zoom', 'זום'], ['type', 'הקלדה']];
const animD = (c, k) => c[k] === 'type' ? (c.ad || Math.max(0.5, Math.min(2, Array.from(String(c.text || '').replace(/\n/g, '')).length * 0.045))) : (c.ad || 0.5);
function textAnim(c, u) {
  const st = { op: 1, s: 1, dy: 0, ch: 1 }, L = clipLen(c);
  const one = (a, p, out) => {
    const e = 1 - (1 - p) * (1 - p);
    if (a === 'fade') st.op *= p;
    else if (a === 'pop') { st.s *= out ? 0.4 + 0.6 * p : (p < 0.6 ? 0.4 + 0.7 * p / 0.6 : 1.1 - 0.1 * (p - 0.6) / 0.4); st.op *= out ? p : Math.min(1, p / 0.3); }
    else if (a === 'slide') { st.dy += (out ? -0.06 : 0.06) * (1 - e); st.op *= p; }
    else if (a === 'zoom') { st.s *= 1.5 - 0.5 * e; st.op *= p; }
    else if (a === 'type') st.ch = Math.min(st.ch, p);
  };
  if (c.ain) { const d = Math.min(animD(c, 'ain'), L / 2); if (u < d) one(c.ain, Math.max(0, u / d), false); }
  if (c.aout) { const d = Math.min(animD(c, 'aout'), L / 2); if (u > L - d) one(c.aout, Math.max(0, (L - u) / d), true); }
  return st;
}
/* ready-made titles for the "Text" button */
const TTPL = [
  ['title', 'כותרת ראשית', { text: 'כותרת ראשית', font: 'Heebo Black', size: 130, color: '#ffffff', bg: '', x: 0.5, y: 0.45, ain: 'pop', aout: 'fade' }],
  ['lower', 'שם ותפקיד (למטה)', { text: 'שם הדובר\nתפקיד', font: 'Heebo Black', size: 64, color: '#ffffff', bg: '#16223d', x: 0.5, y: 0.82, ain: 'slide', aout: 'slide' }],
  ['quote', 'ציטוט מוקלד', { text: '״המשפט החשוב מהפרק״', font: 'Heebo Bold', size: 80, color: '#ffffff', bg: '', x: 0.5, y: 0.5, ain: 'type', aout: 'fade' }],
  ['chapter', 'כותרת פרק', { text: 'פרק 1', font: 'Heebo Black', size: 72, color: '#0b0d10', bg: '#c6f432', x: 0.5, y: 0.14, ain: 'slide', aout: 'fade' }],
  ['cta', 'הירשמו לערוץ', { text: 'הירשמו לערוץ', font: 'Heebo Black', size: 76, color: '#ffffff', bg: '#FF6B4A', x: 0.5, y: 0.7, ain: 'zoom', aout: 'pop' }],
  ['plain', 'טקסט פשוט', { text: 'טקסט חדש', font: 'Heebo Black', size: 90, color: '#ffffff', bg: '', x: 0.5, y: 0.5 }],
];
function textMenu(btn) {
  closeFloat();
  const r = btn.getBoundingClientRect(), m = document.createElement('div'); m.className = 'menu float';
  m.style.cssText = `display:block;position:fixed;left:${r.left}px;top:${r.top - 6}px;transform:translateY(-100%)`;
  m.innerHTML = `<div class="dim" style="font-size:calc(11.5px*var(--fk));padding:4px 10px 6px">הוספת טקסט בנקודה הנוכחית</div>` + TTPL.map(([k, l, o]) => `<button data-tt="${k}"><span class="ttsw" style="background:${o.bg || '#2a3142'};color:${o.bg ? o.color : '#fff'}">א</span><span>${l}</span></button>`).join('');
  document.body.appendChild(m);
  m.onclick = ev => { const b = ev.target.closest('[data-tt]'); if (!b) return; closeFloat(); addText(TTPL.find(x => x[0] === b.dataset.tt)[2]); };
}
/* fade in / out of a clip (c.fi, c.fo seconds): 0..1 at timeline time T (server: timeline.fade_gain) */
function fadeG(c, T) {
  if (!c || !(c.fi > 0 || c.fo > 0)) return 1;
  const u = T - c.start, L = clipLen(c); let g = 1;
  if (c.fi > 0) g *= Math.min(1, Math.max(0, u / c.fi));
  if (c.fo > 0) g *= Math.min(1, Math.max(0, (L - u) / c.fo));
  return g;
}
const duckGain = (c, T) => c.duck > 0 && S.voice ? 1 - (1 - Math.pow(10, -c.duck / 20)) * talkAt(T) : 1;
/* studio voice: the same chain as the export (server/voice.py vox_filter), built with Web Audio on a media
   element the first time it is needed; volume then goes through the chain's gain */
/* clip volume: stored as a linear gain (c.vol), edited in dB. -60 dB and below = silent */
const vol2db = v => v <= 0.001 ? -60 : Math.max(-60, Math.min(12, Math.round(20 * Math.log10(v) * 2) / 2));
const db2vol = d => d <= -59.9 ? 0 : r4(10 ** (d / 20));
const dbTxt = v => { const d = vol2db(v); return d <= -60 ? -60 : d; };
function audOut(el, vol, vox, ch) {
  vol = Math.max(0, vol); vox = Math.max(0, Math.min(1, vox || 0)); ch = ch == null ? null : +ch;
  if (!el._wa && !vox && vol <= 1 && ch == null) { el.volume = vol; return; }  // a boost above 0 dB or one channel needs Web Audio
  if (!el._wa) {
    try {
      const ac = S.actx ||= new AudioContext(), src = ac.createMediaElementSource(el), f = t => { const b = ac.createBiquadFilter(); b.type = t; return b; };
      const hp = f('highpass'), p1 = f('peaking'), p2 = f('peaking'), p3 = f('peaking'), cp = ac.createDynamicsCompressor(), g = ac.createGain();
      p1.frequency.value = 250; p1.Q.value = 1.17; p2.frequency.value = 3200; p2.Q.value = 0.92; p3.frequency.value = 9000; p3.Q.value = 0.92;
      cp.attack.value = 0.008; cp.release.value = 0.12; cp.knee.value = 6;
      src.connect(hp); hp.connect(p1); p1.connect(p2); p2.connect(p3); p3.connect(cp); cp.connect(g); g.connect(ac.destination);
      el._wa = { src, hp, p1, p2, p3, cp, g, ch: null };
    } catch (e) { el.volume = Math.min(1, vol); return; }
  }
  if (S.actx.state === 'suspended') S.actx.resume();
  const w = el._wa; el.volume = 1;
  if (w.ch !== ch) {  // route one channel to both speakers (a stereo file split into two mono clips)
    try {
      w.src.disconnect(); if (w.mg) w.mg.disconnect();
      if (ch == null) w.src.connect(w.hp);
      else {
        const ac = S.actx; w.sp ||= ac.createChannelSplitter(8); w.mg ||= ac.createChannelMerger(2);
        w.sp.disconnect(); w.src.connect(w.sp); w.sp.connect(w.mg, ch, 0); w.sp.connect(w.mg, ch, 1); w.mg.connect(w.hp);
      }
      w.ch = ch;
    } catch (e) { }
  }
  w.hp.frequency.value = vox ? 80 : 10; w.p1.gain.value = -4 * vox; w.p2.gain.value = 4 * vox; w.p3.gain.value = 2 * vox;
  w.cp.threshold.value = vox ? -12 - 12 * vox : 0; w.cp.ratio.value = 1 + 3 * vox;
  w.g.gain.value = vol * (1 + 1.5 * vox);
}
/* cut [a, b) out of the main track and pull everything after it closer (other tracks are moved, not cut:
   music keeps playing across the cut) */
function rippleV1(a, b) {
  const t = tlOf(S.p), L = b - a, add = [];
  t.clips = t.clips.filter(c => {
    const s = c.start, e = s + clipLen(c);
    if (c.track !== 'V1') { if (s >= b - 1e-4) c.start = r4(s - L); else if (s > a) c.start = r4(a); return true; }
    if (e <= a + 1e-4) return true;
    if (s >= b - 1e-4) { c.start = r4(s - L); return true; }
    if (s >= a - 1e-4 && e <= b + 1e-4) return false;
    const k = c.frz ? 0 : clipSp(c);
    if (s < a && e > b) {
      const n = { ...c, id: newId(), in: r4(c.in + (b - s) * k), start: r4(a + 1e-4), tr: undefined };
      if (c.frz) n.out = r4(c.in + (e - b));
      add.push(n); c.out = r4(c.in + (a - s) * (k || 1)); return true;
    }
    if (s < a) { c.out = r4(c.in + (a - s) * (k || 1)); return true; }
    if (c.frz) c.out = r4(c.in + (e - b)); else c.in = r4(c.in + (b - s) * k);
    c.start = r4(a); return true;
  });
  t.clips.push(...add);
  if (S.p.markers?.length) { for (const m of S.p.markers) { if (m.t >= b) m.t = r4(m.t - L); else if (m.t > a) m.t = r4(a); } saveMk(); }
  if (S.p.chapters?.length) {  // chapters move with the cut
    for (const ch of S.p.chapters) { if (ch.t >= b) ch.t = r4(ch.t - L); else if (ch.t > a) ch.t = r4(a); }
    saveCh();
  }
}
/* the "remove silences" panel */
function renderSil() {
  const box = $('#silBox'); if (!box) return;
  const o = S.silOpt ||= { thr: -38, min: 0.6, pad: 0.15, fillers: true };
  const found = S.sil, tot = found ? found.reduce((x, r) => x + r.b - r.a, 0) : 0, nf = found ? found.filter(r => r.kind !== 'silence').length : 0;
  box.innerHTML = `<div class="note" style="margin:0 0 8px">מוצא שתיקות ומילות מילוי ("אממ", "אה") בערוץ הראשי ומוריד אותן. אפשר לבטל עם Ctrl+Z.</div>
    <div class="prop"><label>שקט מתחת ל- (dB)</label><input type="range" min="-55" max="-25" step="1" value="${o.thr}" data-so="thr"><span class="v">${o.thr}</span></div>
    <div class="prop"><label>שתיקה מעל (שנ׳)</label><input type="range" min="0.3" max="2" step="0.05" value="${o.min}" data-so="min"><span class="v">${o.min}</span></div>
    <div class="prop"><label>להשאיר אוויר (שנ׳)</label><input type="range" min="0" max="0.4" step="0.01" value="${o.pad}" data-so="pad"><span class="v">${o.pad}</span></div>
    <div class="prop chk"><label>גם "אממ" ו"אה"</label><div><input type="checkbox" id="silF" ${o.fillers ? 'checked' : ''}></div></div>
    <div class="row" style="gap:6px;margin-top:8px;flex-wrap:wrap"><button class="btn sm pri" id="silFind">${ICON.search} חיפוש</button>
      ${found?.length ? `<button class="btn sm" id="silCut">${ICON.cut} חיתוך הכל</button><button class="btn sm ghost" id="silClr">ניקוי סימון</button>` : ''}</div>
    ${found ? `<div class="note" style="margin-top:8px">${found.length ? `נמצאו ${found.length - nf} שתיקות${o.fillers ? ` ו-${nf} מילות מילוי` : ''}, יחד <b dir="ltr">${tcs(tot)}</b>. הן מסומנות באדום ובכתום בציר הזמן.` : 'לא נמצאו שתיקות לפי ההגדרות האלה.'}${o.fillers && S.silNoWords ? '<br>מילות מילוי מזוהות רק אחרי תמלול (כתוביות).' : ''}</div>` : ''}`;
  $$('[data-so]', box).forEach(r => r.oninput = () => { o[r.dataset.so] = +r.value; r.nextElementSibling.textContent = r.value; });
  $('#silF').onchange = e => { o.fillers = e.target.checked; };
  $('#silFind').onclick = async () => {
    const b = $('#silFind'); b.disabled = true; b.innerHTML = '<span class="spin"></span> מחפש…';
    try {
      const r = await api(`/api/projects/${S.p.id}/silences`, 'POST', { ...o, timeline: tlOf(S.p) });
      S.sil = r.ranges; S.silNoWords = !r.words;
    } catch (e) { toast(e.message); }
    renderSil(); S.tl?.draw();
  };
  if ($('#silCut')) $('#silCut').onclick = () => {
    const rs = S.sil.slice().sort((x, y) => y.a - x.a);
    tlEdit(() => { for (const r of rs) rippleV1(r.a, r.b); });
    toast(`נחתכו ${rs.length} קטעים (${tcs(tot)}). Ctrl+Z מבטל`);
    S.sil = null; renderSil(); S.player.seekT(Math.min(S.player.T, tlDur(S.p)));
  };
  if ($('#silClr')) $('#silClr').onclick = () => { S.sil = null; renderSil(); S.tl?.draw(); };
}
/* delete the In-Out range from every track and close the gap */
function deleteRange() {
  const p = S.p, a = S.inT ?? 0, b = Math.min(S.outT ?? tlDur(p), tlDur(p)), L = b - a;
  if (S.inT == null && S.outT == null) return toast('מסמנים קודם קטע עם I ו-O');
  if (L < 0.05) return toast('נקודת ה-Out לפני ה-In');
  tlEdit(() => {
    const t = tlOf(p), add = [];
    t.clips = t.clips.filter(c => {
      const s = c.start, e = s + clipLen(c);
      if (e <= a + 1e-4) return true;
      if (s >= b - 1e-4) { c.start = r4(s - L); return true; }
      if (s >= a && e <= b) return false;
      const k = c.frz ? 0 : clipSp(c);  // timeline seconds -> source seconds (a freeze frame keeps its frame)
      if (s < a && e > b) {
        const n = { ...c, id: newId(), in: r4(c.in + (b - s) * k), start: r4(a + 1e-4), tr: undefined };
        if (c.frz) n.out = r4(c.in + (e - b));
        add.push(n); c.out = r4(c.in + (a - s) * (k || 1)); return true;
      }
      if (s < a) { c.out = r4(c.in + (a - s) * (k || 1)); return true; }
      if (c.frz) c.out = r4(c.in + (e - b)); else c.in = r4(c.in + (b - s) * k);
      c.start = r4(a); return true;
    });
    t.clips.push(...add);
    S.inT = S.outT = null; S.tl.clipSel = null;
  });
  S.player.seekT(a);
}
function updTlInfo() {
  const el = $('#tlinfo'); if (!el || !S.p) return;
  const n = tlOf(S.p).clips.length;
  const ns = S.tl ? S.tl.selList().length : 0;
  el.textContent = `${n} ${n === 1 ? 'קליפ' : 'קליפים'} · ${tcs(tlDur(S.p))}` + (S.p.sync && !isAudio(S.p) ? ` · ${S.p.segments.length} שוטים` : '') + (ns > 1 ? ` · נבחרו ${ns}` : '');
}
/* the subtitles selected on the timeline: their own appear effect (or the one of all subtitles) */
function renderSubProps() {
  const sec = $('#subSelSec'), box = $('#subProps'); if (!sec || !S.tl) return;
  const L = S.tl.selSubs(); sec.hidden = !L.length; if (!L.length) { box.innerHTML = ''; return; }
  const cur = L.every(x => (x.anim || '') === (L[0].anim || '')) ? (L[0].anim || '') : null, def = SUB_ANIMS.find(a => a[0] === (S.p.settings.sub_anim || 'pop'))?.[1];
  box.innerHTML = `<div class="dim" style="font-size:calc(12px*var(--fk));margin-bottom:6px">${L.length > 1 ? `${L.length} כתוביות נבחרו (Shift+קליק מוסיף)` : `"${esc(L[0].text.slice(0, 40))}"`}</div>
    <div class="prop chk animrow"><label>אפקט הופעה</label><div class="chips3" id="subAnimSel"><button data-sa="" class="${cur === '' ? 'on' : ''}" title="האפקט של כל הכתוביות (${def})">כמו כולן</button>${SUB_ANIMS.map(([v, l]) => `<button data-sa="${v}" class="${cur === v ? 'on' : ''}">${l}</button>`).join('')}</div></div>`;
  $$('[data-sa]', box).forEach(b => b.onclick = () => {
    pushUndo(); for (const x of L) { if (b.dataset.sa) x.anim = b.dataset.sa; else delete x.anim; }
    saveSubs(); renderSubProps(); const P = S.player; P.subKey = ''; P.curSub = null;
    const t0 = m2T(S.p, L[0].start); if (t0 != null) { P.seekT(Math.max(0, t0 - 0.3)); P.play(); setTimeout(() => P.pause(), 1300); }
  });
}
/* properties of the selected clip (left panel) */
function renderClipProps() {
  const box = $('#clipProps'); if (!box) return;
  const p = S.p, c = clipById(p, S.tl?.clipSel);
  $('#clipSec').hidden = !c;
  if (!c) { box.innerHTML = ''; return; }
  const ci = clipInfo(p, c), { name, it } = ci, kind = trackOf(p, c.track)?.kind === 'audio' && ci.kind === 'video' ? 'audio' : ci.kind;  // a video's detached sound is an audio clip
  const pod = kind === 'pod', aud = pod || it?.has_audio, layer = kind === 'video' || kind === 'image';
  const canSp = !c.frz && (pod || kind === 'video' || kind === 'audio');
  const hasPrev = c.track === 'V1' && kind !== 'audio' && tlV1(p).indexOf(c) > 0, enhL = aud && !c.frz ? enhFor(p, c) : [];
  const pic = pod || kind === 'video' || kind === 'image', ce = effC(c, S.player.T);
  const csl = (k, label) => sl('col.' + k, label, -1, 1, 0.01, c.col?.[k] || 0, v => Math.round(v * 100));
  const sl = (id, label, min, max, step, val, fmt) => `<div class="prop"><label>${label}</label><input type="range" min="${min}" max="${max}" step="${step}" value="${val}" data-cp="${id}"><span class="v" data-cpv="${id}">${fmt(val)}</span></div>`;
  const pct = v => Math.round(v * 100) + '%';
  box.innerHTML = `<div class="clipname">${kind === 'audio' ? ICON.wave : kind === 'image' ? ICON.photo : kind === 'text' ? ICON.type : ICON.film}<b dir="auto">${esc(name)}</b><span class="dim mono">${spLabel(c) ? `<span dir="ltr">${spLabel(c)}</span> · ` : ''}${tcs(clipLen(c))}</span></div>
    <div class="dim" style="font-size:calc(11.5px*var(--fk));margin:2px 0 8px">ערוץ ${c.track} · מ-<span dir="ltr">${tc(c.start)}</span>${pod ? ` · מקטע <span dir="ltr">${tcs(c.in)}–${tcs(c.out)}</span>` : ''}</div>
    ${kind === 'text' ? `<textarea id="cText" dir="auto" rows="3" class="ctext">${esc(c.text || '')}</textarea>
      <div class="prop"><label>גופן</label><select id="cFont" style="grid-column:2/-1">${fontOpts(c.font || 'Heebo Black')}</select></div>
      ${sl('size', 'גודל', 20, 260, 1, c.size || 90, v => Math.round(v))}
      <div class="prop chk"><label>צבע</label>${colorCtl('color', c.color || '#ffffff')}</div>
      <div class="prop chk"><label>רקע</label>${colorCtl('bg', c.bg || '', ['', '#000000', '#16223d', '#FFFFFF', '#c6f432', '#FFD84D', '#FF6B4A'])}</div>
      <div class="sublbl">אנימציה</div>
      <div class="prop chk"><label>כניסה</label><div class="segc anims" data-anim="ain">${TANIMS.map(([k, l]) => `<button data-v="${k}" class="${(c.ain || '') === k ? 'on' : ''}">${l}</button>`).join('')}</div></div>
      <div class="prop chk"><label>יציאה</label><div class="segc anims" data-anim="aout">${TANIMS.filter(x => x[0] !== 'type' || true).map(([k, l]) => `<button data-v="${k}" class="${(c.aout || '') === k ? 'on' : ''}">${k === 'type' ? 'מחיקה' : l}</button>`).join('')}</div></div>
      ${c.ain || c.aout ? sl('ad', 'משך האנימציה', 0.2, 2, 0.05, c.ad || (c.ain === 'type' ? animD(c, 'ain') : 0.5), v => (+v).toFixed(2) + 's') : ''}` : ''}
    ${layer ? `<div class="prop"><label>במסך</label><div class="segc" id="cFit" style="grid-column:2/-1"><button data-v="fit" class="${c.fit !== 'fill' ? 'on' : ''}">התאמה</button><button data-v="fill" class="${c.fit === 'fill' ? 'on' : ''}">מילוי</button></div></div>
      ${sl('s', 'גודל', 0.1, 1.5, 0.01, ce.s ?? 1, pct)}` : ''}
    ${layer || kind === 'text' ? `<div class="prop"><label>מיקום</label><div class="segc pos5" id="cPos" style="grid-column:2/-1" title="מקום מהיר. אפשר גם לגרור על התצוגה">
        <button data-pos="ts" title="למעלה מימין">↗</button><button data-pos="te" title="למעלה משמאל">↖</button><button data-pos="c" title="${layer ? 'מסך מלא' : 'במרכז'}">${layer ? 'מלא' : 'מרכז'}</button><button data-pos="bs" title="למטה מימין">↘</button><button data-pos="be" title="למטה משמאל">↙</button></div></div>
      ${sl('op', 'שקיפות', 0.05, 1, 0.01, ce.op ?? 1, pct)}${layer ? sl('rad', 'עיגול פינות', 0, 120, 1, c.rad || 0, v => Math.round(v)) : ''}
      <div class="note" style="margin:2px 0 6px">גוררים את השכבה על התצוגה כדי להזיז אותה, ואת הפינה כדי לשנות גודל.</div>` : ''}
    ${canSp ? `<div class="prop"><label>מהירות ×</label><div class="segc spd" id="cSp" dir="ltr" style="grid-column:2/-1">${[0.25, 0.5, 1, 2, 4].map(v => `<button data-sp="${v}" class="${Math.abs(clipSp(c) - v) < 1e-3 ? 'on' : ''}">${v}</button>`).join('')}</div></div>
      ${sl('sp', 'מותאם', 0.1, 4, 0.05, clipSp(c), v => (+v).toFixed(2) + '×')}
      ${kind === 'video' ? `<div class="sublbl">רמפת מהירות</div>
      <div class="trg looks" id="cRamp"><button data-ramp="" class="${c.ramp ? '' : 'on'}">בלי</button>${RAMPS.map(([k, l]) => `<button data-ramp="${k}" class="${c.ramp?.id === k ? 'on' : ''}">${l}</button>`).join('')}${c.ramp?.id === 'custom' ? '<button class="on">מותאם</button>' : ''}</div>
      ${c.ramp ? `<div class="rampbox"><svg id="cRampSvg" viewBox="0 0 260 112"></svg></div><div class="note" style="margin:2px 0 8px">גוררים נקודות למעלה (מהר) או למטה (לאט). דאבל־קליק על הקו מוסיף נקודה, ועל נקודה מוחק אותה. אורך הקליף: <span dir="ltr" id="cRampLen">${tcs(clipLen(c))}</span></div>` : ''}` : ''}` : ''}
    ${hasPrev ? `<div id="cTrSec"><div class="sublbl">מעבר מהקליפ הקודם</div><div class="trg">${[['', 'חיתוך']].concat(TRANS).map(([k, l]) => `<button data-tr="${k}" class="${(c.tr?.t || '') === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      ${c.tr ? sl('trd', 'משך (שנ׳)', 0.2, 2, 0.05, c.tr.d || 0.5, v => (+v).toFixed(2)) : ''}</div>` : ''}
    ${pic || kind === 'text' ? `<div id="cKfSec"><div class="sublbl">אנימציה ${c.kf?.length ? `<span class="dim">· ${c.kf.length} נקודות</span>` : ''}</div>
      ${pod ? `${sl('s', 'זום', 1, 3, 0.01, ce.s ?? 1, pct)}${sl('x', 'מרכז אופקי', 0, 1, 0.01, ce.x ?? 0.5, pct)}${sl('y', 'מרכז אנכי', 0, 1, 0.01, ce.y ?? 0.5, pct)}` : ''}
      <div class="row" style="gap:6px;flex-wrap:wrap;margin:4px 0 6px">
        <button class="btn sm" id="kAdd" title="שומר את המיקום, הגודל והשקיפות כרגע כנקודת אנימציה">◆ נקודה כאן</button>
        ${c.kf?.length ? `<button class="btn sm ghost" id="kPrev" title="הנקודה הקודמת">‹</button><button class="btn sm ghost" id="kNext" title="הנקודה הבאה">›</button><button class="btn sm ghost" id="kDel" title="מוחק את הנקודה שבנקודת הניגון">מחיקת נקודה</button><button class="btn sm ghost" id="kClr">ניקוי</button>` : ''}
      </div>
      <div class="row" style="gap:6px;flex-wrap:wrap;margin-bottom:6px"><button class="btn sm ghost" data-kfp="in">זום פנימה</button><button class="btn sm ghost" data-kfp="out">זום החוצה</button>${kind === 'text' ? '<button class="btn sm ghost" data-kfp="pop">הופעה</button>' : '<button class="btn sm ghost" data-kfp="pan">תנועה</button>'}</div>
      <div class="note" style="margin:0 0 8px">אחרי שיש נקודה אחת, כל שינוי של מיקום, גודל או שקיפות (גם בגרירה על התצוגה) נשמר כנקודה בזמן הנוכחי.</div></div>` : ''}
    ${kind === 'video' || kind === 'image' ? `<div id="cBgrSec"><div class="sublbl">הסרת רקע חכמה (בלי מסך ירוק)</div>
      <div class="prop chk"><label>הפעלה</label><div><input type="checkbox" id="bOn" ${c.bgr?.on ? 'checked' : ''}></div></div>
      ${c.bgr?.on ? `${sl('bgr.soft', 'ריכוך שוליים', 0, 1, 0.01, c.bgr.soft ?? 0.3, pct)}
        <div class="note" id="bState" style="margin:0 0 8px">${it?.mask ? 'מוכן לייצוא ✓' : S.maskJobs?.[it?.id] ? 'מכין לייצוא…' : '<button class="btn sm" id="bBuild">הכנה לייצוא</button> מעבר אחד על הקליפ כדי שהייצוא יסיר את הרקע.'}</div>` : ''}</div>
      <div id="cKeySec"><div class="sublbl">הסרת רקע (מסך ירוק)</div>
      <div class="prop chk"><label>הפעלה</label><div><input type="checkbox" id="kOn" ${c.key?.on ? 'checked' : ''}></div></div>
      ${c.key?.on ? `<div class="prop chk"><label>צבע הרקע</label>${colorCtl('kcol', c.key.color || '#00ff00', ['#00ff00', '#00b140', '#0047bb', '#0000ff'])}</div>
        <div class="row" style="gap:6px;margin:0 0 6px"><button class="btn sm" id="kPick" title="לוחצים על הרקע בתצוגה כדי לבחור את הצבע שלו">בחירת צבע מהתצוגה</button></div>
        ${sl('key.sim', 'עוצמה', 0.02, 0.8, 0.01, c.key.sim ?? 0.3, pct)}${sl('key.blend', 'ריכוך שוליים', 0, 0.5, 0.01, c.key.blend ?? 0.1, pct)}${sl('key.spill', 'ניקוי צבע מהשוליים', 0, 1, 0.01, c.key.spill ?? 0.5, pct)}` : ''}</div>` : ''}
    ${pic ? `<div id="cColSec"><div class="sublbl">צבע</div><div class="trg looks">${LOOKS.map(([k, l]) => `<button data-look="${k}" class="${(c.col?.look || '') === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      ${csl('br', 'בהירות')}${csl('ct', 'ניגודיות')}${csl('sat', 'רוויה')}${csl('tmp', 'טמפרטורה')}${csl('tint', 'גוון')}
      <div class="prop"><label>LUT</label><select id="cLut" style="grid-column:2/-1"><option value="">ללא</option>${(p.luts || []).map(l => `<option value="${l.id}" ${c.col?.lut === l.id ? 'selected' : ''}>${esc(l.name)}</option>`).join('')}<option value="+">ייבוא קובץ ‎.cube‎…</option></select></div>
      ${c.col?.lut ? sl('col.li', 'עוצמת LUT', 0, 1, 0.01, c.col.li ?? 1, pct) : ''}
      <div class="row" style="gap:6px;margin:6px 0 4px;flex-wrap:wrap"><button class="btn sm" id="cColAll" title="אותו צבע לכל הסרטונים והתמונות בציר הזמן">החלה על כל הקליפים</button><button class="btn sm ghost" id="cColReset">איפוס</button></div>
      <input type="file" id="cLutFile" accept=".cube" hidden></div>` : ''}
    ${layer ? `<div id="cFaceSec"><div class="sublbl">מסגור אוטומטי לפי פנים</div>
      <div class="row" style="gap:6px;flex-wrap:wrap;margin-bottom:4px"><button class="btn sm" id="cFace">${ICON.wand} ${c.face ? 'זיהוי מחדש' : 'מסגור לפי פנים'}</button>${c.face ? '<button class="btn sm ghost" id="cFaceOff">ביטול</button>' : ''}</div>
      <div class="note" id="cFaceSt" style="margin:2px 0 8px">${c.face ? (c.face.length > 1 ? `המסגרת עוקבת אחרי הפנים (${c.face.length} נקודות תנועה).` : 'המסגרת ממורכזת על הפנים.') : 'התמונה ממלאת את המסגרת והחיתוך זז כך שהפנים תמיד במרכז, גם כשהן זזות. שימושי במיוחד ב-9:16.'}</div></div>` : ''}
    ${pic ? `<div class="sublbl">אפקטים</div>
      <div class="trg looks" id="cFxLooks">${FX_LOOKS.map(([k, l]) => `<button data-fxl="${k}" class="${(c.fx?.look || '') === k && (k || !fxOn(c)) ? 'on' : ''}">${l}</button>`).join('')}</div>
      ${FXK.map(([k, l]) => sl('fx.' + k, l, 0, 1, 0.01, c.fx?.[k] || 0, v => +v > 0.005 ? pct(v) : 'כבוי')).join('')}
      <div class="prop chk"><label>שחור-לבן</label><div><input type="checkbox" id="cFxBw" ${c.fx?.bw ? 'checked' : ''}></div></div>` : ''}
    ${kind === 'video' && !c.frz ? `<div class="sublbl">ייצוב תמונה</div>
      ${sl('stab', 'עוצמת ייצוב', 0, 1, 0.1, c.stab || 0, v => +v > 0 ? pct(v) : 'כבוי')}
      <div class="row" style="gap:6px;margin:2px 0 4px" id="cStabRow" ${c.stab && !stabReady(it, c) ? '' : 'hidden'}><button class="btn sm" id="cStab">${ICON.wand} ייצוב הקליפ</button></div>
      <div class="note" id="cStabSt" style="margin:2px 0 8px">${!c.stab ? 'מחליק צילום רועד (מצלמה ביד, טלפון). התמונה מוגדלת מעט כדי להסתיר את השוליים.' : stabReady(it, c) ? 'מיוצב ✓ התצוגה והייצוא משתמשים בגרסה המיוצבת.' : S.stabJobs?.[it.id + '_' + stabK(c.stab)] ? 'מייצב…' : 'לוחצים "ייצוב הקליפ". הניתוח נעשה פעם אחת לכל קובץ.'}</div>` : ''}
    ${c.frz ? `<div class="note" style="margin:2px 0 8px">פריים קפוא מ-<span dir="ltr">${tcs(c.in)}</span>. גוררים את הקצוות כדי לשנות את האורך.</div>` : ''}
    <div class="sublbl">הופעה והיעלמות</div>${sl('fi', 'הופעה הדרגתית', 0, Math.min(5, r4(clipLen(c) / 2)), 0.05, c.fi || 0, v => +v > 0 ? (+v).toFixed(2) + 's' : 'כבוי')}${sl('fo', 'היעלמות הדרגתית', 0, Math.min(5, r4(clipLen(c) / 2)), 0.05, c.fo || 0, v => +v > 0 ? (+v).toFixed(2) + 's' : 'כבוי')}
    ${aud && !c.frz ? `<div class="prop vdbp"><label>עוצמה</label><input type="range" min="-60" max="12" step="0.5" value="${vol2db(c.vol ?? 1)}" data-cp="vdb"><span class="v vdb"><input type="number" id="cVdb" min="-60" max="12" step="0.5" value="${dbTxt(c.vol ?? 1)}" dir="ltr" title="dB · ‏0 = בלי שינוי, ‎-60 = שקט"><small>dB</small></span></div>` + sl('vox', 'קול אולפן', 0, 1, 0.05, c.vox || 0, v => +v > 0 ? pct(v) : 'כבוי') : ''}
    ${enhL.length ? `<div class="row" style="gap:6px;flex-wrap:wrap;margin:6px 0"><button class="btn sm" id="cEnh" title="ניקוי רעשים, ושיפור הקלטות מטלפון או באיכות נמוכה">${ICON.wand} שיפור איכות השמע…</button>${enhL.every(x => x.enh) ? '<span class="tag ok">משופר</span>' : ''}</div>` : ''}
    ${aud && !c.frz && c.track !== 'V1' ? sl('duck', 'הנמכה בדיבור', 0, 24, 1, c.duck || 0, v => +v > 0 ? `−${v}dB` : 'כבוי')
      + `<div class="note" style="margin:2px 0 6px">${c.duck > 0 ? `הקליפ יורד ב-${c.duck}dB כשמישהו מדבר (הקו הצהוב בציר הזמן), ועולה בחזרה בהפסקות.` : 'מפעילים כדי שהמוזיקה תרד לבד כשמישהו מדבר.'}</div>` : ''}
    <div class="row" style="margin-top:10px;gap:6px;flex-wrap:wrap"><button class="btn sm" id="cSplit">${ICON.cut} פיצול<kbd>B</kbd></button><button class="btn sm" id="cDel">${ICON.trash} מחיקה<kbd>Del</kbd></button>${canSp && kind !== 'audio' ? `<button class="btn sm" id="cFrz">${ICON.snow} הקפאה<kbd>F</kbd></button>` : ''}</div>`;
  const live = () => { saveTL(); S.player.syncSeq(false); S.player.frame(true); S.tl.draw(); };
  $$('[data-cp]', box).forEach(r => {
    r.onpointerdown = () => pushUndo();
    r.oninput = () => {
      const k = r.dataset.cp;
      if (k === 'sp') { if (c.ramp) { c.ramp = undefined; $$('#cRamp button').forEach(b => b.classList.toggle('on', !b.dataset.ramp)); } setSpeed(c, +r.value); tlNorm(p); S.player.seqChanged(); S.tl.resize(); updTlInfo(); $('[data-cpv="sp"]', box).textContent = spLabel(c) || '1×'; $$('#cSp button').forEach(b => b.classList.toggle('on', Math.abs(clipSp(c) - b.dataset.sp) < 1e-3)); saveTL(); return; }
      if (k.startsWith('bgr.')) { c.bgr = { ...(c.bgr || {}), [k.slice(4)]: r4(+r.value) }; $(`[data-cpv="${k}"]`, box).textContent = pct(+r.value); live(); return; }
      if (k.startsWith('key.')) { c.key = { ...(c.key || {}), [k.slice(4)]: r4(+r.value) }; $(`[data-cpv="${k}"]`, box).textContent = pct(+r.value); live(); return; }
      if (k.startsWith('col.')) { const kk = k.slice(4); c.col = { ...(c.col || {}), [kk]: r4(+r.value) }; if (kk !== 'li') delete c.col.look; $(`[data-cpv="${k}"]`, box).textContent = kk === 'li' ? pct(+r.value) : Math.round(r.value * 100); $$('[data-look]', box).forEach(b => b.classList.toggle('on', (c.col.look || '') === b.dataset.look)); live(); return; }
      if (KFK.includes(k)) { setProp(c, k, +r.value); $(`[data-cpv="${k}"]`, box).textContent = pct(+r.value); live(); return; }
      if (k.startsWith('fx.')) { const kk = k.slice(3); c.fx = { ...(c.fx || {}), [kk]: +r.value > 0.005 ? r4(+r.value) : undefined, look: undefined }; if (!fxOn(c)) c.fx = undefined; $(`[data-cpv="${k}"]`, box).textContent = +r.value > 0.005 ? pct(+r.value) : 'כבוי'; $$('[data-fxl]', box).forEach(b => b.classList.toggle('on', !b.dataset.fxl && !fxOn(c))); live(); return; }
      if (k === 'stab') { c.stab = +r.value > 0 ? r4(+r.value) : undefined; $('[data-cpv="stab"]', box).textContent = +r.value > 0 ? pct(+r.value) : 'כבוי'; saveTL(); S.player.seqChanged(); return; }
      if (k === 'ad') { c.ad = +r.value; $('[data-cpv="ad"]', box).textContent = (+r.value).toFixed(2) + 's'; live(); return; }
      if (k === 'fi' || k === 'fo') { c[k] = +r.value >= 0.05 ? +r.value : undefined; $(`[data-cpv="${k}"]`, box).textContent = +r.value >= 0.05 ? (+r.value).toFixed(2) + 's' : 'כבוי'; live(); return; }
      if (k === 'vox' || k === 'duck') { c[k] = +r.value > 0 ? +r.value : undefined; $(`[data-cpv="${k}"]`, box).textContent = +r.value > 0 ? (k === 'vox' ? pct(+r.value) : `−${r.value}dB`) : 'כבוי'; live(); return; }
      if (k === 'vdb') { c.vol = db2vol(+r.value); $('#cVdb', box).value = dbTxt(c.vol); live(); return; }
      if (k === 'trd') { c.tr.d = r4(+r.value); $('[data-cpv="trd"]', box).textContent = (+r.value).toFixed(2); live(); return; }
      c[k] = +r.value; $(`[data-cpv="${k}"]`, box).textContent = k === 'size' || k === 'rad' ? Math.round(r.value) : pct(+r.value); live(); };
  });
  const dk = $('[data-cp="duck"]', box); if (dk) dk.onchange = () => renderClipProps();
  const vd = $('#cVdb', box); if (vd) { vd.onfocus = () => pushUndo(); vd.onchange = () => { const v = Math.max(-60, Math.min(12, parseFloat(vd.value) || 0)); c.vol = db2vol(v); vd.value = dbTxt(c.vol); $('[data-cp="vdb"]', box).value = vol2db(c.vol); live(); }; }
  const sb = $('[data-cp="stab"]', box); if (sb) sb.onchange = () => renderClipProps();
  if ($('#cEnh')) $('#cEnh').onclick = () => enhDlg({ clip: c });
  if ($('#cStab')) $('#cStab').onclick = () => stabilizeClip(c, it);
  $$('#cFit button').forEach(b => b.onclick = () => tlEdit(() => { c.fit = b.dataset.v; }));
  $$('[data-fxl]', box).forEach(b => b.onclick = () => tlEdit(() => { const L = FX_LOOKS.find(x => x[0] === b.dataset.fxl); c.fx = L[0] ? { ...L[2], look: L[0] } : undefined; }));
  if ($('#cFxBw')) $('#cFxBw').onchange = e => tlEdit(() => { c.fx = { ...(c.fx || {}), bw: e.target.checked ? 1 : undefined, look: undefined }; if (!fxOn(c)) c.fx = undefined; });
  $$('[data-anim]', box).forEach(g => $$('button', g).forEach(b => b.onclick = () => {
    tlEdit(() => { c[g.dataset.anim] = b.dataset.v || undefined; });
    const k = g.dataset.anim, d = Math.min(animD(c, k), clipLen(c) / 2);
    if (b.dataset.v) S.player.seekT(k === 'ain' ? c.start : c.start + clipLen(c) - d - 0.05), setTimeout(() => S.player.play(), 50), setTimeout(() => S.player.pause(), 50 + (d + 0.3) * 1000);
  }));
  if ($('#cFace')) {
    $('#cFace').onclick = async () => {
      const st = () => $('#cFaceSt'), b = $('#cFace'); b.disabled = true;
      try {
        const img = it.kind === 'image', a = c.in, z = c.frz ? c.in : c.out, n = Math.min(160, Math.max(2, Math.ceil((z - a) / 0.4)));
        const sm = await scanFaces(img ? `/files/${p.id}/media:${it.id}` : `/files/${p.id}/${it.proxy || 'media:' + it.id}`,
          () => c.frz ? [c.in] : Array.from({ length: n + 1 }, (_, i) => r4(a + (z - a) * i / n)), img, f => { if (st()) st().textContent = `מחפש פנים… ${Math.round(f * 100)}%`; });
        const path = facePath(sm);
        if (!path) { if (st()) st().textContent = 'לא נמצאו פנים בקליפ.'; b.disabled = false; return; }
        tlEdit(() => { c.face = path; c.fit = 'fill'; });
      } catch (e) { if (st()) st().textContent = 'הזיהוי נכשל: ' + e.message; b.disabled = false; }
    };
    if ($('#cFaceOff')) $('#cFaceOff').onclick = () => tlEdit(() => { c.face = undefined; });
  }
  $$('#cPos button').forEach(b => b.onclick = () => tlEdit(() => placeClip(c, b.dataset.pos)));
  if (kind === 'text') {
    const ta = $('#cText');
    ta.onfocus = () => pushUndo();
    ta.oninput = () => { c.text = ta.value; live(); };
    bindFontSelect($('#cFont'), f => tlEdit(() => { c.font = f; }));
    bindColors(box, (k, v) => tlEdit(() => { c[k] = v; }));
  }
  $$('[data-tr]', box).forEach(b => b.onclick = () => { tlEdit(() => { if (!b.dataset.tr) c.tr = undefined; else c.tr = { t: b.dataset.tr, d: c.tr?.d || 0.6 }; }); if (b.dataset.tr) previewTr(c); });
  if ($('#bOn')) {
    const build = () => {
      const st = () => $('#bState');
      buildMask(it, f => { if (st()) st().textContent = `מכין לייצוא… ${Math.round(f * 100)}%`; })
        .then(() => { if (st()) st().textContent = 'מוכן לייצוא ✓'; }).catch(e => { if (st()) st().textContent = 'ההכנה נכשלה: ' + e.message; });
    };
    $('#bOn').onchange = e => { tlEdit(() => { c.bgr = e.target.checked ? { soft: 0.3, ...(c.bgr || {}), on: 1 } : c.bgr ? { ...c.bgr, on: 0 } : undefined; }); if (e.target.checked && !it.mask) build(); };
    if ($('#bBuild')) $('#bBuild').onclick = build;
  }
  if ($('#kOn')) {
    $('#kOn').onchange = e => tlEdit(() => { c.key = e.target.checked ? { color: '#00ff00', sim: 0.3, blend: 0.1, spill: 0.5, ...(c.key || {}), on: 1 } : c.key ? { ...c.key, on: 0 } : undefined; });
    if ($('#kPick')) $('#kPick').onclick = () => { S.pickKey = c.id; S.player.el.classList.add('picking'); toast('לוחצים על הרקע בתצוגה'); };
    if (c.key?.on) bindColors($('#cKeySec'), (k, v) => tlEdit(() => { c.key = { ...c.key, color: v }; }));
  }
  if ($('#kAdd')) {
    const u = () => r4(Math.max(0, Math.min(clipLen(c), S.player.T - c.start)));
    $('#kAdd').onclick = () => tlEdit(() => { const e = effC(c, S.player.T), f = { t: u() }; for (const k of KFK) f[k] = r4(e[k] ?? KFD[k]); c.kf = (c.kf || []).filter(x => Math.abs(x.t - f.t) >= 0.04).concat(f).sort((a, b) => a.t - b.t); });
    const jump = d => { const L = (c.kf || []).map(f => c.start + f.t).sort((a, b) => a - b), T = S.player.T; const t = d > 0 ? L.find(x => x > T + 0.02) : L.reverse().find(x => x < T - 0.02); if (t != null) { S.player.seekT(t); renderClipProps(); } };
    if ($('#kPrev')) { $('#kPrev').onclick = () => jump(-1); $('#kNext').onclick = () => jump(1); }
    if ($('#kDel')) $('#kDel').onclick = () => tlEdit(() => { const v = u(), n = c.kf.length; c.kf = c.kf.filter(x => Math.abs(x.t - v) >= 0.04); if (c.kf.length === n) toast('אין נקודה בנקודת הניגון'); if (!c.kf.length) c.kf = undefined; });
    if ($('#kClr')) $('#kClr').onclick = () => tlEdit(() => { c.kf = undefined; });
    $$('[data-kfp]', box).forEach(b => b.onclick = () => tlEdit(() => {
      const L = r4(clipLen(c)), e0 = { x: c.x ?? 0.5, y: c.y ?? 0.5, s: c.s ?? 1, op: c.op ?? 1 }, s0 = pod ? 1 : e0.s, v = b.dataset.kfp;
      const A = { t: 0, ...e0, s: s0 }, B = { t: L, ...e0, s: s0 };
      if (v === 'in') B.s = r4(s0 * (pod ? 1.3 : 1.25)); else if (v === 'out') A.s = r4(s0 * (pod ? 1.3 : 1.25));
      else if (v === 'pop') { A.s = r4(s0 * 0.6); A.op = 0; B.t = Math.min(0.5, L); }
      else { A.x = r4(e0.x - 0.06); B.x = r4(e0.x + 0.06); if (pod) { A.s = B.s = 1.2; } }
      c.kf = [A, B];
    }));
  }
  if (pic) {
    const keepLut = () => c.col?.lut ? { lut: c.col.lut, li: c.col.li ?? 1 } : {};
    $$('[data-look]', box).forEach(b => b.onclick = () => tlEdit(() => { const L = LOOKS.find(x => x[0] === b.dataset.look); c.col = { ...keepLut(), ...L[2], ...(L[0] ? { look: L[0] } : {}) }; if (!colOn(c.col)) c.col = undefined; }));
    $('#cColReset').onclick = () => tlEdit(() => { c.col = undefined; });
    $('#cColAll').onclick = () => tlEdit(() => { for (const k of tlOf(p).clips) if (k !== c && (k.src === 'pod' || ['video', 'image'].includes(libItem(p, k.src)?.kind))) k.col = c.col ? { ...c.col } : undefined; toast('הצבע הוחל על כל הקליפים'); });
    $('#cLut').onchange = async e => {
      const v = e.target.value;
      if (v !== '+') return tlEdit(() => { c.col = { ...(c.col || {}), lut: v || undefined, li: v ? (c.col?.li ?? 1) : undefined }; if (!colOn(c.col)) c.col = undefined; });
      e.target.value = c.col?.lut || '';
      $('#cLutFile').click();
    };
    $('#cLutFile').onchange = async e => {
      const f = e.target.files[0]; if (!f) return;
      const before = new Set((p.luts || []).map(x => x.id));
      await uploadFiles([f], 'lut', () => { });
      const n = (S.p.luts || []).find(x => !before.has(x.id)) || (S.p.luts || []).find(x => x.name === f.name.replace(/\.cube$/i, ''));
      if (n) tlEdit(() => { c.col = { ...(c.col || {}), lut: n.id, li: 1 }; });
    };
  }
  $$('#cSp button').forEach(b => b.onclick = () => tlEdit(() => { c.ramp = undefined; setSpeed(c, +b.dataset.sp); }));
  $$('[data-ramp]', box).forEach(b => b.onclick = () => { tlEdit(() => { const R = RAMPS.find(x => x[0] === b.dataset.ramp); c.ramp = R ? { id: R[0], pts: R[2].map(x => x.slice()) } : undefined; if (R) c.sp = undefined; }); if (b.dataset.ramp) { S.player.seekT(c.start); S.player.play(); } });
  if ($('#cRampSvg')) rampEditor($('#cRampSvg'), c);
  const sr = $('[data-cp="sp"]', box); if (sr) sr.onchange = () => renderClipProps();
  if ($('#cFrz')) $('#cFrz').onclick = () => freezeFrame();
  $('#cSplit').onclick = splitClip; $('#cDel').onclick = deleteClip;
}
/* quick places for a layer: corners (picture in picture) or full screen / centre */
function placeClip(c, pos) {
  const P = S.player, { kind, it } = clipInfo(S.p, c), m = 0.04;
  if (pos === 'c') { c.x = 0.5; c.y = 0.5; if (kind !== 'text') c.s = 1; return; }
  if (kind !== 'text' && (c.s ?? 1) > 0.6) c.s = 0.38;
  let fw, fh;
  if (kind === 'text') { const r = P.ext[c.id]?.box?.firstChild?.getBoundingClientRect(); fw = r ? r.width / P.w : 0.5; fh = r ? r.height / P.h : 0.1; }
  else { const [bw, bh] = clipBox(P.w, P.h, c, it); fw = bw / P.w; fh = bh / P.h; }
  const mx = m, my = m * P.w / P.h;
  c.x = r4(pos.endsWith('s') ? 1 - mx - fw / 2 : mx + fw / 2);
  c.y = r4(pos.startsWith('t') ? my + fh / 2 : 1 - my - fh / 2);
}
function addText(tpl) {
  const p = S.p, T = S.player.T, len = 4;
  tlEdit(() => {
    const c = { id: newId(), track: '', src: 'text', start: r4(T), in: 0, out: len, text: 'טקסט חדש', font: 'Heebo Black', size: 90, color: '#ffffff', bg: '', x: 0.5, y: 0.5, ...(tpl || {}) };
    c.track = tlOf(p).tracks.filter(x => x.kind === 'video' && x.id !== 'V1').reverse().find(x => S.tl.fits(x.id, T, len, c.id) === T)?.id || newTrack('video');
    tlOf(p).clips.push(c); S.tl.clipSel = c.id;
  });
  setTimeout(() => { const ta = $('#cText'); if (ta) { ta.focus(); ta.select(); } }, 50);
}
/* the media bin: files for the free timeline */
/* a podcast camera / mic as an editor file (same file, no copy) */
async function podToLib(mid) {
  const p = S.p;
  try {
    const it = await api(`/api/projects/${p.id}/lib_from`, 'POST', { mid });
    if (!libItem(p, it.id)) { (p.library ||= []).push(it); renderLib(); pollJobs(); }
    const o = libItem(p, it.id);
    if (!o.duration) { toast('הקובץ עוד לא מוכן'); return null; }
    return o;
  } catch (e) { toast(e.message); return null; }
}
function renderLib() {
  const box = $('#lib'); if (!box) return;
  const p = S.p, L = p.library || [];
  const used = new Set(L.map(x => x.file));
  const podSrc = [...p.cameras.map(c => ({ ...c, kind: 'video' })), ...p.audio.map(a => ({ ...a, kind: 'audio' }))].filter(x => !used.has(x.file));
  box.innerHTML = `<div class="libdrop" id="libDrop"><button class="btn sm" id="libPick">${ICON.imp} ייבוא</button><span class="dim" title="ייבוא דרך הכפתור משאיר את הקבצים במקומם. גרירה מעתיקה אותם לתיקיית הפרויקט">או גוררים לכאן סרטונים, תמונות ומוזיקה</span></div>
    ${L.length ? `<div class="libg">${L.map(it => `<div class="libi ${it.missing ? 'miss' : ''}" draggable="true" data-lib="${it.id}" title="${esc(it.name)} · ${it.missing ? 'הקובץ לא נמצא. לוחצים כדי לבחור אותו מחדש' : 'גוררים לציר הזמן, או +'}">
      <div class="th k-${it.kind}" ${it.thumb && !it.missing ? `style="background-image:url('/files/${p.id}/${encodeURI(it.thumb)}')"` : ''}>${it.missing ? `<button class="lmiss" data-librel="${it.id}">${ICON.alert}<span>חסר · בחירה מחדש</span></button>` : it.kind === 'audio' ? ICON.wave : it.thumb ? '' : '<span class="spin"></span>'}
        <span class="d">${it.kind === 'image' ? 'תמונה' : tcs(it.duration)}</span>
        <button class="la" data-libadd="${it.id}" title="הוספה לציר הזמן">${ICON.plus}</button><button class="la del" data-libdel="${it.id}" title="הסרה מהפרויקט">${ICON.trash}</button></div>
      <div class="nm" dir="auto">${esc(it.name)}</div></div>`).join('')}</div>` : ''}
    ${podSrc.length ? `<div class="lsh" style="margin-top:10px">${ICON.mic} קבצי הפודקאסט <span class="dim">${podSrc.length}</span></div><div class="libg">${podSrc.map(it => `<div class="libi pods" draggable="true" data-pods="${it.id}" title="${esc(it.name)} · ${it.missing ? 'הקובץ לא נמצא' : 'גוררים לציר הזמן, או +, כקליפ נפרד'}">
      <div class="th k-${it.kind}" ${it.thumb && !it.missing ? `style="background-image:url('/files/${p.id}/${encodeURI(it.thumb)}')"` : ''}>${it.missing ? ICON.alert : it.kind === 'audio' ? ICON.wave : it.thumb ? '' : '<span class="spin"></span>'}
        <span class="d">${tcs(it.duration)}</span>${it.missing ? '' : `<button class="la" data-podadd="${it.id}" title="הוספה לציר הזמן">${ICON.plus}</button>`}</div>
      <div class="nm" dir="auto">${esc(it.name)}</div></div>`).join('')}</div>` : ''}
    <input type="file" id="libFile" multiple accept="video/*,audio/*,image/*,${RARE_A},${RARE_V},${RARE_I}" hidden>`;
  $$('[data-pods]', box).forEach(el => { el.ondragstart = e => { e.dataTransfer.setData('text/x-pods', el.dataset.pods); e.dataTransfer.effectAllowed = 'copy'; }; el.ondblclick = () => podToLib(el.dataset.pods).then(it => it && addClip(it, null, null)); });
  $$('[data-podadd]', box).forEach(b => b.onclick = e => { e.stopPropagation(); podToLib(b.dataset.podadd).then(it => it && addClip(it, null, null)); });
  $$('.libi', box).forEach(el => {
    el.ondragstart = e => { e.dataTransfer.setData('text/x-lib', el.dataset.lib); e.dataTransfer.effectAllowed = 'copy'; };
    el.ondblclick = () => addClip(libItem(p, el.dataset.lib), null, null);
  });
  $$('[data-libadd]', box).forEach(b => b.onclick = e => { e.stopPropagation(); addClip(libItem(p, b.dataset.libadd), null, null); });
  $$('[data-librel]', box).forEach(b => b.onclick = e => { e.stopPropagation(); relinkMedia(b.dataset.librel); });
  $$('[data-libdel]', box).forEach(b => b.onclick = async e => {
    e.stopPropagation(); const it = libItem(p, b.dataset.libdel), n = tlOf(p).clips.filter(c => c.src === it.id).length;
    if (!await ask('הסרת קובץ', n ? `"${it.name}" מופיע ${n} פעמים בציר הזמן, והוא יוסר גם משם.` : `להסיר את "${it.name}" מהפרויקט?`, 'הסרה', true)) return;
    await api(`/api/projects/${p.id}/media/${it.id}`, 'DELETE');
    p.library = p.library.filter(x => x !== it); tlOf(p).clips = tlOf(p).clips.filter(c => c.src !== it.id);
    S.undo = []; S.redo = []; histButtons(); tlNorm(p); S.player?.seqChanged(); S.tl?.draw(); renderLib(); renderClipProps(); updTlInfo();
  });
  $('#libPick').onclick = () => nativeImport('clip', () => { renderLib(); S.tl?.loadWaves(); }, () => $('#libFile').click());
  $('#libFile').onchange = async e => { await importClips([...e.target.files]); };
  bindDrop([$('#libDrop')], files => importClips(files));
}
/* import through the system file dialog: the files stay where they are (no copy on C:). Falls back to the
   browser picker (which has to copy) where no native dialog can open. Returns the new editor files. */
async function nativeImport(kind, after, fallback) {
  const before = new Set((S.p.library || []).map(x => x.id));
  let r; try { r = await api(`/api/projects/${S.p.id}/import_pick`, 'POST', { kind }); } catch (e) { toast(e.message, 6000); return []; }
  if (r.error) { fallback?.(); return []; }
  if (r.errors?.length) toast(r.errors.join(' · '), 8000);
  if (!r.added?.length) return [];
  if (kind === 'clip') { const q = await api('/api/projects/' + S.p.id); S.p.library = q.library || []; }
  else await loadP(S.p.id);
  const cv = r.added.filter(x => x.conv);
  if (cv.length) toast(cv.some(x => x.conv === 'wait') ? 'זוהה פורמט פחות נפוץ. אפשר כבר לעבוד, וההמרה ל-MP4 רצה ברקע' : `זוהה פורמט פחות נפוץ והומר (${[...new Set(cv.map(x => x.conv))].join(', ')}). הקובץ המקורי לא השתנה`, 5000);
  else toast(r.added.length === 1 ? 'הקובץ נוסף. הוא נשאר במקום שלו במחשב, בלי העתקה' : `${r.added.length} קבצים נוספו, בלי העתקה`, 4000);
  (after || mediaTab)(); pollJobs();
  return (S.p.library || []).filter(x => !before.has(x.id));
}
const bytes = n => n >= 1e9 ? (n / 1e9).toFixed(1) + ' GB' : n >= 1e6 ? Math.round(n / 1e6) + ' MB' : n > 0 ? Math.max(1, Math.round(n / 1e3)) + ' KB' : '0';
/* disk space: what each project keeps on C: and buttons to give it back */
/* which chip draws the window (graphics card or processor), a quick speed test of the editor, and the switch */
function gpuName() {
  try {
    const gl = document.createElement('canvas').getContext('webgl'); if (!gl) return { name: 'אין WebGL', soft: true };
    const d = gl.getExtension('WEBGL_debug_renderer_info'), n = d ? gl.getParameter(d.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    return { name: String(n).replace(/^ANGLE \((.*)\)$/, '$1'), soft: /swiftshader|llvmpipe|software|basic render/i.test(n) };
  } catch (e) { return { name: '?', soft: true }; }
}
function perfTest() {
  const out = {}, ms = f => { const t = performance.now(); for (let i = 0; i < 20; i++) f(); return (performance.now() - t) / 20; };
  if (S.tl?.ctx) out.tl = ms(() => { S.tl._sl = S.tl.sc.scrollLeft; try { S.tl._draw(); } finally { S.tl._sl = null; } });
  if (S.player) out.pv = ms(() => S.player.frame(true));
  return out;
}
async function perfDlg() {
  let pr; try { pr = await api('/api/window/prefs'); } catch (e) { pr = { gpu: true, frozen: false }; }
  const g = gpuName(), t = perfTest(), f = v => v == null ? '—' : `<span dir="ltr">${v.toFixed(1)} ms</span>`;
  const verdict = v => v == null ? '' : v < 8 ? '<span class="tag ok">חלק</span>' : v < 20 ? '<span class="tag">סביר</span>' : '<span class="tag bad">כבד</span>';
  const bg = dlg(`<div class="mh">${ICON.bolt} ביצועים והאצת חומרה</div><div class="mb"><div>
    <div class="perfg">
      <div><span class="dim">מצייר את החלון</span><b dir="ltr">${esc(g.name)}</b><span class="dim">${g.soft ? 'מעבד (בלי כרטיס מסך)' : 'כרטיס מסך'}</span></div>
      <div><span class="dim">ציור ציר הזמן</span><b>${f(t.tl)}</b>${verdict(t.tl)}</div>
      <div><span class="dim">פריים בתצוגה</span><b>${f(t.pv)}</b>${verdict(t.pv)}</div>
    </div>
    ${S.tl ? '' : '<div class="dim" style="margin:6px 0">את מדידת המהירות מריצים מתוך מסך העריכה.</div>'}
    <div class="dim" style="margin:14px 0 6px;font-weight:700">החלון ירוץ על</div>
    <div class="segc" id="gpuSeg" style="width:100%"><button data-g="1" class="${pr.gpu ? 'on' : ''}">כרטיס המסך (ברירת מחדל)</button><button data-g="0" class="${pr.gpu ? '' : 'on'}">המעבד בלבד</button></div>
    <div class="note" style="margin-top:10px">ההחלפה נכנסת לתוקף כשהחלון נפתח מחדש. משווים את שני המספרים למעלה בכל מצב ובוחרים את המהיר יותר. במחשבים עם דרייבר ישן של כרטיס מסך, "המעבד בלבד" לפעמים חלק יותר.</div></div></div>
    <div class="mf"><button class="btn" data-x>סגירה</button><button class="btn pri" data-s>${pr.frozen ? 'שמירה ופתיחת החלון מחדש' : 'שמירה'}</button></div>`, 'perfm');
  let gpu = pr.gpu;
  $$('#gpuSeg button', bg).forEach(b => b.onclick = () => { gpu = b.dataset.g === '1'; $$('#gpuSeg button', bg).forEach(x => x.classList.toggle('on', x === b)); });
  $('[data-x]', bg).onclick = () => bg.remove();
  $('[data-s]', bg).onclick = async () => {
    const changed = gpu !== pr.gpu;
    const r = await api('/api/window/prefs', 'POST', { gpu, relaunch: changed && pr.frozen }).catch(e => ({ error: e.message }));
    if (r.error) return toast(r.error);
    bg.remove();
    if (r.relaunching) { toast('החלון נפתח מחדש…'); setTimeout(() => window.close(), 400); }
    else toast(changed ? (pr.frozen ? 'נשמר' : 'נשמר. נכנס לתוקף בפתיחה הבאה של PodStudio') : 'נשמר');
  };
}
/* the converter: any sound / video / moving picture file -> MP3, WAV or MP4, next to the original */
function convertDlg() {
  const T = [['mp3', 'MP3', 'סאונד בקובץ קטן, לשליחה ולהעלאה'], ['wav', 'WAV', 'סאונד באיכות מלאה, לעריכה'], ['mp4', 'MP4', 'וידאו. גם GIF, WEBP ותמונות (תמונה הופכת לסרטון של 5 שניות)']];
  let to = 'mp3', jobs = [], timer = null;
  const busy = j => j.status === 'running' || j.status === 'queued';
  const bg = dlg(`<div class="mh">${ICON.refresh} המרת קבצים</div><div class="mb">
    <div class="segc" id="cvTo" dir="ltr">${T.map(([k, n]) => `<button data-to="${k}">${n}</button>`).join('')}</div>
    <div class="dim" id="cvD" style="margin:8px 0"></div>
    <div class="note">OGG, OPUS, WMA, AMR, FLAC, WEBM, WMV, FLV, MKV, AVI, 3GP, WEBP, GIF, HEIC ועוד. הקובץ החדש נשמר ליד המקורי, והמקורי לא משתנה.</div>
    <div id="cvL" style="margin-top:10px;max-height:40vh;overflow:auto"></div></div>
    <div class="mf"><button class="btn" data-x>סגירה</button><button class="btn pri" data-go>${ICON.imp} בחירת קבצים והמרה…</button></div>`, 'wide');
  const mark = () => { $$('#cvTo button', bg).forEach(b => b.classList.toggle('on', b.dataset.to === to)); $('#cvD', bg).textContent = T.find(x => x[0] === to)[2]; };
  const row = j => {
    const pc = Math.round(j.progress * 100), end = j.status === 'done' ? j.result.path : j.status === 'cancelled' ? 'בוטל' : j.error || '';
    return `<div style="padding:7px 0;border-top:1px solid var(--line)"><div class="row" style="gap:6px">${busy(j) ? '<span class="spin"></span>' : j.status === 'done' ? ICON.check : ICON.alert}<b dir="auto">${esc(j.title)}</b><span class="spacer"></span>${busy(j) ? `<span class="mono">${pc}%</span><button class="btn sm" data-cc="${j.id}">ביטול</button>` : ''}</div>
      ${busy(j) ? `<div class="pbar" style="width:100%"><i style="width:${pc}%"></i></div>` : `<div class="dim" dir="auto" style="font-size:calc(11.5px*var(--fk));word-break:break-all">${esc(end)}</div>`}</div>`;
  };
  const draw = () => {
    $('#cvL', bg).innerHTML = jobs.map(row).join('');
    $$('[data-cc]', bg).forEach(b => b.onclick = () => api(`/api/jobs/${b.dataset.cc}/cancel`, 'POST'));
  };
  const poll = async () => {
    clearTimeout(timer);
    if (!bg.isConnected || !jobs.length) return;
    try { jobs = await api('/api/convert?ids=' + jobs.map(j => j.id).join(',')); draw(); } catch (e) { }
    if (jobs.some(busy)) timer = setTimeout(poll, 600);
  };
  $$('#cvTo button', bg).forEach(b => b.onclick = () => { to = b.dataset.to; mark(); });
  $('[data-x]', bg).onclick = () => bg.remove();
  $('[data-go]', bg).onclick = async e => {
    const b = e.currentTarget; b.disabled = true;
    const r = await api('/api/convert', 'POST', { to }).catch(x => ({ error: x.message }));
    b.disabled = false;
    if (r.error) return toast(r.error === 'no-dialog' ? 'לא הצלחתי לפתוח חלון בחירת קבצים' : r.error, 6000);
    if (r.jobs?.length) { jobs = [...r.jobs, ...jobs]; draw(); poll(); }
  };
  mark();
}
async function storageDlg() {
  let st; try { st = await api('/api/storage'); } catch (e) { return toast(e.message); }
  const rows = st.projects.filter(x => x.media + x.proxies + x.cache + x.exports > 0).sort((a, b) => (b.media + b.proxies + b.cache) - (a.media + a.proxies + a.cache));
  const bg = dlg(`<div class="mh">${ICON.folder} פינוי מקום בדיסק</div><div class="mb">
    <div class="note" style="margin-bottom:10px">ייבוא דרך כפתור "ייבוא" משאיר את הקבצים במקומם ולא מעתיק אותם. קבצים שנגררו או יובאו בגרסאות קודמות הועתקו לתיקיית הפרויקט, ואפשר להעביר אותם מכאן לכונן אחר.</div>
    <table class="tbl stor"><thead><tr><th>פרויקט</th><th>מדיה שהועתקה</th><th>תצוגות מקדימות</th><th>קבצי עבודה</th><th></th></tr></thead><tbody>
    ${rows.map(x => `<tr data-pid="${x.id}"><td><b dir="auto">${esc(x.name || x.id)}</b>${x.exports ? `<div class="dim" style="font-size:calc(11px*var(--fk))">ייצואים <span dir="ltr">${bytes(x.exports)}</span></div>` : ''}</td>
      <td class="mono">${bytes(x.media)}</td><td class="mono">${bytes(x.proxies)}</td><td class="mono">${bytes(x.temp)}<span class="dim"> / ${bytes(x.cache)}</span></td>
      <td><div class="row" style="gap:4px;justify-content:flex-end;flex-wrap:wrap">${x.media ? `<button class="btn sm" data-mv title="מעביר את קבצי המדיה לתיקייה שבוחרים, והפרויקט ממשיך לעבוד מהם">העברת המדיה…</button>` : ''}<button class="btn sm" data-cl title="מוחק קבצי עבודה זמניים ותצוגות מקדימות. התצוגות נבנות מחדש כשפותחים את הפרויקט">ניקוי</button></div></td></tr>`).join('') || '<tr><td colspan="5" class="dim">אין מה לנקות</td></tr>'}
    </tbody></table><div class="dim" style="margin-top:8px;font-size:calc(11px*var(--fk))" dir="ltr">${esc(st.base)}</div></div>
    <div class="mf"><button class="btn pri" data-x>סגירה</button></div>`, 'wide storm');
  $('[data-x]', bg).onclick = () => bg.remove();
  $$('[data-cl]', bg).forEach(b => b.onclick = async () => {
    const pid = b.closest('tr').dataset.pid; b.disabled = true;
    const r = await api('/api/storage/clean', 'POST', { pid, what: ['temp', 'proxies'] }).catch(e => ({ error: e.message }));
    if (r.error) { toast(r.error); b.disabled = false; return; }
    toast(`פונו ${bytes(r.freed)}`); bg.remove(); storageDlg();
    if (S.p?.id === pid) { await loadP(pid); api(`/api/projects/${pid}/ensure_proxies`, 'POST').then(pollJobs).catch(() => { }); }
  });
  $$('[data-mv]', bg).forEach(b => b.onclick = async () => {
    const pid = b.closest('tr').dataset.pid; b.disabled = true;
    const r = await api('/api/storage/move_media', 'POST', { pid }).catch(e => ({ error: e.message }));
    b.disabled = false;
    if (r.error) return toast(r.error === 'no-dialog' ? 'לא הצלחתי לפתוח חלון בחירת תיקייה' : r.error, 6000);
    if (!r.path) return;
    toast(`${r.moved} קבצים הועברו ל-${r.path}. פונו ${bytes(r.freed)}`, 6000); bg.remove(); storageDlg();
    if (S.p?.id === pid) { await loadP(pid); route(); }
  });
}
async function importClips(files) {
  if (!files.length) return [];
  const before = new Set((S.p.library || []).map(x => x.id));
  await uploadFiles(files, 'clip', () => { });
  renderLib(); S.tl?.loadWaves();
  return (S.p.library || []).filter(x => !before.has(x.id));
}

/* ---------------- transcript editing, chapters, thumbnail ---------------- */
const FILL_JS = new Set(['אממ', 'אמ', 'אממממ', 'אמממ', 'אה', 'אהה', 'אההה', 'אהם', 'הממ', 'ממ', 'מממ', 'אום', 'אהמ', 'אמם', 'um', 'umm', 'uh', 'uhh', 'uhm', 'hmm', 'hm', 'erm', 'er', 'ah', 'eh']);
const isFill = w => FILL_JS.has(String(w).replace(/[֑-ׇ"'.,!?…:;\-–—()\[\]]/g, '').trim().toLowerCase());
async function loadWords(p) {
  if (S.words?.pid === p.id) return S.words.list;
  let w = []; try { w = await api(`/api/projects/${p.id}/words`); } catch (e) { }
  if (!w.length) w = (p.subtitles || []).flatMap(x => wordTimes(x).map(([text, a, b]) => ({ start: a, end: b, text })));
  S.words = { pid: p.id, list: w }; return w;
}
/* the words that are on the timeline now, in timeline time */
function txWords(p) {
  const out = [], act = p.activity;
  for (const w of S.words?.list || []) {
    const T = m2T(p, w.start); if (T == null) continue;
    const Te = m2T(p, Math.max(w.start, w.end - 0.01)) ?? T + (w.end - w.start);
    const sp = act ? act.labels[Math.floor(((w.start + w.end) / 2) / act.hop)] || '' : '';
    out.push({ T, Te: Math.max(T + 0.02, Te), text: w.text, sp });
  }
  return out.sort((a, b) => a.T - b.T);
}
const hms = t => { t = Math.max(0, Math.floor(t + 1e-6)); const h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, s = t % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0'); };
const unhms = v => { const a = String(v).trim().split(':').map(Number); if (a.some(isNaN)) return null; return a.reduce((x, y) => x * 60 + y, 0); };
function renderTx() {
  const box = $('#tx'); if (!box) return;
  const p = S.p, W = S.tx = txWords(p), q = (S.txFind || '').trim();
  if (!W.length) { box.innerHTML = `<div class="emptyp"><div>${ICON.cc}${S.words?.list?.length ? 'אין מילים בקטעים שבציר הזמן' : 'עוד אין תמלול'}<br><span style="font-size:calc(12px*var(--fk))">${S.words?.list?.length ? '' : 'יוצרים כתוביות בלשונית "כתוביות", והתמלול יופיע כאן.'}</span></div></div>`; return; }
  const spk = Object.fromEntries((p.speakers || []).map(x => [x.id, x]));
  let html = '', open = false, last = null, n = 0;
  W.forEach((w, i) => {
    const brk = !last || (w.sp && last.sp && w.sp !== last.sp) || w.T - last.Te > 1.6 || (n > 70 && /[.?!]$/.test(last.text));
    if (brk) {
      if (open) html += '</p></div>';
      const sp = spk[w.sp];
      html += `<div class="para"><div class="who"><b style="color:${sp?.color || 'var(--mute)'}">${esc(sp?.name || '')}</b><span class="mono" dir="ltr">${hms(w.T)}</span></div><p>`;
      open = true; n = 0;
    }
    const hit = q && w.text.includes(q);
    html += `<span class="w${isFill(w.text) ? ' fl' : ''}${hit ? ' hit' : ''}" data-i="${i}">${esc(w.text)}</span> `;
    last = w; n++;
  });
  box.innerHTML = html + (open ? '</p></div>' : '');
  S.txCur = -1;
  const nh = q ? W.filter(w => w.text.includes(q)).length : 0;
  if ($('#txInfo')) $('#txInfo').textContent = q ? `${nh} תוצאות` : `${W.length} מילים · ${hms(tlDur(p))}`;
}
/* cut the selected words out of the timeline (with the pause after them, so the speech flows on) */
function txDelete() {
  const sel = getSelection(), W = S.tx || [];
  if (!sel.rangeCount || sel.isCollapsed) return toast('מסמנים קודם מילים בטקסט (גוררים עם העכבר)');
  const idx = [...$$('#tx .w')].filter(x => sel.containsNode(x, true)).map(x => +x.dataset.i).sort((a, b) => a - b);
  if (!idx.length) return;
  const runs = [];
  for (const i of idx) { const r = runs[runs.length - 1]; if (r && i === r[1] + 1) r[1] = i; else runs.push([i, i]); }
  const cuts = runs.map(([i, j]) => {
    const prev = W[i - 1], next = W[j + 1];
    let a = W[i].T - 0.03, b = W[j].Te + 0.12;
    if (prev) a = Math.max(a, prev.Te + 0.02);
    if (next) b = next.T - W[j].Te < 0.8 ? next.T - 0.04 : Math.min(b, next.T - 0.04);
    return { a: r4(Math.max(0, a)), b: r4(Math.max(a + 0.05, b)) };
  }).sort((x, y) => y.a - x.a);
  const tot = cuts.reduce((s, r) => s + r.b - r.a, 0);
  tlEdit(() => { for (const r of cuts) rippleV1(r.a, r.b); });
  sel.removeAllRanges(); renderTx(); renderChapters();
  S.player.seekT(Math.min(cuts[cuts.length - 1].a, tlDur(S.p)));
  toast(`נחתכו ${idx.length} מילים (${tcs(tot)}). Ctrl+Z מבטל`);
}
/* chapters: p.chapters = [{t, title}] in timeline time */
const saveCh = debounce(() => api('/api/projects/' + S.p.id, 'PATCH', { chapters: S.p.chapters || [] }).catch(e => toast('שמירה נכשלה: ' + e.message)), 400);
function suggestChapters() {
  const W = S.tx || [], dur = tlDur(S.p);
  if (W.length < 20) return toast('צריך תמלול כדי להציע פרקים');
  const target = Math.max(dur < 300 ? 12 : 45, Math.min(300, dur / 7)), out = [], title = k => {
    const ws = []; for (let i = k; i < W.length && ws.length < 6; i++) { if (isFill(W[i].text)) continue; ws.push(W[i].text); if (/[.?!]$/.test(W[i].text) && ws.length >= 3) break; }
    return ws.join(' ').replace(/[.,!?…:;]+$/, '');
  };
  out.push({ t: 0, title: title(0) || 'פתיחה' });
  for (let i = 1; i < W.length; i++) {
    const c0 = out[out.length - 1].t, pause = W[i].T - W[i - 1].Te >= 0.7 || /[.?!]$/.test(W[i - 1].text);
    if (pause && W[i].T - c0 >= target && dur - W[i].T >= Math.min(20, target)) out.push({ t: Math.max(0, Math.floor(W[i].T - 0.2)), title: title(i) });
  }
  S.p.chapters = out; saveCh(); renderChapters(); S.player.frame(true);
  toast(`הוצעו ${out.length} פרקים. אפשר לשנות שמות וזמנים`);
}
function chText() { return (S.p.chapters || []).slice().sort((a, b) => a.t - b.t).map(c => `${hms(c.t)} ${c.title || ''}`.trim()).join('\n'); }
function renderChapters() {
  const box = $('#chBox'); if (!box) return;
  const C = (S.p.chapters ||= []).sort((a, b) => a.t - b.t), dur = tlDur(S.p);
  const warn = C.length && (C[0].t > 0.5 ? 'הפרק הראשון צריך להתחיל ב-0:00.' : C.length < 3 ? 'ביוטיוב צריך לפחות 3 פרקים.' : C.some((c, i) => (C[i + 1]?.t ?? dur) - c.t < 10) ? 'כל פרק צריך להיות לפחות 10 שניות.' : '');
  box.innerHTML = `<div class="row" style="gap:6px;flex-wrap:wrap;margin-bottom:8px"><button class="btn sm" id="chAuto">${ICON.wand} הצעה אוטומטית</button><button class="btn sm" id="chAdd">${ICON.plus} בנקודה הנוכחית</button>${C.length ? `<button class="btn sm pri" id="chCopy">${ICON.copy} העתקה ליוטיוב</button>` : ''}</div>
    ${C.length ? `<div class="chl">${C.map((c, i) => `<div class="chr"><button class="btn sm ghost mono" data-chgo="${i}" dir="ltr" title="מעבר לפרק">${hms(c.t)}</button><input type="text" data-cht="${i}" value="${esc(c.title || '')}" placeholder="שם הפרק"><button class="btn sm ico ghost" data-chdel="${i}" title="מחיקה">${ICON.x}</button></div>`).join('')}</div>` : '<div class="note">"הצעה אוטומטית" מחלק את הפרק לפי ההפסקות בדיבור ונותן לכל חלק שם מהמשפט הראשון שלו. אחר כך מעתיקים לתיאור ביוטיוב.</div>'}
    ${warn ? `<div class="note" style="margin-top:6px;color:var(--warn,#ffb02e)">${warn}</div>` : ''}`;
  $('#chAuto').onclick = suggestChapters;
  $('#chAdd').onclick = () => { const t = Math.floor(S.player.T); if (C.some(c => Math.abs(c.t - t) < 1)) return; C.push({ t, title: '' }); saveCh(); renderChapters(); S.player.frame(true); setTimeout(() => $(`[data-cht="${S.p.chapters.findIndex(c => c.t === t)}"]`)?.focus(), 20); };
  if ($('#chCopy')) $('#chCopy').onclick = async () => { const t = chText(); try { await navigator.clipboard.writeText(t); } catch (e) { const a = document.createElement('textarea'); a.value = t; document.body.appendChild(a); a.select(); document.execCommand('copy'); a.remove(); } toast('הפרקים הועתקו. מדביקים בתיאור של הסרטון ביוטיוב'); };
  $$('[data-chgo]', box).forEach(b => b.onclick = () => S.player.seekT(C[+b.dataset.chgo].t + 0.01));
  $$('[data-cht]', box).forEach(r => r.oninput = () => { C[+r.dataset.cht].title = r.value; saveCh(); });
  $$('[data-chdel]', box).forEach(b => b.onclick = () => { C.splice(+b.dataset.chdel, 1); saveCh(); renderChapters(); S.player.frame(true); });
}
/* thumbnail: a finished frame from the server + big title, drawn on a 1280x720 canvas */
const THUMB_STYLES = [['yellow', 'צהוב בולט'], ['box', 'פס כהה'], ['brand', 'צבע המותג'], ['clean', 'נקי']];
function thumbOpt() { return S.p.settings.thumb ||= { text: S.p.name || '', sub: '', style: 'yellow', pos: 'bottom', size: 1, zoom: 1, dark: 0.45 }; }
async function drawThumb() {
  const cv = $('#thCv'); if (!cv) return;
  const o = thumbOpt(), g = cv.getContext('2d'), W = 1280, H = 720, im = S.thumbImg;
  await document.fonts.load('900 100px Heebo').catch(() => { });
  g.save(); g.fillStyle = '#0b0d10'; g.fillRect(0, 0, W, H);
  if (im) {
    const iw = im.naturalWidth, ih = im.naturalHeight, z = o.zoom || 1;
    if (iw / ih < 1.3) {  // portrait / square frame: blurred fill behind it
      const k = Math.max(W / iw, H / ih); g.filter = 'blur(28px) brightness(0.6)'; g.drawImage(im, (W - iw * k) / 2, (H - ih * k) / 2, iw * k, ih * k); g.filter = 'none';
      const k2 = (H / ih) * z; g.drawImage(im, (W - iw * k2) / 2, (H - ih * k2) / 2, iw * k2, ih * k2);
    } else { const k = Math.max(W / iw, H / ih) * z; g.drawImage(im, (W - iw * k) / 2, (H - ih * k) / 2, iw * k, ih * k); }
  }
  const top = o.pos === 'top', d = o.dark ?? 0.45;
  if (d > 0) { const gr = g.createLinearGradient(0, top ? 0 : H, 0, top ? H * 0.75 : H * 0.25); gr.addColorStop(0, `rgba(0,0,0,${d})`); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, W, H); }
  const fs = 118 * (o.size || 1), lines = [], words = String(o.text || '').split(/\s+/).filter(Boolean);
  g.font = `900 ${fs}px Heebo`; g.direction = 'rtl'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  for (const w of words) { const l = lines[lines.length - 1]; if (l && g.measureText(l + ' ' + w).width <= W - 120) lines[lines.length - 1] = l + ' ' + w; else lines.push(w); }
  const lh = fs * 1.08, subFs = fs * 0.42, subH = o.sub ? subFs * 1.5 : 0, blockH = lines.length * lh + subH;
  let y = top ? 60 + lh / 2 : H - 60 - blockH + lh / 2;
  const st = o.style || 'yellow';
  for (const l of lines) {
    const tw = g.measureText(l).width;
    if (st === 'box' || st === 'brand') { g.fillStyle = st === 'box' ? 'rgba(10,12,16,0.85)' : '#c6f432'; const ph = fs * 0.16; g.beginPath(); g.roundRect(W / 2 - tw / 2 - ph * 1.6, y - lh / 2 + 4, tw + ph * 3.2, lh - 8, 14); g.fill(); g.fillStyle = st === 'box' ? '#ffffff' : '#0b0d10'; g.fillText(l, W / 2, y + fs * 0.04); }
    else if (st === 'yellow') { g.lineWidth = fs * 0.16; g.strokeStyle = '#000'; g.strokeText(l, W / 2, y); g.fillStyle = '#FFD84D'; g.fillText(l, W / 2, y); }
    else { g.shadowColor = 'rgba(0,0,0,0.6)'; g.shadowBlur = 24; g.fillStyle = '#fff'; g.fillText(l, W / 2, y); g.shadowBlur = 0; }
    y += lh;
  }
  if (o.sub) { g.font = `800 ${subFs}px Heebo`; g.lineWidth = subFs * 0.18; g.strokeStyle = '#000'; g.strokeText(o.sub, W / 2, y - lh / 2 + subH / 2 + 6); g.fillStyle = '#fff'; g.fillText(o.sub, W / 2, y - lh / 2 + subH / 2 + 6); }
  g.restore();
}
async function grabThumb() {
  const b = $('#thGrab'), st = $('#thSt'); b.disabled = true; st.textContent = 'מכין את הפריים…';
  try {
    const t = S.player.T, r = await fetch(`/api/projects/${S.p.id}/frame?t=${t.toFixed(2)}`);
    if (!r.ok) { let d = r.statusText; try { d = (await r.json()).detail || d; } catch (e) { } throw new Error(d); }
    const url = URL.createObjectURL(await r.blob()), im = new Image(); im.src = url; await im.decode();
    S.thumbImg = im; thumbOpt().t = r4(t); saveSet({ thumb: thumbOpt() }); st.textContent = `פריים מ-${hms(t)}`; await drawThumb();
  } catch (e) { st.textContent = 'לא הצלחתי: ' + e.message; }
  b.disabled = false;
}
function renderThumb() {
  const box = $('#thBox'); if (!box) return;
  const o = thumbOpt();
  box.innerHTML = `<canvas id="thCv" width="1280" height="720" class="thcv"></canvas>
    <div class="row" style="gap:6px;margin:8px 0;flex-wrap:wrap"><button class="btn sm" id="thGrab">${ICON.photo} צילום מהנקודה הנוכחית</button><button class="btn sm pri" id="thDl">${ICON.dl} הורדה</button><span class="dim" id="thSt" style="font-size:calc(11.5px*var(--fk))">${S.thumbImg ? '' : 'עוצרים על רגע טוב בסרטון ולוחצים "צילום".'}</span></div>
    <div class="prop chk"><label>כותרת</label><input type="text" id="thText" dir="auto" value="${esc(o.text || '')}"></div>
    <div class="prop chk"><label>שורה קטנה</label><input type="text" id="thSub" dir="auto" value="${esc(o.sub || '')}" placeholder="למשל: פרק 12"></div>
    <div class="prop chk"><label>סגנון</label><div class="segc" id="thStyle" style="flex-wrap:wrap">${THUMB_STYLES.map(([k, l]) => `<button data-v="${k}" class="${o.style === k ? 'on' : ''}">${l}</button>`).join('')}</div></div>
    <div class="prop chk"><label>מיקום</label><div class="segc" id="thPos"><button data-v="top" class="${o.pos === 'top' ? 'on' : ''}">למעלה</button><button data-v="bottom" class="${o.pos !== 'top' ? 'on' : ''}">למטה</button></div></div>
    <div class="prop"><label>גודל</label><input type="range" min="0.5" max="1.6" step="0.02" value="${o.size}" data-th="size"><span class="v">${Math.round(o.size * 100)}%</span></div>
    <div class="prop"><label>הגדלה</label><input type="range" min="1" max="2" step="0.02" value="${o.zoom}" data-th="zoom"><span class="v">${Math.round(o.zoom * 100)}%</span></div>
    <div class="prop"><label>הכהיה</label><input type="range" min="0" max="0.9" step="0.01" value="${o.dark}" data-th="dark"><span class="v">${Math.round(o.dark * 100)}%</span></div>`;
  const ch = () => { saveSet({ thumb: o }); drawThumb(); };
  $('#thText').oninput = e => { o.text = e.target.value; ch(); };
  $('#thSub').oninput = e => { o.sub = e.target.value; ch(); };
  $$('#thStyle button').forEach(b => b.onclick = () => { o.style = b.dataset.v; $$('#thStyle button').forEach(x => x.classList.toggle('on', x === b)); ch(); });
  $$('#thPos button').forEach(b => b.onclick = () => { o.pos = b.dataset.v; $$('#thPos button').forEach(x => x.classList.toggle('on', x === b)); ch(); });
  $$('[data-th]', box).forEach(r => r.oninput = () => { o[r.dataset.th] = +r.value; r.nextElementSibling.textContent = Math.round(r.value * 100) + '%'; ch(); });
  $('#thGrab').onclick = grabThumb;
  $('#thDl').onclick = () => $('#thCv').toBlob(b => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `${(S.p.name || 'thumbnail').replace(/[\\/:*?"<>|]/g, '')} - thumbnail.jpg`; document.body.appendChild(a); a.click(); a.remove(); }, 'image/jpeg', 0.92);
  drawThumb();
}
async function textTab() {
  const p = S.p; if (isAudio(p) && !p.sync) return needSync('תמלול');
  if (!p.sync && !(p.library || []).length) return needSync('תמלול');
  $('#tab').innerHTML = `<div class="subgrid txgrid" style="grid-template-columns:1fr var(--gap) 460px">
    <div class="panel"><div class="ph"><span class="t">תמלול</span><span class="dim" id="txInfo"></span><span class="spacer"></span>
      <input type="search" id="txFind" placeholder="חיפוש בטקסט" style="height:28px;width:150px" value="${esc(S.txFind || '')}">
      <button class="btn sm" id="txDel" title="מוחק את המילים המסומנות מהסרטון (Delete)">${ICON.cut} מחיקת הטקסט המסומן<kbd>Del</kbd></button></div>
      <div class="note" style="margin:10px 14px 0">עורכים את הסרטון כמו מסמך: מסמנים מילים עם העכבר ולוחצים Delete, והקטע יוצא מהסרטון. לחיצה על מילה מנגנת משם. <span style="color:#ffb02e">כתום</span> = "אממ" ו"אה".</div>
      <div class="pb tx" id="tx" tabindex="0" dir="rtl"><div class="emptyp"><div><span class="spin"></span></div></div></div></div>
    <div class="gutter"></div>
    <div class="sv">
      <div class="panel" style="flex:1;min-height:260px"><div class="ph"><span class="t">תצוגה</span></div><div class="viewer"><div class="stage" id="stage"></div></div>${transportHTML()}</div>
      <div class="gutter"></div>
      <div class="panel" style="flex:none;height:54%"><div class="pb" style="padding:0;overflow:auto">
        <details class="sec" ${S.chOpen === false ? '' : 'open'} id="chSec"><summary>פרקים ליוטיוב</summary><div class="in" id="chBox"></div></details>
        <details class="sec" ${S.thOpen ? 'open' : ''} id="thSec"><summary>תמונה ממוזערת</summary><div class="in" id="thBox"></div></details>
      </div></div>
    </div></div>`;
  S.tl = null;
  renderChapters(); renderThumb();
  S.player = new Player($('#stage'), p, true);
  bindTransport();
  $('#chSec').ontoggle = e => { S.chOpen = e.target.open; };
  $('#thSec').ontoggle = e => { S.thOpen = e.target.open; if (e.target.open) drawThumb(); };
  await loadWords(p);
  if (S.p !== p || !$('#tx')) return;
  renderTx();
  const tx = $('#tx');
  tx.onclick = e => { const w = e.target.closest('.w'); if (!w || !getSelection().isCollapsed) return; S.player.seekT(S.tx[+w.dataset.i].T + 0.01); };
  $('#txDel').onmousedown = e => e.preventDefault();  // keep the text selection
  $('#txDel').onclick = txDelete;
  $('#txFind').oninput = e => { S.txFind = e.target.value; renderTx(); $('#tx .hit')?.scrollIntoView({ block: 'center' }); };
  S.player.cbs.push(() => {
    const W = S.tx || [], T = S.player.T; let i = -1;
    let lo = 0, hi = W.length - 1; while (lo <= hi) { const m = (lo + hi) >> 1; if (W[m].T <= T) { i = m; lo = m + 1; } else hi = m - 1; }
    if (i >= 0 && T > W[i].Te + 0.3) i = -1;
    if (i === S.txCur) return;
    $('#tx .w.cur')?.classList.remove('cur'); S.txCur = i;
    const el = i >= 0 && $(`#tx .w[data-i="${i}"]`); if (el) { el.classList.add('cur'); if (S.player.playing) el.scrollIntoView({ block: 'nearest' }); }
  });
}

/* ---------------- shared ---------------- */
function needSync(title) {
  if (isAudio(S.p)) {
    const has = (S.p.library || []).some(x => x.kind === 'audio'), ed = curTab() === 'edit';
    $('#tab').innerHTML = `<div class="panel" style="flex:1"><div class="emptyp"><div style="max-width:420px">${ICON.wave}
      <div style="color:var(--text);font-weight:700;font-size:calc(15px*var(--fk));margin-bottom:6px">${ed || !has ? 'עוד אין הקלטות' : 'ההקלטה עוד לא תומללה'}</div>
      <div style="margin-bottom:14px">${ed || !has ? 'מייבאים הקלטה מהטלפון, הודעה קולית, קובץ MP3 או WAV, והיא נכנסת ישר לציר הזמן.' : 'אחרי התמלול אפשר לערוך את ההקלטה לפי הטקסט: מוחקים מילים, והסאונד נחתך איתן.'}</div>
      <div class="row" style="justify-content:center">${ed || !has ? `<button class="btn pri" id="nsAud">${ICON.imp} ייבוא הקלטות</button>` : `<button class="btn pri" onclick="autoEdit()">${ICON.wand} תמלול ההקלטה</button>`}</div></div></div></div>`;
    if ($('#nsAud')) $('#nsAud').onclick = () => importAudio(null, add => { if (add.length) ed ? editTab() : go('edit'); });
    return;
  }
  $('#tab').innerHTML = `<div class="panel" style="flex:1"><div class="emptyp"><div style="max-width:420px">${ICON.wand}
    <div style="color:var(--text);font-weight:700;font-size:calc(15px*var(--fk));margin-bottom:6px">${title}: עוד אין עריכה</div>
    <div style="margin-bottom:14px">אחרי ייבוא המצלמות והמיקרופונים, "עריכה אוטומטית" מסנכרנת את הקבצים, מזהה מי מדבר ובונה את ציר הזמן.</div>
    <div class="row" style="justify-content:center"><button class="btn pri" onclick="autoEdit()">${ICON.wand} עריכה אוטומטית</button><button class="btn" onclick="runSteps(['sync','mix'])">סנכרון בלבד</button></div>
    <div style="border-top:1px solid var(--line);margin:18px 0 14px"></div>
    <div style="margin-bottom:12px">או עריכה חופשית, כמו בתוכנות עריכה רגילות: מייבאים סרטונים, תמונות ומוזיקה ומסדרים אותם בציר הזמן.</div>
    <button class="btn" id="nsClips">${ICON.imp} ייבוא קליפים לעריכה חופשית</button><input type="file" id="nsFile" multiple accept="video/*,audio/*,image/*" hidden></div></div></div>`;
  $('#nsClips').onclick = () => $('#nsFile').click();
  $('#nsFile').onchange = async e => { const added = await importClips([...e.target.files]); if (added.length) { if (curTab() === 'edit') editTab(); else go('edit'); } };
}
function prop(k, label, min, max, step, fmt = v => v) {
  const v = S.p.settings[k];
  return `<div class="prop"><label>${label}</label><input type="range" min="${min}" max="${max}" step="${step}" value="${v}" data-set="${k}"><span class="v" data-v="${k}">${fmt(v)}</span></div>`;
}
const chk = (k, label) => `<div class="prop chk"><label>${label}</label><div><input type="checkbox" data-set="${k}" ${S.p.settings[k] ? 'checked' : ''}></div></div>`;
function bindSettings(after) {
  $$('[data-set]').forEach(inp => {
    inp[inp.type === 'range' ? 'oninput' : 'onchange'] = () => {
      const k = inp.dataset.set, v = inp.type === 'checkbox' ? inp.checked : (inp.type === 'range' || inp.type === 'number') ? +inp.value : inp.value;
      S.p.settings[k] = v; const lab = $(`[data-v="${k}"]`); if (lab) lab.textContent = v;
      saveSet({ [k]: v }); after && after(k);
    };
  });
}

/* ---------------- edit tab ---------------- */
function editTab() {
  const p = S.p;
  if (!p.sync && !(p.library || []).length && !tlOf(p).clips.length) return needSync('עריכה');
  const pod = !!p.sync;
  const sideW = +localStorage.edSide || 300, tlH = +localStorage.edTl || 0;
  $('#tab').innerHTML = `<div class="edgrid" id="edgrid" style="grid-template-columns:${sideW}px var(--gap) 1fr;${tlH ? `grid-template-rows:1fr var(--gap) ${tlH}px` : ''}">
    <div class="panel"><div class="ph"><span class="t">בקר</span></div><div class="pb">
      <details class="sec" id="subSelSec" open hidden><summary>כתוביות נבחרות</summary><div class="in" id="subProps"></div></details>
      <details class="sec" id="clipSec" open hidden><summary>קליפ נבחר</summary><div class="in" id="clipProps"></div></details>
      <details class="sec" ${S.libOpen === false ? '' : 'open'} id="libSec"><summary>מדיה לעריכה</summary><div class="in" id="lib"></div></details>
      <details class="sec" open ${pod && !isGeneral(p) ? '' : 'hidden'}><summary>שוטים</summary><div class="in" style="padding-top:0">${p.cameras.length ? '' : '<div class="dim" style="font-size:calc(12px*var(--fk));padding:4px 0">אין עדיין מצלמות בפרויקט, אז העריכה כרגע היא שמע בלבד.</div>'}${shotList(p).map((s, i) => `<div class="shotrow" data-shot="${s.id}"><span class="sw" style="background:${s.color}"></span><span class="nm"><b>${esc(s.label)}</b><span>${esc(s.sub)}</span></span><kbd>${i + 1}</kbd></div>`).join('')}</div></details>
      <details class="sec" open ${p.cameras.length && !isGeneral(p) ? '' : 'hidden'}><summary>כלים למצלמות</summary><div class="in"><div class="toolgrid">
        <button class="btn sm" id="cBtn">${ICON.cut} חיתוך<kbd>S</kbd></button><button class="btn sm" id="zBtn">${ICON.zoom} תקריב<kbd>Z</kbd></button>
        <button class="btn sm" id="dBtn">${ICON.join} מחק חיתוך<kbd>Del</kbd></button><button class="btn sm" id="uBtn">${ICON.undo} ביטול<kbd>⌃Z</kbd></button><button class="btn sm" id="rBtn">${ICON.redo} ביצוע מחדש<kbd>⌃Y</kbd></button></div>
        <div class="note" style="margin-top:10px">בזמן ניגון, המקשים <b>1–${shotList(p).length}</b> חותכים חי למצלמה. בעצירה הם מחליפים את המצלמה של השוט הנבחר. כדי להזיז נקודת חיתוך, גוררים את הגבול בין שני קליפים.</div></div></details>
      <details class="sec" id="focSec" ${S.focOpen ? 'open' : ''} ${pod && !isGeneral(p) ? '' : 'hidden'}><summary>מיקוד פריים</summary><div class="in">
        <button class="btn sm" id="faceCams" style="width:100%;justify-content:center">${ICON.wand} מיקוד אוטומטי לפי פנים</button>
        <div class="note" id="faceCamsSt" style="margin:6px 0 4px">מוצא את הפנים בכל מצלמה ומרכז את החיתוך עליהן, בכל פורמט ובכל תקריב. הזזת הסליידרים חוזרת למיקוד ידני.</div>
        ${p.cameras.map(c => `<div style="font-weight:700;font-size:calc(12px*var(--fk));margin:6px 0 2px">${esc(c.name)}${c.face ? ' <span class="dim" style="font-weight:400">· לפי פנים ✓</span>' : ''}</div>
        <div class="prop"><label>אופקי</label><input type="range" min="0" max="1" step="0.01" value="${c.fx ?? 0.5}" data-focus="${c.id}" data-k="fx"><span class="v">${Math.round((c.fx ?? 0.5) * 100)}%</span></div>
        <div class="prop"><label>אנכי</label><input type="range" min="0" max="1" step="0.01" value="${c.fy ?? 0.4}" data-focus="${c.id}" data-k="fy"><span class="v">${Math.round((c.fy ?? 0.4) * 100)}%</span></div>
        <div class="prop"><label>הגדלה</label><input type="range" min="1" max="3" step="0.01" value="${c.cz || 1}" data-focus="${c.id}" data-k="cz"><span class="v">${Math.round((c.cz || 1) * 100)}%</span></div>`).join('')}
        <div class="note" style="margin-top:8px">אפשר גם ישר על הווידאו: גוררים את התמונה כדי להזיז אותה, ומגלגלים את העכבר כדי להגדיל או להקטין.</div></div></details>
      <details class="sec" ${S.openClean ? 'open' : ''} ${pod ? '' : 'hidden'} id="cleanSec"><summary>ניקוי סאונד</summary><div class="in">
        ${chk('clean_on', 'ניקוי פעיל')}
        ${prop('clean_nr', 'הפחתת רעש (hiss)', 0, 30, 1, v => v + 'dB')}
        ${chk('clean_gate', 'השתקה כשלא מדבר')}
        ${prop('clean_floor', 'עומק ההשתקה', -40, 0, 1, v => v + 'dB')}
        ${prop('clean_hpf', 'High-pass', 0, 200, 10, v => v ? v + 'Hz' : 'כבוי')}
        <div class="note" style="margin:6px 0 8px">כל מיקרופון מנוקה בנפרד. הרעש מופחת, והמיקרופון יורד בכל פעם שהדובר שלו לא מדבר. ההשתקה צריכה ערוץ נפרד לכל דובר כדי לעבוד הכי טוב. השוואה: במצב <b>שמע</b> בוחרים "מיקס מקורי".</div>
        <button class="btn sm pri" id="cleanBtn">${ICON.wand} החל ועבד מחדש</button>
        <button class="btn sm" id="cleanEnh" style="margin-top:8px" title="להקלטה רועשת, מטלפון או באיכות נמוכה">${ICON.wand} שיפור איכות ההקלטה…</button></div></details>
      <details class="sec" id="silSec" ${S.silOpen ? 'open' : ''}><summary>הסרת שתיקות ו"אממ"</summary><div class="in" id="silBox"></div></details>
      <details class="sec" ${pod && !isGeneral(p) ? '' : 'hidden'}><summary>עריכה אוטומטית</summary><div class="in">
        ${prop('intro_split', 'שוט משותף בפתיחה', 0, 30, 1, v => v + 's')}${prop('min_shot', 'אורך שוט מינימלי', 0.5, 6, 0.1, v => v + 's')}
        ${prop('switch_delay', 'השהיית החלפה', 0.1, 2, 0.05, v => v + 's')}${prop('punch_every', 'תקריב כל', 4, 30, 1, v => v + 's')}
        ${prop('zoom', 'עוצמת תקריב', 1.05, 1.6, 0.01, v => v + '×')}${chk('punch_in', 'תקריבים')}${chk('overlap_split', 'חפיפה ← שוט משותף')}
        <div class="row" style="margin-top:8px"><button class="btn sm" id="reBtn">${ICON.wand} בנה מחדש</button>${p.activity?.mode === 'cluster' && p.speakers.length >= 2 ? `<button class="btn sm" id="swapBtn" title="אם הדוברים זוהו הפוך">${ICON.swap} החלף דוברים</button>` : ''}</div></div></details>
      <details class="sec"><summary>קיצורי מקלדת</summary><div class="in"><div class="keys">
        <kbd>Space</kbd><span>ניגון / עצירה</span><kbd>J K L</kbd><span>אחורה · עצירה · קדימה</span><kbd>← →</kbd><span>פריים (Shift: 5 שנ׳)</span>
        <kbd>I / O</kbd><span>נקודות In / Out לייצוא</span><kbd>B</kbd><span>פיצול הקליפ בנקודת הניגון</span><kbd>Del</kbd><span>מחיקת הקליפ הנבחר</span><kbd>+ / −</kbd><span>זום בציר הזמן</span><kbd>Alt+גלגלת</kbd><span>זום בציר הזמן</span></div></div></details>
    </div></div>
    <div class="gutter splitter" id="edSideSplit" title="גוררים כדי לשנות את רוחב הפאנל"></div>
    <div class="panel"><div class="ph"><span class="t">תצוגה</span><span class="dim" id="vinfo"></span><span class="spacer"></span>
      <div class="segc" id="modeSeg" style="width:150px" ${pod ? '' : 'hidden'}><button data-mode="v">${ICON.cam} וידאו</button><button data-mode="a">${ICON.mic} שמע</button></div>
      <select id="asrc" style="height:24px;max-width:260px" title="מה שומעים" ${pod ? '' : 'hidden'}></select>
      <div class="segc" id="fmtSeg" style="width:196px">${['9:16', '16:9', '1:1', '4:5'].map(f => `<button data-fmt="${f}" class="${p.settings.format === f ? 'on' : ''}">${f}</button>`).join('')}</div></div>
      <div class="viewer"><div class="stage" id="stage"></div><canvas class="awave" id="awave"></canvas>
        <div class="aw-info" id="awinfo"></div></div>${transportHTML()}</div>
    <div class="gutter splitter rows" id="edTlSplit" style="grid-column:1/-1" title="גוררים כדי לשנות את גובה ציר הזמן (דאבל־קליק: חזרה לגודל הרגיל)"></div>
    <div class="tlp"><div class="ph"><span class="t">ציר זמן</span><span class="dim" id="tlinfo"></span>
      <span class="tltools"><button class="btn sm ghost" id="tSplit" title="פיצול הקליפ בנקודת הניגון (B)">${ICON.cut} פיצול</button><button class="btn sm ghost" id="tDel" title="מחיקת הקליפ הנבחר (Del)">${ICON.trash} מחיקה</button><button class="btn sm ghost" id="tRange" title="מוחק את הקטע שבין In ל-Out מכל הערוצים וסוגר את הרווח">${ICON.join} מחיקת In–Out</button>
      <span class="sep"></span><button class="btn sm ghost" id="tAddV" title="ערוץ וידאו חדש: מה שבו מכסה את מה שמתחתיו">${ICON.plus} ערוץ וידאו</button><button class="btn sm ghost" id="tAddA" title="ערוץ אודיו חדש: מוזיקה, אפקטים, קריינות">${ICON.plus} ערוץ אודיו</button>
      <span class="sep"></span><button class="btn sm ghost" id="tAddT" title="שכבת טקסט חופשי בנקודת הניגון">${ICON.type} טקסט</button><button class="btn sm ghost" id="tTr" title="מעבר בחיתוך הקרוב לנקודת הניגון בערוץ הראשי">${ICON.trans} מעבר</button><button class="btn sm ghost" id="tFrz" title="מקפיא את הפריים שבנקודת הניגון לשתי שניות (F)">${ICON.snow} הקפאה</button>
      <span class="sep"></span><button class="btn sm ghost" id="tMk" title="סמן בנקודת הניגון (M). דאבל־קליק על סמן לכתוב הערה, גוררים להזיז. חצים למעלה/למטה קופצים בין סמנים וחיתוכים">${ICON.marker} סמן</button><button class="btn sm ghost icon ${S.snapOn ? 'on' : ''}" id="tSnap" title="הצמדה לקצוות, לסמנים ולנקודת הניגון (N)">${ICON.magnet}</button></span>
      <span class="spacer"></span><button class="btn sm" id="spkApply" hidden title="בונה מחדש את חיתוכי המצלמות לפי הדוברים שתיקנת">${ICON.wand} עדכן מצלמות לפי הדוברים</button><span class="dim tlhelp" title="גוררים כתובית כדי להזיז אותה, ואת הקצוות שלה כדי למתוח. גוררים גבול בין דוברים כדי להזיז אותו. קליק ימני על דובר מחליף אותו. דאבל־קליק על כתובית עורך את הטקסט.">${ICON.info}</span>${ICON.search}<input type="range" id="tlzoom" dir="ltr" min="0" max="100" value="0" style="width:140px" title="זום אופקי (Ctrl+גלגלת)"><span class="vzi" title="גובה הערוצים, זום אנכי (Ctrl+Shift+גלגלת)">↕</span><input type="range" id="tlvz" dir="ltr" min="60" max="250" value="${Math.round((+localStorage.ps_vz || 1) * 100)}" style="width:80px" title="גובה הערוצים, זום אנכי (Ctrl+Shift+גלגלת)"></div><div id="tl" style="flex:1;min-height:0;display:flex;flex-direction:column"></div></div>
  </div>`;
  S.player = new Player($('#stage'), p, true);
  S.tl = new Timeline($('#tl'), S.player);
  if (S.seekTo != null) { const t = S.seekTo; S.seekTo = null; setTimeout(() => { S.player.seek(t); S.tl.sc.scrollLeft = Math.max(0, (m2T(p, t) ?? t) * S.tl.pps - 60); S.tl.draw(); }, 50); }
  bindTransport();
  if (isAudio(p)) {
    for (const id of ['tAddV', 'tAddT', 'tTr', 'tFrz']) $('#' + id).hidden = true;
    $('#tTr').previousElementSibling.previousElementSibling.hidden = true;
  }
  audioView.tl = isAudio(p) || !pod && !hasPic(p);
  if (audioView.tl) audioView.initTl(p); else if (pod) audioView.init(p); else { $('#awave').style.display = 'none'; $('#awinfo').style.display = 'none'; }
  renderLib(); renderClipProps(); updTlInfo();
  $('#libSec').ontoggle = e => { S.libOpen = e.target.open; };
  $('#silSec').ontoggle = e => { S.silOpen = e.target.open; }; renderSil();
  edSplitters();
  $('#tSplit').onclick = splitClip; $('#tDel').onclick = deleteClip; $('#tRange').onclick = deleteRange;
  $('#tAddV').onclick = () => addTrack('video'); $('#tAddA').onclick = () => addTrack('audio'); $('#tAddT').onclick = e => textMenu(e.currentTarget); $('#tFrz').onclick = () => freezeFrame(); $('#tTr').onclick = () => addTransition(); $('#tMk').onclick = toggleMarker; $('#tSnap').onclick = toggleSnap;
  const info = () => { const g = segAt(p.segments, S.player.t); $('#vinfo').textContent = g ? '· ' + shotName(g.shot) + (g.zoom ? ' · תקריב' : '') : ''; };
  let lastSeg = null;
  S.player.cbs.push(t => { const g = segAt(p.segments, t); if (g !== lastSeg) { lastSeg = g; info(); refreshShotRows(); } });
  $('#spkApply').onclick = async () => {
    if (!await ask('עדכון המצלמות', 'החיתוכים יחושבו מחדש לפי הדוברים בציר הזמן. תיקונים ידניים בחיתוכים יוחלפו (אפשר לבטל עם Ctrl+Z).')) return;
    pushUndo(); const u = S.undo; await saveAct.flush?.(); await api('/api/projects/' + p.id, 'PATCH', { activity_labels: S.p.activity.labels });
    S.p = await api(`/api/projects/${p.id}/reedit`, 'POST'); S.player.destroy(); editTab(); S.undo = u; histButtons(); toast('המצלמות עודכנו');
  };
  $$('.shotrow').forEach(b => b.onclick = () => applyShot(b.dataset.shot));
  $('#zBtn').onclick = toggleZoom; $('#cBtn').onclick = cutHere; $('#dBtn').onclick = removeCut; $('#uBtn').onclick = undo; $('#rBtn').onclick = redo;
  $('#tlzoom').oninput = e => S.tl.setZoom(Math.pow(400, e.target.value / 100));
  $('#tlvz').oninput = e => setVZ(e.target.value / 100);
  $$('[data-fmt]').forEach(b => b.onclick = () => { S.p.settings.format = b.dataset.fmt; saveP({ settings: { format: b.dataset.fmt } }); S.player.destroy(); editTab(); });
  $('#reBtn').onclick = async () => {
    if (!p.activity) return runSteps(['speakers', 'edit']);
    if (!await ask('בנייה מחדש', 'העריכה תיבנה מחדש לפי ההגדרות, והתיקונים הידניים יימחקו (אפשר לבטל עם Ctrl+Z).')) return;
    pushUndo(); const u = S.undo; S.p = await api(`/api/projects/${p.id}/reedit`, 'POST'); S.player.destroy(); editTab(); S.undo = u; histButtons();
  };
  if ($('#swapBtn')) $('#swapBtn').onclick = swapSpeakers;
  $$('[data-focus]').forEach(r => r.oninput = () => {
    const c = p.cameras.find(c => c.id === r.dataset.focus); c[r.dataset.k] = +r.value; r.nextElementSibling.textContent = Math.round(r.value * 100) + '%'; c.face = null; S.player.lastKey = ''; S.player.frame(true);
    saveP({ cameras: [{ id: c.id, fx: c.fx ?? 0.5, fy: c.fy ?? 0.4, cz: c.cz || 1, face: null }] });
  });
  $('#focSec').ontoggle = e => { S.focOpen = e.target.open; };
  $('#faceCams').onclick = async () => {
    const st = $('#faceCamsSt'), b = $('#faceCams'); b.disabled = true; let found = 0;
    try {
      for (const [k, c] of p.cameras.entries()) {
        const sm = (await scanFaces(`/files/${p.id}/${c.proxy || 'media:' + c.id}`, d => Array.from({ length: 15 }, (_, i) => r4(Math.min(d, 1800) * (0.04 + 0.92 * i / 14))), false,
          f => { st.textContent = `מחפש פנים ב${c.name}… ${Math.round(f * 100)}%`; })).filter(Boolean);
        if (!sm.length) continue;
        const med = a => a.slice().sort((x, y) => x - y)[a.length >> 1];
        c.face = [r4(med(sm.map(x => x[1]))), r4(med(sm.map(x => x[2])))]; found++;
      }
      await api('/api/projects/' + p.id, 'PATCH', { cameras: p.cameras.map(c => ({ id: c.id, face: c.face || null })) });
      S.focOpen = true; S.player.destroy(); editTab();
      toast(found ? `המיקוד עודכן ב-${found} מתוך ${p.cameras.length} מצלמות` : 'לא נמצאו פנים במצלמות');
    } catch (e) { st.textContent = 'הזיהוי נכשל: ' + e.message; b.disabled = false; }
  };
  bindSettings(() => S.player.frame(true));
  $('#cleanSec').ontoggle = e => { S.openClean = e.target.open; };
  $('#cleanEnh').onclick = () => enhDlg();
  $('#cleanBtn').onclick = async () => {
    try { await api(`/api/projects/${p.id}/run`, 'POST', { steps: ['mix'] }); S.openClean = true; S.audioSrc = 'mix'; pollJobs(); toast('מעבד את הסאונד…'); } catch (e) { toast(e.message); }
  };
}

/* ---------------- audio-only view (edit tab) ---------------- */
const audioView = {
  wave: null, span: 14, srcColor: null,
  sources(p) {
    const L = [{ k: 'mix', label: p.mix_info?.clean ? 'מיקס נקי (אחרי ניקוי)' : 'מיקס מלא (כל המיקרופונים)' }];
    if (p.mix_info?.clean) L.push({ k: 'raw', label: 'מיקס מקורי (לפני ניקוי)' });
    for (const a of p.audio) {
      const used = a.channel_map.map((sid, ch) => [sid, ch]).filter(([sid]) => sid);
      for (const [sid, ch] of used) L.push({ k: `${a.id}:${ch}`, label: `${spkName(sid)} בלבד · ערוץ ${ch + 1}`, color: p.speakers.find(x => x.id === sid)?.color, sid });
      if (!used.length || p.audio.length > 1) L.push({ k: `${a.id}:all`, label: `${a.name} (כל הערוצים)` });
    }
    for (const c of p.cameras) if (c.has_audio !== false) L.push({ k: `${c.id}:all`, label: `סאונד מצלמה · ${c.name}` });
    return L;
  },
  async init(p) {
    this.bind(p);
    const src = this.sources(p);
    if (!src.find(x => x.k === S.audioSrc)) S.audioSrc = 'mix';
    $('#asrc').innerHTML = src.map(x => `<option value="${x.k}" ${x.k === S.audioSrc ? 'selected' : ''}>${esc(x.label)}</option>`).join('');
    $('#asrc').onchange = e => this.select(e.target.value);
    $$('#modeSeg button').forEach(b => b.onclick = () => this.setMode(b.dataset.mode === 'a'));
    this.setMode(S.player.audioOnly);
    await this.select(S.audioSrc, true);
  },
  /* sound without any picture: the big waveform shows the timeline itself (all its clips), in timeline time */
  initTl(p) {
    this.bind(p); this.wave = null; this.srcColor = null;
    $('#modeSeg').hidden = $('#asrc').hidden = true; $('#stage').style.display = 'none'; $('#fmtSeg').style.display = 'none';
    this.cv.style.display = 'block'; $('#awinfo').style.display = '';
    $('#awinfo').innerHTML = `${ICON.wave}<span class="dim">גרירה: גלילה · Ctrl+גלגלת: זום · לחיצה כפולה: קפיצה</span>`;
    S.player.setAudioOnly(true); this.resize();
    if (p.sync) api(`/api/projects/${p.id}/waveform?rel=${encodeURIComponent('cache/mix.m4a')}`).then(w => { this.wave = w; this.draw(this.now()); S.tl?.draw(); }).catch(() => { });
  },
  /* a video or picture joined a sound-only timeline: show the picture again */
  check() { if (this.tl && S.tl && !isAudio(S.p) && $('#awave') && hasPic(S.p)) { this.tl = false; const T = S.player.T; S.player.destroy(); editTab(); S.player.seekT(T); } },
  now() { return this.tl ? S.player?.T || 0 : S.player?.t || 0; },
  go(t) { this.tl ? S.player.seekT(t) : S.player.seek(t); },
  /* loudest moment (0..255) of the timeline in [a, b) */
  tlPeak(a, b) {
    let m = 0;
    for (const c of this._clips) {
      if (b <= c.start || a >= c.start + c._len) continue;
      const w = c.src === 'pod' ? this.wave : S.tl?.waves?.['lib:' + c.src]; if (!w) continue;
      const i0 = Math.floor(srcAt(c, Math.max(a, c.start)) * w.rate), i1 = Math.max(i0 + 1, Math.ceil(srcAt(c, Math.min(b, c.start + c._len)) * w.rate));
      let v = 0; for (let i = Math.max(0, i0); i < i1 && i < w.peaks.length; i++) if (w.peaks[i] > v) v = w.peaks[i];
      m = Math.max(m, v * Math.min(1.4, c.vol ?? 1) * duckGain(c, a) * fadeG(c, a));
    }
    return Math.min(255, m);
  },
  bind(p) {
    this.p = p; this.cv = $('#awave'); this.ctx = this.cv.getContext('2d');
    this.cv.addEventListener('mousedown', e => {
      const r = this.cv.getBoundingClientRect(), x0 = e.clientX, t0 = this.now(), pps = r.width / this.span;
      const move = ev => this.go(t0 - (ev.clientX - x0) / pps);
      const up = () => { removeEventListener('mousemove', move); removeEventListener('mouseup', up); };
      if (e.detail === 2) this.go(t0 + (e.clientX - r.left - r.width / 2) / pps);
      addEventListener('mousemove', move); addEventListener('mouseup', up);
    });
    this.cv.addEventListener('wheel', e => { e.preventDefault(); if (e.ctrlKey || e.altKey) this.span = Math.max(2, Math.min(120, this.span * (e.deltaY > 0 ? 1.25 : 0.8))); else this.go(this.now() + e.deltaY / 400 * this.span / 4); }, { passive: false });
    new ResizeObserver(() => this.resize()).observe($('.viewer'));
    S.player.cbs.push(() => { if (S.player.audioOnly) this.draw(this.now()); });
  },
  setMode(a) {
    S.audioMode = a; S.player.setAudioOnly(a);
    $$('#modeSeg button').forEach(b => b.classList.toggle('on', (b.dataset.mode === 'a') === a));
    $('#stage').style.display = a ? 'none' : ''; this.cv.style.display = a ? 'block' : 'none'; $('#awinfo').style.display = a ? '' : 'none';
    $('#fmtSeg').style.display = a ? 'none' : ''; this.resize();
  },
  async select(k, first) {
    S.audioSrc = k; const src = this.sources(this.p).find(x => x.k === k) || { k: 'mix' };
    this.srcColor = src.sid ? spkColor(src.sid) : (k === 'mix' || k === 'raw' ? null : '#8e9198'); this.srcSid = src.sid || null;
    $('#awinfo').innerHTML = `<span class="spin"></span> טוען ${esc(src.label || '')}…`;
    let url = `/files/${this.p.id}/cache/mix.m4a?v=${Date.now()}`, rel = 'cache/mix.m4a';
    try {
      if (k === 'raw') { url = `/files/${this.p.id}/cache/mix_raw.m4a?v=${Date.now()}`; rel = 'cache/mix_raw.m4a'; }
      else if (k !== 'mix') { const [mid, ch] = k.split(':'); const r = await api(`/api/projects/${this.p.id}/preview_audio?mid=${mid}&ch=${ch}&aligned=1`); url = r.url; rel = r.rel; }
      if (!first || k !== 'mix') S.player.setSource(url);
      this.wave = await api(`/api/projects/${this.p.id}/waveform?rel=${encodeURIComponent(rel)}`);
      $('#awinfo').innerHTML = `${ICON.mic}<b>${esc(src.label || 'מיקס')}</b><span class="dim">גרירה: גלילה · Ctrl+גלגלת: זום · לחיצה כפולה: קפיצה</span>`;
      if (k !== 'mix' && !S.player.audioOnly) toast('שומעים עכשיו: ' + src.label);
    } catch (e) { $('#awinfo').textContent = 'שגיאה: ' + e.message; }
    this.draw(S.player.t);
  },
  resize() {
    if (!this.cv || this.cv.style.display === 'none') return;
    const r = this.cv.parentElement.getBoundingClientRect(), dpr = devicePixelRatio || 1;
    this.W = r.width; this.H = r.height;
    this.cv.width = this.W * dpr; this.cv.height = this.H * dpr; this.cv.style.width = this.W + 'px'; this.cv.style.height = this.H + 'px';
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0); this.draw(this.now());
  },
  draw(t) {
    const c = this.ctx, W = this.W, H = this.H; if (!c || !W) return;
    c.fillStyle = '#0c0d0e'; c.fillRect(0, 0, W, H);
    const pps = W / this.span, t0 = t - this.span / 2, mid = H * 0.52, amp = H * 0.36;
    // grid
    c.font = '10px ' + (this._mono ||= getComputedStyle(document.body).getPropertyValue('--mono')); c.textBaseline = 'top';
    const st = [0.5, 1, 2, 5, 10, 30, 60].find(x => x * pps > 70) || 120;
    for (let g = Math.floor(t0 / st) * st; g < t0 + this.span; g += st) {
      if (g < 0) continue; const x = (g - t0) * pps;
      c.fillStyle = '#1d1f23'; c.fillRect(x, 24, 1, H - 48); c.fillStyle = '#5d6068'; c.fillText(tc(g, st < 1), x + 4, 8);
    }
    c.fillStyle = '#1d1f23'; c.fillRect(0, mid, W, 1);
    // waveform
    const w = this.tl ? { rate: 50 } : this.wave, act = this.tl ? null : this.p.activity;
    if (this.tl) this._clips = tlOf(this.p).clips.filter(x => x.src !== 'text' && !x.frz && !trackOf(this.p, x.track)?.muted).map(x => { const o = Object.create(x); o._len = clipLen(x); return o; });
    const end = this.tl ? tlDur(this.p) * 50 : w?.peaks.length;
    if (w) {
      // bars are anchored in time (bar k always shows the same peaks) and snapped to whole pixels, so the
      // picture slides smoothly while playing instead of shimmering
      const bw = Math.max(2, Math.round(pps / w.rate) || 2), gap = bw > 3 ? 1 : 0.6, step = (bw + gap) / pps;
      const n = Math.max(1, Math.round(step * w.rate)), dt = n / w.rate, bpx = dt * pps;
      for (let k = Math.max(0, Math.floor(t0 / dt)); ; k++) {
        const tt = k * dt, x = Math.round((tt - t0) * pps); if (x > W) break;
        const i0 = k * n; if (i0 >= end) break;
        let v = 0; if (this.tl) v = this.tlPeak(tt, tt + dt); else for (let i = i0; i < i0 + n && i < w.peaks.length; i++) v = Math.max(v, w.peaks[i]);
        const h = Math.max(1, Math.round(v / 255 * amp));
        let col = this.srcColor || (this.tl ? '#3fb5a5' : '#4c8dff');
        if (!this.srcColor && act) { const l = act.labels[Math.floor(tt / act.hop)]; col = l ? spkColor(l) : '#3a5a8c'; }
        c.fillStyle = col; c.globalAlpha = tt < t ? 0.95 : 0.55; c.fillRect(x, Math.round(mid) - h, Math.max(1, Math.round(bpx - gap)), h * 2); c.globalAlpha = 1;
      }
      // meter
      const lv = (this.tl ? this.tlPeak(t, t + 0.02) : w.peaks[Math.floor(t * w.rate)] || 0) / 255;
      c.fillStyle = '#16181b'; c.fillRect(W - 22, 30, 10, H - 60);
      const mh = (H - 60) * lv; const gr = c.createLinearGradient(0, H - 30, 0, 30); gr.addColorStop(0, '#3fae5a'); gr.addColorStop(0.7, '#d7c23a'); gr.addColorStop(1, '#e5484d');
      c.fillStyle = gr; c.fillRect(W - 22, H - 30 - mh, 10, mh);
    }
    // speaker label under playhead
    if (act) { const l = act.labels[Math.floor(t / act.hop)]; if (l) { c.font = '600 12px Heebo'; c.fillStyle = spkColor(l); c.textAlign = 'center'; c.fillText(l === 'both' ? 'שניהם מדברים' : spkName(l), W / 2, H - 22); c.textAlign = 'left'; } }
    // playhead
    c.fillStyle = '#ff5a36'; c.fillRect(W / 2 - 0.5, 20, 1.5, H - 40);
  },
};

/* ---------------- subtitles tab ---------------- */
function subsTab() {
  const p = S.p;
  if (!p.sync) return needSync('כתוביות');
  const set = p.settings;
  const models = [['ivrit-ai/whisper-large-v3-turbo-ct2', 'ivrit.ai Turbo (מומלץ)'], ['large-v3-turbo', 'Whisper Turbo'], ['small', 'Small (מהיר)']];
  $('#tab').innerHTML = `<div class="subgrid" id="subgrid" style="grid-template-columns:1fr var(--gap) ${S.subW || +localStorage.subW || 440}px">
    <div class="panel"><div class="ph"><span class="t">כתוביות</span><span class="dim">${p.subtitles.length}</span><span class="spacer"></span>
      <input type="search" id="find" placeholder="חיפוש" style="height:28px;width:150px"><button class="btn sm" id="shiftBtn" title="הזזת כל הכתוביות קדימה או אחורה">${ICON.swap} הזזת הכל</button><button class="btn sm" id="addSub">${ICON.plus} בנקודה הנוכחית</button>
      <a class="btn sm" href="/api/projects/${p.id}/srt" title="הורדת הכתוביות כקובץ SRT">${ICON.dl} SRT</a><button class="btn sm" id="srtImp" title="טעינת קובץ SRT שמחליף את הכתוביות בפרויקט">${ICON.imp} טעינת SRT</button><input type="file" id="srtFile" accept=".srt,.vtt,text/plain" hidden><button class="btn sm" id="trBtn">${ICON.wand} ${p.subtitles.length ? 'תמלל מחדש' : 'תמלל'}</button></div>
      <div class="pb" id="sublist">${p.subtitles.length ? '' : `<div class="emptyp"><div>${ICON.cc}עוד אין כתוביות<br><span style="font-size:calc(12px*var(--fk))">"תמלל" מריץ את המודל העברי. בפעם הראשונה הוא יורד מהאינטרנט, וזה לוקח כמה דקות.</span></div></div>`}</div></div>
    <div class="gutter splitter" id="subSplit" title="גוררים כדי לשנות את הגודל"></div>
    <div class="sv">
      <div class="panel" style="flex:1"><div class="ph"><span class="t">תצוגה</span><span class="spacer"></span><button class="btn sm" id="popBtn" title="פתיחת התצוגה בחלון נפרד, למסך שני">${ICON.popout} בחלון נפרד</button></div><div class="viewer"><div class="stage" id="stage"></div></div>${transportHTML()}</div>
      <div class="gutter"></div>
      <div class="panel" style="flex:none;max-height:56%"><div class="ph"><span class="t">סגנון</span></div><div class="pb" style="padding:10px 14px 12px">
        <div class="prop chk animrow"><label>אפקט הופעה</label><div class="chips3" id="animSeg">${SUB_ANIMS.map(([v, l]) => `<button data-anim="${v}" class="${(set.sub_anim || 'pop') === v ? 'on' : ''}">${l}</button>`).join('')}</div></div>
        <div class="pcards" id="pcards">${SUB_PRESETS.map(x => presetCard(x, set, p.speakers[1] || p.speakers[0])).join('')}</div>
        <details class="sec" style="border:0;margin:0 -14px"><summary>התאמה אישית</summary><div class="in">
        ${prop('sub_size', 'גודל', 40, 160, 1, v => v + 'px')}${prop('sub_pos', 'מיקום אנכי', 0.1, 0.92, 0.01, v => Math.round(v * 100) + '%')}
        <div class="prop chk"><label>גופן</label><select id="subFont">${fontOpts(set.sub_font || 'Heebo ExtraBold')}</select></div>
        <div class="prop chk"><label>צבע טקסט</label><select data-set="sub_color"><option value="speaker" ${!['white', 'custom'].includes(set.sub_color) ? 'selected' : ''}>לפי הדובר</option><option value="white" ${set.sub_color === 'white' ? 'selected' : ''}>לבן</option><option value="custom" ${set.sub_color === 'custom' ? 'selected' : ''}>צבע שבחרתי</option></select></div>
        <div class="prop chk"><label></label>${colorCtl('sub_fg', set.sub_color === 'custom' ? set.sub_fg : '')}</div>
        ${prop('sub_outline', 'קו מתאר', 0, 12, 1)}${prop('sub_shadow', 'צל', 0, 12, 1)}
        ${chk('sub_box', 'רקע מאחורי הטקסט')}
        <div class="prop chk"><label>צבע הרקע</label><select data-set="sub_box_mode"><option value="dark" ${!['speaker', 'custom'].includes(set.sub_box_mode) ? 'selected' : ''}>כהה</option><option value="speaker" ${set.sub_box_mode === 'speaker' ? 'selected' : ''}>צבע הדובר</option><option value="custom" ${set.sub_box_mode === 'custom' ? 'selected' : ''}>צבע שבחרתי</option></select></div>
        <div class="prop chk"><label></label>${colorCtl('sub_box_col', set.sub_box_mode === 'custom' ? set.sub_box_col : '', ['#000000', '#16223d', '#FFFFFF', '#FFD84D', '#c6f432', '#FF6B4A', '#3d73c2'])}</div>
        <div class="prop chk"><label>צבע קו המתאר</label>${colorCtl('sub_ol_col', set.sub_ol_col || '#000000', ['#000000', '#16223d', '#FFFFFF', '#FFD84D', '#c6f432', '#FF6B4A'])}</div>
        ${chk('sub_hl', 'הדגשת המילה שנאמרת')}
        <div class="prop chk"><label>צבע ההדגשה</label>${colorCtl('sub_hl_col', set.sub_hl_col || '', ['#FFD84D', '#c6f432', '#7FE3FF', '#FF9EC7', '#FF6B4A', '#FFFFFF'])}<button class="btn sm ghost" id="hlAuto" title="לפי צבע הדובר" ${set.sub_hl_col ? '' : 'disabled'}>אוטומטי</button></div>
        ${prop('sub_max_words', 'מילים בכתובית', 1, 8, 1)}
        ${chk('sub_enabled', 'הצג כתוביות')}
        <div class="prop chk"><label>מודל תמלול</label><select data-set="whisper_model" style="height:24px">${models.map(([v, l]) => `<option value="${v}" ${set.whisper_model === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
        <button class="btn sm" id="rechunk" style="margin-top:6px">חלק מחדש לפי מספר המילים</button></div></details></div></div>
    </div></div>`;
  S.tl = null;
  S.player = new Player($('#stage'), p);
  bindTransport(); renderSubList(); S.linePlay = null;
  S.player.cbs.push(t => { const i = S.linePlay; if (i == null) return; const s = p.subtitles[i]; if (!s || !S.player.playing) { if (!S.player.playing) linePlayOff(); return; } if (t >= s.end - 0.02) { S.player.pause(); S.player.seek(s.start + 0.01); linePlayOff(); } });
  let lastCur = null;
  S.player.cbs.push(() => {
    const cur = S.player.curSub; if (cur === lastCur) return; lastCur = cur;
    $$('#sublist tr.on').forEach(r => r.classList.remove('on'));
    if (cur) { const r = $(`#sublist tr[data-i="${p.subtitles.indexOf(cur)}"]`); if (r) { r.classList.add('on'); if (S.player.playing) r.scrollIntoView({ block: 'nearest' }); } }
  });
  $('#trBtn').onclick = async () => { if (p.subtitles.length && !await ask('תמלול מחדש', 'כל התיקונים בכתוביות יימחקו.')) return; runSteps(['subs']); };
  $('#rechunk').onclick = async () => { if (!await ask('חלוקה מחדש', 'תיקוני הטקסט יימחקו.')) return; try { pushUndo(); S.p = await api(`/api/projects/${p.id}/resub`, 'POST'); S.player.destroy(); subsTab(); } catch (e) { toast(e.message); } };
  $('#addSub').onclick = () => {
    pushUndo();
    const t = S.player.t, i = p.subtitles.findIndex(s => s.start > t);
    const sub = { start: +t.toFixed(2), end: +(t + 1.5).toFixed(2), text: 'טקסט חדש', speaker: p.speakers[0]?.id };
    if (i < 0) p.subtitles.push(sub); else p.subtitles.splice(i, 0, sub);
    saveSubs(); renderSubList(); S.player.frame(true);
  };
  $('#popBtn').onclick = popoutPreview;
  const custom = () => { set.sub_preset = 'custom'; saveSet({ sub_preset: 'custom' }); $$('#pcards .pcard').forEach(c => c.classList.remove('on')); S.player.subKey = ''; S.player.frame(true); };
  bindFontSelect($('#subFont'), f => { saveSet({ sub_font: f }); custom(); S.player.destroy(); subsTab(); });
  bindColors($('#tab'), (k, c) => {
    const o = { [k]: c };
    if (k === 'sub_fg') { o.sub_color = 'custom'; const sel = $('[data-set="sub_color"]'); if (sel) sel.value = 'custom'; }
    if (k === 'sub_box_col') { o.sub_box_mode = 'custom'; const sel = $('[data-set="sub_box_mode"]'); if (sel) sel.value = 'custom'; }
    if (k === 'sub_hl_col') $('#hlAuto').disabled = false;
    saveSet(o); custom();
  });
  $('#hlAuto').onclick = () => { saveSet({ sub_hl_col: '' }); $('#hlAuto').disabled = true; $$('[data-col="sub_hl_col"] .sw').forEach(b => b.classList.remove('on')); custom(); };
  $$('#animSeg [data-anim]').forEach(b => b.onclick = () => {
    saveSet({ sub_anim: b.dataset.anim }); $$('#animSeg button').forEach(x => x.classList.toggle('on', x === b));
    // show the effect right away on the current (or next) line
    const P = S.player, i = Math.max(0, p.subtitles.findIndex(x => x.end > P.t)); const sub = p.subtitles[i];
    if (sub) { P.curSub = null; P.subKey = ''; P.seek(sub.start + 0.01); if (b.dataset.anim === 'words' && !P.playing) playLine(i); }
  });
  splitter($('#subSplit'), $('#subgrid'), w => { S.subW = w; localStorage.subW = w; });
  $$('#pcards [data-preset]').forEach(b => b.onclick = () => {
    const v = SUB_PRESETS.find(x => x[0] === b.dataset.preset)[2];
    Object.assign(set, v, { sub_preset: b.dataset.preset }); saveP({ settings: { ...v, sub_preset: b.dataset.preset } });
    S.player.destroy(); subsTab();
  });
  $('#srtImp').onclick = () => $('#srtFile').click();
  $('#srtFile').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (f) await importSrt(f); };
  $('#shiftBtn').onclick = async () => {
    const v = await modal({ title: 'הזזת כל הכתוביות', text: 'בכמה שניות להזיז? מספר שלילי מקדים, חיובי מאחר (למשל ‎-0.25)', input: '0.2', ok: 'הזז' });
    const d = parseFloat(v); if (!v || isNaN(d) || !d) return;
    pushUndo(); for (const x of p.subtitles) { x.start = Math.max(0, +(x.start + d).toFixed(2)); x.end = Math.max(x.start + 0.1, +(x.end + d).toFixed(2)); }
    saveSubs(); renderSubList(); S.player.frame(true); toast(`הכתוביות הוזזו ב-${d > 0 ? '+' : ''}${d} שנ׳`);
  };
  $('#find').oninput = e => { const q = e.target.value.trim(); $$('#sublist tr[data-i]').forEach(r => r.style.display = !q || p.subtitles[+r.dataset.i].text.includes(q) ? '' : 'none'); };
  bindSettings(k => { if (k !== 'sub_enabled' && k !== 'sub_max_words' && k !== 'whisper_model') { set.sub_preset = 'custom'; saveP({ settings: { sub_preset: 'custom' } }); $$('#pcards .pcard').forEach(c => c.classList.remove('on')); } S.player.subKey = ''; S.player.frame(true); });
}
/* drag the gutter between the list and the side column (RTL: the side column is on the left) */
/* drag the gutters of the edit tab: side panel width and timeline height (kept for next time) */
function edSplitters() {
  const grid = $('#edgrid'), rebuild = () => { if (S.player) { S.player.destroy(); S.player = null; } editTab(); };
  const drag = (handle, onMove, onUp) => handle.onmousedown = e => {
    e.preventDefault(); const r = grid.getBoundingClientRect(); document.body.classList.add('dragging');
    const move = ev => onMove(ev, r);
    const up = ev => { removeEventListener('mousemove', move); removeEventListener('mouseup', up); document.body.classList.remove('dragging'); onUp(ev, r); rebuild(); };
    addEventListener('mousemove', move); addEventListener('mouseup', up);
  };
  const sideW = (ev, r) => Math.round(Math.max(240, Math.min(r.width * 0.5, r.right - ev.clientX)));
  const tlH = (ev, r) => Math.round(Math.max(180, Math.min(r.height - 220, r.bottom - ev.clientY)));
  drag($('#edSideSplit'), (ev, r) => { grid.style.gridTemplateColumns = `${sideW(ev, r)}px var(--gap) 1fr`; }, (ev, r) => { localStorage.edSide = sideW(ev, r); });
  drag($('#edTlSplit'), (ev, r) => { grid.style.gridTemplateRows = `1fr var(--gap) ${tlH(ev, r)}px`; }, (ev, r) => { localStorage.edTl = tlH(ev, r); });
  $('#edTlSplit').ondblclick = () => { delete localStorage.edTl; delete localStorage.edSide; rebuild(); };
}
function splitter(handle, grid, done) {
  handle.onmousedown = e => {
    e.preventDefault(); const r = grid.getBoundingClientRect(); document.body.classList.add('dragging');
    const move = ev => { const w = Math.max(300, Math.min(r.width - 360, ev.clientX - r.left)); grid.style.gridTemplateColumns = `1fr var(--gap) ${w}px`; };
    const up = ev => { removeEventListener('mousemove', move); removeEventListener('mouseup', up); document.body.classList.remove('dragging');
      const w = Math.max(300, Math.min(r.width - 360, ev.clientX - r.left)); done(Math.round(w)); if (S.player) { S.player.destroy(); S.player = null; } subsTab(); };
    addEventListener('mousemove', move); addEventListener('mouseup', up);
  };
}
/* parse "00:01:02:15\" (frames @30), "1:02.5", "62.5" -> seconds */
function parseTC(v) {
  v = String(v).trim().replace(',', '.'); if (!v) return NaN;
  const parts = v.split(':');
  if (parts.length === 4) return (+parts[0]) * 3600 + (+parts[1]) * 60 + (+parts[2]) + (+parts[3]) / 30;
  return parts.reduce((acc, x) => acc * 60 + parseFloat(x), 0);
}
function setSubTime(i, which, t) {
  const subs = S.p.subtitles, s = subs[i]; if (!s || isNaN(t)) return false;
  t = Math.max(0, Math.round(t * 100) / 100);
  if (which === 'start') { if (t > s.end - 0.1) t = +(s.end - 0.1).toFixed(2); s.start = t; const pv = subs[i - 1]; if (pv && pv.end > t) pv.end = Math.max(+(pv.start + 0.1).toFixed(2), t); if (pv && pv.end > t) s.start = pv.end; }
  else { if (t < s.start + 0.1) t = +(s.start + 0.1).toFixed(2); s.end = t; const nx = subs[i + 1]; if (nx && nx.start < t) nx.start = Math.min(+(nx.end - 0.1).toFixed(2), t); if (nx && nx.start < t) s.end = nx.start; }
  return true;
}
/* play one subtitle line from its start and stop at its end (click again to stop) */
function playLine(i) {
  const P = S.player, s = S.p.subtitles[i]; if (!P || !s) return;
  const was = S.linePlay; linePlayOff();
  if (was === i && P.playing) { P.pause(); return; }
  S.linePlay = i; P.seek(s.start + 0.01); P.play(); markLine();
}
function linePlayOff() { S.linePlay = null; markLine(); }
function markLine() { $$('#sublist [data-play]').forEach(b => { const on = +b.dataset.play === S.linePlay; b.classList.toggle('pri', on); b.classList.toggle('ghost', !on); b.innerHTML = on ? ICON.pause : ICON.play; }); }
function renderSubList() {
  const p = S.p; if (!p.subtitles.length) return;
  $('#sublist').innerHTML = `<table class="tbl subtbl"><thead><tr><th>#</th><th></th><th>התחלה</th><th>סוף</th><th>דובר</th><th style="width:100%">טקסט</th><th></th></tr></thead><tbody>
    ${p.subtitles.map((s, i) => `<tr data-i="${i}"><td class="n">${i + 1}</td><td class="pl"><button class="btn sm ico ${S.linePlay === i ? 'pri' : 'ghost'}" data-play="${i}" title="ניגון השורה">${S.linePlay === i ? ICON.pause : ICON.play}</button></td><td class="tcx"><div class="tci"><button class="btn sm ico ghost" data-here="${i}" data-w="start" title="ההתחלה בנקודת הניגון ( [ )">${ICON.flag}</button><input type="text" dir="ltr" value="${tc(s.start)}" data-tc="${i}" data-w="start" title="זמן התחלה · Enter לאישור · חצים למעלה/למטה ±0.1 שנ׳"></div></td>
      <td class="tcx"><div class="tci"><button class="btn sm ico ghost" data-here="${i}" data-w="end" title="הסוף בנקודת הניגון ( ] )">${ICON.flag}</button><input type="text" dir="ltr" value="${tc(s.end)}" data-tc="${i}" data-w="end" title="זמן סיום · Enter לאישור · חצים למעלה/למטה ±0.1 שנ׳"></div></td>
      <td><select data-spk="${i}" style="height:24px;font-size:calc(12px*var(--fk));border-inline-start:3px solid ${p.speakers.find(sp => sp.id === s.speaker)?.color || '#fff'}">${p.speakers.map(sp => `<option value="${sp.id}" ${sp.id === s.speaker ? 'selected' : ''}>${esc(sp.name)}</option>`).join('')}</select></td>
      <td><input type="text" value="${esc(s.text)}" data-txt="${i}"></td>
      <td class="acts"><button class="btn sm ico ghost" data-merge="${i}" title="איחוד עם הבאה">${ICON.merge}</button><button class="btn sm ico ghost danger" data-rmsub="${i}" title="מחיקה">${ICON.x}</button></td></tr>`).join('')}</tbody></table>`;
  const after = (i, w) => { saveSubs(); renderSubList(); S.player.subKey = ''; S.player.seek(w === 'end' ? p.subtitles[i].end - 0.05 : p.subtitles[i].start + 0.01); };
  $$('[data-tc]').forEach(e => {
    const i = +e.dataset.tc, w = e.dataset.w;
    e.onfocus = () => { S.player.seek(w === 'end' ? p.subtitles[i].end - 0.05 : p.subtitles[i].start + 0.01); e.select(); };
    e.onchange = () => { const t = parseTC(e.value); if (isNaN(t)) { e.value = tc(p.subtitles[i][w]); return toast('זמן לא תקין. דוגמה: 00:00:12:15 או 12.5'); } pushUndo(); setSubTime(i, w, t); after(i, w); };
    e.onkeydown = ev => { if (ev.key === 'ArrowUp' || ev.key === 'ArrowDown') { ev.preventDefault(); pushUndo(); setSubTime(i, w, p.subtitles[i][w] + (ev.key === 'ArrowUp' ? 0.1 : -0.1) * (ev.shiftKey ? 5 : 1)); after(i, w); const n = $(`[data-tc="${i}"][data-w="${w}"]`); n && n.focus(); } else if (ev.key === 'Enter') e.blur(); };
  });
  $$('[data-here]').forEach(e => e.onclick = () => { const i = +e.dataset.here, w = e.dataset.w; pushUndo(); setSubTime(i, w, S.player.t); after(i, w); });
  $$('#sublist [data-play]').forEach(e => e.onclick = () => playLine(+e.dataset.play));
  $$('[data-txt]').forEach(e => { e.addEventListener('focus', () => { e._h = false; }); e.oninput = () => { if (!e._h) { pushUndo(); e._h = true; } p.subtitles[+e.dataset.txt].text = e.value; saveSubs(); S.player.frame(true); }; e.onfocus = () => { if (!S.player.playing) S.player.seek(p.subtitles[+e.dataset.txt].start + 0.01); }; });
  $$('[data-spk]').forEach(e => e.onchange = () => { pushUndo(); p.subtitles[+e.dataset.spk].speaker = e.value; saveSubs(); renderSubList(); S.player.frame(true); });
  $$('[data-rmsub]').forEach(e => e.onclick = () => { pushUndo(); p.subtitles.splice(+e.dataset.rmsub, 1); saveSubs(); renderSubList(); S.player.frame(true); });
  $$('[data-merge]').forEach(e => e.onclick = () => { const i = +e.dataset.merge, a = p.subtitles[i], b = p.subtitles[i + 1]; if (!b) return; pushUndo(); a.text += ' ' + b.text; a.end = b.end; p.subtitles.splice(i + 1, 1); saveSubs(); renderSubList(); S.player.frame(true); });
}

/* ---------------- graphics (text templates + logo) ---------------- */
const GFX_COLORS = { navy: '#16223d', dark: '#0b0f17c7', white: '#ffffff', ink: '#11160a' };
const ANCHORS = [['bs', 'ימין למטה'], ['bc', 'מרכז למטה'], ['be', 'שמאל למטה'], ['ts', 'ימין למעלה'], ['tc', 'מרכז למעלה'], ['te', 'שמאל למעלה'], ['c', 'אמצע המסך']];
const gcol = (n, acc, g) => { const st = S.p?.settings || {}; return n === 'accent' ? acc : n === 'navy' ? (g?.bg || st.gfx_bg || GFX_COLORS.navy) : n === 'white' ? (g?.fg || st.gfx_fg || '#ffffff') : (GFX_COLORS[n] || n); };
function gfxHTML(g, sc, acc, T, sel) {
  const t = T[g.template] || T.name, a = g.anchor || t.anchor, k = sc * (g.scale || 1); acc = g.acc || acc;
  const mx = 64 * sc, my = 90 * sc, texts = { title: g.text || '', sub: g.sub || '' };
  const side = a.endsWith('s') ? 'flex-start' : a.endsWith('e') ? 'flex-end' : 'center';  // the layer is RTL: flex-start = right
  const free = g.fx != null && g.fy != null;
  const pos = free ? `left:${g.fx * 100}%;top:${g.fy * 100}%;align-items:${side}` : [a.startsWith('t') ? `top:${my}px` : a === 'c' ? 'top:50%' : `bottom:${my}px`,
    a.endsWith('s') ? `right:${mx}px` : a.endsWith('e') ? `left:${mx}px` : 'left:50%',
    `transform:translate(${a.endsWith('s') || a.endsWith('e') ? 0 : '-50%'},${a === 'c' ? '-50%' : 0})`, `align-items:${side}`].join(';');
  const parts = t.parts.filter(pt => texts[pt.role].trim()).map(pt => {
    const r = pt.r === 'pill' ? '999px' : (pt.r || 0) * sc + 'px';
    const fn = g.font || S.p?.settings?.gfx_font || pt.font, fc = fontCSS(fn);
    return `<div style="font:${fc.fontWeight} ${pt.size * k}px/${fontK(fn)} ${fc.fontFamily};color:${gcol(pt.fg, acc, g)};${pt.bg ? `background:${gcol(pt.bg, acc, g)};` : ''}${pt.stroke ? `-webkit-text-stroke:${2 * pt.stroke * k}px ${gcol(pt.sc || '#000000', acc, g)};paint-order:stroke fill;` : ''}padding:${(pt.py || 0) * sc}px ${(pt.px || 0) * sc}px;border-radius:${r};white-space:pre;text-align:center;${pt.shadow ? `text-shadow:0 ${pt.shadow * sc}px ${pt.shadow * 2 * sc}px #000b;` : ''}">${esc(texts[pt.role].split('\n').filter(x => x.trim()).join('\n'))}</div>`;
  }).join('');
  const hd = sel ? ['nw', 'ne', 'sw', 'se'].map(c => `<b class="rsz ${c}" data-c="${c}" title="גוררים כדי להגדיל או להקטין"></b>`).join('') : '';
  return parts ? `<div class="gfxi ${sel ? 'sel' : ''}" data-gid="${g.id || ''}" style="${pos}">${parts}${hd}</div>` : `<div class="gfxi" data-gid="${g.id || ''}"></div>`;
}
const MIN_TURN = 1.5;
function spkCards(p) {
  const s = p.settings, act = p.activity; if (!s.spk_on || !act) return [];
  const key = act.labels.length + '|' + JSON.stringify([s.spk_mode, s.spk_dur, s.spk_tpl, s.spk_anchor, s.spk_fx, s.spk_fy, s.spk_scale, s.spk_acc, s.spk_bg, s.spk_fg, s.spk_op, p.speakers]);
  if (spkCards.L === act.labels && spkCards.key === key) return spkCards.out;
  const hop = act.hop, L = act.labels, sp = Object.fromEntries(p.speakers.map(x => [x.id, x])), turns = []; let st = 0;
  for (let i = 1; i <= L.length; i++) if (i === L.length || L[i] !== L[st]) {
    if (sp[L[st]] && (i - st) * hop >= MIN_TURN) { const l = turns[turns.length - 1]; if (l && l[0] === L[st]) l[2] = i * hop; else turns.push([L[st], st * hop, i * hop]); }
    st = i;
  }
  const mode = sid => sp[sid].card || s.spk_mode || 'always';  // per speaker: always / turn / off
  const out = turns.map(([sid, a], k) => [sid, a, k]).filter(([sid]) => mode(sid) !== 'off').map(([sid, a, k]) => { const nxt = k + 1 < turns.length ? turns[k + 1][1] : L.length * hop, always = mode(sid) === 'always'; return { id: 'spk', spk: sid, kind: 'text', template: s.spk_tpl || 'lower', text: sp[sid].name, sub: sp[sid].role || '', anchor: s.spk_anchor || 'bs', scale: s.spk_scale || 1, fx: s.spk_fx, fy: s.spk_fy, ...Object.fromEntries(['acc', 'bg', 'fg', 'op'].filter(k => s['spk_' + k] != null && s['spk_' + k] !== '').map(k => [k, s['spk_' + k]])), start: +a.toFixed(2), end: +(always ? nxt : Math.min(nxt, a + (+s.spk_dur || 5))).toFixed(2) }; });
  Object.assign(spkCards, { L: act.labels, key, out }); return out;
}
/* turns of talk [speaker, start, end] from the speaker lane (short blips ignored), same as server graphics.turns */
function spkTurns(p) {
  const act = p.activity; if (!act) return [];
  if (spkTurns.L === act.labels && spkTurns.n === p.speakers.length) return spkTurns.out;
  const hop = act.hop, L = act.labels, sp = new Set(p.speakers.map(x => x.id)), turns = []; let st = 0;
  for (let i = 1; i <= L.length; i++) if (i === L.length || L[i] !== L[st]) {
    if (sp.has(L[st]) && (i - st) * hop >= MIN_TURN) { const l = turns[turns.length - 1]; if (l && l[0] === L[st]) l[2] = i * hop; else turns.push([L[st], st * hop, i * hop]); }
    st = i;
  }
  Object.assign(spkTurns, { L: act.labels, n: p.speakers.length, out: turns }); return turns;
}
/* a name tag (name / name + role) goes away when the next one comes or when someone else starts talking,
   so two tags are never on screen together. Same rule as server graphics.tag_end */
const NAME_TPL = new Set(['lower', 'name']);
function gfxEnd(p, g, all) {
  if (!NAME_TPL.has(g.template)) return g.end;
  let e = g.end;
  for (const o of all) if (o !== g && NAME_TPL.has(o.template) && o.start > g.start + 0.05 && o.start < e) e = o.start;
  const sid = g.spk || p.speakers.find(x => x.name && x.name === g.text)?.id;
  if (sid) for (const [who, a] of spkTurns(p)) if (a > g.start + 0.5 && a < e && who !== sid) { e = a; break; }
  return Math.max(e, Math.min(g.end, g.start + 0.5));
}
function liveGfx(p) {
  const all = [...(p.graphics || []), ...spkCards(p)];
  // same result as gfxEnd() for each one, without comparing every pair (a long podcast has hundreds of name cards)
  const names = all.filter(g => NAME_TPL.has(g.template)).map(g => g.start).sort((a, b) => a - b), turns = spkTurns(p);
  const after = (arr, v, get) => { let lo = 0, hi = arr.length; while (lo < hi) { const m = (lo + hi) >> 1; if (get(arr[m]) > v) hi = m; else lo = m + 1; } return lo; };
  const byName = {}; for (const x of p.speakers) if (x.name) byName[x.name] ??= x.id;
  return all.map(g => {
    if (!NAME_TPL.has(g.template)) return g;
    let e = g.end;
    const k = after(names, g.start + 0.05, x => x); if (k < names.length && names[k] < e) e = names[k];
    const sid = g.spk || byName[g.text];
    if (sid) for (let i = after(turns, g.start + 0.5, x => x[1]); i < turns.length && turns[i][1] < e; i++) if (turns[i][0] !== sid) { e = turns[i][1]; break; }
    e = Math.max(e, Math.min(g.end, g.start + 0.5));
    return e === g.end ? g : { ...g, end: e, _cut: 1 };
  });
}
/* the strip under the graphics preview: the whole video with every graphic on it, click or drag to go there */
function gfxScrub() {
  const cv = $('#gscrub'), P = S.player, p = S.p; if (!cv) return;
  const draw = () => {
    if (!cv.isConnected) return;
    const dpr = devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight; if (!W) return;
    if (cv.width !== Math.round(W * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    const c = cv.getContext('2d'), D = Math.max(0.1, P.dur), X = T => 8 + (W - 16) * T / D, M = t => m2T(p, t);
    c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H);
    c.fillStyle = '#1b1d22'; rr(c, 8, 8, W - 16, H - 16, 6); c.fill();
    const act = p.activity;
    if (act) { const n = act.labels.length, step = Math.max(1, Math.floor(n / (W - 16))); for (let i = 0; i < n; i += step) { const l = act.labels[i]; if (!l) continue; const T = M(i * act.hop); if (T == null) continue; c.fillStyle = spkColor(l) + '55'; c.fillRect(X(T), H - 13, Math.max(1, (W - 16) * step * act.hop / D), 4); } }
    for (const g of liveGfx(p)) { const ta = M(g.start) ?? M(g.start + 0.3), tb = M(Math.max(g.start, g.end - 0.05)); if (ta == null || tb == null) continue; const a = X(ta), b = X(tb); c.fillStyle = g.spk ? spkColor(g.spk) : (g.id === S.gfxSel ? '#fff' : cssv('--acc')); rr(c, a, 12, Math.max(3, b - a), H - 28, 3); c.fill(); }
    const x = Math.round(X(P.T)) + 0.5; c.fillStyle = '#fff'; c.fillRect(x - 0.75, 4, 1.5, H - 8); rr(c, x - 4, 2, 8, 6, 2); c.fill();
  };
  const seek = ev => { const r = cv.getBoundingClientRect(); P.seekT(Math.max(0, Math.min(P.dur, (ev.clientX - r.left - 8) / (r.width - 16) * P.dur))); };
  cv.onmousedown = e => { e.preventDefault(); seek(e); const up = () => { removeEventListener('mousemove', seek); removeEventListener('mouseup', up); }; addEventListener('mousemove', seek); addEventListener('mouseup', up); };
  P.cbs.push(draw); draw();
}
async function loadGfxT() { if (!S.gfxT) S.gfxT = await api('/api/gfx_templates'); return S.gfxT; }
function firstSpeech(p, sid) { const a = p.activity; if (!a) return null; const i = a.labels.indexOf(sid); return i < 0 ? null : i * a.hop; }
async function gfxTab() {
  const p = S.p, set = p.settings; p.graphics = p.graphics || [];
  if (!p.sync) return needSync('גרפיקה');
  const T = await loadGfxT();
  if (p.graphics.some(g => !g.acc || !g.bg || !g.fg)) { const b = bakeLook(); p.graphics.forEach(g => { for (const k of ['acc', 'bg', 'fg']) if (!g[k]) g[k] = b[k]; }); saveGfx(); }
  $('#tab').innerHTML = `<div class="subgrid" style="grid-template-columns:1fr var(--gap) 440px">
    <div class="panel"><div class="ph"><span class="t">תצוגה</span><span class="dim" id="gfxinfo"></span></div><div class="viewer"><div class="stage" id="stage"></div></div><canvas class="gscrub" id="gscrub" title="לחיצה או גרירה: מעבר לנקודה בסרטון"></canvas>${transportHTML()}</div>
    <div class="gutter"></div>
    <div class="panel"><div class="ph"><span class="t">גרפיקה</span><span class="spacer"></span>
      <button class="btn sm" id="autoNames" title="כרטיס שם לכל דובר בפעם הראשונה שהוא מדבר" ${p.activity ? '' : 'disabled'}>${ICON.users} שמות הדוברים</button></div>
      <div class="pb">
        <details class="sec" open><summary>כרטיס שם לכל דובר</summary><div class="in" id="spkbox"></div></details>
        <details class="sec" open><summary>תבניות טקסט</summary><div class="in"><div class="dim" style="font-size:calc(11.5px*var(--fk));margin:-2px 0 8px">לוחצים כדי להוסיף בנקודת הניגון, או גוררים תבנית ישר למקום על הווידאו. אחר כך מגדילים ומקטינים בנקודות שבפינות.</div>
          <div class="gcards">${Object.entries(T).map(([id, t]) => `<button class="gcard" draggable="true" data-tpl="${id}" title="לחיצה: הוספה בנקודת הניגון · גרירה: למקום על הווידאו"><div class="pv">${gfxHTML({ template: id, text: t.sample[0], sub: t.sample[1] || '', anchor: 'c' }, 0.26, set.gfx_accent, T)}</div><b>${t.label}</b></button>`).join('')}</div>
          <div class="gmine" id="gmine"></div>
          <div class="dim" style="font-size:calc(11.5px*var(--fk));margin-top:10px">הצבעים כאן הם של כרטיסים חדשים. כל כרטיס שכבר בפרויקט משנים בנפרד (לוחצים עליו ברשימה "בפרויקט").</div>
          <div class="prop chk" style="margin-top:8px"><label>צבע הדגשה</label>${colorCtl('gfx_accent', set.gfx_accent || '#c6f432', ['#c6f432', '#d4a84b', '#7FE3FF', '#FF9EC7', '#FF6B4A', '#ffffff'])}</div>
          <div class="prop chk"><label>צבע הכרטיס</label>${colorCtl('gfx_bg', set.gfx_bg || '#16223d', ['#16223d', '#000000', '#ffffff', '#7b1e2b', '#1f5f4a', '#3d2a6b'])}</div>
          <div class="prop chk"><label>צבע הטקסט</label>${colorCtl('gfx_fg', set.gfx_fg || '#ffffff', ['#ffffff', '#000000', '#FFD84D', '#c6f432', '#7FE3FF'])}</div>
          <div class="prop chk"><label>גופן</label><select id="gfxFont">${fontOpts(set.gfx_font || '', 'של התבנית')}</select></div></div></details>
        <details class="sec" open><summary>בפרויקט <span class="dim" id="gfxcount">${p.graphics.length}</span></summary><div class="in" id="gfxlist"></div></details>
        <details class="sec" ${set.logo_file ? 'open' : ''}><summary>לוגו</summary><div class="in">
          <div class="row dropzone" id="logoDrop" data-kind="logo" style="border:1px dashed var(--line2);border-radius:12px;padding:8px 10px;min-height:52px;gap:10px">
            ${set.logo_file ? `<img src="/files/${p.id}/${set.logo_file}" style="height:36px;max-width:120px;object-fit:contain"><span class="spacer"></span><button class="btn sm" id="pickLogo">החלפה…</button><button class="btn sm ico ghost danger" id="rmLogo" title="הסרה">${ICON.x}</button>`
      : `<span class="dim">גוררים לכאן קובץ PNG של הלוגו, או</span><button class="btn sm" id="pickLogo">בחר…</button>`}</div>
          ${set.logo_file ? `${chk('logo_on', 'להציג את הלוגו')}
          <div class="prop chk"><label>מיקום</label><div class="segc" id="logoPos">${[['ts', 'ימין למעלה'], ['te', 'שמאל למעלה'], ['bs', 'ימין למטה'], ['be', 'שמאל למטה']].map(([v, l]) => `<button data-v="${v}" class="${(set.logo_pos || 'te') === v ? 'on' : ''}">${l}</button>`).join('')}</div></div>
          ${prop('logo_size', 'גודל', 0.05, 0.4, 0.01, v => Math.round(v * 100) + '%')}${prop('logo_opacity', 'שקיפות', 0.2, 1, 0.05, v => Math.round(v * 100) + '%')}` : ''}
        </div></details>
      </div></div></div><input type="file" id="fpick" hidden>`;
  S.tl = null;
  S.player = new Player($('#stage'), p, true);  // the edited video, as in the edit tab (cuts, clips, music)
  $('#stage').classList.add('gfxedit'); gfxDrag($('#stage'));
  bindTransport(); gfxList(); spkBox(); gfxScrub();
  $('#gfxinfo').textContent = '· גוררים כיתוב על המסך כדי לקבוע לו מקום';
  const U = S.gfxU = S.gfxU || await api('/api/gfx_user').catch(() => []);
  const uFields = u => ({ template: u.base, text: u.text, sub: u.sub || '', scale: u.scale || 1, ...Object.fromEntries(['acc', 'bg', 'fg', 'font'].filter(k => u[k]).map(k => [k, u[k]])) });
  const mine = () => {
    $('#gmine').innerHTML = U.length ? `<div class="gmh">התבניות שלי</div><div class="gcards">${U.map((u, i) => `<button class="gcard" draggable="true" data-utpl="${i}" title="לחיצה: הוספה · גרירה: למקום על הווידאו"><i class="gdel" data-udel="${i}" title="מחיקת התבנית">${ICON.x}</i><div class="pv">${T[u.base] ? gfxHTML({ ...uFields(u), scale: 1, anchor: 'c' }, 0.26, set.gfx_accent, T) : ''}</div><b>${esc(u.label)}</b></button>`).join('')}</div>`
      : `<div class="dim" style="font-size:calc(11.5px*var(--fk));margin-top:8px">כדי ליצור תבנית משלכם: מעצבים כיתוב (טקסט, צבעים, גופן, גודל) ולוחצים "שמירה כתבנית שלי".</div>`;
    fitCards();
    $$('[data-utpl]').forEach(b => {
      b.onclick = e => {
        const u = U[+b.dataset.utpl];
        if (e.target.closest('[data-udel]')) { U.splice(+b.dataset.utpl, 1); api('/api/gfx_user', 'POST', U); mine(); return; }
        pushUndo(); const g = add(u.base, null, uFields(u)); S.gfxSel = g.id; saveGfx(); gfxList(); S.player.frame(true);
      };
      b.ondragstart = e => { e.dataTransfer.setData('text/x-gtpl', 'u:' + b.dataset.utpl); e.dataTransfer.effectAllowed = 'copy'; };
    });
  };
  S.gfxMine = mine;
  const add = (tpl, at, extra = {}) => {
    const t = T[tpl], st = +(at ?? S.player.t).toFixed(2);
    const g = { id: 'g' + Math.random().toString(36).slice(2, 8), kind: 'text', template: tpl, text: t.sample[0], sub: t.sample[1] || '', start: st, end: +Math.min(p.sync.duration, st + (tpl === 'title' ? 3 : 4.5)).toFixed(2), anchor: t.anchor, scale: 1, ...bakeLook(), ...extra };
    p.graphics.push(g); p.graphics.sort((a, b) => a.start - b.start); return g;
  };
  $$('[data-tpl]').forEach(b => b.onclick = () => {
    pushUndo(); const tpl = b.dataset.tpl;
    const sp = tpl === 'lower' || tpl === 'name' ? p.speakers.find(x => x.id === (subAtT(S.player.t)?.speaker)) || p.speakers[0] : null;
    const g = add(tpl, null, sp ? { text: sp.name, sub: tpl === 'lower' ? 'תפקיד' : '' } : {});
    S.gfxSel = g.id; saveGfx(); gfxList(); S.player.frame(true);
  });
  mine();
  $$('[data-tpl]').forEach(b => b.ondragstart = e => { e.dataTransfer.setData('text/x-gtpl', b.dataset.tpl); e.dataTransfer.effectAllowed = 'copy'; });
  const stg = $('#stage');
  stg.ondragover = e => { if (e.dataTransfer.types.includes('text/x-gtpl')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; stg.classList.add('gdrop'); } };
  stg.ondragleave = () => stg.classList.remove('gdrop');
  stg.ondrop = e => {
    const v = e.dataTransfer.getData('text/x-gtpl'); stg.classList.remove('gdrop'); if (!v) return;
    e.preventDefault(); pushUndo();
    const u = v.startsWith('u:') ? U[+v.slice(2)] : null, tpl = u ? u.base : v; if (!T[tpl]) return;
    const g = add(tpl, null, u ? uFields(u) : {}); S.gfxSel = g.id;
    S.player.gfxKey = ''; S.player.frame(true);
    const sr = stg.getBoundingClientRect(), n = stg.querySelector(`.gfxi[data-gid="${g.id}"]`), r = n ? n.getBoundingClientRect() : { width: 0, height: 0 };
    g.fx = +Math.max(0, Math.min(1 - r.width / sr.width, (e.clientX - sr.left - r.width / 2) / sr.width)).toFixed(4);
    g.fy = +Math.max(0, Math.min(1 - r.height / sr.height, (e.clientY - sr.top - r.height / 2) / sr.height)).toFixed(4);
    saveGfx(); gfxList(); S.player.gfxKey = ''; S.player.frame(true);
  };
  $('#autoNames').onclick = () => {
    pushUndo(); let n = 0;
    for (const sp of p.speakers) { const t = firstSpeech(p, sp.id); if (t == null) continue; if (p.graphics.some(g => g.template === 'lower' && g.text === sp.name)) continue; add('lower', Math.max(0, t + 0.3), { text: sp.name, sub: 'תפקיד' }); n++; }
    saveGfx(); gfxList(); S.player.frame(true); toast(n ? `נוספו ${n} כרטיסי שם. כותבים את התפקיד בכל אחד` : 'כבר יש כרטיס שם לכל דובר');
  };
  const gfxRedraw = () => { S.player.gfxKey = ''; S.player.frame(true); mine(); $$('[data-tpl] .pv').forEach((pv, i) => { const [id, t] = Object.entries(T)[i]; pv.innerHTML = gfxHTML({ template: id, text: t.sample[0], sub: t.sample[1] || '', anchor: 'c' }, 0.26, set.gfx_accent, T); }); };
  bindColors($('#tab'), (k, c) => { saveSet({ [k]: c }); gfxRedraw(); });
  bindFontSelect($('#gfxFont'), f => { saveSet({ gfx_font: f }); gfxReload(); });
  const pick = () => { const f = $('#fpick'); f.accept = 'image/png,image/jpeg,image/webp,image/svg+xml'; f.onchange = () => uploadFiles([...f.files], 'logo', gfxReload); f.click(); };
  $('#pickLogo').onclick = pick; bindDrop([$('#logoDrop')], files => uploadFiles(files, 'logo', gfxReload));
  if ($('#rmLogo')) $('#rmLogo').onclick = async () => { await api('/api/projects/' + p.id, 'PATCH', { settings: { logo_file: null, logo_on: false } }); await loadP(p.id); gfxReload(); };
  $$('#logoPos button').forEach(b => b.onclick = () => { set.logo_pos = b.dataset.v; set.logo_fx = set.logo_fy = null; saveP({ settings: { logo_pos: b.dataset.v, logo_fx: null, logo_fy: null } }); $$('#logoPos button').forEach(x => x.classList.toggle('on', x === b)); S.player.frame(true); });
  bindSettings(() => S.player.frame(true));
}
/* speaker name cards: a name + role per speaker, shown automatically whenever that speaker talks */
function spkBox() {
  const p = S.p, set = p.settings, box = $('#spkbox'), T = S.gfxT; if (!box) return;
  if (!p.activity) { box.innerHTML = '<div class="dim" style="font-size:calc(12px*var(--fk))">צריך קודם זיהוי דוברים (עריכה אוטומטית).</div>'; return; }
  const tpls = Object.entries(T).filter(([k]) => ['lower', 'name', 'tag', 'handle'].includes(k));
  box.innerHTML = `${chk('spk_on', 'להציג כרטיס של מי שמדבר')}
    <div class="spkrows">${p.speakers.map((sp, i) => { const m = sp.card || set.spk_mode || 'always'; return `<div class="spkrow"><i style="background:${sp.color}"></i><input type="text" data-sn="${i}" value="${esc(sp.name)}" placeholder="שם"><input type="text" data-sr="${i}" value="${esc(sp.role || '')}" placeholder="תפקיד"></div>
      <div class="segc spkm" data-sm="${i}" title="מתי הכרטיס של ${esc(sp.name)} מופיע"><button data-v="always" class="${m === 'always' ? 'on' : ''}">כל הזמן</button><button data-v="turn" class="${m === 'turn' ? 'on' : ''}">בתחילת דיבור</button><button data-v="off" class="${m === 'off' ? 'on' : ''}">בלי כרטיס</button></div>`; }).join('')}</div>
    <div class="prop chk"><label>לכולם</label><div class="segc" id="spkMode"><button data-v="always">כל הזמן</button><button data-v="turn">בתחילת כל דיבור</button></div></div>
    ${p.speakers.some(sp => (sp.card || set.spk_mode) === 'turn') ? prop('spk_dur', 'משך בתחילת דיבור', 2, 15, 0.5, v => v + ' שנ׳') : ''}
    <div class="prop chk"><label>עיצוב</label><select data-set="spk_tpl">${tpls.map(([k, x]) => `<option value="${k}" ${set.spk_tpl === k ? 'selected' : ''}>${x.label}</option>`).join('')}</select></div>
    <div class="prop chk"><label>מיקום</label><select id="spkAnchor">${set.spk_fx != null ? '<option value="" selected>מיקום חופשי (נגרר)</option>' : ''}${ANCHORS.map(([v, l]) => `<option value="${v}" ${set.spk_fx == null && (set.spk_anchor || 'bs') === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
    ${prop('spk_scale', 'גודל', 0.6, 1.8, 0.05, v => Math.round(v * 100) + '%')}
    <div class="glook"><span class="dim">צבעי כרטיסי השם</span>${[['acc', 'הדגשה', set.gfx_accent || '#c6f432'], ['bg', 'רקע', set.gfx_bg || '#16223d'], ['fg', 'טקסט', set.gfx_fg || '#ffffff']].map(([k, l, d]) => `<label class="gcol ${set['spk_' + k] ? 'set' : ''}"><input type="color" data-spc="${k}" value="${set['spk_' + k] || d}"><span>${l}</span></label>`).join('')}</div>
    <div class="prop"><label>אטימות</label><input type="range" min="0.1" max="1" step="0.05" value="${set.spk_op ?? 1}" id="spkOp"><span class="v">${Math.round((set.spk_op ?? 1) * 100)}%</span></div>
    <div class="dim" style="font-size:calc(11.5px*var(--fk));margin-top:6px">הכרטיס מתחלף לבד לפי הדובר שמדבר. כדי למקם אותו גוררים אותו על המסך.</div>`;
  const upd = () => { S.player.gfxKey = ''; S.player.frame(true); S.tl?.draw(); };
  $$('[data-sn]', box).forEach(e => e.oninput = () => { p.speakers[+e.dataset.sn].name = e.value; saveSpk(); upd(); });
  $$('[data-sr]', box).forEach(e => e.oninput = () => { p.speakers[+e.dataset.sr].role = e.value; saveSpk(); upd(); });
  $$('[data-spc]', box).forEach(el => { el.oninput = () => { saveSet({ ['spk_' + el.dataset.spc]: el.value }); el.parentElement.classList.add('set'); upd(); }; });
  $('#spkOp', box).oninput = e => { saveSet({ spk_op: +e.target.value }); e.target.nextElementSibling.textContent = Math.round(e.target.value * 100) + '%'; upd(); };
  $$('#spkMode button', box).forEach(b => b.onclick = () => { p.speakers.forEach(sp => delete sp.card); saveSpk(); saveSet({ spk_mode: b.dataset.v }); spkBox(); upd(); });
  $$('[data-sm]', box).forEach(g => $$('button', g).forEach(b => b.onclick = () => { p.speakers[+g.dataset.sm].card = b.dataset.v; saveSpk(); spkBox(); upd(); }));
  $('#spkAnchor', box).onchange = e => { if (!e.target.value) return; saveSet({ spk_anchor: e.target.value, spk_fx: null, spk_fy: null }); spkBox(); upd(); };
  $$('[data-set]', box).forEach(inp => {
    const ev = inp.type === 'checkbox' || inp.tagName === 'SELECT' ? 'onchange' : 'oninput';
    inp[ev] = () => {
      const k = inp.dataset.set, v = inp.type === 'checkbox' ? inp.checked : inp.type === 'range' ? +inp.value : inp.value;
      saveSet({ [k]: v }); const o = inp.parentElement.querySelector('.v'); if (o && inp.type === 'range') o.textContent = k === 'spk_dur' ? v + ' שנ׳' : Math.round(v * 100) + '%';
      if (k === 'spk_on' && v) { const c = spkCards(p)[0]; if (c && !(S.player.t >= c.start && S.player.t < c.end)) S.player.seek(c.start + 0.3); }
      upd();
    };
  });
}
/* drag a graphic on the preview to place it freely (stored as the top-left corner, as a fraction of the frame) */
function gfxDrag(stage) {
  stage.onmousedown = e => {
    const lg = e.target.closest('.glogo'); if (lg && e.button === 0) return logoDrag(stage, lg, e);
    const el = e.target.closest('.gfxi'); if (!el || e.button !== 0) return;
    const id = el.dataset.gid, p = S.p, g = id === 'spk' ? null : (p.graphics || []).find(x => x.id === id);
    if (id !== 'spk' && !g) return;
    e.preventDefault();
    const hnd = e.target.closest('.rsz');
    if (hnd) return gfxResize(stage, el, hnd.dataset.c, g, e);
    const sr = stage.getBoundingClientRect(), er = el.getBoundingClientRect(), x0 = e.clientX, y0 = e.clientY;
    let moved = false, fx = 0, fy = 0;
    const move = ev => {
      const dx = ev.clientX - x0, dy = ev.clientY - y0; if (!moved && Math.hypot(dx, dy) < 3) return;
      if (!moved) { moved = true; if (g) pushUndo(); document.body.classList.add('dragging'); }
      const L = Math.max(0, Math.min(sr.width - er.width, er.left - sr.left + dx)), T = Math.max(0, Math.min(sr.height - er.height, er.top - sr.top + dy));
      fx = L / sr.width; fy = T / sr.height;
      Object.assign(el.style, { left: L + 'px', top: T + 'px', right: 'auto', bottom: 'auto', transform: 'none' });
    };
    const up = () => {
      removeEventListener('mousemove', move); removeEventListener('mouseup', up); document.body.classList.remove('dragging');
      if (!moved) { S.gfxSel = id; if (g) gfxList(); S.player.gfxKey = ''; S.player.frame(true); return; }
      fx = +fx.toFixed(4); fy = +fy.toFixed(4);
      if (g) { g.fx = fx; g.fy = fy; S.gfxSel = id; saveGfx(); gfxList(); } else { saveSet({ spk_fx: fx, spk_fy: fy }); spkBox(); }
      S.player.gfxKey = ''; S.player.frame(true);
    };
    addEventListener('mousemove', move); addEventListener('mouseup', up);
  };
}
/* the logo: drag it anywhere on the picture (settings logo_fx / logo_fy = its top-left corner) */
function logoDrag(stage, el, e) {
  e.preventDefault();
  const sr = stage.getBoundingClientRect(), er = el.getBoundingClientRect(), x0 = e.clientX, y0 = e.clientY;
  let moved = false, fx, fy;
  const move = ev => {
    const dx = ev.clientX - x0, dy = ev.clientY - y0; if (!moved && Math.hypot(dx, dy) < 3) return;
    if (!moved) { moved = true; document.body.classList.add('dragging'); }
    const L = Math.max(0, Math.min(sr.width - er.width, er.left - sr.left + dx)), T = Math.max(0, Math.min(sr.height - er.height, er.top - sr.top + dy));
    fx = L / sr.width; fy = T / sr.height;
    Object.assign(el.style, { left: L + 'px', top: T + 'px', right: 'auto', bottom: 'auto' });
  };
  const up = () => {
    removeEventListener('mousemove', move); removeEventListener('mouseup', up); document.body.classList.remove('dragging');
    if (!moved) return;
    saveSet({ logo_fx: +fx.toFixed(4), logo_fy: +fy.toFixed(4) }); $$('#logoPos button').forEach(x => x.classList.remove('on'));
    S.player.gfxKey = ''; S.player.frame(true);
  };
  addEventListener('mousemove', move); addEventListener('mouseup', up);
}
/* corner handles: drag to scale a graphic / the speaker card; the opposite corner stays where it is */
function gfxResize(stage, el, c, g, e) {
  const set = S.p.settings, sr = stage.getBoundingClientRect(), r0 = el.getBoundingClientRect();
  const ox = c.includes('w') ? r0.right : r0.left, oy = c.includes('n') ? r0.bottom : r0.top;   // fixed corner
  const d0 = Math.hypot(e.clientX - ox, e.clientY - oy) || 1, s0 = g ? (g.scale || 1) : (set.spk_scale || 1);
  let s = s0, fx, fy;
  if (g) pushUndo();
  document.body.classList.add('dragging');
  const move = ev => {
    s = Math.max(0.3, Math.min(4, s0 * Math.hypot(ev.clientX - ox, ev.clientY - oy) / d0));
    if (g) g.scale = +s.toFixed(3); else set.spk_scale = +s.toFixed(3);
    S.player.gfxKey = ''; S.player.frame(true);
    const n = stage.querySelector(`.gfxi[data-gid="${g ? g.id : 'spk'}"]`); if (!n) return;
    const r = n.getBoundingClientRect(), L = c.includes('w') ? ox - r.width : ox, T = c.includes('n') ? oy - r.height : oy;
    fx = Math.max(0, Math.min(1, (L - sr.left) / sr.width)); fy = Math.max(0, Math.min(1, (T - sr.top) / sr.height));
    Object.assign(n.style, { left: fx * 100 + '%', top: fy * 100 + '%', right: 'auto', bottom: 'auto', transform: 'none' });
  };
  const up = () => {
    removeEventListener('mousemove', move); removeEventListener('mouseup', up); document.body.classList.remove('dragging');
    if (fx == null) return;
    fx = +fx.toFixed(4); fy = +fy.toFixed(4); s = +s.toFixed(3);
    if (g) { Object.assign(g, { scale: s, fx, fy }); saveGfx(); gfxList(); } else { saveSet({ spk_scale: s, spk_fx: fx, spk_fy: fy }); spkBox(); }
    S.player.gfxKey = ''; S.player.frame(true);
  };
  addEventListener('mousemove', move); addEventListener('mouseup', up);
}
/* template card previews: shrink a wide design so it fits its card */
function fitCards() {
  requestAnimationFrame(() => $$('.gcard .pv .gfxi').forEach(el => {
    const pv = el.parentElement, f = Math.min(1, (pv.clientWidth - 8) / el.offsetWidth, (pv.clientHeight - 6) / el.offsetHeight);
    el.style.transform = `translate(-50%,-50%) scale(${f})`;
  }));
}
function gfxReload() { if (S.player) { S.player.destroy(); S.player = null; } gfxTab(); }
function subAtT(t) { return S.p.subtitles.find(s => t >= s.start && t < s.end); }
/* the colours a new card starts with (the pickers under the templates); after that each card has its own */
function bakeLook() { const s = S.p.settings; return { acc: s.gfx_accent || '#c6f432', bg: s.gfx_bg || '#16223d', fg: s.gfx_fg || '#ffffff' }; }
function gfxList() {
  const p = S.p, T = S.gfxT, box = $('#gfxlist'); if (!box) return;
  if ($('#gfxcount')) $('#gfxcount').textContent = p.graphics.length;
  if (!p.graphics.length) { box.innerHTML = '<div class="dim" style="font-size:calc(12px*var(--fk))">עוד אין גרפיקה. לוחצים על תבנית כדי להוסיף אותה בנקודת הניגון.</div>'; return; }
  box.innerHTML = p.graphics.map((g, i) => {
    const t = T[g.template] || T.name, on = g.id === S.gfxSel, two = t.parts.some(x => x.role === 'sub'), multi = g.template === 'title' || g.template === 'quote';
    return `<div class="gitem ${on ? 'on' : ''}" data-g="${i}"><div class="gh"><span class="tag">${t.label}</span><b dir="auto">${esc((g.text || '').split('\n')[0])}</b><span class="spacer"></span><span class="mono dim" style="font-size:calc(11px*var(--fk))">${tcs(g.start)}–${tcs(g.end)}</span></div>
      ${on ? `<div class="ged">
        ${multi ? `<textarea data-f="text" rows="2">${esc(g.text)}</textarea>` : `<input type="text" data-f="text" value="${esc(g.text)}" placeholder="טקסט">`}
        ${two ? `<input type="text" data-f="sub" value="${esc(g.sub || '')}" placeholder="${g.template === 'title' ? 'שורה קטנה מעל' : 'תפקיד / שורה שנייה'}">` : ''}
        <div class="row"><div class="tci"><button class="btn sm ico ghost" data-here="start" title="התחלה בנקודת הניגון">${ICON.flag}</button><input type="text" dir="ltr" data-tc="g" data-w="start" value="${tc(g.start)}"></div><span class="dim">עד</span>
          <div class="tci"><button class="btn sm ico ghost" data-here="end" title="סוף בנקודת הניגון">${ICON.flag}</button><input type="text" dir="ltr" data-tc="g" data-w="end" value="${tc(g.end)}"></div></div>
        <div class="row"><select data-f="anchor" style="flex:1">${g.fx != null ? '<option value="" selected>מיקום חופשי (נגרר)</option>' : ''}${ANCHORS.map(([v, l]) => `<option value="${v}" ${g.fx == null && (g.anchor || t.anchor) === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
          <select data-f="template" style="flex:1">${Object.entries(T).map(([k, x]) => `<option value="${k}" ${g.template === k ? 'selected' : ''}>${x.label}</option>`).join('')}</select></div>
        <div class="prop"><label>גודל</label><input type="range" min="0.3" max="4" step="0.05" value="${g.scale || 1}" data-f="scale"><span class="v">${Math.round((g.scale || 1) * 100)}%</span></div>
        <div class="glook"><span class="dim">צבעים לכיתוב הזה</span>${[['acc', 'הדגשה', p.settings.gfx_accent || '#c6f432'], ['bg', 'רקע', p.settings.gfx_bg || '#16223d'], ['fg', 'טקסט', p.settings.gfx_fg || '#ffffff']].map(([k, l, d]) => `<label class="gcol ${g[k] ? 'set' : ''}" title="${l}"><input type="color" data-gc="${k}" value="${g[k] || d}"><span>${l}</span></label>`).join('')}${g.acc || g.bg || g.fg ? `<button class="btn sm ico ghost" data-act="lookreset" title="חזרה לצבעים הכלליים">${ICON.x}</button>` : ''}</div>
        <div class="prop"><label>אטימות</label><input type="range" min="0.1" max="1" step="0.05" value="${g.op ?? 1}" data-f="op"><span class="v">${Math.round((g.op ?? 1) * 100)}%</span></div>
        <div class="prop chk"><label>גופן</label><select data-gfont>${fontOpts(g.font || '', 'כמו כל הגרפיקה')}</select></div>
        <div class="row"><button class="btn sm" data-act="dup">${ICON.copy} שכפול</button><button class="btn sm" data-act="mine">${ICON.plus} שמירה כתבנית שלי</button><span class="spacer"></span><button class="btn sm danger" data-act="del">${ICON.trash} מחיקה</button></div></div>` : ''}</div>`;
  }).join('');
  $$('.gitem .gh', box).forEach(h => h.onclick = () => { const g = p.graphics[+h.parentElement.dataset.g]; S.gfxSel = S.gfxSel === g.id ? null : g.id; if (S.gfxSel) S.player.seek(g.start + 0.3); gfxList(); S.player.frame(true); });
  const it = $('.gitem.on', box); if (!it) return;
  const g = p.graphics[+it.dataset.g];
  const changed = () => { saveGfx(); S.player.frame(true); $('.gitem.on .gh b').textContent = (g.text || '').split('\n')[0]; };
  $$('[data-f]', it).forEach(el => {
    const f = el.dataset.f;
    el.addEventListener('focus', () => { el._h = false; });
    const ev = el.tagName === 'SELECT' ? 'onchange' : 'oninput';
    el[ev] = () => {
      if (!el._h) { pushUndo(); el._h = el.tagName !== 'SELECT' && el.type !== 'range'; }
      if (f === 'anchor') { if (!el.value) return; g.fx = g.fy = null; }
      g[f] = el.type === 'range' ? +el.value : el.value;
      if (el.type === 'range') el.nextElementSibling.textContent = Math.round(el.value * 100) + '%';
      changed(); if (f === 'template') { g.anchor = S.gfxT[g.template].anchor; gfxList(); }
    };
  });
  const setT = (w, t) => { if (isNaN(t)) return; t = Math.max(0, Math.min(p.sync.duration, Math.round(t * 100) / 100)); if (w === 'start') g.start = Math.min(t, g.end - 0.3); else g.end = Math.max(t, g.start + 0.3); p.graphics.sort((a, b) => a.start - b.start); saveGfx(); gfxList(); S.player.seek(w === 'start' ? g.start + 0.3 : g.end - 0.1); };
  $$('[data-tc]', it).forEach(e => { e.onchange = () => { pushUndo(); setT(e.dataset.w, parseTC(e.value)); }; e.onkeydown = ev => { if (ev.key === 'Enter') e.blur(); }; });
  $$('[data-here]', it).forEach(b => b.onclick = () => { pushUndo(); setT(b.dataset.here, S.player.t); });
  $('[data-act=dup]', it).onclick = () => { pushUndo(); const c = { ...g, id: 'g' + Math.random().toString(36).slice(2, 8), start: g.end, end: Math.min(p.sync.duration, g.end + (g.end - g.start)) }; p.graphics.push(c); p.graphics.sort((a, b) => a.start - b.start); S.gfxSel = c.id; saveGfx(); gfxList(); S.player.seek(c.start + 0.3); };
  $('[data-act=del]', it).onclick = () => { pushUndo(); p.graphics.splice(p.graphics.indexOf(g), 1); S.gfxSel = null; saveGfx(); gfxList(); S.player.frame(true); };
  $$('[data-gc]', it).forEach(el => { el.onfocus = () => { el._h = false; }; el.oninput = () => { if (!el._h) { pushUndo(); el._h = true; } g[el.dataset.gc] = el.value; el.parentElement.classList.add('set'); saveGfx(); S.player.gfxKey = ''; S.player.frame(true); }; el.onchange = () => gfxList(); });
  if ($('[data-act=lookreset]', it)) $('[data-act=lookreset]', it).onclick = () => { pushUndo(); delete g.acc; delete g.bg; delete g.fg; saveGfx(); gfxList(); S.player.gfxKey = ''; S.player.frame(true); };
  bindFontSelect($('[data-gfont]', it), f => { pushUndo(); if (f) g.font = f; else delete g.font; saveGfx(); gfxList(); S.player.gfxKey = ''; S.player.frame(true); });
  $('[data-act=mine]', it).onclick = async () => {
    const name = await modal({ title: 'שמירה כתבנית שלי', text: 'שם לתבנית (תופיע בכל הפרויקטים):', input: (g.text || '').split('\n')[0].slice(0, 24), ok: 'שמירה' });
    if (!name) return;
    const u = { label: name.trim().slice(0, 30), base: g.template, text: g.text, sub: g.sub || '', scale: g.scale || 1 };
    for (const k of ['acc', 'bg', 'fg', 'font']) if (g[k]) u[k] = g[k];
    S.gfxU = S.gfxU || []; S.gfxU.push(u); await api('/api/gfx_user', 'POST', S.gfxU); S.gfxMine?.(); toast('נשמר ב"התבניות שלי"');
  };
}

/* ---------------- shorts suggestions ---------------- */
const SHORT_LENS = [['15-30', '15–30 שנ׳', 15, 30], ['30-60', '30–60 שנ׳', 30, 60], ['60-90', 'דקה–דקה וחצי', 60, 90]];
async function shortsTab() {
  const p = S.p;
  if (!p.sync) return needSync('שורטס');
  S.shortLen = S.shortLen || localStorage.shortLen || '30-60';
  const L = SHORT_LENS.find(x => x[0] === S.shortLen) || SHORT_LENS[1];
  $('#tab').innerHTML = `<div class="subgrid" style="grid-template-columns:1fr var(--gap) 400px">
    <div class="panel"><div class="ph"><span class="t">קטעים מוצעים לשורטס</span><span class="dim" id="shCount"></span><span class="spacer"></span>
      <div class="segc" id="shLen">${SHORT_LENS.map(([k, l]) => `<button data-v="${k}" class="${k === L[0] ? 'on' : ''}">${l}</button>`).join('')}</div>
      <button class="btn sm" id="shAll" disabled>${ICON.out} ייצוא של כולם</button></div>
      <div class="pb" id="shList"><div class="emptyp"><div><span class="spin" style="margin:0 auto 10px;width:20px;height:20px"></span>מחפש את הרגעים הכי חזקים בפרק…</div></div></div></div>
    <div class="gutter"></div>
    <div class="panel"><div class="ph"><span class="t">תצוגה 9:16</span><span class="dim" id="shNow"></span></div><div class="viewer"><div class="stage" id="stage"></div></div>${transportHTML()}</div>
  </div>`;
  S.tl = null; S.shortRange = null;
  S.player = new Player($('#stage'), { ...p, settings: { ...p.settings, format: '9:16' } });
  bindTransport();
  S.player.cbs.push(t => { const r = S.shortRange; if (r && S.player.playing && t >= r.end) S.player.seek(r.start); });
  $$('#shLen button').forEach(b => b.onclick = () => { S.shortLen = localStorage.shortLen = b.dataset.v; S.player.destroy(); shortsTab(); });
  if (!p.subtitles.length) {
    $('#shList').innerHTML = `<div class="emptyp"><div style="max-width:380px">${ICON.cc}<div style="color:var(--text);font-weight:700;margin-bottom:4px">צריך תמלול כדי למצוא קטעים</div>ההצעות מבוססות על מה שנאמר, על הקצב ועל האנרגיה. מריצים "תמלל" במסך הכתוביות ואז חוזרים לכאן.<div style="margin-top:12px"><a class="btn sm pri" href="#/p/${p.id}/subs">${ICON.cc} למסך הכתוביות</a></div></div></div>`;
    return;
  }
  let list;
  try { list = await api(`/api/projects/${p.id}/shorts?min_len=${L[2]}&max_len=${L[3]}&n=8`); } catch (e) { $('#shList').innerHTML = `<div class="emptyp"><div>${ICON.alert}${esc(e.message)}</div></div>`; return; }
  if (S.p?.id !== p.id || !$('#shList')) return;
  S.shorts = list;
  $('#shCount').textContent = list.length ? `${list.length} קטעים` : '';
  if (!list.length) { $('#shList').innerHTML = `<div class="emptyp"><div>${ICON.bolt}לא נמצאו קטעים באורך הזה. נסו אורך אחר.</div></div>`; return; }
  $('#shAll').disabled = false;
  $('#shList').innerHTML = `<div class="shcards">${list.map((c, i) => `<div class="shcard" data-i="${i}">
      <div class="shn">${i + 1}</div>
      <div class="shb"><div class="sht" dir="auto">״${esc(c.title)}״</div>
        <div class="shm"><span class="mono" dir="ltr">${tcs(c.start)}–${tcs(c.end)}</span><span class="dim">·</span><span>${Math.round(c.end - c.start)} שנ׳</span><span class="stars" title="כמה חזק הקטע">${[1, 2, 3].map(k => `<i class="${k <= c.stars ? 'on' : ''}">${ICON.star}</i>`).join('')}</span></div>
        <div class="chips2">${c.reasons.map(r => `<span class="tag">${esc(r)}</span>`).join('')}</div>
        <div class="shx dim" dir="auto">${esc(c.text)}</div></div>
      <div class="sha"><button class="btn sm" data-play="${i}">${ICON.play} ניגון</button><button class="btn sm" data-io="${i}" title="מסמן In/Out ועובר לעריכה">${ICON.film} לעריכה</button><button class="btn sm pri" data-x="${i}">${ICON.out} ייצוא 9:16</button></div></div>`).join('')}</div>`;
  const pick = i => { const c = list[i]; S.shortRange = c; $$('.shcard').forEach(e => e.classList.toggle('on', +e.dataset.i === i)); $('#shNow').textContent = `· קטע ${i + 1}`; return c; };
  const exp = (c, i) => api(`/api/projects/${p.id}/export`, 'POST', { format: '9:16', short: 1080, subs: true, srt: false, intro: false, t0: c.start, t1: c.end, master: true, name: `${p.name} – שורט ${i + 1}` });
  $$('[data-play]').forEach(b => b.onclick = () => { const c = pick(+b.dataset.play); S.player.seek(c.start); S.player.play(); });
  $$('.shcard .shb').forEach(b => b.onclick = () => { const c = pick(+b.parentElement.dataset.i); S.player.seek(c.start); });
  $$('[data-io]').forEach(b => b.onclick = () => { const c = list[+b.dataset.io]; S.inT = m2T(p, c.start) ?? c.start; S.outT = m2T(p, c.end - 0.01) ?? c.end; S.seekTo = c.start; go('edit'); });
  $$('[data-x]').forEach(b => b.onclick = async () => { const i = +b.dataset.x; try { await exp(list[i], i); toast(`שורט ${i + 1} נכנס לתור הייצוא`); pollJobs(); } catch (e) { toast(e.message); } });
  $('#shAll').onclick = async () => { if (!await ask('ייצוא כל הקטעים', `${list.length} סרטונים בפורמט 9:16 עם כתוביות ייכנסו לתור. הם יופיעו במסך הייצוא.`, 'ייצוא')) return; for (let i = 0; i < list.length; i++) await exp(list[i], i).catch(e => toast(e.message)); toast('כל הקטעים בתור הייצוא'); pollJobs(); };
  pick(0); S.player.seek(list[0].start);
}

/* ---------------- export tab ---------------- */
/* ready settings per platform: format, resolution, loudness, subtitles, chapters, and the longest video it takes */
const PRESETS = [
  { id: 'yt', name: 'יוטיוב', sub: '16:9 · 1080p', fmt: '16:9', q: 1080, loud: 'streaming', subs: false, ch: true, ico: 'yt' },
  { id: 'yt4k', name: 'יוטיוב 4K', sub: '16:9 · 2160p', fmt: '16:9', q: 2160, loud: 'streaming', subs: false, ch: true, ico: 'yt' },
  { id: 'shorts', name: 'שורטס', sub: '9:16 · עד 3 דק׳', fmt: '9:16', q: 1080, loud: 'streaming', subs: true, max: 180, ico: 'sh' },
  { id: 'tiktok', name: 'טיקטוק', sub: '9:16 · עד 10 דק׳', fmt: '9:16', q: 1080, loud: 'streaming', subs: true, max: 600, ico: 'tt' },
  { id: 'reels', name: 'רילס', sub: '9:16 · עד 3 דק׳', fmt: '9:16', q: 1080, loud: 'streaming', subs: true, max: 180, ico: 'ig' },
  { id: 'igfeed', name: 'פיד אינסטגרם', sub: '4:5 · 1080×1350', fmt: '4:5', q: 1080, loud: 'streaming', subs: true, ico: 'ig' },
  { id: 'sq', name: 'ריבוע', sub: '1:1 · פייסבוק', fmt: '1:1', q: 1080, loud: 'streaming', subs: true, ico: 'fb' },
];
const PRE_ICO = {
  yt: '<svg viewBox="0 0 24 24" class="icon"><rect x="2.5" y="5.5" width="19" height="13" rx="4" fill="#ff3b3b" stroke="none"/><path d="M10 9v6l5-3z" fill="#fff" stroke="none"/></svg>',
  sh: '<svg viewBox="0 0 24 24" class="icon"><rect x="6.5" y="2.5" width="11" height="19" rx="3.5" fill="#ff3b3b" stroke="none"/><path d="M10.5 9.5v5l4-2.5z" fill="#fff" stroke="none"/></svg>',
  tt: '<svg viewBox="0 0 24 24" class="icon"><path d="M14 3v11.5a3.5 3.5 0 1 1-3.5-3.5" stroke="#7FE3FF" stroke-width="2.4" fill="none"/><path d="M14 3c.5 2.6 2.3 4.3 5 4.5" stroke="#ff5470" stroke-width="2.4" fill="none"/></svg>',
  ig: '<svg viewBox="0 0 24 24" class="icon"><rect x="3.5" y="3.5" width="17" height="17" rx="5" stroke="#ff7ab6" stroke-width="2" fill="none"/><circle cx="12" cy="12" r="4" stroke="#ffb02e" stroke-width="2" fill="none"/><circle cx="17" cy="7" r="1.2" fill="#ffb02e" stroke="none"/></svg>',
  fb: '<svg viewBox="0 0 24 24" class="icon"><rect x="3.5" y="3.5" width="17" height="17" rx="4" fill="#4a7dff" stroke="none"/><path d="M13 20v-6h2.3l.4-2.7H13V9.8c0-.8.3-1.3 1.4-1.3h1.4V6.1a17 17 0 0 0-2-.1c-2 0-3.3 1.2-3.3 3.4v1.9H8.3V14h2.2v6" fill="#fff" stroke="none"/></svg>',
};
const LOUD = [['', 'בלי נרמול'], ['streaming', 'יוטיוב וספוטיפיי · ‎-14 LUFS'], ['apple', 'Apple Podcasts · ‎-16 LUFS'], ['broadcast', 'שידור · ‎-23 LUFS']];
const loudOpts = sel => LOUD.map(([v, l]) => `<option value="${v}" ${v === sel ? 'selected' : ''}>${l}</option>`).join('');
/* ---------------- YouTube ---------------- */
const YT_ICO = '<svg class="icon" viewBox="0 0 24 24" style="color:#ff3b3b"><path fill="currentColor" stroke="none" d="M21.6 7.2a2.5 2.5 0 0 0-1.8-1.8C18.2 5 12 5 12 5s-6.2 0-7.8.4A2.5 2.5 0 0 0 2.4 7.2 26 26 0 0 0 2 12a26 26 0 0 0 .4 4.8 2.5 2.5 0 0 0 1.8 1.8c1.6.4 7.8.4 7.8.4s6.2 0 7.8-.4a2.5 2.5 0 0 0 1.8-1.8A26 26 0 0 0 22 12a26 26 0 0 0-.4-4.8z"/><path fill="#fff" stroke="none" d="M10 15.2V8.8l5.2 3.2z"/></svg>';
const YT_PRIV = [['private', 'פרטי (רק אני רואה)'], ['unlisted', 'לא רשום (רק עם קישור)'], ['public', 'ציבורי']];
function dlg(html, cls = '') {
  const bg = document.createElement('div'); bg.className = 'modalbg';
  bg.innerHTML = `<div class="modal ${cls}">${html}</div>`; document.body.appendChild(bg);
  bg.onmousedown = e => { if (e.target === bg) bg.remove(); };
  bg.onkeydown = e => { if (e.key === 'Escape') bg.remove(); };
  return bg;
}
async function ytSetup(done) {
  const st = await api('/api/youtube');
  const bg = dlg(`<div class="mh">${YT_ICO} חיבור ליוטיוב</div><div class="mb ytsetup">
    ${st.connected ? `<div class="note">מחוברים לערוץ <b>${esc(st.channel || '')}</b>. אפשר להעלות סרטונים ישר מלשונית הייצוא.</div>` : `
    <p>כדי שהתוכנה תעלה סרטונים לערוץ שלך, גוגל דורשת "מפתח" אישי. עושים את זה פעם אחת (כ-5 דקות):</p>
    <ol>
      <li>נכנסים ל-<a href="https://console.cloud.google.com/projectcreate" target="_blank">Google Cloud</a> ויוצרים פרויקט חדש (למשל PodStudio).</li>
      <li>מפעילים בו את <a href="https://console.cloud.google.com/apis/library/youtube.googleapis.com" target="_blank">YouTube Data API v3</a> (כפתור Enable).</li>
      <li>ב-<a href="https://console.cloud.google.com/auth/overview" target="_blank">Google Auth Platform</a> ממלאים שם לאפליקציה ואת המייל, בוחרים External, ובלשונית Audience מוסיפים את המייל שלך תחת Test users.</li>
      <li>ב-<a href="https://console.cloud.google.com/auth/clients" target="_blank">Clients</a> לוחצים Create client, בוחרים <b>Desktop app</b>, ומעתיקים לכאן את ה-Client ID וה-Client secret.</li>
    </ol>`}
    <div class="fld"><label>Client ID</label><input type="text" id="ytId" dir="ltr" value="${esc(st.client_id || '')}" placeholder="....apps.googleusercontent.com"></div>
    <div class="fld"><label>Client secret</label><input type="password" id="ytSec" dir="ltr" placeholder="${st.client ? '•••••• (שמור)' : 'GOCSPX-...'}"></div>
    <div class="dim" style="font-size:calc(11.5px*var(--fk))">חשוב לדעת: כל עוד גוגל לא אישרה את הפרויקט (בדיקה שלהם שנקראת audit), סרטונים שעולים דרכו נשמרים כפרטיים. אחרי ההעלאה משנים ל"ציבורי" ב-YouTube Studio בלחיצה. המפתח נשמר רק במחשב הזה.</div>
    <div class="dim" id="ytMsg" style="margin-top:8px"></div></div>
    <div class="mf">${st.connected ? '<button class="btn danger" id="ytOff" style="margin-inline-end:auto">ניתוק</button>' : ''}<button class="btn" data-c>סגירה</button><button class="btn pri" id="ytGo">${st.connected ? 'התחברות מחדש' : 'התחברות עם גוגל'}</button></div>`, 'wide');
  $('[data-c]', bg).onclick = () => { bg.remove(); done?.(); };
  if ($('#ytOff', bg)) $('#ytOff', bg).onclick = async () => { await api('/api/youtube/disconnect', 'POST'); bg.remove(); done?.(); };
  $('#ytGo', bg).onclick = async () => {
    const id = $('#ytId', bg).value.trim(), sec = $('#ytSec', bg).value.trim(), msg = $('#ytMsg', bg);
    try {
      if (sec || id !== st.client_id) await api('/api/youtube/client', 'POST', { client_id: id, client_secret: sec });
      const { url } = await api('/api/youtube/auth');
      window.open(url, '_blank', 'width=520,height=680');
      msg.textContent = 'נפתח חלון של גוגל. בוחרים את החשבון של הערוץ ומאשרים (אם מופיע "Google hasn\'t verified this app" לוחצים Continue).';
      for (let i = 0; i < 120 && document.body.contains(bg); i++) {
        await new Promise(r => setTimeout(r, 2000));
        const s = await api('/api/youtube');
        if (s.connected && (!st.connected || s.channel !== st.channel || i > 2)) { toast('מחוברים ליוטיוב' + (s.channel ? ': ' + s.channel : '')); bg.remove(); done?.(); return; }
      }
    } catch (e) { msg.textContent = e.message; }
  };
}
async function ytUpload(p, file) {
  const d = await api(`/api/projects/${p.id}/youtube_desc?file=${encodeURIComponent(file)}`);
  const bg = dlg(`<div class="mh">${YT_ICO} העלאה ליוטיוב</div><div class="mb">
    <div class="fld"><label>כותרת</label><input type="text" id="ytT" maxlength="100" value="${esc(d.title)}"></div>
    <div class="fld"><label>תיאור</label><textarea id="ytD" rows="7" dir="auto">${esc(d.description)}</textarea>${d.description ? '<div class="dim" style="font-size:calc(11px*var(--fk))">הפרקים כבר בתיאור, ככה יוטיוב מציג אותם בסרגל הזמן.</div>' : ''}</div>
    <div class="fld"><label>תגיות (מופרדות בפסיק)</label><input type="text" id="ytG" placeholder="פודקאסט, ראיון"></div>
    <div class="fld"><label>פרטיות</label><select id="ytP">${YT_PRIV.map(([v, l]) => `<option value="${v}" ${v === (localStorage.ytPriv || 'private') ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
    <label class="chkl"><input type="checkbox" id="ytK"> הסרטון מיועד לילדים</label></div>
    <div class="mf"><button class="btn" data-c>ביטול</button><button class="btn pri" id="ytUp">${ICON.out} העלאה</button></div>`, 'wide');
  $('[data-c]', bg).onclick = () => bg.remove();
  $('#ytUp', bg).onclick = async () => {
    localStorage.ytPriv = $('#ytP', bg).value;
    try {
      await api(`/api/projects/${p.id}/youtube_upload`, 'POST', { file, title: $('#ytT', bg).value, description: $('#ytD', bg).value, tags: $('#ytG', bg).value, privacy: $('#ytP', bg).value, kids: $('#ytK', bg).checked });
      bg.remove(); toast('ההעלאה ליוטיוב התחילה. ההתקדמות בשורת הסטטוס'); pollJobs();
    } catch (e) { toast(e.message); }
  };
}
async function exportTab() {
  const p = S.p, set = p.settings;
  if (!p.sync && !tlDur(p)) return needSync('ייצוא');
  const total = tlCustom(p) || !p.sync ? tlDur(p) : p.sync.duration;
  const [ex, yt, enc] = await Promise.all([api(`/api/projects/${p.id}/exports`), api('/api/youtube').catch(() => ({})), api('/api/encoder').catch(() => ({}))]);
  const HWN = { h264_nvenc: 'NVIDIA', h264_qsv: 'Intel', h264_amf: 'AMD', h264_videotoolbox: 'Apple' }[enc.hw];
  const hasRange = S.inT != null || S.outT != null;
  const st = { format: set.format, short: 1080, range: hasRange ? 'io' : 'all', pre: null }, tgtPre = TGT[set.target]?.pre;
  const nCh = (p.chapters || []).length;
  $('#tab').innerHTML = `<div class="dgrid">
    <div class="panel"><div class="ph"><span class="t">הגדרות רינדור</span></div><div class="pb" style="padding:12px">
      <div class="fld"><label>לאן מעלים?</label><div class="presets" id="pres">${PRESETS.map(o => `<button class="pre" data-pre="${o.id}">${PRE_ICO[o.ico]}<b>${o.name}</b><small>${o.sub}</small></button>`).join('')}</div>
        <div class="prewarn" id="preWarn" hidden></div></div>
      <div class="fld"><label>פורמט</label><div class="fmtsel" id="fmts">${[['9:16', 'שורטס', 14, 24], ['16:9', 'יוטיוב', 26, 15], ['1:1', 'ריבוע', 19, 19], ['4:5', 'פיד', 18, 22]].map(([f, l, w, h]) => `<div class="fmt" data-f="${f}"><div class="ar" style="width:${w}px;height:${h}px"></div><b>${f}</b><small>${l}</small></div>`).join('')}</div></div>
      <div class="fld"><label>רזולוציה</label><div class="segc" id="qs"><button data-q="720">720p</button><button data-q="1080">1080p</button><button data-q="1440">1440p</button><button data-q="2160">4K</button></div></div>
      <div class="fld"><label>טווח</label><div class="segc" id="rg"><button data-r="all">הכול · ${tcs(total)}</button><button data-r="io" ${hasRange ? '' : 'disabled title="מסמנים In/Out בעריכה עם I ו-O"'}>In/Out${hasRange ? ' · ' + tcs((S.outT ?? total) - (S.inT ?? 0)) : ''}</button></div></div>
      <div class="fld"><label>אפשרויות</label>
        <label class="chkl"><input type="checkbox" id="xsubs" ${p.subtitles.length ? 'checked' : ''}> צריבת כתוביות</label>
        <label class="chkl"><input type="checkbox" id="xsrt" checked> קובץ SRT נלווה</label>
        <label class="chkl"><input type="checkbox" id="xintro" ${set.intro_file ? 'checked' : 'disabled'}> פתיח בתחילת הסרטון</label>
        <label class="chkl" title="${nCh ? 'הפרקים נכנסים לקובץ (נראים בנגנים) ונשמר לידו קובץ טקסט עם שורות הזמן לתיאור ביוטיוב' : 'מוסיפים פרקים בלשונית טקסט'}"><input type="checkbox" id="xch" ${nCh ? 'checked' : 'disabled'}> פרקים בתוך הקובץ${nCh ? ` (${nCh})` : ''} + טקסט לתיאור ביוטיוב</label></div>
      <div class="fld"><label>מהירות רינדור</label><div class="segc" id="xspeed">${[['fast', 'טיוטה מהירה'], ['auto', 'רגיל'], ['best', 'איכות מקסימלית']].map(([v, l]) => `<button data-v="${v}" class="${(set.render_speed || 'auto') === v ? 'on' : ''}">${l}</button>`).join('')}</div>
        <div class="dim" style="font-size:calc(11px*var(--fk));margin-top:4px">${HWN ? `${ICON.check} מקודד בכרטיס המסך (${HWN}): הרבה יותר מהר. "איכות מקסימלית" מקודד במעבד, לאט יותר.` : 'אין כרטיס מסך שמקודד וידאו, הרינדור במעבד. "טיוטה מהירה" לבדיקות, הקובץ גדול יותר.'}</div></div>
      <div class="fld"><label>עוצמת שמע</label><select id="xloud">${loudOpts(set.loudnorm ? (set.loud_target || 'streaming') : '')}</select></div>
      <div class="fld"><label>פתיח</label><div class="row dropzone" id="introDrop" data-kind="intro" style="border:1px dashed var(--line2);border-radius:4px;padding:6px 8px;min-height:34px">
        ${set.intro_file ? `<span class="tag ok" style="max-width:220px;overflow:hidden;text-overflow:ellipsis">${esc(set.intro_file.split('/').pop())}</span><span class="spacer"></span><button class="btn sm ghost danger" id="rmIntro">${ICON.x}</button>` : `<span class="dim">גוררים לכאן סרטון פתיח, או</span><button class="btn sm" id="pickIntro">בחר…</button>`}</div></div>
      <div class="fld"><label>שם קובץ</label><input type="text" id="xname" value="${esc(p.name)}"></div>
      <div class="fld"><label>שמירה ב</label><div class="xdir"><span class="xdirp" dir="ltr" title="${esc(set.export_dir || 'תיקיית הייצוא של הפרויקט')}">${set.export_dir ? esc(set.export_dir) : '<span dir="rtl">תיקיית הפרויקט (ברירת מחדל)</span>'}</span>
        <button class="btn sm" id="xdirPick">${ICON.folder} בחירה…</button>${set.export_dir ? `<button class="btn sm ico ghost" id="xdirReset" title="חזרה לתיקיית הפרויקט">${ICON.x}</button>` : ''}</div></div>
      <div class="fld ytbox" id="ytBox">${yt.connected
        ? `<div class="row" style="gap:6px"><label class="chkl" style="flex:1"><input type="checkbox" id="xyt"> ${YT_ICO} להעלות ליוטיוב בסיום</label><button class="btn sm ghost" id="ytSet" title="חיבור ליוטיוב: ${esc(yt.channel || '')}">${esc(yt.channel || 'מחובר')}</button></div>
           <div class="row" id="xytOpts" hidden style="gap:6px;margin-top:6px"><select id="xytPriv" style="flex:1">${YT_PRIV.map(([v, l]) => `<option value="${v}" ${v === (localStorage.ytPriv || 'private') ? 'selected' : ''}>${l}</option>`).join('')}</select></div>`
        : `<button class="btn sm" id="ytSet" style="width:100%">${YT_ICO} חיבור לערוץ היוטיוב (להעלאה ישירה מהתוכנה)</button>`}</div>
      <button class="btn pri lg" id="xgo" style="width:100%;margin-top:4px">${ICON.out} הוסף לתור ורנדר</button>
      <div style="border-top:1px solid var(--line);margin:18px -12px 14px"></div>
      <div class="fld"><label style="color:var(--text);font-size:calc(12.5px*var(--fk))">${ICON.mic.replace('class="icon"', 'class="icon" style="display:inline;width:13px;height:13px;vertical-align:-2px"')} אודיו בלבד</label></div>
      <div class="fld"><label>סוג קובץ</label><div class="segc" id="awFmt"><button data-v="wav">WAV</button><button data-v="mp3">MP3</button></div></div>
      <div class="fld"><label>מה לייצא</label><div class="segc" id="awKind"><button data-v="mix">מיקס</button><button data-v="stems">כל דובר בנפרד</button></div></div>
      <div class="fld"><label>עיבוד</label><div class="segc" id="awClean"><button data-v="1">אחרי ניקוי</button><button data-v="0">לפני ניקוי (מקורי)</button></div></div>
      <div class="fld" id="awBitsF"><label>איכות</label><div class="segc" id="awBits"><button data-v="16">16-bit</button><button data-v="24">24-bit</button><button data-v="32">32-bit float</button></div></div>
      <div class="fld" id="awKbpsF"><label>איכות</label><div class="segc" id="awKbps"><button data-v="128">128k</button><button data-v="192">192k</button><button data-v="256">256k</button><button data-v="320">320k</button></div></div>
      <div class="fld" id="awLoudF"><label>עוצמת שמע</label><select id="awLoud">${loudOpts(set.loudnorm ? (set.loud_target || 'streaming') : '')}</select></div>
      <div class="dim" style="font-size:calc(11.5px*var(--fk));margin:-4px 0 10px" id="awHint"></div>
      <button class="btn lg" id="awGo" style="width:100%">${ICON.dl} <span id="awGoT">ייצוא WAV</span></button>
    </div></div>
    <div class="gutter"></div>
    <div class="panel"><div class="ph"><span class="t">קבצים שרונדרו</span><span class="dim">${ex.length}</span><span class="spacer"></span><button class="btn sm" id="openF">${ICON.folder} פתח תיקייה</button></div>
      <div class="pb">${ex.length ? `<table class="tbl"><thead><tr><th>קובץ</th><th>גודל</th><th>נוצר</th><th></th></tr></thead><tbody>${ex.map(e => `<tr><td dir="auto" style="font-weight:600"><span style="display:inline-flex;vertical-align:-3px;margin-inline-end:6px;color:var(--dim)">${e.audio ? ICON.mic : ICON.film}</span>${esc(e.name)}${e.dir ? `<div class="dim mono" dir="ltr" style="font-weight:400;font-size:calc(10.5px*var(--fk));text-align:right">${esc(e.dir)}</div>` : ''}</td><td class="mono dim">${(e.size / 1048576).toFixed(1)} MB</td><td class="dim">${new Date(e.time * 1000).toLocaleString('he-IL', { dateStyle: 'short', timeStyle: 'short' })}</td>
        <td style="white-space:nowrap;width:100px">${e.audio ? '' : `<button class="btn sm ico ghost" data-yt="${esc(e.file)}" title="העלאה ליוטיוב">${YT_ICO}</button>`}<a class="btn sm ico ghost" href="/files/${p.id}/${encodeURI(e.file).replace(/#/g, "%23")}" target="_blank" title="צפייה">${ICON.play}</a><a class="btn sm ico ghost" href="/files/${p.id}/${encodeURI(e.file).replace(/#/g, "%23")}" download="${esc(e.name)}" title="הורדה">${ICON.dl}</a></td></tr>`).join('')}</tbody></table>`
      : `<div class="emptyp"><div>${ICON.out}עוד לא רונדר כלום</div></div>`}</div></div>
  </div><input type="file" id="fpick" hidden>`;
  if (isAudio(p)) {  // sound only: the audio part of the screen; the video part (black picture) on request
    const box = $('#xgo').parentElement, keep = new Set([$('#rg'), $('#xname'), $('#xdirPick')].map(x => x.closest('.fld')));
    const hide = []; for (const el of box.children) { if (el.querySelector('#awFmt')) break; if (!keep.has(el)) hide.push(el); }
    hide.forEach(el => { el.hidden = true; el.dataset.d = el.style.display; el.style.display = 'none'; });
    $('#awGo').classList.add('pri');
    box.insertAdjacentHTML('beforeend', `<button class="btn sm ghost" id="xvid" style="width:100%;margin-top:10px" title="למשל להעלאת ההקלטה ליוטיוב">${ICON.film} צריך גם סרטון? ייצוא עם רקע שחור</button>`);
    $('#xvid').onclick = () => { hide.forEach(el => { el.hidden = el.id === 'preWarn'; el.style.display = el.dataset.d; }); $('#xvid').remove(); $('#pres').scrollIntoView(); };
  }
  const aw = { kind: 'mix', clean: '1', fmt: isAudio(p) ? 'mp3' : 'wav', bits: '24', kbps: '192' };
  const AWK = [['awKind', 'kind'], ['awClean', 'clean'], ['awFmt', 'fmt'], ['awBits', 'bits'], ['awKbps', 'kbps']];
  const awRefresh = () => {
    AWK.forEach(([id, k]) => $$(`#${id} button`).forEach(b => b.classList.toggle('on', b.dataset.v === aw[k])));
    const mp3 = aw.fmt === 'mp3', n = p.speakers.length;
    $('#awBitsF').hidden = mp3; $('#awKbpsF').hidden = !mp3; $('#awLoudF').hidden = aw.kind === 'stems';
    $('#awGoT').textContent = mp3 ? 'ייצוא MP3' : 'ייצוא WAV';
    if (tlCustom(p) || !p.sync) {  // free timeline: the sound of the whole timeline (podcast pieces, clips, music)
      aw.kind = 'mix'; $('#awKind').closest('.fld').hidden = true; $('#awClean').closest('.fld').hidden = true; $('#awLoudF').hidden = false;
      $('#awHint').textContent = isAudio(p) ? 'קובץ סטריאו אחד עם כל ההקלטות והמוזיקה שבציר הזמן, אחרי העריכה והשיפור.' : 'קובץ סטריאו אחד עם כל הסאונד של ציר הזמן: הפודקאסט (אחרי ניקוי), הקליפים והמוזיקה. הטווח לפי הבחירה למעלה.';
      return;
    }
    $('#awHint').textContent = (aw.kind === 'stems' ? `קובץ מונו לכל דובר (${n}), מסונכרנים זה לזה ובלי נרמול – אפשר לגרור ישר לתוכנת הסאונד. ` : 'קובץ סטריאו אחד. ')
      + (aw.clean === '1' ? 'עם הפחתת הרעש וההשתקה לפי ההגדרות בעריכה.' : 'בלי שום עיבוד, כמו שהוקלט.') + ' הטווח לפי הבחירה למעלה.';
  };
  AWK.forEach(([id, k]) => $$(`#${id} button`).forEach(b => b.onclick = () => { aw[k] = b.dataset.v; awRefresh(); }));
  awRefresh();
  $('#xloud').onchange = e => { const v = e.target.value; const patch = v ? { loudnorm: true, loud_target: v } : { loudnorm: false }; Object.assign(set, patch); saveP({ settings: patch }); };
  $('#awGo').onclick = async () => {
    const body = { kind: aw.kind, clean: aw.clean === '1', format: aw.fmt, bits: +aw.bits, kbps: +aw.kbps, loud: aw.kind === 'mix' ? $('#awLoud').value : '', name: $('#xname').value };
    if (st.range === 'io') { body.t0 = S.inT ?? 0; body.t1 = S.outT ?? total; if (body.t1 <= body.t0) return toast('נקודת ה-Out לפני ה-In'); }
    try { await api(`/api/projects/${p.id}/export_audio`, 'POST', body); toast('ייצוא האודיו התחיל'); pollJobs(); } catch (e) { toast(e.message); }
  };
  const rangeLen = () => st.range === 'io' ? (S.outT ?? total) - (S.inT ?? 0) : total;
  const refresh = () => {
    const pr = PRESETS.find(o => o.id === st.pre);
    if (pr && (pr.fmt !== st.format || pr.q !== st.short)) st.pre = null;
    $$('#pres .pre').forEach(o => o.classList.toggle('on', o.dataset.pre === st.pre));
    const w = $('#preWarn'), P = PRESETS.find(o => o.id === st.pre), L = rangeLen();
    w.hidden = !(P?.max && L > P.max + 0.5);
    if (!w.hidden) w.innerHTML = `${ICON.info} הסרטון ${tcs(L)}, ו${P.name} מקבל עד ${tcs(P.max)}. כדאי לסמן קטע עם I ו-O בעריכה ולבחור "In/Out".`;
    $$('#fmts .fmt').forEach(o => o.classList.toggle('on', o.dataset.f === st.format)); $$('#qs button').forEach(o => o.classList.toggle('on', +o.dataset.q === st.short)); $$('#rg button').forEach(o => o.classList.toggle('on', o.dataset.r === st.range)); };
  refresh();
  $$('#fmts .fmt').forEach(o => o.onclick = () => { st.format = o.dataset.f; refresh(); });
  $$('#qs button').forEach(o => o.onclick = () => { st.short = +o.dataset.q; refresh(); });
  $$('#rg button').forEach(o => o.onclick = () => { st.range = o.dataset.r; refresh(); });
  $$('#pres .pre').forEach(o => o.onclick = () => {
    const P = PRESETS.find(x => x.id === o.dataset.pre); st.pre = P.id; st.format = P.fmt; st.short = P.q;
    if (p.subtitles.length) $('#xsubs').checked = P.subs;
    if (nCh) $('#xch').checked = !!P.ch;
    const xl = $('#xloud'); if (xl.value !== P.loud) { xl.value = P.loud; xl.onchange({ target: xl }); }
    refresh();
  });
  bindSettings();
  if (tgtPre) $(`#pres [data-pre="${tgtPre}"]`)?.click();  // the project's target (media tab) picks its preset
  $('#xgo').onclick = async () => {
    const body = { speed: set.render_speed || 'auto', format: st.format, short: st.short, subs: $('#xsubs').checked, srt: $('#xsrt').checked, intro: $('#xintro').checked, chapters: $('#xch').checked, name: $('#xname').value };
    if (st.pre) body.name += ' – ' + PRESETS.find(o => o.id === st.pre).name;
    if (st.range === 'io') { body.t0 = S.inT ?? 0; body.t1 = S.outT ?? total; if (body.t1 <= body.t0) return toast('נקודת ה-Out לפני ה-In'); }
    if ($('#xyt')?.checked) body.youtube = { title: body.name, privacy: $('#xytPriv').value };
    try { await ensureMasks(); await api(`/api/projects/${p.id}/export`, 'POST', body); toast(body.youtube ? 'הרינדור התחיל. בסיום הסרטון יעלה ליוטיוב' : 'הרינדור התחיל'); pollJobs(); } catch (e) { toast(e.message); }
  };
  $('#openF').onclick = () => api(`/api/projects/${p.id}/open_folder`, 'POST');
  $$('#xspeed button').forEach(b => b.onclick = () => { saveSet({ render_speed: b.dataset.v }); $$('#xspeed button').forEach(x => x.classList.toggle('on', x === b)); });
  $('#ytSet').onclick = () => ytSetup(exportTab);
  if ($('#xyt')) { $('#xyt').onchange = () => { $('#xytOpts').hidden = !$('#xyt').checked; }; $('#xytPriv').onchange = e => { localStorage.ytPriv = e.target.value; }; }
  $$('[data-yt]').forEach(b => b.onclick = () => yt.connected ? ytUpload(p, b.dataset.yt) : ytSetup(exportTab));
  $('#xdirPick').onclick = async () => {
    const r = await api(`/api/projects/${p.id}/pick_export_dir`, 'POST', {});
    if (r.error) return toast('לא הצלחתי לפתוח חלון בחירת תיקייה');
    if (r.path) { set.export_dir = r.path; toast('הקבצים יישמרו ב: ' + r.path); exportTab(); }
  };
  if ($('#xdirReset')) $('#xdirReset').onclick = async () => { await api(`/api/projects/${p.id}/pick_export_dir`, 'POST', { reset: true }); set.export_dir = null; exportTab(); };
  if ($('#rmIntro')) $('#rmIntro').onclick = async () => { await api('/api/projects/' + p.id, 'PATCH', { settings: { intro_file: null } }); await loadP(p.id); exportTab(); };
  if ($('#pickIntro')) $('#pickIntro').onclick = () => { const f = $('#fpick'); f.accept = 'video/*'; f.onchange = () => uploadFiles([...f.files], 'intro', exportTab); f.click(); };
  bindDrop([$('#introDrop')], files => uploadFiles(files, 'intro', exportTab));
}

/* ---------------- recording ---------------- */
const recPage = {
  timer: null, devs: [],
  stop() { clearTimeout(this.timer); this.timer = null; },
  async render() {
    S.p = null; renderStatus([]);
    const [d, projects, st] = await Promise.all([api('/api/rec/devices' + (this.refresh ? '?refresh=1' : '')), api('/api/projects'), api('/api/rec/status')]);
    this.refresh = false;
    this.devs = d.devices || [];
    const dev = st.cfg ? this.devs.find(x => x.index === st.cfg.device) : null;
    $('#view').innerHTML = `<div class="ws"><div class="pagetabs" style="align-items:center;gap:8px;padding:0 10px">
        <span class="muted" style="font-weight:600">כרטיס קול</span><select id="dev" style="height:26px;width:380px"><option value="">בחר…</option>${[...new Set(this.devs.map(x => x.api))].map(api => `<optgroup label="${esc(api)}${api === 'ASIO' ? ' (מומלץ לכרטיסים מקצועיים)' : ''}">${this.devs.filter(x => x.api === api).map(x => `<option value="${x.index}" ${dev && dev.index === x.index ? 'selected' : ''}>${esc(x.name)} · ${x.channels} ערוצים</option>`).join('')}</optgroup>`).join('')}</select>
        <button class="btn sm ico" id="devRefresh" title="רענון רשימת הכרטיסים">${I('<path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7"/>')}</button>
        <select id="rate" dir="ltr" style="height:26px">${[44100, 48000, 96000].map(r => `<option value="${r}" ${r === (st.cfg?.rate || 48000) ? 'selected' : ''}>${r / 1000} kHz</option>`).join('')}</select>
        <span class="dim" style="font-size:calc(12px*var(--fk))">ערוץ לכל מיקרופון · <span class="mono" id="recSum"></span></span><span class="spacer"></span>
        <button class="btn sm" id="clipR">איפוס נורות Clip</button></div>
      <div class="wsbody"><div class="rgrid">
        <div class="panel"><div class="ph"><span class="t">ערוצים</span><span class="dim" style="font-weight:400">R = להקליט את הערוץ · שם = הדובר שלו</span><span class="spacer"></span>
          <button class="btn sm" id="chOnly" title="מסתיר את כל הערוצים שלא מסומנים להקלטה">${ICON.eyeoff} רק ערוצים בהקלטה</button><button class="btn sm" id="chAll" hidden>${ICON.eye} <span></span></button></div>
          <div class="pb" style="display:flex"><div class="strips" id="chs" style="flex:1">${st.cfg ? '' : `<div class="emptyp" style="background:var(--bg1);width:100%"><div>${ICON.mic}${d.error ? esc(d.error) : 'בחר כרטיס קול בסרגל העליון'}<br><span style="font-size:calc(12px*var(--fk))">${(d.apis || []).includes('ASIO') ? 'בכרטיס מקצועי (UAD, RME, Focusrite) בוחרים אותו מתחת ל-ASIO' : 'בווינדוס עדיף לבחור דרך WASAPI'}</span></div></div>`}</div></div></div>
        <div class="gutter"></div>
        <div class="panel"><div class="ph"><span class="t">הקלטה</span></div><div class="pb" style="padding:12px;display:grid;gap:12px;align-content:start">
          <div class="lcd" id="lcd">00:00:00<small id="lcdst">מוכן</small></div>
          <div class="row" style="justify-content:center;gap:14px"><button class="rbtn ${st.state === 'recording' ? 'on' : ''}" id="recBtn" title="הקלטה / עצירה"><i></i></button>
            <button class="btn" id="mark" ${st.state === 'recording' ? '' : 'disabled'} title="סמן רגע (M)">${ICON.flag} סמן<kbd>M</kbd></button></div>
          <div class="fld" style="margin:0"><label>יעד</label><select id="proj"><option value="">פרויקט חדש</option>${projects.map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join('')}</select>
            <input type="text" id="pnameNew" placeholder="שם הפרק" value="פרק ${new Date().toLocaleDateString('he-IL')}"></div>
          <div class="fld recopt" style="margin:0"><label>קובץ ההקלטה</label>
            <div class="segc" id="recFmt">${[['wav', 'WAV'], ['flac', 'FLAC'], ['mp3', 'MP3']].map(([v, n]) => `<button data-v="${v}">${n}</button>`).join('')}</div>
            <div class="segc" id="recBits">${[[16, '16-bit'], [24, '24-bit'], [32, '32-bit float']].map(([v, n]) => `<button data-v="${v}" dir="ltr">${n}</button>`).join('')}</div>
            <div class="dim" id="recHint" style="font-size:calc(11.5px*var(--fk))"></div></div>
          <div class="fld recopt" style="margin:0"><label>שמירה ב</label>
            <div class="recdir mono" id="recDir"></div><div class="row"><button class="btn sm" id="recDirPick">${ICON.folder} בחירת תיקייה</button><button class="btn sm ghost" id="recDirReset" title="חזרה לתיקיית הפרויקט">${ICON.x}</button></div></div>
          <div class="fld" style="margin:0"><label>סימונים</label><div class="mono dim" id="marks" style="font-size:calc(11.5px*var(--fk));min-height:18px">—</div></div>
          <div class="note">מפעילים את המצלמות, מתחילים להקליט, ו<b>מוחאים כף אחת</b> מול כולם. הסנכרון עובד גם בלי זה, אבל ככה הוא הכי בטוח.</div>
        </div></div>
      </div></div></div>`;
    $('#dev').onchange = () => this.open(); $('#rate').onchange = () => this.open();
    $('#devRefresh').onclick = async () => { await api('/api/rec/close', 'POST'); this.refresh = true; this.render(); };
    $('#clipR').onclick = () => api('/api/rec/reset_clips', 'POST');
    $('#proj').onchange = e => { $('#pnameNew').style.display = e.target.value ? 'none' : ''; };
    $('#recBtn').onclick = () => this.toggle();
    $('#mark').onclick = () => api('/api/rec/marker', 'POST', {});
    this.bindOpts(st.state === 'recording');
    if (st.cfg) this.buildStrips(st.cfg);
    this.loop();
  },
  opts() { const o = JSON.parse(localStorage.getItem('ps_rec_opts') || '{}'); return { fmt: o.fmt || 'wav', bits: o.bits || 24, dir: o.dir || '' }; },
  bindOpts(locked) {
    const show = () => {
      const o = this.opts(), mp3 = o.fmt === 'mp3';
      $$('#recFmt button').forEach(b => { b.classList.toggle('on', b.dataset.v === o.fmt); b.disabled = locked; });
      $$('#recBits button').forEach(b => { b.classList.toggle('on', +b.dataset.v === +o.bits); b.disabled = locked || (o.fmt === 'flac' && b.dataset.v === '32'); });
      $('#recBits').hidden = mp3;
      $('#recHint').textContent = mp3 ? 'קובץ קטן באיכות 320kbps, עד 2 ערוצים. לעריכה מקצועית עדיף WAV' : o.fmt === 'flac' ? 'אותה איכות כמו WAV בלי שום איבוד, בערך בחצי מהגודל' : +o.bits === 32 ? 'אין עיוות גם כשהעוצמה גבוהה מדי. הקבצים הכי גדולים' : +o.bits === 16 ? 'איכות דיסק, קבצים קטנים יותר' : 'הסטנדרט באולפנים';
      $('#recSum').textContent = mp3 ? 'MP3 320k' : `${o.fmt.toUpperCase()} ${+o.bits === 32 ? '32f' : o.bits + '-bit'}`;
      $('#recDir').textContent = o.dir || 'תיקיית הפרויקט (ברירת מחדל)'; $('#recDir').title = o.dir || ''; $('#recDir').dir = o.dir ? 'ltr' : 'rtl'; $('#recDir').classList.toggle('dim', !o.dir);
      $('#recDirReset').hidden = !o.dir; $('#recDirPick').disabled = $('#recDirReset').disabled = locked;
    };
    const set = v => { const o = { ...this.opts(), ...v }; if (o.fmt === 'flac' && +o.bits === 32) o.bits = 24; localStorage.setItem('ps_rec_opts', JSON.stringify(o)); show(); };
    $$('#recFmt button').forEach(b => b.onclick = () => set({ fmt: b.dataset.v }));
    $$('#recBits button').forEach(b => b.onclick = () => set({ bits: +b.dataset.v }));
    $('#recDirPick').onclick = async () => {
      const r = await api('/api/pick_dir', 'POST', { initial: this.opts().dir || null, title: 'איפה לשמור את ההקלטות?' }).catch(e => ({ error: e.message }));
      if (r.error) { const q = await modal({ title: 'תיקייה להקלטות', text: 'הנתיב המלא לתיקייה', input: this.opts().dir, ok: 'שמירה' }); if (q) set({ dir: q.trim() }); return; }
      if (r.path) set({ dir: r.path });
    };
    $('#recDirReset').onclick = () => set({ dir: '' });
    show();
  },
  async open() {
    const di = $('#dev').value; if (di === '') return;
    const dev = this.devs.find(x => x.index === +di);
    $('#chs').innerHTML = `<div class="emptyp" style="background:var(--bg1);width:100%"><div><span class="spin" style="margin:0 auto 8px"></span>פותח את ${esc(dev.name)}…</div></div>`;
    try {
      const st = await api('/api/rec/open', 'POST', { device: +di, channels: [...Array(Math.min(dev.channels, 64)).keys()], rate: +$('#rate').value });
      this.buildStrips(st.cfg);
      if (st.cfg.rate !== +$('#rate').value) { $('#rate').value = st.cfg.rate; toast(`הכרטיס עובד ב-${st.cfg.rate / 1000}kHz, ההקלטה תהיה בקצב הזה`, 4000); }
    } catch (e) {
      $('#chs').innerHTML = `<div class="emptyp" style="background:var(--bg1);width:100%"><div style="max-width:460px">${ICON.alert}<b style="color:var(--text)">לא הצלחתי לפתוח את ${esc(dev.name)}</b><br><span class="mono" style="font-size:calc(11px*var(--fk))">${esc(e.message)}</span>
        <div class="note" style="margin-top:10px;text-align:start">• ודא שהכרטיס מחובר ושתוכנת הדרייבר שלו פתוחה (ב-UAD: UAD Console).<br>• סגור תוכנות אחרות שמשתמשות בכרטיס (Cubase, Pro Tools, Reaper…).<br>• נסה את אותו כרטיס דרך סוג דרייבר אחר ברשימה (ASIO / WASAPI).</div></div></div>`;
    }
  },
  buildStrips(cfg) {
    const saved = JSON.parse(localStorage.getItem('ps_rec_rows_' + cfg.name) || '{}');
    const scale = ['0', '-6', '-12', '-18', '-30', '-42', '-60'];
    $('#chs').innerHTML = cfg.channels.map((ch, i) => {
      const r = saved[ch] || { on: i < 2, name: i < 2 ? ['מנחה', 'אורח'][i] : '', hidden: i >= 8 };
      return `<div class="strip ${r.on ? '' : 'off'}" data-ch="${ch}" ${r.hidden ? 'hidden' : ''}><button class="hideb" title="הסתרת הערוץ">${ICON.x}</button><div class="num">CH ${ch + 1}</div><div class="clip"></div>
        <div class="mtr"><div class="scale">${scale.map(s => `<span style="top:${-s / 60 * 100}%">${s}</span>`).join('')}</div><div class="bar"><i></i></div></div>
        <button class="arm ${r.on ? 'on' : ''}">R</button><input type="text" placeholder="דובר" value="${esc(r.name)}"></div>`;
    }).join('');
    const persist = () => {
      const o = {}; $$('.strip').forEach(s => { o[s.dataset.ch] = { on: $('.arm', s).classList.contains('on'), name: $('input', s).value, hidden: s.hidden }; s.classList.toggle('off', !o[s.dataset.ch].on); });
      localStorage.setItem('ps_rec_rows_' + cfg.name, JSON.stringify(o));
      const n = $$('.strip').filter(s => s.hidden).length, all = $('#chAll'); if (all) { all.hidden = !n; $('span', all).textContent = `הצגת הכל (${n} מוסתרים)`; }
    };
    $$('.strip .arm').forEach(b => b.onclick = () => { b.classList.toggle('on'); persist(); });
    $$('.strip .hideb').forEach(b => b.onclick = () => { const st = b.closest('.strip'); if ($('.arm', st).classList.contains('on')) return toast('הערוץ מסומן להקלטה. מבטלים את R ואז מסתירים'); st.hidden = true; persist(); });
    $('#chOnly').onclick = () => { $$('.strip').forEach(s => { s.hidden = !$('.arm', s).classList.contains('on'); }); persist(); };
    $('#chAll').onclick = () => { $$('.strip').forEach(s => { s.hidden = false; }); persist(); };
    persist();
    $$('.strip input').forEach(i => i.onchange = persist);
  },
  async toggle() {
    const st = await api('/api/rec/status');
    if (st.state === 'recording') {
      if (!await ask('עצירת הקלטה', 'לעצור ולשמור את ההקלטה לפרויקט?', 'עצור ושמור')) return;
      const r = await api('/api/rec/stop', 'POST'); toast('ההקלטה נשמרה. עכשיו מייבאים את קבצי המצלמות', 4000);
      location.hash = `#/p/${r.project}/media`; return;
    }
    if (st.state !== 'monitor') return toast('קודם בוחרים כרטיס קול');
    const rows = $$('.strip').filter(s => $('.arm', s).classList.contains('on'));
    if (!rows.length) return toast('צריך לסמן R על ערוץ אחד לפחות');
    let pid = $('#proj').value, p;
    if (!pid) { p = await api('/api/projects', 'POST', { name: $('#pnameNew').value || 'הקלטה' }); p.speakers = []; pid = p.id; }
    else p = await api('/api/projects/' + pid);
    const assign = rows.map(r => {
      const name = $('input', r).value.trim(); if (!name) return null;
      let sp = p.speakers.find(s => s.name === name);
      if (!sp) { const ids = p.speakers.map(s => s.id); let n = 1; while (ids.includes('s' + n)) n++; sp = { id: 's' + n, name, color: SUBCOLORS[p.speakers.length % 5] }; p.speakers.push(sp); }
      return sp.id;
    });
    if (!p.speakers.length) p.speakers = [{ id: 's1', name: 'מנחה', color: '#FFFFFF' }];
    await api('/api/projects/' + pid, 'PATCH', { speakers: p.speakers });
    const o = this.opts();
    if (o.fmt === 'mp3' && rows.length > 2) return toast('MP3 שומר עד 2 ערוצים. כשמקליטים ערוץ לכל מיקרופון בוחרים WAV או FLAC', 6000);
    try { await api('/api/rec/start', 'POST', { project: pid, record: rows.map(r => +r.dataset.ch), assign, fmt: o.fmt, bits: o.bits, dir: o.dir }); } catch (e) { return toast(e.message, 6000); }
    $('#mark').disabled = false; this.bindOpts(true);
  },
  async loop() {
    clearTimeout(this.timer);
    try {
      const st = await api('/api/rec/status');
      if (st.cfg && $('#chs')) st.cfg.channels.forEach((ch, i) => {
        const s = $(`.strip[data-ch="${ch}"]`); if (!s) return;
        const db = st.peaks[i] ?? -100; $('.bar i', s).style.height = Math.max(0, Math.min(100, (db + 60) / 60 * 100)) + '%';
        $('.clip', s).classList.toggle('on', !!st.clips[i]);
      });
      if ($('#lcd')) {
        const rec = st.state === 'recording';
        $('#lcd').firstChild.textContent = tc(st.elapsed, false); $('#lcd').classList.toggle('rec', rec);
        $('#lcdst').textContent = rec ? `● מקליט · ${(st.cfg?.rate || 0) / 1000}kHz` : st.state === 'monitor' ? `מוכן · ${st.cfg?.api || ''} · ${(st.cfg?.rate || 0) / 1000}kHz` : 'לא נבחר כרטיס קול';
        $('#recBtn').classList.toggle('on', rec); $('#mark').disabled = !rec;
        $('#marks').textContent = st.markers.length ? st.markers.map(m => tc(m.t, false)).join('  ·  ') : '—';
      }
      recPill(st);
    } catch (e) { }
    this.timer = setTimeout(() => this.loop(), 80);
  },
};
function recPill(st) { $('#recIndicator').innerHTML = st.state === 'recording' ? `<a href="#/rec" class="recpill"><i></i>REC ${tc(st.elapsed, false)}</a>` : ''; }
document.addEventListener('keydown', e => { if (location.hash.startsWith('#/rec') && keyCode(e) === 'KeyM' && !e.target.matches('input')) api('/api/rec/marker', 'POST', {}); });
setInterval(async () => { if (S.updating || location.hash.startsWith('#/rec')) return; try { recPill(await api('/api/rec/status')); } catch (e) { } }, 2000);

checkUpdate().then(() => renderStatus([]));
loadFonts().then(route);
