// Backtest: real footage of a real Event. Frame 1 -> Objects -> that Event's ShakeMap at the camera -> predicted
// Hazards. What actually fell is measured from the real footage's pixels (the same algorithm that checks simulated
// clips); Claude's reading of the frames is a second opinion where the pixels are unclear. The prediction is rendered
// from the same first frame for a side-by-side.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { z } from 'zod';
import { RUNS, LOGIC } from './run.mjs';
import { shakingAt, SOURCES } from './shaking.mjs';
import { readScene, hashFile } from './scene.mjs';
import { predict } from './physics.mjs';
import { buildCaption } from './script.mjs';
import { renderClips } from './render.mjs';
import { measure, readFrames, writeHeat, summary } from './verify.mjs';
import { askJSON, imageBlock } from './llm.mjs';

const ff = (args) => execFileSync('ffmpeg', ['-loglevel', 'error', '-y', ...args]);
const duration = (f) => +execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]).toString().trim();
const Actual = z.object({
  objects: z.array(z.object({ id: z.string(), fell: z.boolean(), note: z.string() })),
  shakingVisible: z.boolean().describe('is the shaking itself visible in these frames (camera or room moving)?'),
});

/** video: real clip; start: second where shaking starts; source: an Event key in SOURCES; site: camera { lat, lon, label }. */
export async function backtest({ video, start = 0, source, site, credit, intensity = true, emit = () => {} }) {
  // the first (blind) Callao run used mechanics only and has no `rule` field; later runs say which rule they used
  const rule = intensity ? 'mechanics + intensity check (added after the blind test)' : 'mechanics only (blind)';
  const id = 'bt-' + crypto.createHash('sha1').update(hashFile(video)).update(LOGIC).update(JSON.stringify([start, source, site.lat, site.lon, rule])).digest('hex').slice(0, 9);
  const dir = path.join(RUNS, id), file = path.join(dir, 'backtest.json');
  if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'));
  fs.mkdirSync(dir, { recursive: true });
  const len = Math.min(15, Math.max(5, Math.floor(duration(video) - start)));
  const seconds = len >= 13 ? 15 : len >= 8 ? 10 : 5;
  // the real clip, cut to the simulated length, and its first frame cropped to FastPAN2's 16:9 frame
  ff(['-ss', String(start), '-i', video, '-t', String(seconds), '-an', '-vf', 'scale=1248:704:force_original_aspect_ratio=increase,crop=1248:704', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', path.join(dir, 'real.mp4')]);
  const frame = path.join(dir, 'frame1.png');
  ff(['-i', path.join(dir, 'real.mp4'), '-frames:v', '1', frame]);

  emit('shaking', `Reading the USGS ShakeMap of ${SOURCES[source].short} at the camera`);
  const shaking = await shakingAt({ lat: site.lat, lon: site.lon, source });
  emit('scene', 'Finding objects in the first frame');
  const { objects, scene } = await readScene(frame);
  const predicted = predict(objects, shaking, { secs: seconds, intensity });

  emit('actual', 'Watching the real footage for what actually fell');
  const times = [0, 0.33, 0.66, 0.98].map((f) => Math.round(f * seconds * 10) / 10);
  const frames = times.map((t, i) => { const f = path.join(dir, `real_${i}.jpg`); ff(['-ss', String(t), '-i', path.join(dir, 'real.mp4'), '-frames:v', '1', '-vf', 'scale=624:-1', f]); return f; });
  const watched = await askJSON({
    system: 'You label real earthquake footage. For each listed object, say whether it fell, toppled, broke or slid off its surface during the clip. Compare the first frame with the later frames. Be strict and literal.',
    effort: 'medium', schema: Actual,
    content: [
      ...frames.flatMap((f, i) => [{ type: 'text', text: `Real footage at ${times[i]} s:` }, imageBlock(f)]),
      { type: 'text', text: `Objects:\n${objects.map((o) => `- ${o.id}: ${o.name} ${o.where}`).join('\n')}` },
    ],
  });
  const claude = new Map((watched?.objects ?? []).map((o) => [o.id, o]));

  // ground truth from the pixels first: the same measuring algorithm as for simulated clips, on the real footage
  emit('actual', 'Measuring the real footage frame by frame');
  const real = measure(readFrames(path.join(dir, 'real.mp4')), objects, predicted);
  writeHeat(real, path.join(dir, 'real_heat.png'));
  const seen = new Map(real.objects.map((o) => [o.id, o]));

  const rows = predicted.map((p) => {
    const px = seen.get(p.id), c = claude.get(p.id);
    // fell: gone from its place, or debris landed in its fall zone (a row losing a few bottles); stayed: there, no debris
    const byPixels = !px ? null : px.observed === 'gone' || px.debris ? true : px.observed === 'there' ? false : null;
    const actual = byPixels ?? c?.fell ?? null;
    return {
      id: p.id, name: p.name, where: p.where, predicted: p.futures > 0, futures: p.futures, status: p.status, reason: p.reason,
      actual, actualBy: byPixels != null ? 'pixels' : c ? 'claude' : null,
      pixels: px ? { observed: px.observed, debris: px.debris, presence: px.presence, change: px.change, zoneChange: px.zoneChange, onset: px.onset } : null,
      claude: c ? { fell: c.fell, note: c.note } : null, note: c?.note ?? '',
    };
  });
  const both = rows.filter((r) => r.actualBy === 'pixels' && r.claude);
  const labelAgreement = both.length ? both.filter((r) => r.actual === r.claude.fell).length / both.length : null;
  const score = (label) => { // precision / recall / accuracy of the predictions against one labelling of what fell
    const s = rows.map((r) => [r.predicted, label(r)]).filter(([, a]) => a != null);
    const tp = s.filter(([p, a]) => p && a).length, fp = s.filter(([p, a]) => p && !a).length;
    const fn = s.filter(([p, a]) => !p && a).length, tn = s.filter(([p, a]) => !p && !a).length;
    return { tp, fp, fn, tn, n: s.length, precision: tp + fp ? tp / (tp + fp) : null, recall: tp + fn ? tp / (tp + fn) : null, accuracy: s.length ? (tp + tn) / s.length : null };
  };
  const metrics = score((r) => r.actual);                    // pixels first, Claude where the pixels are unclear
  const metricsClaude = score((r) => r.claude?.fell ?? null); // Claude's reading alone, as a cross-check

  emit('render', 'Rendering the prediction from the same first frame');
  const caption = buildCaption(scene, predicted, { seconds });
  const clips = await renderClips(frame, caption, { seconds, seeds: [7, 21] });
  const ranked = await Promise.all(clips.map(async (c) => {
    const m = measure(readFrames(c.mp4), objects, predicted);
    return { ...c, m, rank: (m.trust.score ?? 0.5) - 2 * m.background };
  }));
  ranked.sort((a, b) => b.rank - a.rank);
  fs.copyFileSync(ranked[0].mp4, path.join(dir, 'sim.mp4'));
  writeHeat(ranked[0].m, path.join(dir, 'sim_heat.png'));

  const out = {
    id, createdAt: new Date().toISOString(), rule, video: hashFile(video), source, sourceLabel: SOURCES[source].label, site, start, seconds, credit, shaking,
    objects: objects.map(({ id: oid, name, where, kind, box, floorY }) => ({ id: oid, name, where, kind, box, floorY })),
    rows, metrics, metricsClaude, labelAgreement, verifyReal: summary(real), verifySim: summary(ranked[0].m), shakingVisible: watched?.shakingVisible ?? null, caption,
  };
  fs.writeFileSync(file, JSON.stringify(out, null, 2));
  emit('done', `precision ${metrics.precision?.toFixed(2)} recall ${metrics.recall?.toFixed(2)} on ${metrics.n} objects`, out);
  return out;
}
