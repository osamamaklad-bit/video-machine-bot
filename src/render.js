import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fmt } from './writer.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const TEMPLATE = path.join(ROOT, 'template');

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/**
 * Build a job folder from the template and render it to MP4.
 * voiceFile and voiceSec are optional; musicFile is optional.
 */
export async function renderVideo({ jobDir, product, script, voiceFile, voiceSec, musicFile, imageFiles, style = 'blush', sticker = 'icon-mark-outline' }) {
  fs.rmSync(jobDir, { recursive: true, force: true });
  fs.cpSync(TEMPLATE, jobDir, { recursive: true });
  const shots = imageFiles.map((f, i) => {
    const name = `product-${i + 1}${path.extname(f) || '.jpg'}`;
    fs.copyFileSync(f, path.join(jobDir, 'assets', name));
    return `<img class="shot" src="assets/${name}" alt="" />`;
  }).join('');

  // Length follows the voice-over: voice + end card, between 12 and 30 seconds
  const END_LEN = 3;
  const body = voiceSec ? Math.max(9, Math.ceil(voiceSec + 1)) : 12;
  const D = Math.min(30, body + END_LEN);
  const END_AT = D - END_LEN;

  let audio = '';
  if (voiceFile) {
    fs.copyFileSync(voiceFile, path.join(jobDir, 'assets', 'voice.wav'));
    audio += `<audio id="voice" src="assets/voice.wav" data-start="0.4" data-duration="${(voiceSec || END_AT).toFixed(2)}" data-volume="1" data-track-index="2"></audio>`;
  }
  if (musicFile) {
    fs.copyFileSync(musicFile, path.join(jobDir, 'assets', 'music' + path.extname(musicFile)));
    audio += `<audio id="music" src="assets/music${path.extname(musicFile)}" data-start="0" data-duration="${D}" data-volume="0.18" data-fade-out="1.5" data-track-index="3"></audio>`;
  }

  const name = product.title.split('|')[0].trim();
  const html = fs.readFileSync(path.join(jobDir, 'index.html'), 'utf8')
    .replaceAll('{{D}}', String(D))
    .replaceAll('{{END_AT}}', String(END_AT))
    .replaceAll('{{END_LEN}}', String(END_LEN))
    .replaceAll('{{HOOK}}', esc(script.hook))
    .replaceAll('{{L1}}', esc(script.lines[0] || ''))
    .replaceAll('{{L2}}', esc(script.lines[1] || ''))
    .replaceAll('{{L3}}', esc(script.lines[2] || ''))
    .replaceAll('{{CTA}}', esc(script.cta))
    .replaceAll('{{NAME}}', esc(name))
    .replaceAll('{{PRICE}}', esc(fmt(product.price)))
    .replaceAll('{{OLD_PRICE}}', product.compareAt ? esc(`بدل ${fmt(product.compareAt)}`) : '')
    .replaceAll('{{OLD_PRICE_STYLE}}', product.compareAt ? '' : 'display:none')
    .replaceAll('{{AUDIO}}', audio)
    .replaceAll('{{SHOTS}}', shots)
    .replaceAll('{{STYLE}}', style)
    .replaceAll('{{STICKER}}', sticker);
  fs.writeFileSync(path.join(jobDir, 'index.html'), html);

  const out = path.join(jobDir, 'video.mp4');
  const bin = path.join(ROOT, 'node_modules', 'hyperframes', 'bin', 'hyperframes.mjs');
  execFileSync(process.execPath, [bin, 'render', jobDir, '-o', out, '--crf', '21', '--max-bitrate', '8M', '--quiet'], { stdio: 'inherit', cwd: jobDir });
  return { file: out, seconds: D };
}

/** Download the product photo. */
export async function downloadImage(url, file) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Image download ${res.status}: ${url}`);
  fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  return file;
}
