import * as G from './game.js?v=2';
import * as Y from './sync.js?v=2';
import qrcode from './vendor/qrcode.js';

const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const main = $('#main'), dlg = $('#dlg'), toastEl = $('#toast'), boomEl = $('#boom');

/* ---------- stan ---------- */
// L: ustawienia tego telefonu. S: stan gry. doc: S ze znacznikami czasu, do łączenia z innymi telefonami.
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem('bingo:' + k)); } catch { return null; } },
  set(k, v) {
    try { localStorage.setItem('bingo:' + k, JSON.stringify(v)); }
    catch { if (!saveFailed) { saveFailed = true; toast('Przeglądarka nie pozwala zapisać gry. Po zamknięciu karty przepadnie.'); } }
  },
};
let saveFailed = false;
const L = { dev: G.uid() + G.uid(), room: null, solo: false, me: {}, ...store.get('local') };
let doc = {}, S = Y.unflatten({}), net = null, online = 0;
let shown = null, tab = null, editing = false, popped = null;

const spot = () => (L.room ? 'pokoj:' + L.room : 'telefon');
const saveLocal = () => store.set('local', L);
const me = () => (L.room ? player(L.me[L.room]) : null);
const canPlay = p => !L.room || p === me();
const current = () => shown ?? S.active;
const live = () => { const g = S.games[S.active]; return g && !g.done ? g : null; };

function save() {
  if (Y.record(doc, S, L.dev)) { store.set(spot(), doc); net?.send(); }
}
const commit = () => { save(); render(); };

function enter() {
  net?.close(); net = null; online = 0;
  shown = tab = null; editing = false;
  doc = {};
  Y.merge(doc, store.get(spot()));
  S = Y.unflatten(Y.values(doc));
  if (L.room) {
    const room = L.room;
    Y.connect({
      room, dev: L.dev, getDoc: () => doc, onDoc: receive,
      onStatus: n => { if (room !== L.room) return; const was = !!online; online = n; if (was !== !!n) later(); },
      ...(window.BINGO_BROKERS ? { brokers: window.BINGO_BROKERS } : {}),
    }).then(n => { if (room === L.room && !net) net = n; else n.close(); })
      .catch(e => { console.warn(e); toast('Nie udało się uruchomić łączności. Odśwież stronę.'); });
  }
}

/** Zmiany z innego telefonu. */
function receive(other) {
  const before = S, had = live() && S.active;
  if (!Y.merge(doc, other)) return;
  store.set(spot(), doc);
  S = Y.unflatten(Y.values(doc));
  const g = S.games[S.active];
  if (me() && g && !g.done && S.active !== had) { // ktoś zaczął film
    shown = null; tab = null; editing = false;
    if (dlg.querySelector('.sum')) dlg.close(); // wyniki poprzedniego filmu nie mogą zasłaniać nowego
    if (!dlg.open && route() !== 'gra') location.hash = 'gra';
    toast(`Zaczynamy: ${movie(S.active).title}`);
  } else if (me() && had && S.games[had]?.done) { // ktoś zakończył film
    editing = false;
    if (route() === 'gra') resultDialog(movie(had));
  } else if (g && !g.done && before.games[S.active]) {
    for (const p of inGame(g)) {
      const old = before.games[S.active].boards[p.id];
      if (p !== me() && old && G.wonLines(g.boards[p.id], g.size).length > G.wonLines(old, g.size).length) boom(p, 'Bingo!');
    }
  }
  dealMe();
  later();
}

/** Kto dołączył w trakcie filmu, dostaje planszę od razu. */
function dealMe() {
  const p = me(), g = live();
  const pool = G.poolFor(S, movie(S.active), g);
  if (!p || !g || g.boards[p.id] || pool.length < G.needed(g.size)) return;
  g.boards[p.id] = G.drawBoard(pool, g.size);
  save();
}

// Odświeżenie po cudzej zmianie nie może przerwać dotknięcia ani pisania.
let pressed = false, pending = false;
const typing = () => main.contains(document.activeElement) && document.activeElement.matches('input:not([type=file])');
function later() { if (pressed || typing()) pending = true; else render(); }
const flush = () => setTimeout(() => { if (pending && !pressed && !typing()) render(); }, 60);
addEventListener('pointerdown', () => { pressed = true; }, true);
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => { pressed = false; flush(); }, true);
addEventListener('focusout', flush);

const pname = p => p.name.trim() || `Gracz ${S.players.indexOf(p) + 1}`;
const player = id => S.players.find(p => p.id === id);
const movie = id => S.movies.find(m => m.id === id);
const inGame = g => S.players.filter(p => g.boards[p.id]);

function plural(n, one, few, many) {
  if (n === 1) return `${n} ${one}`;
  const d = n % 10, h = n % 100;
  return `${n} ${d >= 2 && d <= 4 && (h < 12 || h > 14) ? few : many}`;
}
const pts = n => plural(n, 'punkt', 'punkty', 'punktów');

