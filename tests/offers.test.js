import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCandidates, offerProblem } from '../src/select.js';
import { pickNext } from '../src/variety.js';
import { buildCaption } from '../src/writer.js';

const day = 86400000;
const now = new Date(2026, 11, 25, 9).getTime();
const ago = d => new Date(now - d * day).toISOString();
const P = (title, type, extra = {}) => ({ id: title, title, type, tags: [], stock: 50, price: 100, compareAt: null, ...extra });

// The collection as it was on 24 December 2026
const wanpy = P('Wanpy creamy cat treats Chicken 5 treats', 'cat wet food', { tags: ['expiry_near', 'offers'], stock: 14, price: 99, compareAt: 149, expiry: '2027-02-06' });
const medical = [
  P('Go guard anti fleas for dogs & cats 200 ml', 'no fleas cats', { compareAt: 120 }),
  P('NEXGARD 25-50 kg, 1 Tablet', 'Dog no fleas', { compareAt: 900 }),
  P('Simparica TRIO for dogs 20-40 kg, One tab', 'De-worming', { compareAt: 1040 }),
  P('Revolution 6% for cats', 'no fleas cats', { compareAt: 680 }),
];
const litter = P('Rest cat litter 5 L', 'cat litter');
const sold = new Map([[litter.id, 500]]);
const pick = (args, recent = []) => pickNext(buildCandidates({ products: [litter], offers: [], sold, history: {}, now, ...args }), recent, { now });

test('an offer goes before the best seller, even under MIN_STOCK', () => {
  assert.equal(pick({}).title, litter.title);
  assert.equal(pick({ offers: [wanpy, ...medical] }).title, wanpy.title);
});

test('health offers stay out until the clinic approves claims', () => {
  assert.equal(pick({ offers: medical, products: [litter, ...medical] }).title, litter.title);
});

test('an offer needs a discount, stock, time to expiry, and no recent video', () => {
  assert.equal(offerProblem(wanpy, {}, now), null);
  assert.match(offerProblem({ ...wanpy, compareAt: null }, {}, now), /no discount/);
  assert.match(offerProblem({ ...wanpy, stock: 4 }, {}, now), /in stock/);
  assert.match(offerProblem({ ...wanpy, expiry: '2027-01-10' }, {}, now), /expires/);
  assert.match(offerProblem(wanpy, { [wanpy.id]: { at: ago(9) } }, now), /had a video/);
  assert.equal(offerProblem(wanpy, { [wanpy.id]: { at: ago(11) } }, now), null);
});

test('an offer waits when its kind had a video in the last 3 days', () => {
  const treats = d => [{ pet: 'cat', kind: 'cat treats', at: now - d * day }];
  assert.equal(pick({ offers: [wanpy] }, treats(2)).title, litter.title);
  assert.equal(pick({ offers: [wanpy] }, treats(3)).title, wanpy.title);
});

test('a product in both lists appears once', () => {
  const all = buildCandidates({ products: [litter, wanpy], offers: [wanpy], sold, history: {}, now });
  assert.equal(all.length, 2);
});

test('the caption gives the expiry month only for near-expiry stock', () => {
  const script = { caption: 'مكافأة لقطتك\nاطلب دلوقتي من اللينك في البايو 🛒', hashtags: ['#PetFriend'] };
  assert.match(buildCaption(script, wanpy), /99 جنيه بدل 149\n📅 الصلاحية لحد 2\/2027\nاطلب/);
  assert.doesNotMatch(buildCaption(script, { ...wanpy, tags: [] }), /الصلاحية/);
});
