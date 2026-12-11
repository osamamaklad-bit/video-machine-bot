// All settings come from .env (loaded with `node --env-file=.env`).
const env = (key, fallback) => {
  const v = process.env[key];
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
    excludeTypes: env('EXCLUDE_PRODUCT_TYPES', '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean),
  },
  writer: {
    provider: env('WRITER', 'gemini'),                   // gemini | claude
    geminiKey: () => env('GEMINI_API_KEY'),
    geminiModel: env('GEMINI_TEXT_MODEL', 'gemini-3.8-flash'),
    claudeKey: () => env('ANTHROPIC_API_KEY'),
    claudeModel: env('CLAUDE_MODEL', 'claude-sonnet-5-5'),
  },
  voice: {
    enabled: env('VOICE', 'on') === 'on',
    model: env('GEMINI_TTS_MODEL', 'gemini-3.8-flash-tts'),
    voiceName: env('TTS_VOICE', 'Kore'),
  },
  output: {
    // Apps Script receiver that saves the MP4 into the "ريلز" Drive folder
    receiverUrl: () => env('DRIVE_RECEIVER_URL'),
    receiverSecret: () => env('DRIVE_RECEIVER_SECRET'),
    keepLocal: env('KEEP_LOCAL', 'on') === 'on',
  },
  storeUrl: env('STORE_URL', 'https://petfriendstores.com'),
};
