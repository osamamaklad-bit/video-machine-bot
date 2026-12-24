import fs from 'node:fs';
import { config } from './config.js';
import { getProducts, getCollectionProducts, getUnitsSold } from './shopify.js';
import { productAllowed } from './checks.js';
import { recentVideos } from './variety.js';

const HISTORY = new URL('../data/history.json', import.meta.url);

export function readHistory() {
  try { return JSON.parse(fs.readFileSync(HISTORY, 'utf8')); } catch { return {}; }
}

export function saveHistory(productId, entry) {
  const h = readHistory();
  h[productId] = { ...(h[productId] || {}), ...entry, at: new Date().toISOString() };
  fs.writeFileSync(HISTORY, JSON.stringify(h, null, 2));
}

const DAY = 86400000;
const EXPIRY_MARGIN_DAYS = 30; // a video keeps being watched, so don't push something about to expire

/** Products of the offers collection. If it can't be read, the run goes on without the priority. */
export async function getOffers() {
  const handle = config.select.offersCollection;
  if (handle.toLowerCase() === 'off') return [];
  try { return await getCollectionProducts(handle); }
  catch (err) {
    console.log(`Offers collection not read, so no offers priority today: ${err.message}`);
    return [];
  }
}

/** Why an offer can't go first today, as a plain sentence, or null if it can. */
export function offerProblem(p, history, now = Date.now()) {
  const { offerMinStock, offerRepeatDays, excludeTypes } = config.select;
  if (!p.compareAt) return 'no discount on it in Shopify now';
  if (p.stock < offerMinStock) return `only ${p.stock} in stock`;
  if (excludeTypes.includes(p.type.toLowerCase())) return `type "${p.type}" is excluded`;
  const blocked = productAllowed(p);
  if (blocked) return blocked;
  if (p.expiry && Date.parse(p.expiry) < now + EXPIRY_MARGIN_DAYS * DAY) return `expires on ${p.expiry}`;
  const last = history[p.id] && Date.parse(history[p.id].at);
  if (last >= now - offerRepeatDays * DAY) return `had a video in the last ${offerRepeatDays} days`;
  return null;
}

/**
 * Products that can get a video today (src/variety.js picks among them):
 *  - offers: in the OFFERS_COLLECTION and passing offerProblem, marked `offer: true`; these go first
 *  - others: active, has a photo, stock >= MIN_STOCK, not made in the last REPEAT_AFTER_DAYS
 *  - ranked by units sold in the last SALES_DAYS, with a bonus for discounted products
 */
export function buildCandidates({ products, offers, sold, history, now = Date.now() }) {
  const { repeatAfterDays, excludeTypes } = config.select;
  const cutoff = now - repeatAfterDays * DAY;
  const ready = offers.filter(p => !offerProblem(p, history, now)).map(p => ({ ...p, offer: true }));
  const isReady = new Set(ready.map(p => p.id));
  const others = products
    .filter(p => !isReady.has(p.id))
    .filter(p => !excludeTypes.includes(p.type.toLowerCase()))
    .filter(p => !productAllowed(p))                         // health products without vet-approved claims
    .filter(p => !history[p.id] || Date.parse(history[p.id].at) < cutoff);
  return [...ready, ...others]
    .map(p => {
      const units = sold.get(p.id) || 0;
      const offerBonus = p.compareAt ? 1.3 : 1;
      return { ...p, units, score: (units + 1) * offerBonus };
    })
    .sort((a, b) => b.score - a.score);
}

export async function selectProducts() {
  const [products, offers, sold] = await Promise.all([getProducts(), getOffers(), getUnitsSold(config.select.salesDays)]);
  const history = readHistory();
  for (const p of offers) console.log(`offer: ${p.title}: ${offerProblem(p, history) || 'ready'}`);
  return {
    candidates: buildCandidates({ products, offers, sold, history }),
    recent: recentVideos(history, [...products, ...offers]),
  };
}