/* ---------- rysunki ---------- */
const BURST = '<path d="m50 0 9 21L78 6l-3 23 24-3-15 18 16 14-22 2 6 24-20-10-4 25-12-20-15 20-2-25-22 9 9-22L0 60l16-14L2 27l24 2-4-23 19 15z"/>';
const MOTIFS = [
  BURST,
  '<path d="M2 34h96v8h-4c0 20-6 30-20 30S54 60 53 46h-6c-1 14-7 26-21 26S6 62 6 42H2z"/>',
  '<path d="M20 98V46C20 24 34 8 50 2c16 6 30 22 30 44v52zM20 78v6h60v-6z" fill-rule="evenodd"/>',
  '<path d="M50 2a48 48 0 1 1 0 96 48 48 0 0 1 0-96zm0 14a34 34 0 1 0 0 68 34 34 0 0 0 0-68zm0 16a18 18 0 1 1 0 36 18 18 0 0 1 0-36z" fill-rule="evenodd"/>',
  '<path d="M4 62c0-8 6-12 14-13l12-19c3-4 6-6 11-6h22c5 0 8 2 11 6l10 18c8 1 13 6 13 14v14H86a11 11 0 0 1-22 0H37a11 11 0 0 1-22 0H4zm30-15h14V33h-6c-2 0-3 1-4 3zm20 0h20l-6-11c-1-2-3-3-5-3h-9z" fill-rule="evenodd"/>',
  '<path d="M22 44V24a7 7 0 0 1 14-2 7 7 0 0 1 14-2 7 7 0 0 1 14 2 7 7 0 0 1 14 4v32c0 12-6 18-10 22v20H32V82C22 74 12 66 12 56c0-8 5-12 10-12z"/>',
];
const POSTERS = [['#ffcf33', '#3a0f1d'], ['#35d0c3', '#0b2f35'], ['#e23b2e', '#fff1e6'], ['#ff86b8', '#44102a'], ['#f4e3cf', '#7a1626'], ['#6b2bd0', '#fff1e6'], ['#ff9a4d', '#41140a'], ['#0f6f7a', '#fff1e6']];

const HERO = `<svg viewBox="0 0 800 400" preserveAspectRatio="xMidYMax meet" aria-hidden="true">
<g transform="translate(400 262)"><g transform="scale(4.6) translate(-50 -50)" fill="#ff9a3d">${BURST}</g><g transform="rotate(20) scale(3.300) translate(-50 -50)" fill="#ffcf33">${BURST}</g><g transform="rotate(-8) scale(2) translate(-50 -50)" fill="#fff4c9">${BURST}</g></g>
<path fill="#7d1830" d="M-2000 390v-60h1700v-60h70v40h60v-80h50v50h120v20h60v-50h50v30h40v-70h44v90h60v30h292v-60h50v-60h46v80h40v-40h60v60h58v-50h60v70h50v-100h60v70h90v40h1700v60z"/>
<path fill="#4a1020" d="M-2000 340h2230l40-14h260l50 14h2220v60h-4800z"/>
<g fill="#1d060f"><path id="h" d="M334 210c0-13 8-21 18-21s18 8 18 21c0 9-4 16-9 19v6c16 3 25 9 27 24l8 52-10 4-13-41-4 38 7 88h-19l-9-70-12 70h-20l10-88-3-38-14 37-10-5 10-48c3-15 12-20 28-23v-6c-3-3-3-10-3-19z"/>
<path d="M418 226c0-12 7-19 17-19 11 0 18 8 18 20 0 8-3 14-8 17v5c18 2 29 8 33 24l24 14-6 10-31-13-4 24 9 92h-20l-13-72-10 72h-20l7-92-2-24-9 30-10-3 6-38c3-14 11-20 25-23v-6c-4-3-6-9-6-18z"/>
<path d="M496 288l34-9 2 7-12 4 3 12-8 2-4-11-13 4z"/></g>
<path fill="#1d060f" d="M-2000 384h4800v16h-4800z"/></svg>`;

