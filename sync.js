// Synchronizacja telefonów bez własnego serwera.
//
// Stan gry to dokument { klucz: { t, d, v } }: t = znacznik czasu, d = urządzenie, v = wartość
// (null = usunięte). Przy łączeniu wygrywa nowszy wpis, więc kolejność i powtórki nie mają znaczenia.
// Każdy telefon trzyma całość u siebie i wysyła ją zaszyfrowaną do publicznych brokerów MQTT.
// Klucz szyfru jest tylko w linku do pokoju, a brokery widzą wyłącznie szyfrogram.

import { normalize, DEFAULT_RULES } from './game.js?v=2';

/* ---------- stan <-> dokument ---------- */
export function flatten(s) {
  const f = { size: s.size, active: s.active };
  for (const k in DEFAULT_RULES) f['r/' + k] = s.rules[k];
  for (const p of s.players) f['p/' + p.id] = { name: p.name, color: p.color, o: p.o };
  for (const t of s.tropes) f['t/' + t.id] = { text: t.text, o: t.o };
  for (const m of s.movies) f['m/' + m.id] = { title: m.title, year: m.year, o: m.o };
  for (const [m, g] of Object.entries(s.games)) {
    f['g/' + m] = { size: g.size, done: g.done, special: g.special }; // undefined znika w JSON-ie
    for (const [p, cells] of Object.entries(g.boards)) f[`b/${m}/${p}`] = cells.map(c => ({ ...c })); // kopia, inaczej record() nie zobaczy zmian
  }
  return f;
}

export function unflatten(f) {
  const s = { v: 1, players: [], tropes: [], movies: [], rules: {}, games: {}, size: f.size, active: f.active };
  const lists = { p: s.players, t: s.tropes, m: s.movies };
  const boards = [];
  for (const [key, v] of Object.entries(f)) {
    if (v === null || v === undefined) continue;
    const [k, a, b] = key.split('/');
    if (lists[k]) lists[k].push({ ...v, id: a });
    else if (k === 'r') s.rules[a] = v;
    else if (k === 'g') s.games[a] = { size: v.size, done: v.done, special: v.special, boards: {} };
    else if (k === 'b') boards.push([a, b, v]);
  }
  for (const [m, p, cells] of boards) if (s.games[m]) s.games[m].boards[p] = cells;
  for (const l of Object.values(lists)) l.sort((x, y) => x.o - y.o || (x.id < y.id ? -1 : 1));
  return normalize(s);
}

export const values = doc => Object.fromEntries(Object.entries(doc).map(([k, e]) => [k, e.v]));

/** Klucze, których wartość różni się między dwoma spłaszczonymi stanami. */
export function changed(a, b) {
  const j = x => JSON.stringify(x ?? null);
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(k => j(a[k]) !== j(b[k]));
}

/** Wpisuje bieżący stan do dokumentu. Zwraca true, jeśli coś się zmieniło. */
export function record(doc, state, dev, now = Date.now()) {
  const f = flatten(state), keys = changed(values(doc), f);
  if (!keys.length) return false;
  const t = Math.max(now, ...Object.values(doc).map(e => e.t + 1));
  for (const k of keys) doc[k] = { t, d: dev, v: f[k] ?? null };
  return true;
}

const DAY = 864e5;
/** Dołącza cudzy dokument. Zwraca true, jeśli wniósł coś nowego. */
export function merge(doc, other, now = Date.now()) {
  let news = false;
  for (const [k, e] of Object.entries(other || {})) {
    if (!e || !Number.isFinite(e.t) || e.t > now + DAY || typeof e.d !== 'string' || k === '__proto__') continue;
    const mine = Object.hasOwn(doc, k) ? doc[k] : null;
    if (!mine || e.t > mine.t || (e.t === mine.t && e.d > mine.d)) { doc[k] = { t: e.t, d: e.d, v: e.v ?? null }; news = true; }
  }
  return news;
}

