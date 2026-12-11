import fs from 'node:fs';
import { config } from './config.js';
import { getProductNow } from './shopify.js';

const claims = JSON.parse(fs.readFileSync(new URL('../data/claims.json', import.meta.url), 'utf8'));
const ARABIC = /[؀-ۿ]/;
const DIGITS = /[0-9٠-٩۰-۹]+/g;

/** Is this product allowed at all? Health products need vet-approved claims first. */
export function productAllowed(product) {
  const type = product.type.toLowerCase();
  if (claims.health_types.includes(type) && !(claims.approved[type] || []).length) {
    return `"${product.type}" is a health product with no approved claims in data/claims.json`;
  }
  return null;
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
  if (now.stock < config.select.minStock) problems.push(`stock dropped to ${now.stock}`);
  if (now.price !== product.price) problems.push(`price changed from ${product.price} to ${now.price}`);
  const nowCompare = now.compareAt > now.price ? now.compareAt : null;
  if (nowCompare !== product.compareAt) problems.push('offer price changed');
  return problems;
}
