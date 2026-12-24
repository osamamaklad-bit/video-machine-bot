import fs from 'node:fs';
import { config } from './config.js';
import { getProductNow } from './shopify.js';

const claims = JSON.parse(fs.readFileSync(new URL('../data/claims.json', import.meta.url), 'utf8'));
const ARABIC = /[؀-ۿ]/;
const DIGITS = /[0-9٠-٩۰-۹]+/g;

// Health products, found by product type, tags or name (English and Arabic). Any match → the
// product needs vet-approved claims in data/claims.json before it gets a video.
const HEALTH = {
  deworming: /de-?worm|wormx|drontal|prazi|tenizol|milbemax|ديدان|طارد/i,
  fleas: /flea|\bticks?\b|parasit|mites|no fleas|spot-?on|pipette|revolution|simparica|nexgard|bravecto|frontline|fipet|kafrobeed|bars for dogs|براغيث|قراد|حشرات/i,
  supplements: /supplement|vitamin|immun|calm|cod liver|omega|مكمل|فيتامين/i,
  medicine: /medicine|tablet|\btabs?\b|drops|ointment|antibiotic|syrup|دواء|علاج|أقراص|نقط/i,
  'vet diet': /renal|urinary|hepatic|gastro|prescription|veterinary diet|royal canin/i,
};

/** Health category of a product, or null. */
export function healthCategory(product) {
  const text = [product.title, product.type, ...(product.tags || [])].join(' | ');
  for (const [cat, re] of Object.entries(HEALTH)) if (re.test(text)) return cat;
  return null;
}

/** Is this product allowed at all? Health products need vet-approved claims first. */
export function productAllowed(product) {
  const cat = healthCategory(product);
  if (cat && !(claims.vet_approved && (claims.approved[cat] || []).length)) {
    return `"${product.title}" is a ${cat} product; it needs vet-approved claims in data/claims.json first`;
  }
  return null;
}

/** Approved claims for a product (empty for non-health products). */
export function approvedClaims(product) {
  const cat = healthCategory(product);
  return cat && claims.vet_approved ? claims.approved[cat] || [] : [];
}

// AI "thinking" or code that leaks into the text, e.g. `#PetFriend法','#قطط'] // wait, let's fix…`
const CODE = /[{}[\]<>`\\_=#|]|\/\/|\*\*|['"]\s*,\s*['"]/;
const OTHER_SCRIPT = /[^\P{L}\p{Script=Arabic}\p{Script=Latin}ـ]/u;
const LATIN = /\p{Script=Latin}+/gu;
const TECH_TAG = /config|json|undefined|null|string|array|hashtag|caption|typo/i;

/** Leaked code or foreign text in one field, as a plain sentence, or null. Latin words are fine if the product has them. */
function leak(text, product) {
  if (CODE.test(text)) return 'contains code or symbols; write plain Arabic text only';
  if (OTHER_SCRIPT.test(text)) return 'contains letters that are not Arabic or English';
  const words = t => (String(t || '').toLowerCase().match(LATIN) || []);
  const known = new Set(['petfriend', 'pet', 'friend', 'stores', ...words(product.title), ...words(product.vendor), ...words(product.type)]);
  const odd = words(text).filter(w => !known.has(w));
  return odd.length ? `contains English words that are not in the product name (${odd.slice(0, 5).join(', ')})` : null;
}

/** A clean hashtag: one Arabic or English word (underscores allowed), and no made-up brand tag like #PetFriendConfig. */
export function goodHashtag(tag) {
  return tag.length <= 31 && /^#[\p{Script=Arabic}\p{Script=Latin}\p{M}\p{N}_]+$/u.test(tag) && /\p{L}/u.test(tag)
    && !TECH_TAG.test(tag) && !(/^#petfriend./i.test(tag) && !/^#petfriend_?stores$/i.test(tag));
}

/** Problems with a script, as a list of plain sentences (empty = pass). */
export function checkScript(script, product) {
  const problems = [];
  const fields = { hook: script.hook, cta: script.cta, voiceover: script.voiceover, caption: script.caption };
  script.lines.forEach((l, i) => { fields[`line ${i + 1}`] = l; });

  for (const [k, v] of Object.entries(fields)) {
    if (!v) problems.push(`${k} is empty`);
    else if (!ARABIC.test(v)) problems.push(`${k} is not in Arabic`);
  }
  for (const [k, v] of Object.entries(fields)) {
    const problem = v && leak(v, product);
    if (problem) problems.push(`${k} ${problem}`);
  }
  for (const t of script.hashtags) if (!goodHashtag(t)) problems.push(`bad hashtag ${t.slice(0, 40)}`);
  if (script.lines.length !== 3) problems.push('there must be exactly 3 lines');

  // Fit on screen
  if (script.hook.length > 40) problems.push('hook is longer than 40 characters');
  script.lines.forEach((l, i) => { if (l.length > 48) problems.push(`line ${i + 1} is longer than 48 characters`); });
  if (script.cta.length > 25) problems.push('cta is longer than 25 characters');

  // No prices or made-up numbers: only numbers that appear in the product title are allowed
  const allowed = new Set(product.title.match(DIGITS) || []);
  for (const [k, v] of Object.entries(fields)) {
    for (const n of String(v).match(DIGITS) || []) {
      if (!allowed.has(n)) problems.push(`${k} contains the number ${n}; prices and numbers come from Shopify only`);
    }
  }

  // Claims
  const all = Object.values(fields).join(' ');
  for (const w of claims.blocked) if (all.includes(w)) problems.push(`uses the blocked phrase "${w}"`);

  // Platform limits
  if (script.caption.length > 1800) problems.push('caption is too long');
  if (script.voiceover.split(/\s+/).length > 55) problems.push('voiceover is longer than 55 words');
  return problems;
}

/** Last check before upload: price, status and stock still match Shopify. */
export async function checkBeforeUpload(product, videoFile) {
  const problems = [];
  const size = fs.statSync(videoFile).size;
  if (size > 45 * 1024 * 1024) problems.push(`video is ${(size / 1048576).toFixed(1)} MB; the posting script accepts 50 MB at most`);

  const now = await getProductNow(product.id);
  if (now.status !== 'ACTIVE') problems.push(`product is now ${now.status}`);
  if (now.stock < (product.offer ? config.select.offerMinStock : config.select.minStock)) problems.push(`stock dropped to ${now.stock}`);
  if (now.price !== product.price) problems.push(`price changed from ${product.price} to ${now.price}`);
  const nowCompare = now.compareAt > now.price ? now.compareAt : null;
  if (nowCompare !== product.compareAt) problems.push('offer price changed');
  return problems;
}