/* ---------- widoki ---------- */
function viewPlay() {
  const m = movie(current()), g = m && S.games[m.id];
  if (!g) return `<section class="hero">${HERO}<div class="wrap"><h1>Jaki film dziś leci?</h1></div></section>
    <div class="wrap"><p class="narrow" style="margin-bottom:14px">Wybierz film z tablicy, a każdy dostanie własną planszę z wylosowanymi hasłami.${L.room ? ' Gra otworzy się na wszystkich telefonach.' : ''}</p><a class="btn main" href="#turniej">Wybierz film</a></div>`;
  const ps = inGame(g), sc = G.scoreGame(g, S.rules);
  if (!ps.some(p => p.id === tab)) tab = (ps.find(p => p === me()) ?? ps[0])?.id;
  const on = ps.find(p => p.id === tab);
  return `<div class="wrap play ${editing ? 'editing' : ''}">
    <div class="bar"><h1>${esc(m.title)}</h1>${g.done
      ? '<button class="btn" data-act="reopen">Wznów grę</button>'
      : '<button class="btn main" data-act="finish">Koniec filmu</button>'}</div>
    ${g.done ? '<p class="hint">Ten film jest zakończony, a punkty są w turnieju.</p>' : ''}
    ${L.room && !online && !g.done ? '<p class="hint">Łączę z pozostałymi. Możesz grać dalej, zaznaczenia wyślą się same.</p>' : ''}
    ${editing ? '<p class="hint">Dotknij pola, żeby zmienić jego hasło.</p>' : ''}
    <div class="tabs ${ps.length > 3 ? 'many' : ''}" role="tablist">${ps.map((p, i) => `<button class="tab" role="tab" id="tab${i}" data-act="tab" data-id="${esc(p.id)}" data-c="${p.color}" aria-selected="${p === on}"><span>${esc(pname(p))}</span><b>${sc[p.id].total}</b></button>`).join('')}</div>
    <div class="boards">${ps.map(p => board(p, g, sc[p.id], p === on)).join('')}</div>
    ${g.done ? '' : `<div class="row tools"><button class="btn ${editing ? 'on' : ''}" data-act="edit">${editing ? 'Gotowe' : 'Zmień hasła'}</button>
    ${editing ? `<button class="btn ghost" data-act="redraw">${L.room ? 'Wylosuj moją planszę od nowa' : 'Wylosuj plansze od nowa'}</button>` : ''}</div>`}
    <p class="legend">${rulesText()}</p></div>`;
}
function rulesText() {
  const r = S.rules;
  return `Pole: ${pts(r.field)}. Linia: +${r.line}. Pierwsze bingo: +${r.first}. Cała plansza: +${r.full}.`;
}
function board(p, g, s, on) {
  const off = g.done || !canPlay(p);
  const hit = new Set(G.wonLines(g.boards[p.id], g.size).flat());
  return `<section class="board ${on ? 'on' : ''} ${canPlay(p) ? 'mine' : ''}" data-c="${p.color}" aria-label="Plansza: ${esc(pname(p))}">
    <header><h2>${esc(pname(p))}</h2><b>${s.total}</b></header>
    <div class="grid" style="--n:${g.size}">${g.boards[p.id].map((c, i) => `<button class="cell ${hit.has(i) ? 'line' : ''} ${popped === p.id + i ? 'pop' : ''}" id="c-${esc(p.id)}-${i}" data-act="cell" data-p="${esc(p.id)}" data-i="${i}" aria-pressed="${!!c.at}" ${off ? 'disabled' : ''}><span>${esc(c.text)}</span></button>`).join('')}</div></section>`;
}

function viewTour() {
  const st = G.standings(S), top = st[0]?.points || 0;
  const doneN = S.movies.filter(m => S.games[m.id]?.done).length;
  const lead = st.filter(r => r.points === top && r.wins === st[0].wins);
  const over = doneN && doneN === S.movies.length;
  const names = lead.map(r => esc(pname(r.player))).join(' i ');
  const title = !top ? 'Turniej komedii akcji' : lead.length > 1 ? `Remis: ${names}` : over ? `Turniej wygrywa ${names}` : `Prowadzi ${names}`;
  return `<section class="hero">${HERO}<div class="wrap"><h1>${title}</h1></div></section>
  <div class="wrap">
    <ol class="rank">${st.map(r => `<li data-c="${r.player.color}" style="--w:${top ? r.points / top * 100 : 0}%"><span class="pos">${1 + st.filter(o => o.points > r.points || (o.points === r.points && o.wins > r.wins)).length}</span><span class="nm">${esc(pname(r.player))}<small>${plural(r.wins, 'wygrany film', 'wygrane filmy', 'wygranych filmów')}, ${plural(r.lines, 'linia', 'linie', 'linii')}</small></span><span class="pt">${r.points}</span></li>`).join('')}</ol>
    ${L.room && S.players.length < 2 ? '<div class="invite"><p>W pokoju nie ma jeszcze nikogo poza Tobą.</p><button class="btn main" data-act="invite">Zaproś graczy</button></div>' : ''}
    <div class="wallhead"><h2>Filmy</h2><p class="soft">Obejrzane: ${doneN} z ${S.movies.length}</p></div>
    <div class="wall">${S.movies.map(film).join('')}<button class="film add" id="addfilm" data-act="film-add"><b aria-hidden="true">+</b>Dodaj film</button></div>
  </div>`;
}
function film(m, i) {
  const g = S.games[m.id], [b, f] = POSTERS[i % POSTERS.length];
  let foot = '', c = '';
  if (g?.done) {
    const sc = G.scoreGame(g, S.rules), w = G.winners(sc);
    if (w.length === 1) c = `data-c="${player(w[0]).color}"`;
    foot = `<span class="res">${inGame(g).map(p => `<div data-c="${p.color}"><span>${esc(pname(p))}</span><b>${sc[p.id].total}</b></div>`).join('')}</span>`;
  } else if (g) foot = '<span class="live">Gra trwa</span>';
  return `<button class="film ${c ? 'done' : ''}" ${c} style="--b:${b};--f:${f}" id="film-${esc(m.id)}" data-act="film" data-id="${esc(m.id)}"><svg viewBox="0 0 100 100" aria-hidden="true">${MOTIFS[i % MOTIFS.length]}</svg><span><strong>${esc(m.title)}</strong><br><small>${esc(m.year)}</small></span>${foot}</button>`;
}

function viewTropes() {
  return `<div class="wrap"><h1>Hasła do losowania</h1>
    <p class="soft narrow" style="margin-top:8px">Z tej puli gra układa plansze. Zmiany działają od następnego losowania. W puli: ${S.tropes.length}.</p>
    <form class="addform" data-submit="trope-add"><input id="newtrope" name="text" maxlength="80" required placeholder="Np. ktoś spada do basenu" aria-label="Nowe hasło" autocomplete="off"><button class="btn main">Dodaj</button></form>
    <ul class="list two">${S.tropes.map(t => `<li><input id="t-${esc(t.id)}" value="${esc(t.text)}" maxlength="80" data-change="trope" data-id="${esc(t.id)}" aria-label="Hasło"><button class="x" data-act="trope-del" data-id="${esc(t.id)}" aria-label="Usuń hasło: ${esc(t.text)}">×</button></li>`).join('')}</ul>
    <button class="btn ghost" data-act="trope-reset">Przywróć brakujące hasła startowe</button></div>`;
}

