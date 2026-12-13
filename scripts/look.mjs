// Look at the front page the way a visitor does: real browser, hero videos paused at set seconds.
// node scripts/look.mjs [url] [outDir] [pos%]   (pos 50 = split; 0 = only the after-fixes video; 100 = only as-is)
import { chromium } from 'playwright-core';
import fs from 'node:fs';

const [url = 'http://localhost:5174/', out = 'cache/look', pos = '50'] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'msedge' });
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
await page.goto(url, { waitUntil: 'networkidle' });
await page.waitForFunction(() => [...document.querySelectorAll('.compare video')].every((v) => v.readyState >= 2));
await page.waitForTimeout(3500); // let the intro sweep finish
const hero = page.locator('.compare');
for (const t of [0, 3, 5, 7, 9, 11, 13, 15]) {
  await page.evaluate(async ({ t, pos }) => {
    const c = document.querySelector('.compare');
    c.style.setProperty('--pos', `${pos}%`);
    await Promise.all([...c.querySelectorAll('video')].map((v) => new Promise((r) => {
      v.pause(); v.addEventListener('seeked', r, { once: true }); v.currentTime = Math.min(t, v.duration - 0.05);
    })));
  }, { t, pos });
  await hero.screenshot({ path: `${out}/hero_${pos}_${String(t).padStart(2, '0')}s.png` });
}
await page.screenshot({ path: `${out}/page.png`, fullPage: true });
console.log('saved to', out);
await browser.close();
