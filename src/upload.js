import fs from 'node:fs';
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
