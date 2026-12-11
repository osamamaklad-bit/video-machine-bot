// Variety: which look, hook style, music track and brand sticker each video gets.
// Each choice rotates so back-to-back videos look and sound different.
import fs from 'node:fs';
import path from 'node:path';
import { readHistory } from './select.js';

export const STYLES = ['blush', 'red', 'aqua', 'clean'];

// Hook styles for the script writer. "offer" is only used when the product is on sale.
export const HOOKS = {
  question: 'ابدأ بسؤال لصاحب القطة/الكلب عن موقف بيحصل كل يوم (مثال: "قطتك بتسيب أكلها؟").',
  problem: 'ابدأ بمشكلة يعرفها صاحب الحيوان، وبعدها المنتج هو الحل (مثال: "ريحة الليتر مالية البيت؟ خلاص.").',
  tip: 'ابدأ بنصيحة سريعة عامة ومفيدة عن رعاية الحيوان مرتبطة بنوع المنتج، من غير أرقام ولا ادعاءات صحية.',
  offer: 'ابدأ بإن عليه خصم دلوقتي (من غير ما تكتب أي رقم أو نسبة)، بحماس.',
};

/** The least recently used item of `options`, based on what earlier videos used for `key`. */
function nextOf(options, key, offset = 0) {
  const used = Object.values(readHistory())
    .filter(h => h[key])
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
    .map(h => h[key]);
  const lastSeen = o => used.lastIndexOf(o);
  const sorted = [...options].sort((a, b) => lastSeen(a) - lastSeen(b) || options.indexOf(a) - options.indexOf(b));
  return sorted[offset % sorted.length];
}

/** Brand sticker that fits the product: cat, dog, food bowl, or the brand mark. */
export function stickerFor(product) {
  const t = `${product.title} ${product.type}`.toLowerCase();
  if (/food|treat|snack|أكل|دراي|ويت/.test(t)) return 'icon-bowl';
  if (/\bcat|kitten|litter|قط/.test(t)) return 'icon-cat';
  if (/\bdog|puppy|كلب/.test(t)) return 'icon-dog';
  return 'icon-mark-outline';
}

/** All creative choices for one video. `i` separates several videos made in the same run. */
export function pickCreative(product, i, musicDir) {
  const hookOptions = Object.keys(HOOKS).filter(h => h !== 'offer' || product.compareAt);
  const tracks = fs.existsSync(musicDir)
    ? fs.readdirSync(musicDir).filter(f => /\.(mp3|m4a|wav)$/i.test(f)).sort()
    : [];
  const music = tracks.length ? nextOf(tracks, 'music', i) : null;
  return {
    style: nextOf(STYLES, 'style', i),
    hook: product.compareAt && i === 0 ? 'offer' : nextOf(hookOptions, 'hookStyle', i),
    music,
    musicFile: music ? path.join(musicDir, music) : null,
    sticker: stickerFor(product),
  };
}