function viewPlayers() {
  const r = S.rules;
  const rule = (k, l) => `<label>${l}<input id="r-${k}" type="number" inputmode="numeric" min="0" max="999" value="${r[k]}" data-change="rule" data-k="${k}"></label>`;
  return `<div class="wrap"><section class="narrow"><h1>Gracze</h1>
    <ul class="list">${S.players.map((p, i) => `<li data-c="${p.color}"><button class="dot" id="dot${i}" data-act="color" data-id="${esc(p.id)}" aria-label="Zmień kolor: ${esc(pname(p))}"></button><input id="p-${esc(p.id)}" value="${esc(p.name)}" maxlength="16" placeholder="Ksywka gracza ${i + 1}" ${p === me() ? 'data-me' : ''} data-change="name" data-id="${esc(p.id)}" aria-label="Ksywka gracza ${i + 1}" autocomplete="off">${S.players.length > 1 ? `<button class="x" data-act="player-del" data-id="${esc(p.id)}" aria-label="Usuń: ${esc(pname(p))}">×</button>` : ''}</li>`).join('')}</ul>
    ${L.room ? '<button class="btn main" data-act="invite">Zaproś graczy</button>' : S.players.length < G.MAX_PLAYERS ? '<button class="btn" data-act="player-add">Dodaj gracza</button>' : ''}
    <p class="soft" style="margin-top:10px">${L.room ? `Grasz jako ${esc(pname(me()))}. ${online ? 'Telefony są połączone.' : 'Łączę z pozostałymi telefonami…'}` : 'Nowy gracz dostanie planszę od następnego filmu.'} Dotknij koła, żeby zmienić kolor.</p></section>
    <section><h2>Punktacja</h2><p class="soft">Zmiana przelicza cały turniej.</p>
    <div class="rules">${rule('field', 'Zaznaczone pole')}${rule('line', 'Każda linia')}${rule('first', 'Pierwsze bingo w filmie')}${rule('full', 'Cała plansza')}</div></section>
    <section class="narrow"><h2>Kopia i nowy turniej</h2><p class="soft" style="margin:6px 0 12px">${L.room ? 'Każdy telefon w pokoju trzyma całą grę. Kopia w pliku przyda się, gdyby wszyscy wyczyścili przeglądarki.' : 'Gra zapisuje się tylko w tej przeglądarce. Kopia w pliku pozwala przenieść ją na inny telefon.'}</p>
    <div class="row"><button class="btn" data-act="export">Zapisz kopię</button><button class="btn" data-act="import">Wczytaj kopię</button><button class="btn ghost" data-act="tour-reset">Zacznij turniej od nowa</button>${L.room ? '<button class="btn ghost" data-act="leave">Wyjdź z pokoju</button>' : '<button class="btn ghost" data-act="to-room">Gramy na kilku telefonach</button>'}</div>
    <input type="file" id="file" accept="application/json,.json" hidden></section></div>`;
}

/* pierwsze wejście i dołączanie */
function viewStart() {
  return `<section class="hero">${HERO}<div class="wrap"><h1>Bingo z komedii akcji</h1></div></section>
    <div class="wrap narrow"><form class="stackd" data-submit="room-new"><label>Twoja ksywka<input id="nick" name="nick" required maxlength="16" autocomplete="off"></label>
    <button class="btn main">Załóż pokój</button></form><p class="soft" style="margin:12px 0 22px">Dostaniesz link i kod QR dla reszty. Każdy gra na swoim telefonie.</p>
    <button class="btn ghost" data-act="solo">Gramy na jednym telefonie</button></div>`;
}
function viewJoin() {
  const known = S.players.length > 0;
  return `<section class="hero">${HERO}<div class="wrap"><h1>${known ? 'Dołącz do gry' : 'Łączę z pokojem…'}</h1></div></section>
    <div class="wrap narrow">${known ? `<form class="stackd" data-submit="join"><label>Twoja ksywka<input id="nick" name="nick" required maxlength="16" autocomplete="off"></label><button class="btn main">Wchodzę</button></form>
      <p style="margin:24px 0 10px">Masz już planszę w tym pokoju? Wybierz siebie:</p><div class="row">${S.players.map(p => `<button class="btn who" data-c="${p.color}" data-act="claim" data-id="${esc(p.id)}">${esc(pname(p))}</button>`).join('')}</div>`
      : '<p>Jeśli to trwa dłużej niż kilkanaście sekund, poproś kogoś z pokoju, żeby otworzył grę u siebie.</p>'}
    <p style="margin-top:28px"><button class="btn ghost" data-act="leave">Wróć na start</button></p></div>`;
}
const gate = () => (L.room ? (me() ? null : viewJoin) : L.solo ? null : viewStart);

const VIEWS = { gra: viewPlay, turniej: viewTour, hasla: viewTropes, gracze: viewPlayers };
const route = () => { const h = location.hash.slice(1); return VIEWS[h] ? h : live() ? 'gra' : 'turniej'; };