/* ---------- szyfrowanie ---------- */
const b64 = u => btoa(String.fromCharCode(...u)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
export const newRoom = () => b64(crypto.getRandomValues(new Uint8Array(16)));
export const isRoom = s => /^[\w-]{22}$/.test(s);
const sha = async s => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));

const through = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
export async function seal(key, data) {
  let bytes = new TextEncoder().encode(JSON.stringify(data)), zip = 0;
  if (globalThis.CompressionStream) { bytes = await through(bytes, new CompressionStream('gzip')); zip = 1; }
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, bytes));
  const out = new Uint8Array(13 + body.length);
  out[0] = zip; out.set(iv, 1); out.set(body, 13);
  return out;
}
export async function unseal(key, u) {
  let bytes = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u.slice(1, 13) }, key, u.slice(13)));
  if (u[0]) bytes = await through(bytes, new DecompressionStream('gzip'));
  return JSON.parse(new TextDecoder().decode(bytes));
}
export async function roomKeys(room) {
  const [topic, secret] = await Promise.all([sha('temat:' + room), sha('klucz:' + room)]);
  return { topic: 'bingo-filmowe/' + b64(topic).slice(0, 24), key: await crypto.subtle.importKey('raw', secret, 'AES-GCM', false, ['encrypt', 'decrypt']) };
}

/* ---------- sieć ---------- */
// Kilka niezależnych brokerów naraz: wystarczy, że działa jeden wspólny.
export const BROKERS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt', 'wss://test.mosquitto.org:8081/mqtt'];

/**
 * @param o.room   sekret z linku
 * @param o.dev    id tego urządzenia
 * @param o.getDoc zwraca aktualny dokument
 * @param o.onDoc  wywoływane z dokumentem z innego telefonu
 * @param o.onStatus wywoływane z liczbą połączonych brokerów
 */
export async function connect({ room, dev, getDoc, onDoc, onStatus, brokers = BROKERS }) {
  const { topic, key } = await roomKeys(room);
  const { default: mqtt } = await import('./vendor/mqtt.esm.js');
  let timer, closed = false;
  const up = () => clients.filter(c => c.connected).length;
  const status = () => { if (!closed) onStatus(up()); };

  async function publish(only, hello) {
    const doc = getDoc();
    // Pusty dokument też wysyłamy przy powitaniu: nie każdy broker pamięta wiadomości,
    // więc nowy telefon musi poprosić pozostałych o stan gry.
    const empty = !Object.keys(doc).length;
    if (closed || (empty && !hello)) return;
    const msg = await seal(key, { hello: !!hello, doc });
    for (const c of only ? [only] : clients) if (c.connected) c.publish(`${topic}/${dev}`, msg, { retain: !empty, qos: 1 });
  }
  const send = (wait = 120) => { clearTimeout(timer); timer = setTimeout(publish, wait); };

  const clients = brokers.map(url => {
    const c = mqtt.connect(url, { clientId: 'bf-' + b64(crypto.getRandomValues(new Uint8Array(12))), keepalive: 25, reconnectPeriod: 3000, connectTimeout: 10000, queueQoSZero: false, clean: true });
    c.on('connect', () => { status(); c.subscribe(topic + '/+', { qos: 1 }, () => publish(c, true)); });
    c.on('close', status);
    c.on('error', () => {});
    c.on('message', async (t, payload, packet) => {
      if (closed || t.endsWith('/' + dev)) return;
      try {
        const m = await unseal(key, new Uint8Array(payload));
        if (closed) return;
        onDoc(m.doc);
        // Ktoś właśnie dołączył na żywo: podeślij mu swoją wersję, gdyby broker jej nie pamiętał.
        if (m.hello && !packet.retain) send(200 + Math.random() * 600);
      } catch { /* nie nasza wiadomość */ }
    });
    return c;
  });
  status();
  return { send, reconnect: () => clients.forEach(c => c.reconnect()), close() { closed = true; clearTimeout(timer); clients.forEach(c => c.end(true)); } };
}
