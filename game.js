// Czysta logika gry: bez DOM i bez localStorage, żeby dało się ją testować
// i w przyszłości podpiąć pod synchronizację między telefonami.

export const SIZES = [3, 4, 5];
export const MAX_PLAYERS = 6;
export const FREE = 'Wybuch w tle (gratis)';
export const DEFAULT_RULES = { field: 1, line: 3, first: 5, full: 10 };

const TROPES = [
  'Odchodzi od wybuchu i nie patrzy za siebie', 'Żart w środku strzelaniny', 'Duet, który się nie znosi',
  '„Jestem na to za stary”', 'Pościg niszczy stragan', 'Czerwone cyferki na bombie', 'Czerwony czy niebieski kabel?',
  'Bójka w kuchni', 'Walka w zwolnionym tempie', 'Stary przebój w trakcie bójki', 'Bohater wyciągnięty z emerytury',
  'To miała być prosta robota', 'Zły ma dziwny akcent', 'Złoczyńca tłumaczy cały plan', 'Zdrada kogoś z ekipy',
  'Wszyscy celują do siebie naraz', 'Kończy się amunicja', 'Skok przez szybę', 'Lądowanie na dachu auta',
  'Upadek z wysokości i ani draśnięcia', 'Haker włamuje się w 10 sekund', '„Jesteśmy w środku”', 'Walka w windzie',
  'Bójka w klubie nocnym', 'Neonowe światła', 'Znana gwiazda na pięć minut', 'Garnitur zniszczony w walce',
  'Zszywanie rany bez znieczulenia', 'Broń z przedmiotu codziennego', 'Policja przyjeżdża po wszystkim',
  'Szef krzyczy na bohatera', 'Porwany ktoś bliski', 'Walizka, której wszyscy chcą', 'Zbieranie ekipy',
  'Montaż z przygotowań', 'Plan sypie się od razu', 'Przebranie, które nikogo nie myli', 'Ktoś mdleje lub wymiotuje',
  'Niezręczny flirt pod ostrzałem', 'Pocałunek po akcji', 'Zwierzak kradnie scenę', 'Motocykl w pościgu',
  'Helikopter', 'Auto wylatuje w powietrze', 'Telefon dzwoni w złym momencie', 'Zabity jednak żyje',
  'Ochroniarze atakują po kolei', 'Nawiązanie do innego filmu', 'Bohater mówi do kamery', 'Scena po napisach',
  'Drugi, większy zły', 'Kłótnia rodzinna w trakcie akcji',
];

/** Zestawy haseł pod konkretny film, bez zdradzania fabuły. */
const SPECIAL = [
  { title: /sojusznicy|heads of state/i, tropes: [
    'Prezydent i premier się kłócą', 'Żart z herbaty lub Brytyjczyków', 'Żart z Amerykanów', 'Prezydent popisuje się mięśniami',
    'Nawiązanie do aktorskiej kariery', 'Premier przewraca oczami', '„Panie prezydencie!”', 'Ktoś mówi „NATO”',
    'Konferencja prasowa idzie źle', 'Ochroniarz obrywa', 'Samolot w tarapatach', 'Skok z samolotu',
    'Garnitur w strzępach', 'Prezydent sam rzuca się do walki', 'Premier strzela lepiej, niż wypada', 'Filmowa sztuczka nie działa naprawdę',
    'Filmowa sztuczka jednak działa', 'Słabe przebranie', 'Ktoś ich rozpoznaje', 'Ktoś ich nie rozpoznaje',
    'Pościg po europejskim mieście', 'Rozwalona limuzyna', 'Napis z nazwą miasta lub kraju', 'Zły ze wschodnim akcentem',
    'Agentka ratuje sytuację', 'Ekran z mapą i czerwonymi kropkami', 'Haker włamuje się do rządu', 'Ktoś z rządu wygląda podejrzanie',
    'Wiadomości w telewizji', 'Flaga w kadrze', 'Przemowa o przyjaźni', 'Kłótnia w trakcie strzelaniny',
    'Bronią zostaje byle co', 'Granat lub bazooka', 'Szczery moment o rodzinie', 'Stary hit w scenie akcji',
    'Lokalsi pomagają bohaterom', 'Zwierzę przeszkadza w akcji', 'Wybuch za plecami bohaterów', 'Uścisk dłoni lub żółwik',
    'Tekst jak z plakatu filmu akcji', 'Ktoś prosi o selfie lub autograf',
  ] },
];
export const specialTropes = movie => SPECIAL.find(s => s.title.test(movie?.title ?? ''))?.tropes.map(text => ({ id: text, text })) ?? null;

/** Pula do losowania w danym filmie: jego własny zestaw, chyba że przy starcie wybrano wspólną pulę. */
export const poolFor = (state, movie, game) => (game?.special !== false && specialTropes(movie)) || state.tropes;

const MOVIES = [
  ['Bullet Train', 2022], ['Kaskader', 2024], ['Dungeons & Dragons: Złodziejski honor', 2023],
  ['Deadpool & Wolverine', 2024], ['Nowokaina', 2025], ['Sojusznicy', 2025], ['Ekipa wyburzeniowa', 2026],
  ['Mike & Nick & Nick & Alice', 2026], ['Wszystko wszędzie naraz', 2022], ['Jeźdźcy sprawiedliwości', 2020],
  ['Nieznośny ciężar wielkiego talentu', 2022], ['Free Guy', 2021],
];

export const uid = () => Math.random().toString(36).slice(2, 10);
export const defaultTropes = () => TROPES.map((text, o) => ({ id: uid(), text, o }));