function render() {
  const r = route(), focus = document.activeElement?.id;
  const g = gate();
  pending = false;
  document.body.classList.toggle('gated', !!g);
  main.innerHTML = (g ?? VIEWS[r])();
  for (const a of $('#nav').children) a.hash === '#' + r ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
  if (focus && !dlg.open) document.getElementById(focus)?.focus({ preventScroll: true });
  popped = null;
  fit();
  wake(!g && r === 'gra' && live());
}

/** Zmniejsza tekst w polach tylko tyle, ile trzeba, żeby się zmieścił. */
function fit() {
  for (const c of main.querySelectorAll('.cell')) {
    if (!c.offsetParent) continue;
    const t = c.firstElementChild;
    const over = () => t.scrollWidth > c.clientWidth - 4 || t.offsetHeight > c.clientHeight - 4;
    const shrink = (s, min) => { do c.style.fontSize = s + 'px'; while (over() && (s -= 0.5) >= min); };
    c.classList.remove('break');
    shrink(Math.min(24, c.clientWidth / 4.6), 11);
    // dopiero gdy słowo nie mieści się nawet małą czcionką, wolno je podzielić
    if (over()) { c.classList.add('break'); shrink(13, 9); }
  }
}

/* ekran telefonu nie gaśnie w trakcie filmu */
let lock = null, wantLock = false;
async function wake(on) {
  wantLock = !!on;
  if (!on) { lock?.release().catch(() => {}); lock = null; return; }
  if (lock && !lock.released) return;
  try {
    const l = await navigator.wakeLock?.request('screen');
    if (wantLock && (!lock || lock.released)) lock = l; else l?.release();
  } catch { /* brak zgody lub wsparcia: gra działa dalej */ }
}

/* ---------- okna i komunikaty ---------- */
let toastT, undoFn;
function toast(text, undo) {
  clearTimeout(toastT);
  undoFn = undo;
  toastEl.innerHTML = `<span>${esc(text)}</span>${undo ? '<button data-act="undo">Cofnij</button>' : ''}`;
  toastT = setTimeout(() => { toastEl.innerHTML = ''; }, 6000);
}
/** Wykonuje zmianę i daje możliwość cofnięcia jej, bez ruszania tego, co w międzyczasie zrobili inni. */
function undoable(text, change) {
  const before = Y.flatten(S), at = spot();
  change();
  const keys = Y.changed(before, Y.flatten(S));
  commit();
  toast(text, () => {
    if (spot() !== at) return;
    const f = Y.flatten(S);
    for (const k of keys) f[k] = before[k] ?? null;
    S = Y.unflatten(f);
    commit();
  });
}
function open(html) { dlg.innerHTML = html; if (!dlg.open) dlg.showModal(); }
let yes;
function ask(title, text, label, fn) {
  yes = fn;
  open(`<div class="stackd"><h2>${esc(title)}</h2><p>${esc(text)}</p><div class="row"><button class="btn ghost" data-act="close">Anuluj</button><button class="btn main" data-act="yes">${esc(label)}</button></div></div>`);
}
function boom(p, text) {
  boomEl.className = '';
  boomEl.dataset.c = p.color;
  boomEl.innerHTML = `<svg viewBox="0 0 100 100">${BURST}</svg><p>${text}<small>${esc(pname(p))}</small></p>`;
  void boomEl.offsetWidth;
  boomEl.className = 'go';
  navigator.vibrate?.([80, 60, 160]);
}
boomEl.addEventListener('animationend', e => { if (e.target === boomEl) boomEl.className = ''; });

