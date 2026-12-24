import test from 'node:test';
import assert from 'node:assert/strict';
import { normalize, buildCaption } from '../src/writer.js';
import { checkScript, healthCategory } from '../src/checks.js';

const product = { title: 'TiaGold clumping Baby Powder Scented cat litter 5 L', type: 'cat litter', vendor: 'TiaGold', price: 93, compareAt: null };
const good = {
  hook: 'ريحة اللتر مضايقاك؟',
  lines: ['تكتل ممتاز وسهل', 'ريحة بودرة لطيفة', 'نضافة لبيتك'],
  cta: 'اطلبه دلوقتي',
  voiceover: 'رمل تيا جولد بريحة بودرة الأطفال بيتكتل بسرعة وبيسهل عليك التنضيف كل يوم.',
  caption: 'رمل قطط تيا جولد برائحة بودرة الأطفال اللطيفة 🐾\nاطلب دلوقتي من اللينك في البايو 🛒',
  hashtags: ['#PetFriend', '#رمل_قطط', '#قطط_مصر', '#مستلزمات_قطط', '#PetShopEgypt'],
};
const run = change => { const s = normalize({ ...good, ...change }, product); return { s, problems: checkScript(s, product) }; };

test('a clean script passes unchanged', () => {
  const { s, problems } = run({});
  assert.deepEqual(problems, []);
  assert.deepEqual(s.hashtags, good.hashtags);
});

test('the leaked hashtags of 15 and 11 December never reach the caption', () => {
  const leaked = "PetFriend法','#رمل_قطط','#قطط_مصر']} // wait, let's fix typo in #PetFriend法! It must be #PetFriend. Let's produce clean JSON. 100% clean.``` 5 hashtags: [";
  const { s, problems } = run({ hashtags: [leaked, '#PetFriendConfig', '#PetFriend', '#رمل_قطط'] });
  assert.deepEqual(problems, []);
  const caption = buildCaption(s, product);
  assert.doesNotMatch(caption, /法|wait|JSON|Config|`|\[/);
  assert.match(caption, /#PetFriend #رمل_قطط/);
  assert.ok(s.hashtags.length >= 4);
});

test('leaks in spoken, on-screen or caption text are rejected', () => {
  const bad = [
    { voiceover: good.voiceover + " Wait, let's fix the typo." },
    { hook: 'ريحة اللتر法' },
    { cta: "اطلبه','" },
    { lines: ['تكتل ممتاز', 'ريحة لطيفة"]', 'نضافة'] },
    { caption: good.caption + '\n```json' },
    { caption: good.caption + '\n// تمام' },
  ];
  for (const change of bad) assert.notDeepEqual(run(change).problems, [], JSON.stringify(change));
});

test('brand names, emoji and hashtags in the caption body are fine', () => {
  const { s, problems } = run({ caption: 'رمل TiaGold من PetFriend 😍✨\\nاطلب دلوقتي من اللينك في البايو 🛒\n#رمل_قطط #PetFriend' });
  assert.deepEqual(problems, []);
  assert.equal(s.caption, 'رمل TiaGold من PetFriend 😍✨\nاطلب دلوقتي من اللينك في البايو 🛒');
});

test('dog treat "sticks" are not a tick product; real tick products still are', () => {
  assert.equal(healthCategory({ title: 'Rich Dog treats with chicken - 10 sticks', type: 'dog treats' }), null);
  assert.equal(healthCategory({ title: 'FastCure dog fleas & ticks spray 250 ml', type: '' }), 'fleas');
  assert.equal(healthCategory({ title: 'Flea&tick comb', type: '' }), 'fleas');
  assert.equal(healthCategory({ title: 'KittyCalm formula for cats 50 ml', type: 'Supplements' }), 'supplements');
});
