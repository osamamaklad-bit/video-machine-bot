// All settings come from .env, read here line by line. (Node's --env-file mis-reads an empty
// value followed by a stray space: it swallows the next line as the value.)
import fs from 'node:fs';

export function loadEnv(file = new URL('../.env', import.meta.url)) {
  if (!fs.existsSync(file)) return;
  const text = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq < 1) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    const q = val[0];
    if ((q === '"' || q === "'") && val.indexOf(q, 1) > 0) val = val.slice(1, val.indexOf(q, 1));
    else val = val.replace(/\s+#.*$/, '').trim();          // trailing comment
    if (process.env[key] === undefined) process.env[key] = val;
  }
}
loadEnv();

const env = (key, fallback) => {
  const v = process.env[key]?.trim();
  if (v === undefined || v === '') {
    if (fallback !== undefined) return fallback;
    throw new Error(`Missing setting ${key} in .env`);
  }
  return v;
};

export const config = {
  shopify: {
    domain: () => env('SHOPIFY_DOMAIN'),                 // e.g. petsfriend-5972.myshopify.com
    token: () => env('SHOPIFY_ADMIN_TOKEN', ''),         // old admin-created custom app token (shpat_...)
    clientId: () => env('SHOPIFY_CLIENT_ID', ''),        // or a Dev Dashboard app's client ID + secret
    clientSecret: () => env('SHOPIFY_CLIENT_SECRET', ''),
    apiVersion: env('SHOPIFY_API_VERSION', '2026-10'),
  },
  select: {
    videosPerRun: Number(env('VIDEOS_PER_RUN', '1')),
    minStock: Number(env('MIN_STOCK', '15')),
    salesDays: Number(env('SALES_DAYS', '30')),
    repeatAfterDays: Number(env('REPEAT_AFTER_DAYS', '21')),  // don't remake a product's video sooner
    sameKindDays: Number(env('SAME_KIND_DAYS', '7')),         // prefer a kind (litter, toy, dog treats…) not shown for this long
    // Products in this Shopify collection ("Can't say No" Deals = عروض لا تقاوم) go first. Its handle; "off" = no priority
    offersCollection: env('OFFERS_COLLECTION', 'cant-say-no-deals'),
    offerMinStock: Number(env('OFFER_MIN_STOCK', '5')),       // offers often clear the last pieces, so less stock is fine
    offerRepeatDays: Number(env('OFFER_REPEAT_DAYS', '10')),  // an offer can come back sooner than other products
    offerKindDays: Number(env('OFFER_KIND_DAYS', '3')),       // no priority if the same kind had a video this recently
    excludeTypes: env('EXCLUDE_PRODUCT_TYPES', '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean),
  },
  writer: {
    provider: env('WRITER', 'gemini'),                   // gemini | claude
    geminiKey: () => env('GEMINI_API_KEY'),
    geminiModel: env('GEMINI_TEXT_MODEL', 'gemini-3.8-flash'),
    // Tried in order if the main model isn't available to the key (e.g. free tier, no billing)
    geminiFallbacks: env('GEMINI_TEXT_FALLBACKS', 'gemini-3.5-flash,gemini-3.1-flash-lite,gemini-2.5-flash').split(',').map(s => s.trim()),
    claudeKey: () => env('ANTHROPIC_API_KEY'),
    claudeModel: env('CLAUDE_MODEL', 'claude-sonnet-5-5'),
  },
  voice: {
    enabled: env('VOICE', 'on') === 'on',
    model: env('GEMINI_TTS_MODEL', 'gemini-3.8-flash-tts'),
    fallbacks: env('GEMINI_TTS_FALLBACKS', 'gemini-3.8-flash-lite-tts,gemini-3.1-flash-tts-preview,gemini-2.5-flash-preview-tts').split(',').map(s => s.trim()),
    voiceName: env('TTS_VOICE', 'Kore'),
  },
  output: {
    // Easiest: the "ريلز" folder as synced on this PC by Google Drive for desktop.
    // If set, the video + a same-name .txt caption are copied there; the receiver is not used.
    reelsDir: () => env('REELS_LOCAL_DIR', ''),
    // Otherwise: Apps Script receiver that saves the MP4 into the "ريلز" Drive folder
    receiverUrl: () => env('DRIVE_RECEIVER_URL'),
    receiverSecret: () => env('DRIVE_RECEIVER_SECRET'),
    keepLocal: env('KEEP_LOCAL', 'on') === 'on',
  },
  storeUrl: env('STORE_URL', 'https://petfriendstores.com'),
};
