'use strict';
/**
 * Gera os ícones PNG da extensão (16, 32, 48, 128 px) renderizando um SVG
 * no Chromium do Playwright. Uso: npm run icons
 */
const path = require('path');
const { chromium } = require('playwright');

const SVG = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
  <rect x="4" y="4" width="120" height="120" rx="26" fill="#17365d"/>
  <rect x="26" y="24" width="64" height="80" rx="8" fill="#ffffff"/>
  <rect x="36" y="40" width="44" height="7" rx="3.5" fill="#9fb6d3"/>
  <rect x="36" y="56" width="44" height="7" rx="3.5" fill="#9fb6d3"/>
  <rect x="36" y="72" width="28" height="7" rx="3.5" fill="#9fb6d3"/>
  <circle cx="92" cy="92" r="24" fill="#1d7a46" stroke="#ffffff" stroke-width="6"/>
  <path d="M80 92 l8 8 l16 -17" fill="none" stroke="#ffffff" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  for (const tam of [16, 32, 48, 128]) {
    await page.setViewportSize({ width: tam, height: tam });
    await page.setContent(`<html><body style="margin:0;background:transparent">${SVG.replace('<svg ', `<svg width="${tam}" height="${tam}" `)}</body></html>`);
    await page.screenshot({ path: path.join(__dirname, '..', 'extension', 'icons', `icone-${tam}.png`), omitBackground: true });
  }
  await browser.close();
  console.log('Ícones gerados em extension/icons/');
})();
