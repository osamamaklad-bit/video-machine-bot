// Try Gemini models in order.
//  - 500/503 (busy): retry the same model after 5 s and 20 s, then move on.
//  - 403/404/429 (key can't use the model, retired, or out of quota): move on at once.
//  - Anything else (bad request, bad key) stops at once.
const NEXT = /^Gemini( TTS)? (403|404|429|500|503)/;
const BUSY = /^Gemini( TTS)? (500|503)/;
const WAITS = [5000, 20000];
const sleep = ms => new Promise(r => setTimeout(r, ms));
const lastUsed = {};

export async function withModels(kind, models, fn) {
  const errors = [];
  for (const model of [...new Set(models.filter(Boolean))]) {
    for (let attempt = 0; ; attempt++) {
      try {
        const out = await fn(model);
        if (errors.length) console.log(`  ${kind}: using ${model}`);
        lastUsed[kind] = model;
        return out;
      } catch (err) {
        if (!NEXT.test(err.message)) throw err;
        if (BUSY.test(err.message) && attempt < WAITS.length) {
          console.log(`  ${kind}: ${model} is busy, retrying in ${WAITS[attempt] / 1000}s`);
          await sleep(WAITS[attempt]);
          continue;
        }
        errors.push(`${model}: ${err.message.slice(0, 160)}`);
        break;
      }
    }
  }
  const billing = errors.some(e => /billing|limit: 0|free.?tier|quota/i.test(e));
  throw new Error(`no ${kind} model worked${billing ? ' (free-tier limits, or billing needed)' : ''}:\n    ${errors.join('\n    ')}`);
}

export const usedModel = kind => lastUsed[kind];
