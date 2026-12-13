// Accessibility check of a page in a real browser with axe-core (WCAG 2.2 A/AA rules). Exit 1 on violations.
// node scripts/a11y.mjs [url]
import { chromium } from 'playwright-core';
import { createRequire } from 'node:module';

const url = process.argv[2] ?? 'http://localhost:5174/';
const browser = await chromium.launch({ channel: 'msedge' });
const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
await page.goto(url, { waitUntil: 'load' });
await page.waitForTimeout(1500); // videos keep streaming, so wait for load plus a moment, not network idle
await page.addScriptTag({ path: createRequire(import.meta.url).resolve('axe-core/axe.min.js') });
const r = await page.evaluate(() => window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa', 'best-practice'] }));
for (const v of r.violations) {
  console.log(`${v.impact.padEnd(8)} ${v.id}: ${v.help} (${v.nodes.length})`);
  for (const n of v.nodes.slice(0, 4)) console.log('   ', n.target.join(' '), '|', n.failureSummary.split('\n')[1]?.trim());
}
console.log(`${r.violations.length} rule(s) violated, ${r.passes.length} passed`);
await browser.close();
process.exit(r.violations.length ? 1 : 0);
