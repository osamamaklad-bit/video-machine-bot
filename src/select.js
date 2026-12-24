import fs from 'node:fs';
import { config } from './config.js';
import { getProducts, getUnitsSold } from './shopify.js';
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

/**
 * Products that can get a video today, best sellers first (src/variety.js picks among them):
 *  - active, has a photo, stock >= MIN_STOCK
 *  - not made in the last REPEAT_AFTER_DAYS
 *  - ranked by units sold in the last SALES_DAYS, with a bonus for products on offer
 */
export async function selectProducts() {
  const { salesDays, repeatAfterDays, excludeTypes } = config.select;
  const [products, sold] = await Promise.all([getProducts(), getUnitsSold(salesDays)]);
  const history = readHistory();
  const cutoff = Date.now() - repeatAfterDays * 86400000;

  const candidates = products
    .filter(p => !excludeTypes.includes(p.type.toLowerCase()))
    .filter(p => !productAllowed(p))                         // health products without vet-approved claims
    .filter(p => !history[p.id] || Date.parse(history[p.id].at) < cutoff)
    .map(p => {
      const units = sold.get(p.id) || 0;
      const offerBonus = p.compareAt ? 1.3 : 1;
      return { ...p, units, score: (units + 1) * offerBonus };
    })
    .sort((a, b) => b.score - a.score);

  return { candidates, recent: recentVideos(history, products) };
}