function startDialog(m) {
  open(`<form data-submit="start" data-id="${esc(m.id)}"><h2>${esc(m.title)}</h2>
    ${L.room ? '' : S.players.map((p, i) => `<label>Gracz ${i + 1}<input name="n-${esc(p.id)}" value="${esc(p.name)}" maxlength="16" placeholder="Ksywka" autocomplete="off"></label>`).join('')}
    <fieldset class="seg"><legend>Wielkość planszy</legend>${G.SIZES.map(n => `<label>${n} × ${n}<input type="radio" name="size" value="${n}" ${n === S.size ? 'checked' : ''}></label>`).join('')}</fieldset>
    ${G.specialTropes(m) ? '<label class="check"><input type="checkbox" name="special" checked>Hasła przygotowane pod ten film</label>' : ''}
    <div class="row"><button type="button" class="btn ghost" data-act="close">Anuluj</button><button class="btn main">Losuj plansze</button></div></form>`);
}
function filmDialog(m) {
  const g = S.games[m.id], id = `data-id="${esc(m.id)}"`;
  open(`<div class="stackd"><h2>${esc(m.title)}</h2>${g?.done ? summary(g) : ''}
    ${!g ? `<button class="btn main" data-act="film-start" ${id}>Zagraj</button>` : `<button class="btn main" data-act="film-open" ${id}>${g.done ? 'Zobacz plansze' : 'Wróć do gry'}</button>`}
    <div class="row"><button class="btn" data-act="film-edit" ${id}>Zmień tytuł</button><button class="btn" data-act="film-del" ${id}>Usuń film</button></div>
    <button class="btn ghost" data-act="close">Zamknij</button></div>`);
}
function filmForm(m) {
  open(`<form data-submit="film-save" data-id="${m ? esc(m.id) : ''}"><h2>${m ? 'Zmień film' : 'Dodaj film'}</h2>
    <label>Tytuł<input name="title" required maxlength="80" value="${m ? esc(m.title) : ''}" autocomplete="off"></label>
    <label>Rok (opcjonalnie)<input name="year" inputmode="numeric" maxlength="4" value="${m ? esc(m.year) : ''}" autocomplete="off"></label>
    <div class="row"><button type="button" class="btn ghost" data-act="close">Anuluj</button><button class="btn main">Zapisz</button></div></form>`);
}
function summary(g) {
  const sc = G.scoreGame(g, S.rules);
  return `<div class="sum">${inGame(g).sort((a, b) => sc[b.id].total - sc[a.id].total).map(p => {
    const s = sc[p.id];
    const bits = [plural(s.fields, 'pole', 'pola', 'pól'), plural(s.lines, 'linia', 'linie', 'linii'), s.first && 'pierwsze bingo', s.full && 'cała plansza'].filter(Boolean);
    return `<div data-c="${p.color}"><span>${esc(pname(p))}<small>${bits.join(', ')}</small></span><b>${s.total}</b></div>`;
  }).join('')}</div>`;
}
function resultDialog(m) {
  const g = S.games[m.id], w = G.winners(G.scoreGame(g, S.rules)).map(id => pname(player(id)));
  open(`<div class="stackd"><h2>${!w.length ? 'Nikt nie zdobył punktów' : w.length > 1 ? `Remis: ${esc(w.join(' i '))}` : `Film wygrywa ${esc(w[0])}`}</h2><p class="soft">${esc(m.title)}</p>${summary(g)}<button class="btn main" data-act="to-tour">Zobacz turniej</button></div>`);
}
function cellDialog(pid, i) {
  const c = S.games[current()].boards[pid][i];
  open(`<form data-submit="cell" data-m="${esc(current())}" data-p="${esc(pid)}" data-i="${i}"><h2>Hasło na polu</h2>
    <textarea id="celltext" name="text" maxlength="80" required aria-label="Hasło">${esc(c.text)}</textarea>
    <button type="button" class="btn" data-act="cell-rand" data-p="${esc(pid)}">Wylosuj inne</button>
    <label class="check"><input type="checkbox" name="pool" checked>Dodaj też do puli haseł</label>
    <div class="row"><button type="button" class="btn ghost" data-act="close">Anuluj</button><button class="btn main">Zapisz</button></div></form>`);
}

/* ---------- akcje ---------- */
const go = h => { if (location.hash === '#' + h) render(); else location.hash = h; scrollTo(0, 0); };
const addToPool = text => { if (!S.tropes.some(t => t.text.toLowerCase() === text.toLowerCase())) { S.tropes.unshift({ id: G.uid(), text, o: -Date.now() }); return true; } };

function addPlayer(name) {
  const used = new Set(S.players.map(p => p.color));
  const p = { id: G.uid(), name, color: [...Array(G.MAX_PLAYERS).keys()].find(c => !used.has(c)) ?? 0, o: Date.now() };
  S.players.push(p);
  return p;
}
function claim(p) { L.me[L.room] = p.id; saveLocal(); dealMe(); commit(); go(live() ? 'gra' : 'turniej'); }
function openRoom(room, state) {
  L.room = room; saveLocal(); enter();
  if (state) { S = state; save(); }
}
const roomLink = () => `${location.origin}${location.pathname}#pokoj=${L.room}`;
function inviteDialog() {
  const qr = qrcode(0, 'M');
  qr.addData(roomLink()); qr.make();
  open(`<div class="stackd"><h2>Zaproś graczy</h2><p>Zeskanujcie kod aparatem albo wyślij link. Kto ma link, ten może grać i zmieniać hasła.</p>
    <div class="qr">${qr.createSvgTag({ cellSize: 4, margin: 16, scalable: true })}</div>
    <input id="link" readonly value="${esc(roomLink())}" aria-label="Link do pokoju">
    <div class="row"><button class="btn main" data-act="share">Wyślij link</button><button class="btn ghost" data-act="close">Zamknij</button></div></div>`);
}

function mark(pid, i) {
  const g = S.games[current()], cells = g.boards[pid], c = cells[i];
  if (c.free) return;
  const before = G.wonLines(cells, g.size).length;
  const was = c.at, film = current();
  c.at = was ? 0 : Date.now();
  if (c.at) {
    popped = pid + i;
    const now = G.wonLines(cells, g.size).length;
    if (cells.every(x => x.at)) boom(player(pid), 'Komplet!');
    else if (now > before) boom(player(pid), 'Bingo!');
    else navigator.vibrate?.(25);
  } else {
    // cofnięcie przywraca pierwotny czas, bo od niego zależy pierwsze bingo
    toast('Pole odznaczone', () => {
      const now = S.games[film]?.boards[pid]?.[i];
      if (now && !now.at) { now.at = was; commit(); }
    });
  }
  commit();
}

