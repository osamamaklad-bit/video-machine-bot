// Daily run: pick products → write script → voice → render → check → upload to Drive.
//   npm start        full run
//   npm run dry      everything except the upload (videos stay in out/)
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.js';
import { selectProducts, saveHistory } from './select.js';
import { writeScript, buildCaption } from './writer.js';
import { makeVoice } from './voice.js';
import { renderVideo, downloadImage } from './render.js';
import { productAllowed, checkScript, checkBeforeUpload } from './checks.js';
import { uploadToDrive, saveToLocalDrive } from './upload.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const DRY = process.argv.includes('--dry');
const today = new Date().toISOString().slice(0, 10);
const LOG = path.join(ROOT, 'out', 'log.csv');

function log(row) {
  if (!fs.existsSync(LOG)) fs.writeFileSync(LOG, 'date,product,handle,result,seconds,drive_url,note\n');
  const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
  fs.appendFileSync(LOG, [today, row.title, row.handle, row.result, row.seconds, row.url, row.note].map(q).join(',') + '\n');
}

/** Script that passes every check, rewriting up to 3 times. */
async function goodScript(product) {
  let last = [];
  for (let attempt = 1; attempt <= 3; attempt++) {
    const script = await writeScript(product);
    last = checkScript(script, product);
    if (!last.length) return script;
    console.log(`  script attempt ${attempt} rejected: ${last.join('; ')}`);
  }
  throw new Error(`no script passed the checks: ${last.join('; ')}`);
}

async function makeOne(product) {
  const jobDir = path.join(ROOT, 'out', today, product.handle);
  const workDir = path.join(ROOT, 'out', today, product.handle + '-work');
  fs.mkdirSync(workDir, { recursive: true });

  const blocked = productAllowed(product);
  if (blocked) throw new Error(blocked);

  const image = await downloadImage(product.image, path.join(workDir, 'product.jpg'));
  const script = await goodScript(product);

  let voiceFile = null, voiceSec = null;
  if (config.voice.enabled) {
    voiceFile = path.join(workDir, 'voice.wav');
    voiceSec = await makeVoice(script.voiceover, voiceFile);
    if (voiceSec > 26) throw new Error(`voice-over is ${voiceSec.toFixed(1)}s, longer than 26s`);
  }

  const musicDir = path.join(ROOT, 'data', 'music');
  const tracks = fs.existsSync(musicDir) ? fs.readdirSync(musicDir).filter(f => /\.(mp3|m4a|wav)$/i.test(f)).sort() : [];
  const musicFile = tracks.length ? path.join(musicDir, tracks[product.handle.length % tracks.length]) : null;

  const { file, seconds } = await renderVideo({ jobDir, product, script, voiceFile, voiceSec, musicFile, imageFile: image });
  const caption = buildCaption(script, product);
  fs.writeFileSync(path.join(workDir, 'script.json'), JSON.stringify({ product, script, caption }, null, 2));
  fs.writeFileSync(path.join(workDir, 'caption.txt'), caption);

  const late = await checkBeforeUpload(product, file);
  if (late.length) throw new Error(`final check failed: ${late.join('; ')}`);

  if (DRY) return { file, seconds, url: '(dry run)', caption };

  const name = `${product.title.split('|')[0].trim()} ${today}.mp4`;
  const up = config.output.reelsDir()
    ? saveToLocalDrive({ file, name, description: caption })
    : await uploadToDrive({ file, name, description: caption });
  saveHistory(product.id, { handle: product.handle, driveUrl: up.url, hook: script.hook });
  if (!config.output.keepLocal) fs.rmSync(jobDir, { recursive: true, force: true });
  return { file, seconds, url: up.url, caption };
}

const products = await selectProducts();
if (!products.length) {
  console.log('No product qualifies today (stock, history or exclusions).');
  process.exit(0);
}

let ok = 0;
for (const p of products) {
  console.log(`\n▶ ${p.title}  (${p.price} EGP, sold ${p.units} in ${config.select.salesDays} days)`);
  try {
    const r = await makeOne(p);
    ok++;
    console.log(`  ✓ ${r.seconds}s video → ${r.url}\n  local: ${r.file}`);
    log({ title: p.title, handle: p.handle, result: DRY ? 'dry' : 'uploaded', seconds: r.seconds, url: r.url });
  } catch (err) {
    console.error(`  ✗ ${err.message}`);
    log({ title: p.title, handle: p.handle, result: 'failed', note: err.message });
  }
}
console.log(`\nDone: ${ok}/${products.length} videos${DRY ? ' (dry run, nothing uploaded)' : ''}.`);
process.exit(ok ? 0 : 1);
