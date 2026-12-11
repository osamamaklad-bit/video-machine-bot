import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { config } from './config.js';

/** Egyptian Arabic voice-over with Gemini TTS, saved as WAV. Returns its length in seconds. */
export async function makeVoice(text, outFile) {
  const { model, voiceName } = config.voice;
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': config.writer.geminiKey() },
    body: JSON.stringify({
      contents: [{ parts: [{ text: `اقرأ النص ده بالعامية المصرية، بنبرة ودودة ومتحمسة وسريعة شوية زي إعلانات الريلز:\n${text}` }] }],
      generationConfig: {
        responseModalities: ['AUDIO'],
        speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName } } },
      },
    }),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(`Gemini TTS ${res.status}: ${JSON.stringify(body.error || body).slice(0, 400)}`);
  const part = body.candidates?.[0]?.content?.parts?.find(p => p.inlineData);
  if (!part) throw new Error('Gemini TTS returned no audio');

  const pcm = Buffer.from(part.inlineData.data, 'base64');
  const rate = Number((part.inlineData.mimeType.match(/rate=(\d+)/) || [])[1] || 24000);
  fs.writeFileSync(outFile, wav(pcm, rate));
  return duration(outFile);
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
