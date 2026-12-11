// Renders the template with built-in sample data. No API keys needed.
// Use it to check the design after editing template/index.html:  npm run sample
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
import { renderVideo, downloadImage } from './render.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const jobDir = path.join(ROOT, 'out', 'sample');
const tmp = path.join(ROOT, 'out', 'sample-product.jpg');
fs.mkdirSync(path.join(ROOT, 'out'), { recursive: true });

const product = {
  id: 'gid://shopify/Product/9488273178901',
  title: 'Rest Cat Apple Scented clumping cat litter | Black 5 L',
  type: 'cat litter',
  price: 85,
  compareAt: process.argv.includes('--offer') ? 100 : null,
  image: 'https://cdn.shopify.com/s/files/1/0690/9218/0245/files/696c1bbf-8b07-4a4d-a513-7a6d30c30e9c_jpg.jpg?v=1792153891',
};

const script = {
  hook: 'ريحة الليتر مالية البيت؟',
  lines: ['رمل متكتل سهل التنظيف', 'بريحة التفاح المنعشة', 'مناسب لأكتر من قطة'],
  cta: 'اطلبها دلوقتي',
};

await downloadImage(product.image, tmp);
const { file, seconds } = await renderVideo({ jobDir, product, script, imageFile: tmp });
console.log(`Sample video (${seconds}s): ${file}`);
