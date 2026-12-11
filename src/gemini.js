// Try Gemini models in order. A model the key can't use (free tier without billing → 429 "limit: 0"
// or 403; retired model → 404) moves on to the next one. Other errors stop at once.
const SKIP = /^Gemini( TTS)? (403|404|429)/;
const lastUsed = {};

export async function withModels(kind, models, fn) {
  const errors = [];
  for (const model of [...new Set(models.filter(Boolean))]) {
    try {
      const out = await fn(model);
      if (lastUsed[kind] !== model && errors.length) console.log(`  ${kind}: using ${model}`);
      lastUsed[kind] = model;
      return out;
    } catch (err) {
      if (!SKIP.test(err.message)) throw err;
      errors.push(`${model}: ${err.message.slice(0, 160)}`);
    }
  }
  const billing = errors.some(e => /billing|limit: 0|free.?tier|quota/i.test(e));
  throw new Error(`no ${kind} model worked${billing ? ' (free-tier limits, or billing needed)' : ''}:\n    ${errors.join('\n    ')}`);
}

export const usedModel = kind => lastUsed[kind];
