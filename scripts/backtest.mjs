// CLI: node --env-file=.env scripts/backtest.mjs --video <real clip> --source lima2025 --address "<camera address>" [--lat --lon=-77.1] [--start 0] [--credit "..."] [--blind]
// --blind: mechanics only (the rule before the intensity check was added)
import path from 'node:path';
import { parseArgs } from 'node:util';
import { backtest } from '../lib/backtest.mjs';
import { geocode } from '../lib/shaking.mjs';

const { values: a } = parseArgs({ options: {
  video: { type: 'string' }, source: { type: 'string', default: 'napa2014' }, address: { type: 'string' },
  lat: { type: 'string' }, lon: { type: 'string' }, label: { type: 'string' }, start: { type: 'string', default: '0' }, credit: { type: 'string', default: '' },
  blind: { type: 'boolean', default: false },
} });
if (!a.video) throw new Error('--video is required');
const site = a.address ? await geocode(a.address) : { lat: +a.lat, lon: +a.lon, label: a.label ?? `${a.lat}, ${a.lon}` };
if (!site || Number.isNaN(site.lat)) throw new Error('need --address or --lat/--lon for the camera');
const t0 = Date.now();
const out = await backtest({ video: path.resolve(a.video), start: +a.start, source: a.source, site, credit: a.credit, intensity: !a.blind,
  emit: (s, m) => console.log(`[${((Date.now() - t0) / 1000).toFixed(0)}s] ${s}: ${m}`) });
console.log(`${out.rule}\nshaking at camera: PGA ${out.shaking.pga.toFixed(2)} g, PGV ${out.shaking.pgv.toFixed(0)} cm/s, MMI ${out.shaking.mmi.toFixed(1)}`);
for (const r of out.rows) console.log(`  pred ${r.predicted ? 'FALL' : 'stay'} (${r.futures}/3)  real ${r.actual === null ? '?' : r.actual ? 'FELL' : 'stayed'} by ${r.actualBy ?? '-'}  [pixels ${r.pixels?.observed} pres ${r.pixels?.presence}; claude ${r.claude?.fell}]  ${r.name}`);
console.log('vs pixel labels', out.metrics, 'vs Claude labels', out.metricsClaude, 'pixel/Claude label agreement', out.labelAgreement, `runs/${out.id}/`);