const ACT = {
  close: () => dlg.close(),
  yes: () => { dlg.close(); yes?.(); },
  undo: () => { toastEl.innerHTML = ''; undoFn?.(); },
  tab: d => { tab = d.id; render(); },
  cell: d => (editing ? cellDialog(d.p, +d.i) : mark(d.p, +d.i)),
  edit: () => { editing = !editing; render(); },
  redraw: () => ask(L.room ? 'Wylosować planszę od nowa?' : 'Wylosować plansze od nowa?', L.room ? 'Znikną Twoje zaznaczenia i zmienione hasła w tym filmie.' : 'Znikną zaznaczenia i zmienione hasła wszystkich graczy w tym filmie.', 'Losuj', () => {
    const g = S.games[current()];
    const pool = G.poolFor(S, movie(current()), g);
    if (pool.length < G.needed(g.size)) return tooFew(g.size);
    undoable('Nowe plansze wylosowane', () => { for (const p of inGame(g).filter(canPlay)) g.boards[p.id] = G.drawBoard(pool, g.size); });
  }),
  finish: () => {
    const id = current();
    ask('Koniec filmu?', L.room ? 'Podliczymy punkty wszystkich i dopiszemy je do turnieju.' : 'Podliczymy punkty i dopiszemy je do turnieju.', 'Podlicz', () => {
      if (!S.games[id] || !movie(id)) return;
      S.games[id].done = true; editing = false; commit(); resultDialog(movie(id));
    });
  },
  reopen: () => { const id = current(); S.games[id].done = false; S.active = id; dealMe(); commit(); },
  'to-tour': () => { dlg.close(); go('turniej'); },
  // film mógł zniknąć na innym telefonie, gdy okno było otwarte
  film: d => (movie(d.id) ? filmDialog(movie(d.id)) : dlg.close()),
  'film-add': () => filmForm(),
  'film-edit': d => (movie(d.id) ? filmForm(movie(d.id)) : dlg.close()),
  'film-start': d => (movie(d.id) ? startDialog(movie(d.id)) : dlg.close()),
  'film-open': d => { dlg.close(); shown = d.id; tab = null; editing = false; go('gra'); },
  'film-del': d => {
    dlg.close();
    undoable('Film usunięty', () => { S.movies = S.movies.filter(m => m.id !== d.id); delete S.games[d.id]; if (S.active === d.id) S.active = null; });
  },
  'cell-rand': d => {
    const used = new Set(S.games[current()].boards[d.p].map(c => c.text));
    const free = G.poolFor(S, movie(current()), S.games[current()]).filter(t => !used.has(t.text) && t.text !== $('#celltext').value);
    if (free.length) $('#celltext').value = G.shuffle(free)[0].text;
    else toast('Wszystkie hasła z puli są już na tej planszy.');
  },
  'trope-del': d => undoable('Hasło usunięte', () => { S.tropes = S.tropes.filter(t => t.id !== d.id); }),
  'trope-reset': () => undoable('Hasła startowe przywrócone', () => {
    const have = new Set(S.tropes.map(t => t.text));
    S.tropes.push(...G.defaultTropes().filter(t => !have.has(t.text)));
  }),
  color: d => {
    const p = player(d.id), used = new Set(S.players.filter(o => o !== p).map(o => o.color));
    do p.color = (p.color + 1) % G.MAX_PLAYERS; while (used.has(p.color));
    commit();
  },
  'player-add': () => {
    const p = addPlayer(''); commit(); document.getElementById('p-' + p.id).focus();
  },
  'player-del': d => undoable('Gracz usunięty razem z punktami', () => {
    S.players = S.players.filter(p => p.id !== d.id);
    for (const [id, g] of Object.entries(S.games)) {
      delete g.boards[d.id];
      if (!Object.keys(g.boards).length) { delete S.games[id]; if (S.active === id) S.active = null; }
    }
  }),
  'tour-reset': () => ask('Zacząć turniej od nowa?', 'Znikną plansze i punkty ze wszystkich filmów. Filmy, hasła i ksywki zostaną.', 'Od nowa', () =>
    undoable('Turniej wyzerowany', () => { S.games = {}; S.active = null; })),
  export: () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(S)], { type: 'application/json' }));
    a.download = 'bingo-filmowe.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  },
  invite: inviteDialog,
  share: async () => {
    const url = roomLink();
    try {
      if (navigator.share) return await navigator.share({ title: 'Bingo filmowe', url });
      await navigator.clipboard.writeText(url);
      toast('Link skopiowany');
    } catch (e) { if (e.name !== 'AbortError') { $('#link').select(); toast('Skopiuj zaznaczony link.'); } }
  },
  solo: () => { L.solo = true; saveLocal(); enter(); if (!S.players.length) { S = G.newState(); save(); } go('turniej'); },
  claim: d => { if (player(d.id)) claim(player(d.id)); },
  leave: () => ask('Wyjść z pokoju?', 'Punkty zostaną w pokoju. Wrócisz do niego tym samym linkiem.', 'Wyjdź', () => { L.room = null; L.solo = false; saveLocal(); enter(); go('turniej'); }),
  // gra z tego telefonu przenosi się do nowego pokoju razem z punktami
  'to-room': () => { openRoom(Y.newRoom(), S); render(); toast('Pokój założony. Wybierz, kim grasz na tym telefonie.'); },
  import: () => $('#file').click(),
};
const tooFew = n => toast(`Plansza ${n} × ${n} potrzebuje ${plural(G.needed(n), 'hasła', 'haseł', 'haseł')}, a w puli jest ${S.tropes.length}.`);

