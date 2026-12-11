// Renders the template with built-in sample data. No API keys needed.
// Use it to check the design after editing template/index.html:
//   npm run sample                  default look (blush)
//   npm run sample -- --style red   one look: blush, red, aqua or clean
//   npm run sample -- --all         all four looks
//   add --offer for the sale badge, --photo <file> to use your own photo(s) (repeatable)
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
import { renderVideo, downloadImage } from './render.js';
import { STYLES, stickerFor } from './creative.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const args = process.argv.slice(2);
const flag = name => args.includes(name);
const values = name => args.flatMap((a, i) => (a === name && args[i + 1] ? [args[i + 1]] : []));
fs.mkdirSync(path.join(ROOT, 'out'), { recursive: true });

const product = {
  id: 'gid://shopify/Product/9488273178901',
  title: 'Rest Cat Apple Scented clumping cat litter | Black 5 L',
  type: 'cat litter',
  price: 85,
  compareAt: flag('--offer') ? 100 : null,
  image: 'https://cdn.shopify.com/s/files/1/0690/9218/0245/files/696c1bbf-8b07-4a4d-a513-7a6d30c30e9c_jpg.jpg?v=1792153891',
};

const script = {
  hook: 'ريحة الليتر مالية البيت؟',
  lines: ['رمل متكتل سهل التنظيف', 'بريحة التفاح المنعشة', 'مناسب لأكتر من قطة'],
  cta: 'اطلبها دلوقتي',
};

let imageFiles = values('--photo').map(f => path.resolve(f));
if (!imageFiles.length) {
  const tmp = path.join(ROOT, 'out', 'sample-product.jpg');
  await downloadImage(product.image, tmp);
  imageFiles = [tmp];
}

const styles = flag('--all') ? STYLES : [values('--style')[0] || 'blush'];
for (const style of styles) {
  const jobDir = path.join(ROOT, 'out', styles.length > 1 ? `sample-${style}` : 'sample');
  const { file, seconds } = await renderVideo({ jobDir, product, script, imageFiles, style, sticker: stickerFor(product) });
  console.log(`Sample video, ${style} (${seconds}s): ${file}`);
}
