// Re-measure a saved run's videos with the current pixel algorithm (no re-render): node scripts/verify.mjs <run id> [--write]
// --write updates runs/<id>/run.json and the heat overlays.
import fs from 'node:fs';
import path from 'node:path';
import { measure, readFrames, writeHeat, summary } from '../lib/verify.mjs';
import { RUNS } from '../lib/run.mjs';

const [id, flag] = process.argv.slice(2);
const file = path.join(RUNS, id ?? '', 'run.json');
if (!id || !fs.existsSync(file)) throw new Error(`usage: node scripts/verify.mjs <run id> [--write]  (no ${file})`);
const run = JSON.parse(fs.readFileSync(file, 'utf8'));
if (!run.objects.every((o) => o.box)) throw new Error('this run has no object boxes (made before boxes existed); re-run it');
for (const k of ['before', 'after']) {
  const t0 = Date.now();
  const m = measure(readFrames(path.join(RUNS, id, `${k}.mp4`)), run.objects, run[k]);
  const s = summary(m);
  console.log(`${k}: trust ${s.trust.agrees}/${s.trust.agrees + s.trust.disagrees} agree, unclear ${s.trust.unclear}, unexplained ${s.background}, ${Date.now() - t0} ms; last camera ${JSON.stringify(s.shifts.at(-1))}`);
  for (const o of s.objects) console.log(`   ${o.id.padEnd(16)} ${o.status.padEnd(8)} change ${o.change.toFixed(2)} pres ${o.presence ?? "-"} zone ${o.zoneChange.toFixed(2)} onset ${o.onset ?? '-'}  ${o.verdict}`);
  if (flag === '--write') { writeHeat(m, path.join(RUNS, id, `${k}_heat.png`)); run.verify = { ...run.verify, [k]: { ...run.verify?.[k], ...s, objects: s.objects.map((o, i) => ({ ...run.verify?.[k]?.objects?.[i], ...o })) } }; }
}
if (flag === '--write') fs.writeFileSync(file, JSON.stringify(run, null, 2));