const SUBMIT = {
  'room-new': f => {
    const nick = f.get('nick').trim();
    if (!nick) return;
    openRoom(Y.newRoom(), G.newState([nick]));
    claim(S.players[0]);
    inviteDialog();
  },
  join: f => {
    const nick = f.get('nick').trim();
    if (!nick) return;
    const same = S.players.find(p => p.name.toLowerCase() === nick.toLowerCase());
    if (same) return toast('Ta ksywka jest zajęta. Jeśli to Ty, wybierz ją z listy niżej.');
    if (S.players.length >= G.MAX_PLAYERS) return toast(`W pokoju mieści się ${G.MAX_PLAYERS} graczy.`);
    claim(addPlayer(nick));
  },
  start: (f, d) => {
    if (!movie(d.id)) return dlg.close();
    if (S.games[d.id]) return ACT['film-open'](d); // ktoś zdążył zacząć ten film
    const size = +f.get('size');
    if (!L.room) for (const p of S.players) p.name = f.get('n-' + p.id)?.trim() ?? p.name;
    S.size = size;
    dlg.close();
    const special = G.specialTropes(movie(d.id)) ? !!f.get('special') : undefined;
    const pool = G.poolFor(S, movie(d.id), { special });
    if (pool.length < G.needed(size)) { commit(); return tooFew(size); }
    S.games[d.id] = { size, done: false, special, boards: Object.fromEntries(S.players.map(p => [p.id, G.drawBoard(pool, size)])) };
    S.active = d.id; shown = tab = null; editing = false;
    save(); go('gra');
  },
  'film-save': (f, d) => {
    const title = f.get('title').trim(), year = f.get('year').trim();
    if (!title) return;
    if (d.id) Object.assign(movie(d.id) ?? {}, { title, year }); else S.movies.push({ id: G.uid(), title, year, o: Date.now() });
    dlg.close(); commit();
  },
  cell: (f, d) => {
    const text = f.get('text').trim();
    if (!text) return;
    const c = S.games[d.m]?.boards[d.p]?.[+d.i];
    if (c) c.text = text;
    if (f.get('pool')) addToPool(text);
    dlg.close(); commit();
  },
  'trope-add': f => {
    const text = f.get('text').trim();
    if (!text) return;
    if (!addToPool(text)) return toast('Takie hasło już jest w puli.');
    commit(); $('#newtrope').focus();
  },
};
const CHANGE = {
  trope: (el, d) => { const t = S.tropes.find(x => x.id === d.id), v = el.value.trim(); if (!t) return; if (v) t.text = v; el.value = t.text; save(); },
  name: (el, d) => { const p = player(d.id); if (p) { p.name = el.value.trim(); save(); } },
  rule: (el, d) => { const v = Math.min(999, Math.max(0, Math.round(+el.value || 0))); S.rules[d.k] = v; el.value = v; save(); },
};

document.addEventListener('click', e => {
  if (e.target === dlg) return dlg.close();
  const b = e.target.closest('[data-act]');
  if (b) ACT[b.dataset.act](b.dataset);
});
document.addEventListener('submit', e => {
  e.preventDefault();
  SUBMIT[e.target.dataset.submit]?.(new FormData(e.target), e.target.dataset);
});
document.addEventListener('change', async e => {
  const el = e.target;
  if (el.id === 'file') {
    const file = el.files[0];
    el.value = '';
    if (!file) return;
    try {
      const next = G.normalize(JSON.parse(await file.text()));
      if (!next.players.length) throw new Error('brak graczy');
      ask('Wczytać kopię?', L.room ? 'Zastąpi obecną grę u wszystkich w pokoju.' : 'Zastąpi obecną grę na tym telefonie.', 'Wczytaj', () => undoable('Kopia wczytana', () => { S = next; }));
    } catch { toast('Tego pliku nie da się wczytać. Wybierz kopię zapisaną w tej grze.'); }
  } else if (el.dataset.change) CHANGE[el.dataset.change](el, el.dataset);
});
/** Link z zaproszeniem: #pokoj=… */
function readLink() {
  const m = location.hash.match(/^#pokoj=(.+)$/);
  if (!m) return false;
  history.replaceState(null, '', location.pathname + location.search);
  if (!Y.isRoom(m[1])) { toast('Ten link do pokoju jest niepełny. Poproś o nowy.'); return false; }
  if (m[1] !== L.room) { dlg.close(); openRoom(m[1]); }
  return true;
}
addEventListener('hashchange', () => { readLink(); editing = false; if (route() !== 'gra') shown = null; render(); scrollTo(0, 0); });
// ta sama gra w drugiej karcie
addEventListener('storage', e => { if (e.key === 'bingo:' + spot() && e.newValue) receive(JSON.parse(e.newValue)); });
let hidden = 0;
addEventListener('visibilitychange', () => {
  if (document.hidden) { hidden = Date.now(); return; }
  if (wantLock) wake(true);
  // po uśpieniu telefonu połączenie bywa martwe, choć wygląda na żywe
  if (L.room && Date.now() - hidden > 8000) { net?.reconnect(); }
});
let w = innerWidth;
addEventListener('resize', () => { if (innerWidth !== w) { w = innerWidth; fit(); } });
document.fonts?.ready.then(fit);
if (!readLink()) enter();
render();
