// Zkopíruje soubory pro čtení účtenek (OCR) do public/ocr – aplikace je hostuje sama,
// nic se nestahuje z cizích serverů a po prvním použití funguje i offline.
import { cpSync, existsSync, mkdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const nm = join(root, 'node_modules');
const out = join(root, 'public', 'ocr');
mkdirSync(join(out, 'lang'), { recursive: true });
const files = [
  ['tesseract.js/dist/worker.min.js', 'worker.min.js'],
  ['tesseract.js-core/tesseract-core-lstm.wasm.js', 'tesseract-core-lstm.wasm.js'],
  ['tesseract.js-core/tesseract-core-simd-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm.js'],
  ['tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js', 'tesseract-core-relaxedsimd-lstm.wasm.js'],
  ['@tesseract.js-data/ces/4.0.0_best_int/ces.traineddata.gz', 'lang/ces.traineddata.gz'],
];
for (const [from, to] of files) {
  const src = join(nm, from);
  const dst = join(out, to);
  if (!existsSync(src)) { console.error(`Chybí ${from} – spusťte npm install.`); process.exit(1); }
  if (existsSync(dst) && statSync(dst).size === statSync(src).size) continue;
  cpSync(src, dst);
}
console.log('OCR soubory připraveny v public/ocr');