/** `o` wyznacza kolejność na listach, także po połączeniu zmian z kilku telefonów. */
export function newState(names = ['', '']) {
  return {
    v: 1,
    players: names.map((name, i) => ({ id: uid(), name, color: i, o: i })),
    tropes: defaultTropes(),
    movies: MOVIES.map(([title, year], o) => ({ id: uid(), title, year: String(year), o })),
    size: 4,
    rules: { ...DEFAULT_RULES },
    games: {},     // movieId -> { size, done, special?, boards: { playerId: [{ text, at }] } }; at = czas zaznaczenia lub 0
    active: null,  // movieId otwartej rozgrywki
  };
}

export function shuffle(list, rnd = Math.random) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Ile haseł trzeba na planszę (5×5 ma darmowe pole na środku). */
export const needed = size => size * size - (size === 5 ? 1 : 0);

export function drawBoard(tropes, size, now = Date.now()) {
  // `at` darmowego pola jest z rozdania, więc nie wpływa na to, kto miał pierwsze bingo
  const cells = shuffle(tropes).slice(0, needed(size)).map(t => ({ text: t.text, at: 0 }));
  if (size === 5) cells.splice(12, 0, { text: FREE, at: now, free: true });
  return cells;
}

export function linesOf(size) {
  const n = [...Array(size).keys()];
  return [
    ...n.map(r => n.map(c => r * size + c)),
    ...n.map(c => n.map(r => r * size + c)),
    n.map(i => i * size + i),
    n.map(i => i * size + size - 1 - i),
  ];
}

export const wonLines = (cells, size) => linesOf(size).filter(l => l.every(i => cells[i]?.at));

/** Moment pierwszego bingo na planszy, albo Infinity. */
export const bingoTime = (cells, size) =>
  Math.min(Infinity, ...wonLines(cells, size).map(l => Math.max(...l.map(i => cells[i].at))));

/** Wyniki jednego filmu: { playerId: { fields, lines, first, full, total } }. */
export function scoreGame(game, rules) {
  const ids = Object.keys(game.boards);
  const times = ids.map(id => bingoTime(game.boards[id], game.size));
  const best = Math.min(Infinity, ...times);
  const out = {};
  ids.forEach((id, k) => {
    const cells = game.boards[id];
    const fields = cells.filter(c => c.at && !c.free).length;
    const lines = wonLines(cells, game.size).length;
    const first = best < Infinity && times[k] === best;
    const full = cells.every(c => c.at);
    const total = fields * rules.field + lines * rules.line + (first ? rules.first : 0) + (full ? rules.full : 0);
    out[id] = { fields, lines, first, full, total };
  });
  return out;
}

/** Kto wygrał film (może być remis; nikt, jeśli wszyscy mają 0). */
export function winners(scores) {
  const top = Math.max(0, ...Object.values(scores).map(s => s.total));
  return top ? Object.keys(scores).filter(id => scores[id].total === top) : [];
}

/** Tabela turnieju, liczona tylko z zakończonych filmów. */
export function standings(state) {
  const rows = new Map(state.players.map(p => [p.id, { player: p, points: 0, wins: 0, lines: 0, films: 0 }]));
  for (const m of state.movies) {
    const g = state.games[m.id];
    if (!g?.done) continue;
    const s = scoreGame(g, state.rules);
    const w = winners(s);
    for (const [id, r] of Object.entries(s)) {
      const row = rows.get(id);
      if (!row) continue;
      row.points += r.total;
      row.lines += r.lines;
      row.films++;
      if (w.includes(id)) row.wins++;
    }
  }
  return [...rows.values()].sort((a, b) => b.points - a.points || b.wins - a.wins);
}

/** Składa stan z niezaufanego JSON-a (kopia z pliku, inny telefon). Rzuca, gdy to nie nasza gra. */
export function normalize(raw) {
  if (!raw || raw.v !== 1 || !Array.isArray(raw.players) || !Array.isArray(raw.movies) || !Array.isArray(raw.tropes))
    throw new Error('To nie jest kopia tej gry.');
  const str = (x, n) => String(x ?? '').slice(0, n);
  const num = (x, d) => (Number.isFinite(+x) && x !== null && x !== '' ? Math.min(999, Math.max(0, Math.round(+x))) : d);
  const ord = (x, i) => (Number.isFinite(x) ? x : i);
  const s = {
    v: 1,
    players: raw.players.map((p, i) => ({ id: str(p?.id, 40), name: str(p?.name, 16), color: num(p?.color, 0) % MAX_PLAYERS, o: ord(p?.o, i) })),
    tropes: raw.tropes.slice(0, 1000).map((t, i) => ({ id: str(t?.id, 40), text: str(t?.text, 80), o: ord(t?.o, i) })).filter(t => t.text.trim()),
    movies: raw.movies.slice(0, 300).map((m, i) => ({ id: str(m?.id, 40), title: str(m?.title, 80), year: str(m?.year, 4), o: ord(m?.o, i) })),
    size: SIZES.includes(raw.size) ? raw.size : 4,
    rules: Object.fromEntries(Object.entries(DEFAULT_RULES).map(([k, d]) => [k, num(raw.rules?.[k], d)])),
    games: {},
    active: null,
  };
  for (const m of s.movies) {
    const g = raw.games?.[m.id];
    if (!g || !SIZES.includes(g.size)) continue;
    const boards = {};
    for (const p of s.players) {
      const b = g.boards?.[p.id];
      if (Array.isArray(b) && b.length === g.size ** 2)
        boards[p.id] = b.map(c => ({ text: str(c?.text, 80), at: Number.isFinite(c?.at) ? c.at : 0, ...(c?.free ? { free: true } : {}) }));
    }
    s.games[m.id] = { size: g.size, done: !!g.done, ...(typeof g.special === 'boolean' ? { special: g.special } : {}), boards };
  }
  if (s.games[raw.active]) s.active = raw.active;
  return s;
}
