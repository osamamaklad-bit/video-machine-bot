// Daily run: pick products → write script → voice → render → check → upload to Drive.
//   npm start        full run
//   npm run dry      everything except the upload (videos stay in out/)
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.js';
import { selectProducts, saveHistory } from './select.js';
import { classify, pickNext } from './variety.js';
import { pickCreative } from './creative.js';
import { writeScript, buildCaption, BadReply } from './writer.js';
import { makeVoice } from './voice.js';
import { renderVideo, downloadImage } from './render.js';
import { productAllowed, checkScript, checkBeforeUpload } from './checks.js';
import { uploadToDrive, saveToLocalDrive } from './upload.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const DRY = process.argv.includes('--dry');
// Local date (the PC's time zone), so "today" matches the day you see
const today = new Date().toLocaleDateString('en-CA');
const LOG = path.join(ROOT, 'out', 'log.csv');

function log(row) {
  if (!fs.existsSync(LOG)) fs.writeFileSync(LOG, 'date,product,handle,result,seconds,drive_url,note\n');
  const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
  fs.appendFileSync(LOG, [today, row.title, row.handle, row.result, row.seconds, row.url, row.note].map(q).join(',') + '\n');
}

/** Script that passes every check, rewriting up to 3 times. */
async function goodScript(product, hookStyle) {
  let last = [];
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const script = await writeScript(product, hookStyle, last);
      last = checkScript(script, product);
      if (!last.length) return script;
    } catch (err) {
      if (!(err instanceof BadReply)) throw err;
      last = [err.message];
    }
    console.log(`  script attempt ${attempt} rejected: ${last.join('; ')}`);
  }
  throw new Error(`no script passed the checks: ${last.join('; ')}`);
}

async function makeOne(product, index) {
  const jobDir = path.join(ROOT, 'out', today, product.handle);
  const workDir = path.join(ROOT, 'out', today, product.handle + '-work');
  fs.mkdirSync(workDir, { recursive: true });

  const blocked = productAllowed(product);
  if (blocked) throw new Error(blocked);

  // All product photos (up to 4); a photo that fails to download is skipped
  const imageFiles = [];
  for (const [i, url] of (product.images?.length ? product.images : [product.image]).entries()) {
    try { imageFiles.push(await downloadImage(url, path.join(workDir, `product-${i + 1}.jpg`))); }
    catch (err) { if (i === 0) throw err; console.log(`  skipped photo ${i + 1}: ${err.message}`); }
  }
  const creative = pickCreative(product, index, path.join(ROOT, 'data', 'music'));
  console.log(`  look: ${creative.style}, hook: ${creative.hook}, photos: ${imageFiles.length}, music: ${creative.music || 'none (add tracks to data/music)'}`);
  const script = await goodScript(product, creative.hook);

  let voiceFile = null, voiceSec = null;
  if (config.voice.enabled) {
    voiceFile = path.join(workDir, 'voice.wav');
    voiceSec = await makeVoice(script.voiceover, voiceFile);
    if (voiceSec > 26) throw new Error(`voice-over is ${voiceSec.toFixed(1)}s, longer than 26s`);
  }


  const { file, seconds } = await renderVideo({
    jobDir, product, script, voiceFile, voiceSec, imageFiles,
    musicFile: creative.musicFile, style: creative.style, sticker: creative.sticker,
  });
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
  saveHistory(product.id, {
    handle: product.handle, title: product.title, type: product.type, driveUrl: up.url, hook: script.hook,
    style: creative.style, hookStyle: creative.hook, music: creative.music,
  });
  if (!config.output.keepLocal) fs.rmSync(jobDir, { recursive: true, force: true });
  return { file, seconds, url: up.url, caption };
}

// Run at most once a day (the scheduled task can fire at the set time and again at log-on).
// npm start -- --force makes another batch anyway.
if (!DRY && !process.argv.includes('--force') && fs.existsSync(LOG)) {
  const doneToday = fs.readFileSync(LOG, 'utf8').split('\n')
    .filter(l => l.startsWith(`"${today}"`) && l.includes('"uploaded"')).length;
  if (doneToday >= config.select.videosPerRun) {
    console.log(`Already made ${doneToday} video(s) today (${today}). Nothing to do. Use "npm start -- --force" to make more.`);
    process.exit(0);
  }
}

const { candidates, recent } = await selectProducts();
if (!candidates.length) {
  console.log('No product qualifies today (stock, history or exclusions).');
  process.exit(0);
}

let ok = 0, tried = 0;
const left = [...candidates];
// 3 spare tries, in case a product fails
while (left.length && ok < config.select.videosPerRun && tried < config.select.videosPerRun + 3) {
  const p = pickNext(left, recent, { sameKindDays: config.select.sameKindDays, offerKindDays: config.select.offerKindDays });
  left.splice(left.indexOf(p), 1);
  const index = tried++;
  const { pet, kind } = classify(p);
  console.log(`\n▶ ${p.title}  (${p.price} EGP, sold ${p.units} in ${config.select.salesDays} days)\n  kind: ${kind}, for: ${pet}${p.offer ? ', from the offers collection' : ''}`);
  try {
    const r = await makeOne(p, index);
    ok++;
    recent.unshift({ pet, kind, at: Date.now() });
    console.log(`  ✓ ${r.seconds}s video → ${r.url}\n  local: ${r.file}`);
    log({ title: p.title, handle: p.handle, result: DRY ? 'dry' : 'uploaded', seconds: r.seconds, url: r.url });
  } catch (err) {
    console.error(`  ✗ ${err.message}`);
    log({ title: p.title, handle: p.handle, result: 'failed', note: err.message });
  }
}
console.log(`\nDone: ${ok}/${config.select.videosPerRun} videos (${tried} products tried)${DRY ? ' (dry run, nothing uploaded)' : ''}.`);
process.exit(ok ? 0 : 1);
