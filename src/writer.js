import fs from 'node:fs';
import { config } from './config.js';
import { withModels } from './gemini.js';
import { HOOKS } from './creative.js';
import { classify } from './variety.js';
import { healthCategory, approvedClaims, goodHashtag } from './checks.js';

const claims = JSON.parse(fs.readFileSync(new URL('../data/claims.json', import.meta.url), 'utf8'));

const SCHEMA = {
  type: 'object',
  properties: {
    hook: { type: 'string', description: 'First words on screen, max 8 words' },
    lines: { type: 'array', items: { type: 'string' }, minItems: 3, maxItems: 3, description: '3 short benefit lines, max 9 words each' },
    cta: { type: 'string', description: 'Call to action, max 5 words' },
    voiceover: { type: 'string', description: 'Spoken script, 30 to 45 words' },
    caption: { type: 'string', description: 'Post caption body, 2 to 4 short lines, no hashtags' },
    hashtags: { type: 'array', items: { type: 'string' }, minItems: 4, maxItems: 8 },
  },
  required: ['hook', 'lines', 'cta', 'voiceover', 'caption', 'hashtags'],
};

function buildPrompt(p, hookStyle, feedback = []) {
  const isHealth = Boolean(healthCategory(p));
  const approved = approvedClaims(p);
  return `أنت كاتب إعلانات لمتجر PetFriend في مصر (مستلزمات قطط وكلاب، وعنده عيادة بيطرية).
اكتب سكريبت فيديو ريلز قصير (15 ثانية) بالعامية المصرية للمنتج ده:

- اسم المنتج: ${p.title}
- النوع: ${p.type || 'غير محدد'}
- الماركة: ${p.vendor || 'غير محددة'}
${p.compareAt ? '- عليه خصم دلوقتي' : ''}

القواعد:
- hook: جملة تشد في أول ثانيتين، 8 كلمات بالكتير و**35 حرف بالكتير** (بالمسافات). ${HOOKS[hookStyle] || HOOKS.question}
- خلّي الـ voiceover يمشي بنفس أسلوب الـ hook، وبلاش تبدأ بـ "هل" أو "يا" كل مرة.
- lines: 3 مميزات قصيرة، كل واحدة 9 كلمات و**45 حرف بالكتير**، عملية ومن اسم المنتج ونوعه بس. متخترعش مواصفات مش مذكورة.
- cta: دعوة للشراء من 2 لـ 3 كلمات و**20 حرف بالكتير**، زي: "اطلبه دلوقتي" أو "متاح على الموقع".
- voiceover: النص اللي هيتقري بصوت، من 30 لـ 45 كلمة، عامية مصرية طبيعية، من غير أرقام ولا أسعار.
- caption: كابشن البوست، من 2 لـ 4 سطور قصيرة، وآخر سطر بالظبط: "اطلب دلوقتي من اللينك في البايو 🛒". من غير هاشتاجات.
- hashtags: من 4 لـ 8 هاشتاجات، أولهم #PetFriend، ومن غير مسافات جوه الهاشتاج.
- كل خانة فيها النص النهائي بس: من غير تفكير أو تصحيح أو أكواد، ومن غير كلام إنجليزي غير اسم المنتج والماركة.
- ممنوع تكتب أي سعر أو رقم خصم: السعر بيتحط أوتوماتيك من المتجر.
${isHealth
    ? `- ده منتج صحي/بيطري: ممنوع أي ادعاء علاجي. مسموح بس بالجمل دي أو معناها: ${approved.join(' | ') || 'لا شيء — اتكلم عن سهولة الاستخدام والمتابعة مع الطبيب البيطري'}.`
    : '- ممنوع أي ادعاءات صحية أو طبية.'}
- ممنوع الكلمات دي: ${claims.blocked.join('، ')}.

${feedback.length ? `\nالمحاولة اللي فاتت اترفضت للأسباب دي، صلّحها:\n- ${feedback.join('\n- ')}\n` : ''}
رجّع JSON بس بالمفاتيح: hook, lines, cta, voiceover, caption, hashtags.`;
}

async function geminiWrite(prompt) {
  const { geminiModel, geminiFallbacks } = config.writer;
  return withModels('Gemini text', [geminiModel, ...geminiFallbacks], model => geminiWriteWith(prompt, model));
}

async function geminiWriteWith(prompt, model) {
  // responseJsonSchema is the current field (standard JSON Schema). Older API versions only
  // know responseSchema, so fall back to it if the first shape is rejected.
  try {
    return await geminiCall(prompt, model, 'responseJsonSchema');
  } catch (err) {
    if (!/^Gemini 400/.test(err.message)) throw err;
    console.log(`  Gemini rejected responseJsonSchema, retrying with responseSchema (${err.message.slice(0, 120)})`);
    return geminiCall(prompt, model, 'responseSchema');
  }
}

