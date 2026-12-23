import test from 'node:test';
import assert from 'node:assert/strict';
import { classify, pickNext, recentVideos } from '../src/variety.js';

const day = 86400000;
const now = new Date(2026, 11, 24, 9).getTime();
const P = (title, type, score = 1) => ({ id: title, title, type, score });

test('classify real store products', () => {
  const cases = [
    ['Rest cat litter | Green 5 L', 'cat litter', 'cat', 'litter'],
    ['Kiki Kat Cleany scented clumping cat litter 5 L', 'cat litter', 'cat', 'litter'],
    ['Legged high capacity litter box', 'cat litter box', 'cat', 'litter box'],
    ['Avocado mint ball toy', 'cat wet food', 'cat', 'toy'],
    ['Friskies with beef in gravy 85 g', 'cat wet food', 'cat', 'cat wet food'],
    ['Doodzy adult dog dry food 20 kg', 'Dog dry food', 'dog', 'dog dry food'],
    ['Rich Dog treats with beef 10 pieces', 'dog treats', 'dog', 'dog treats'],
    ['Police dog collar', '', 'dog', 'collar'],
    ['Fabric Cat & Puppy collar with bell', 'Accessories', 'both', 'collar'],
    ['UNI imported leather lined dog harness and leash', '', 'dog', 'harness'],
    ['Stainless Steel Pet heavy material bowl', 'Accessories', 'both', 'bowl'],
  ];
  for (const [title, type, pet, kind] of cases) assert.deepEqual(classify({ title, type }), { pet, kind }, title);
});

test('a kind shown this week loses to a fresh kind, whatever it sells', () => {
  const recent = [{ pet: 'cat', kind: 'litter', at: now - 6 * day }];
  const pick = pickNext([P('X cat litter', '', 500), P('Y cat toy', '', 1)], recent, { now });
  assert.equal(pick.title, 'Y cat toy');
  const later = pickNext([P('X cat litter', '', 500), P('Y cat toy', '', 1)], recent, { now: now + day });
  assert.equal(later.title, 'X cat litter');
});

test('cats and dogs take turns, and a video for both pets does not reset the turn', () => {
  const list = [P('A cat toy', '', 90), P('Pet bowl', '', 50), P('Dog harness', '', 1)];
  const recent = [{ pet: 'both', kind: 'grooming', at: now - day }, { pet: 'cat', kind: 'litter', at: now - 2 * day }];
  assert.equal(pickNext(list, recent, { now }).title, 'Dog harness');
  assert.equal(pickNext(list.slice(0, 2), recent, { now }).title, 'Pet bowl');
});

test('there is still a pick when every rule is broken: the kind shown longest ago', () => {
  const recent = [{ pet: 'cat', kind: 'litter', at: now - day }, { pet: 'cat', kind: 'toy', at: now - 3 * day }];
  assert.equal(pickNext([P('X cat litter', '', 500), P('Y cat toy', '', 1)], recent, { now }).title, 'Y cat toy');
  assert.equal(pickNext([], recent, { now }), null);
});

test('old history entries count by handle, also when the product is out of stock now', () => {
  const recent = recentVideos({
    a: { handle: 'rest-cat-litter-green-5-l', at: '2026-12-17T07:00:00Z' },
    b: { handle: 'felix-kittens-cat-wet-food-with-chicken-in-jelly-85-g', at: '2026-12-22T07:00:00Z' },
  }, []);
  assert.deepEqual(recent.map(r => r.kind), ['cat wet food', 'litter']);
});
