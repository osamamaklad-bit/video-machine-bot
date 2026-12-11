import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { config } from './config.js';
import { withModels } from './gemini.js';

const STYLE = 'Egyptian Arabic, warm, friendly and excited, a bit fast, like an Instagram Reels ad';
const LEGACY_PREFIX = 'اقرأ النص ده بالعامية المصرية، بنبرة ودودة ومتحمسة وسريعة شوية زي إعلانات الريلز:\n';

/** Egyptian Arabic voice-over with Gemini TTS, saved as WAV. Returns its length in seconds. */
export async function makeVoice(text, outFile) {
  const { model, fallbacks, voiceName } = config.voice;
  // Gemini 3.8 TTS reads `text` word for word and takes delivery from speech_metadata.style.
  // Older TTS models use prebuiltVoiceConfig and take the style as a spoken-instruction prefix.
  const current = {
    contents: [{ role: 'user', parts: [{ text, speech_metadata: { style: STYLE } }] }],
    generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { voice: voiceName } } },
  };
  const legacy = {
    contents: [{ role: 'user', parts: [{ text: LEGACY_PREFIX + text }] }],
    generationConfig: {
      responseModalities: ['AUDIO'],
      speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName } } },
    },
  };

  const body = await withModels('Gemini TTS', [model, ...fallbacks], async m => {
    try {
      return await ttsCall(m, current);
    } catch (err) {
      if (!/^Gemini TTS 400/.test(err.message)) throw err;
      console.log(`  ${m} rejected the new request shape, retrying the older one (${err.message.slice(0, 120)})`);
      return ttsCall(m, legacy);
    }
  });
  const part = body.candidates?.[0]?.content?.parts?.find(p => p.inlineData);
  if (!part) throw new Error(`Gemini TTS returned no audio (finishReason ${body.candidates?.[0]?.finishReason || 'unknown'})`);

  const data = Buffer.from(part.inlineData.data, 'base64');
  const mime = part.inlineData.mimeType || '';
  if (data.subarray(0, 4).toString('latin1') === 'RIFF') {
    fs.writeFileSync(outFile, data);                       // already a WAV file
  } else {
    const rate = Number((mime.match(/rate=(\d+)/) || [])[1] || 24000); // raw 16-bit mono PCM
    fs.writeFileSync(outFile, wav(data, rate));
  }
  return duration(outFile);
}

async function ttsCall(model, payload) {
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': config.writer.geminiKey() },
    body: JSON.stringify(payload),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Gemini TTS ${res.status}: ${JSON.stringify(body.error || body).slice(0, 400)}`);
  return body;
}

function wav(pcm, rate) {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVE', 8);
  h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}

export function duration(file) {
  const out = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]);
  return Number(String(out).trim());
}
