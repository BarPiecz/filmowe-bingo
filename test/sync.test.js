import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../game.js';
import * as Y from '../sync.js';

const phone = (dev, doc = {}) => ({ dev, doc, get s() { return Y.unflatten(Y.values(this.doc)); }, edit(fn) { const s = this.s; fn(s); Y.record(this.doc, s, dev); } });
const swap = (a, b) => { const A = structuredClone(a.doc); Y.merge(a.doc, structuredClone(b.doc)); Y.merge(b.doc, A); };

function room() {
  const a = phone('a'), b = phone('b'), s = G.newState(['Ala', 'Olek']);
  s.games[s.movies[0].id] = { size: 4, done: false, boards: Object.fromEntries(s.players.map(p => [p.id, G.drawBoard(s.tropes, 4)])) };
  s.active = s.movies[0].id;
  Y.record(a.doc, s, 'a');
  swap(a, b);
  return { a, b, s, film: s.active };
}

test('stan przechodzi przez dokument bez strat', () => {
  const { a, b, s } = room();
  assert.deepEqual(a.s, s);
  assert.deepEqual(b.s, s);
});

test('jednoczesne zaznaczenia na dwóch telefonach zostają oba', () => {
  const { a, b, s, film } = room(), [p, q] = s.players;
  a.edit(x => { x.games[film].boards[p.id][3].at = 111; });
  b.edit(x => { x.games[film].boards[q.id][7].at = 222; x.movies.push({ id: 'nowy', title: 'Nowy', year: '', o: 99 }); });
  swap(a, b);
  assert.deepEqual(a.s, b.s);
  assert.equal(a.s.games[film].boards[p.id][3].at, 111);
  assert.equal(a.s.games[film].boards[q.id][7].at, 222);
  assert.equal(a.s.movies.at(-1).id, 'nowy');
});

test('usunięcie nie wraca po scaleniu ze starą kopią', () => {
  const { a, b, s } = room(), old = structuredClone(b.doc);
  a.edit(x => { x.tropes = x.tropes.slice(1); });
  Y.merge(a.doc, old);
  assert.ok(!a.s.tropes.some(t => t.id === s.tropes[0].id));
});

test('późniejsza zmiana wygrywa mimo spóźnionego zegara', () => {
  const { a, b, s } = room();
  const x = a.s; x.players[0].name = 'Pierwsza'; Y.record(a.doc, x, 'a', Date.now() + 60000);
  swap(a, b);
  b.edit(y => { y.players[0].name = 'Druga'; });
  swap(a, b);
  assert.equal(a.s.players[0].name, 'Druga');
  assert.equal(s.players[0].name, 'Ala');
});

test('szyfrowanie: ten sam pokój czyta, inny nie; śmieci są pomijane', async () => {
  const r = Y.newRoom();
  assert.ok(Y.isRoom(r));
  const k = await Y.roomKeys(r), other = await Y.roomKeys(Y.newRoom());
  const box = await Y.seal(k.key, { doc: { ż: 1 } });
  assert.deepEqual(await Y.unseal(k.key, box), { doc: { ż: 1 } });
  await assert.rejects(Y.unseal(other.key, box));
  assert.notEqual(k.topic, other.topic);
  assert.equal(Y.merge({}, { a: null, b: { t: 'x' }, c: { t: 9e15, d: 'x', v: 1 } }), false);
});

test('kolejne zmiany tego samego obiektu stanu są wykrywane', () => {
  const s = G.newState(['Ala']), doc = {}, m = s.movies[0].id, p = s.players[0].id;
  s.games[m] = { size: 3, done: false, boards: { [p]: G.drawBoard(s.tropes, 3) } };
  assert.ok(Y.record(doc, s, 'a'));
  s.games[m].boards[p][0].at = 5;
  assert.ok(Y.record(doc, s, 'a'));
  assert.ok(!Y.record(doc, s, 'a'));
});