async function geminiCall(prompt, model, schemaField) {
  const { geminiKey } = config.writer;
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': geminiKey() },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.9, responseMimeType: 'application/json', [schemaField]: SCHEMA },
      }),
    },
  );
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Gemini ${res.status}: ${JSON.stringify(body.error || body).slice(0, 400)}`);
  const cand = body.candidates?.[0];
  // Skip thought parts; only the answer text is JSON
  const text = cand?.content?.parts?.filter(x => !x.thought).map(x => x.text || '').join('') || '';
  if (!text) throw new Error(`Gemini returned no text (finishReason ${cand?.finishReason || body.promptFeedback?.blockReason || 'unknown'})`);
  return parseJson(text);
}

/** The model answered, but not with a usable script. Worth asking again. */
export class BadReply extends Error {}

/** JSON from a model reply, tolerating ```json fences or text around it. */
function parseJson(text) {
  try { return JSON.parse(text); } catch {}
  const start = text.indexOf('{'), end = text.lastIndexOf('}');
  if (start < 0 || end < start) throw new BadReply(`model reply is not JSON: ${text.slice(0, 200)}`);
  try { return JSON.parse(text.slice(start, end + 1)); }
  catch (err) { throw new BadReply(`model reply is not valid JSON: ${err.message}`); }
}

async function claudeWrite(prompt) {
  const { claudeKey, claudeModel } = config.writer;
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-api-key': claudeKey(), 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({
      model: claudeModel,
      max_tokens: 1200,
      messages: [{ role: 'user', content: prompt + '\nرجّع JSON صالح فقط من غير أي كلام قبله أو بعده.' }],
    }),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(`Claude ${res.status}: ${JSON.stringify(body.error || body).slice(0, 400)}`);
  const text = body.content?.map(c => c.text || '').join('') || '';
  return parseJson(text);
}

/** Script for one product. Prices are added by code, never by the AI. */
export async function writeScript(product, hookStyle = 'question', feedback = []) {
  const prompt = buildPrompt(product, hookStyle, feedback);
  const raw = config.writer.provider === 'claude' ? await claudeWrite(prompt) : await geminiWrite(prompt);
  return normalize(raw, product);
}

// Used when the AI's hashtags are thrown out
const SAFE_TAGS = {
  cat: ['#قطط', '#مستلزمات_قطط', '#رعاية_القطط', '#حيوانات_أليفة'],
  dog: ['#كلاب', '#مستلزمات_كلاب', '#رعاية_الكلاب', '#حيوانات_أليفة'],
  both: ['#قطط', '#كلاب', '#حيوانات_أليفة', '#مستلزمات_حيوانات'],
};

/** Tidy the AI's script. Broken hashtags are dropped; broken text is left for checkScript to reject. */
export function normalize(s, product) {
  const clean = t => String(t || '').replace(/\s+/g, ' ').trim();
  const list = v => (Array.isArray(v) ? v : []);
  const tags = list(s.hashtags)
    .map(t => '#' + String(t).replace(/^#+/, '').replace(/\s+/g, '_'))
    .filter(t => goodHashtag(t) && !/^#petfriend$/i.test(t));
  if (tags.length < 3) tags.push(...SAFE_TAGS[classify(product).pet]);
  return {
    hook: clean(s.hook),
    lines: list(s.lines).slice(0, 3).map(clean),
    cta: clean(s.cta).length <= 25 ? clean(s.cta) : 'اطلبه دلوقتي',
    voiceover: clean(s.voiceover),
    // Hashtags are added after the price, so any inside the body are removed
    caption: String(s.caption || '').replace(/\\n/g, '\n').replace(/#[\p{L}\p{M}\p{N}_]+/gu, '')
      .replace(/[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n').trim(),
    hashtags: ['#PetFriend', ...new Set(tags)].slice(0, 8),
  };
}

/** Final post caption: AI body + price (and near expiry) from Shopify + hashtags. */
export function buildCaption(script, product) {
  const price = product.compareAt
    ? `💰 السعر: ${fmt(product.price)} جنيه بدل ${fmt(product.compareAt)}`
    : `💰 السعر: ${fmt(product.price)} جنيه`;
  const facts = [price];
  // Near-expiry stock is sold cheaper for that reason, so the buyer is told the date (from Shopify)
  if (product.expiry && (product.tags || []).includes('expiry_near')) {
    const [y, m] = product.expiry.split('-');
    facts.push(`📅 الصلاحية لحد ${Number(m)}/${y}`);
  }
  const body = script.caption.split('\n');
  const ctaIdx = body.findIndex(l => /اللينك في البايو/.test(l));
  if (ctaIdx >= 0) body.splice(ctaIdx, 0, ...facts);
  else body.push(...facts);
  return body.join('\n') + '\n\n' + script.hashtags.join(' ');
}

export const fmt = n => (Number.isInteger(n) ? String(n) : n.toFixed(2));
