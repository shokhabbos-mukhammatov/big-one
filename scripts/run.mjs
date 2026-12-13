// CLI: npm run run -- --image presets/redbay.png --site venue --source sanandreas [--floor 1/1] [--seconds 15] [--seeds 7,21] [--address "..."]
import path from 'node:path';
import { parseArgs } from 'node:util';
import { simulate } from '../lib/run.mjs';
import { SITES, geocode } from '../lib/shaking.mjs';

const { values: a } = parseArgs({ options: {
  image: { type: 'string', default: 'presets/redbay.png' }, site: { type: 'string', default: 'venue' }, address: { type: 'string' },
  source: { type: 'string', default: 'sanandreas' }, floor: { type: 'string', default: '1/1' }, seconds: { type: 'string', default: '15' },
  seeds: { type: 'string', default: '7,21' },
} });
const site = a.address ? await geocode(a.address) : SITES[a.site];
if (!site) throw new Error(`no site for ${a.address ?? a.site}`);
const [n, of] = a.floor.split('/').map(Number);
const t0 = Date.now();
const run = await simulate({
  image: path.resolve(a.image), site, source: a.source, floor: { n, of }, seconds: +a.seconds, seeds: a.seeds.split(',').map(Number),
  emit: (stage, msg) => console.log(`[${((Date.now() - t0) / 1000).toFixed(0)}s] ${stage}: ${msg}`),
});
for (const o of run.before) console.log(`  ${o.status.padEnd(8)} ${o.futures}/3  ${o.name} ${o.where}  (${o.reason})`);
console.log('fixes:', run.plan.fixes.map((f) => `${f.label} [${f.where}] $${f.costLow}-${f.costHigh}`).join('; '));
console.log('clip scores before:', run.clips.before.map((c) => c.score), 'after:', run.clips.after.map((c) => c.score));
console.log(`runs/${run.id}/`);
