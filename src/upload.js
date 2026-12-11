import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.js';

/**
 * Send the MP4 to the Apps Script receiver, which saves it in the "ريلز" Drive folder
 * with the caption as the file description. Your posting script picks it up from there.
 */
export async function uploadToDrive({ file, name, description }) {
  const res = await fetch(config.output.receiverUrl(), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      secret: config.output.receiverSecret(),
      name,
      description,
      mimeType: 'video/mp4',
      data: fs.readFileSync(file).toString('base64'),
    }),
    redirect: 'follow',
  });
  const text = await res.text();
  let body;
  try { body = JSON.parse(text); } catch { throw new Error(`Receiver returned non-JSON (${res.status}): ${text.slice(0, 200)}`); }
  if (!body.ok) throw new Error(`Receiver error: ${body.error}`);
  return body; // { ok, id, url, existed }
}

/**
 * Copy the MP4 into the "ريلز" folder synced by Google Drive for desktop, with the caption in a
 * .txt file of the same name. The caption goes first, so it's there when the video appears.
 */
export function saveToLocalDrive({ file, name, description }) {
  const dir = config.output.reelsDir();
  if (!fs.existsSync(dir)) throw new Error(`REELS_LOCAL_DIR not found: ${dir}. Check the path to the "ريلز" folder in Google Drive on this PC.`);
  const safe = name.replace(/[\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim();
  const video = path.join(dir, safe);
  const txt = video.replace(/\.mp4$/i, '') + '.txt';
  if (fs.existsSync(video)) return { ok: true, existed: true, url: video };
  fs.writeFileSync(txt, description, 'utf8');
  const tmp = video + '.part';
  fs.copyFileSync(file, tmp);
  fs.renameSync(tmp, video);
  return { ok: true, existed: false, url: video };
}
