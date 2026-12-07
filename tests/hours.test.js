// node --test tests/
const test = require('node:test');
const assert = require('node:assert');
const H = require('../js/hours.js');
const C = require('../js/cuisines.js');

// 7 déc. 2026 = un lundi
const at = (day, hh, mm) => new Date(2026, 11, 7 + day, hh, mm || 0);

test('créneaux simples et midi/soir', () => {
  const s = 'Tu-Su 11:45-14:30, Tu-Su 18:30-23:00';
  assert.strictEqual(H.isOpen(s, at(0, 12)), false); // lundi : fermé
  assert.strictEqual(H.isOpen(s, at(1, 12)), true);
  assert.strictEqual(H.isOpen(s, at(1, 16)), false);
  assert.strictEqual(H.isOpen(s, at(1, 20)), true);
});

test('jours fermés et règles qui remplacent', () => {
  const s = 'Mo,Tu off; We-Sa 12:00-21:00; Su 12:00-13:30';
  assert.strictEqual(H.isOpen(s, at(0, 13)), false);
  assert.strictEqual(H.isOpen(s, at(2, 13)), true);
  assert.strictEqual(H.isOpen(s, at(6, 14)), false);
});

test('après minuit compte pour la veille', () => {
  const s = 'Mo-Fr 11:30-15:00,18:00-00:00; Sa 11:30-01:00, Su 11:30-00:00';
  assert.strictEqual(H.isOpen(s, at(5, 23, 30)), true);   // samedi 23 h 30
  assert.strictEqual(H.isOpen(s, at(6, 0, 30)), true);    // dimanche 0 h 30 (fin du samedi)
  assert.strictEqual(H.isOpen(s, at(6, 2)), false);
});

test('24/7 et lignes illisibles', () => {
  assert.strictEqual(H.isOpen('24/7', at(3, 4)), true);
  assert.strictEqual(H.isOpen('Jan-Mar Mo 10:00-12:00', at(0, 11)), null);
  assert.strictEqual(H.isOpen('', at(0, 11)), null);
});

test('describe regroupe les jours identiques', () => {
  const rows = H.describe('Mo-Su 11:30-22:00');
  assert.deepStrictEqual(rows.map((r) => r.days), ['Lun – Dim']);
});

test('genres : tag OSM, puis nom, sinon Autre', () => {
  assert.strictEqual(C.classify({ cuisine: 'kebab', name: 'X' }).genre, 'grec');
  assert.strictEqual(C.classify({ cuisine: 'greek', name: 'X' }).genre, 'grec');
  assert.strictEqual(C.classify({ cuisine: 'french_tacos;kebab', name: 'X' }).genre, 'rapide');
  const g = C.classify({ cuisine: '', name: 'Le Stromboli' });
  assert.deepStrictEqual(g, { genre: 'italien', guessed: true });
  assert.strictEqual(C.classify({ cuisine: '', name: 'Winner' }).genre, 'autre');
});

test('bars et cafés ont leur propre couleur', () => {
  assert.strictEqual(C.classify({ amenity: 'pub', cuisine: 'burger', name: 'X' }).genre, 'bar');
  assert.strictEqual(C.classify({ amenity: 'bar', cuisine: '', name: 'Le Balto' }).genre, 'bar');
  assert.strictEqual(C.classify({ amenity: 'cafe', cuisine: 'crepe', name: 'X' }).genre, 'creperie');
  assert.strictEqual(C.classify({ amenity: 'cafe', cuisine: '', name: 'Chez Lulu' }).genre, 'cafe');
  assert.deepStrictEqual(C.classify({ amenity: 'restaurant', cuisine: '', name: 'Gorillaz Bar' }), { genre: 'bar', guessed: true });
  assert.strictEqual(C.classify({ amenity: 'restaurant', cuisine: '', name: 'Pizza Bar' }).genre, 'italien');
  assert.deepStrictEqual(C.classify({ amenity: 'fast_food', cuisine: '', name: 'Toma' }), { genre: 'rapide', guessed: true });
});
