// Vygeneruje PNG ikony z public/favicon.svg (vyžaduje Playwright/Chromium).
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
// Playwright je předinstalovaný globálně nebo v projektu
const { chromium } = require('playwright');
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const svg = readFileSync(join(root, 'public/favicon.svg'), 'utf8');
const targets = [
  { file: 'pwa-192.png', size: 192, pad: 0, bg: 'transparent' },
  { file: 'pwa-512.png', size: 512, pad: 0, bg: 'transparent' },
  // maskable: obsah v bezpečné zóně (80 %), pozadí vyplněné
  { file: 'pwa-maskable-512.png', size: 512, pad: 0.1, bg: '#0a6cf0', square: true },
  // iOS: bez průhlednosti, iOS si zaoblí rohy sám
  { file: 'apple-touch-icon.png', size: 180, pad: 0, bg: '#0a6cf0', square: true },
];

const browser = await chromium.launch();
const page = await browser.newPage();
for (const t of targets) {
  const inner = t.square ? svg.replace('rx="114"', 'rx="0"') : svg;
  const p = Math.round(t.size * t.pad);
  await page.setViewportSize({ width: t.size, height: t.size });
  await page.setContent(`<html><body style="margin:0;background:${t.bg}"><div style="width:${t.size}px;height:${t.size}px;padding:${p}px;box-sizing:border-box">${inner.replace('<svg ', `<svg width="${t.size - 2 * p}" height="${t.size - 2 * p}" `)}</div></body></html>`);
  await page.screenshot({ path: join(root, 'public', t.file), omitBackground: t.bg === 'transparent' });
  console.log('✓', t.file);
}
await browser.close();
