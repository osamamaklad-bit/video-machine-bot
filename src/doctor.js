// Quick check of each outside service before a full run: npm run doctor
//   Shopify products + orders, Gemini text, Gemini TTS (writes out/doctor-voice.wav).
//   Add --voices to also save a sample in a few voices, to pick TTS_VOICE by ear.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { config } from './config.js';
import { getProducts, getUnitsSold } from './shopify.js';
import { getOffers, offerProblem, readHistory } from './select.js';
import { writeScript } from './writer.js';
import { makeVoice } from './voice.js';
import { usedModel } from './gemini.js';

const OUT = fileURLToPath(new URL('../out/', import.meta.url));
fs.mkdirSync(OUT, { recursive: true });
let failed = 0;

async function step(name, fn) {
  try { console.log(`✓ ${name}: ${await fn()}`); }
  catch (err) { failed++; console.log(`✗ ${name}: ${err.message}`); }
}

let product = null;
await step('Shopify products', async () => {
  const ps = await getProducts();
  product = ps[0];
  return `${ps.length} active products with stock ≥ ${config.select.minStock}${product ? `, e.g. "${product.title}" ${product.price} EGP` : ''}`;
});
await step('Offers collection', async () => {
  const offers = await getOffers();
  const history = readHistory();
  return `${offers.length} products${offers.map(p => `\n    - ${p.title}: ${offerProblem(p, history) || 'ready, goes first'}`).join('')}`;
});
await step('Shopify orders', async () => {
  const sold = await getUnitsSold(config.select.salesDays);
  const units = [...sold.values()].reduce((a, b) => a + b, 0);
  return `${units} units across ${sold.size} products in ${config.select.salesDays} days`;
});
await step(`Gemini text (${config.writer.provider})`, async () => {
  const s = await writeScript(product || { title: 'Rest Cat apple litter 5 L', type: 'cat litter', vendor: 'Rest Cat', compareAt: null });
  fs.writeFileSync(path.join(OUT, 'doctor-script.json'), JSON.stringify(s, null, 2));
  return `${usedModel('Gemini text') || config.writer.provider} → hook "${s.hook}"`;
});
const line = 'القطة بتاعتك تستاهل الأحسن، وإحنا في بت فريند عندنا كل اللي محتاجاه.';
await step(`Gemini TTS (voice ${config.voice.voiceName})`, async () => {
  const sec = await makeVoice(line, path.join(OUT, 'doctor-voice.wav'));
  return `${usedModel('Gemini TTS')} → ${sec.toFixed(1)}s, out/doctor-voice.wav`;
});

if (process.argv.includes('--voices')) {
  for (const v of ['Kore', 'Puck', 'Aoede', 'Charon', 'Leda', 'Achird', 'Sulafat', 'Zephyr']) {
    config.voice.voiceName = v;
    await step(`voice ${v}`, async () => `${(await makeVoice(line, path.join(OUT, `voice-${v}.wav`))).toFixed(1)}s → out/voice-${v}.wav`);
  }
}
console.log(failed ? `\n${failed} check(s) failed.` : '\nAll checks passed. Next: npm run dry');
process.exit(failed ? 1 : 0);
