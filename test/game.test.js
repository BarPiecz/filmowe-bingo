import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../game.js';

const cells = (n, marks) => Array.from({ length: n * n }, (_, i) => ({ text: 't' + i, at: marks[i] || 0 }));
const R = G.DEFAULT_RULES;

test('plansza: właściwa liczba różnych haseł, darmowy środek tylko w 5×5', () => {
  for (const n of G.SIZES) {
    const b = G.drawBoard(G.defaultTropes(), n);
    assert.equal(b.length, n * n);
    assert.equal(new Set(b.map(c => c.text)).size, n * n);
    assert.equal(b.filter(c => c.free).length, n === 5 ? 1 : 0);
  }
  assert.ok(G.drawBoard(G.defaultTropes(), 5)[12].free);
});

test('linie: wiersze, kolumny i dwie przekątne', () => {
  assert.equal(G.linesOf(4).length, 10);
  assert.equal(G.wonLines(cells(3, { 2: 1, 4: 1, 6: 1 }), 3).length, 1);
});

test('punkty: pierwsze bingo dostaje ten, kto wcześniej zamknął linię', () => {
  const g = { size: 3, boards: { a: cells(3, { 0: 1, 1: 2, 2: 9 }), b: cells(3, { 0: 3, 3: 4, 6: 5, 8: 6 }) } };
  const s = G.scoreGame(g, R);
  assert.equal(s.a.total, 3 + 3);
  assert.equal(s.b.total, 4 + 3 + 5);
  assert.deepEqual(G.winners(s), ['b']);
});

test('pełna plansza i brak punktów', () => {
  const all = Object.fromEntries([...Array(9).keys()].map(i => [i, i + 1]));
  const s = G.scoreGame({ size: 3, boards: { a: cells(3, all), b: cells(3, {}) } }, R);
  assert.equal(s.a.total, 9 + 8 * 3 + 5 + 10);
  assert.equal(s.b.total, 0);
  assert.deepEqual(G.winners({ a: { total: 0 }, b: { total: 0 } }), []);
});

test('turniej liczy tylko zakończone filmy', () => {
  const s = G.newState(), [a, b] = s.players, [m1, m2] = s.movies;
  s.games[m1.id] = { size: 3, done: true, boards: { [a.id]: cells(3, { 0: 1 }), [b.id]: cells(3, { 0: 1, 4: 2 }) } };
  s.games[m2.id] = { size: 3, done: false, boards: { [a.id]: cells(3, { 0: 1, 1: 1, 2: 1 }), [b.id]: cells(3, {}) } };
  const [first, second] = G.standings(s);
  assert.equal(first.player.id, b.id);
  assert.deepEqual([first.points, first.wins, second.points], [2, 1, 1]);
});

test('normalize: zapis wraca bez zmian, śmieci są odrzucane', () => {
  const s = G.newState();
  s.games[s.movies[0].id] = { size: 5, done: false, boards: { [s.players[0].id]: G.drawBoard(s.tropes, 5) } };
  s.active = s.movies[0].id;
  assert.deepEqual(G.normalize(JSON.parse(JSON.stringify(s))), s);
  assert.throws(() => G.normalize({ foo: 1 }));
  assert.throws(() => G.normalize(null));
});

test('film z własnym zestawem losuje z niego, chyba że wybrano wspólną pulę', () => {
  const s = G.newState(), m = s.movies.find(x => x.title === 'Sojusznicy'), set = G.specialTropes(m);
  assert.ok(set.length >= G.needed(5));
  assert.equal(new Set(set.map(t => t.text)).size, set.length);
  assert.deepEqual(G.poolFor(s, m, {}), set);
  assert.equal(G.poolFor(s, m, { special: false }), s.tropes);
  assert.equal(G.poolFor(s, s.movies[0], {}), s.tropes);
});
