// A Run: Room + Site + Source -> Shaking -> Objects -> Outcomes (before/after Fixes) -> Scripts -> Clips -> Checks.
// Writes runs/<id>/run.json and the chosen before.mp4 / after.mp4. Same inputs -> same id -> served from disk.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { shakingAt, SOURCES } from './shaking.mjs';
import { readScene, hashFile } from './scene.mjs';
import { predict, suggestFixes, applyFixes, flags } from './physics.mjs';
import { buildCaption } from './script.mjs';
import { renderClips } from './render.mjs';
import { checkClip } from './check.mjs';
import { measure, readFrames, writeHeat, summary } from './verify.mjs';
import { execFileSync } from 'node:child_process';

export const RUNS = fileURLToPath(new URL('../runs/', import.meta.url));
const DCHO = 'Everyone in the room stays where they are and in view: they drop low, cover their head and neck with their arms and hold on until the shaking stops.';

// rule, script, scene or verification changes give new run ids, so old runs stay on disk and are never served stale
export const LOGIC = ['physics.mjs', 'script.mjs', 'scene.mjs', 'verify.mjs', '../data/fixes.json'].map((f) => fs.readFileSync(new URL(f, import.meta.url))).join('');
export function runId({ image, site, source, floor, seconds, seeds }) {
  return crypto.createHash('sha1').update(LOGIC).update(hashFile(image)).update(JSON.stringify([site.lat, site.lon, source, floor, seconds, seeds])).digest('hex').slice(0, 12);
}

/** Crop/scale any photo to FastPAN2's 1248x704 frame, so the photo, the object boxes and the video share coordinates. */
export function normalizeRoom(image, out) {
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', image, '-vf', 'scale=1248:704:force_original_aspect_ratio=increase,crop=1248:704', '-frames:v', '1', out]);
  return out;
}

// how much a measured clip can be trusted: share of objects whose pixels agree with the physics, minus unexplained change
// a camera that ends zoomed or shifted away from the photo's framing makes a poor before/after pair
const reframed = (m) => { const [s, dx, dy] = m.shifts.at(-1); return 5 * Math.abs(s - 1) + 5 * (Math.abs(dx) + Math.abs(dy)) / m.w; };
const trustOf = (m) => (m.trust.score ?? 0.5) - 2 * m.background - reframed(m);

/** Measure every clip with the pixel algorithm (and Claude's look as a tie-break); best first. */
async function rankClips(clips, objects, outcomes, seconds) {
  const out = await Promise.all(clips.map(async (c) => {
    const m = measure(readFrames(c.mp4), objects, outcomes);
    const check = await checkClip(c, outcomes, { seconds });
    return { ...c, m, check, rank: trustOf(m) + 0.1 * check.score };
  }));
  return out.sort((a, b) => b.rank - a.rank);
}

// timing: an Object the physics says falls at t should start changing within a couple of seconds of t
function withTiming(m, outcomes) {
  const at = new Map(outcomes.map((o) => [o.id, o.time]));
  return { ...m, objects: m.objects.map((o) => ({ ...o, predictedTime: at.get(o.id) ?? null, onTime: o.expected === 'moves' && o.onset != null ? Math.abs(o.onset - at.get(o.id)) <= 2.5 : null })) };
}

/** emit(stage, message, data) gets progress; returns the run record. */
export async function simulate({ image, site, source = 'sanandreas', floor = { n: 1, of: 1 }, seconds = 15, seeds = [7, 21], emit = () => {} }) {
  const id = runId({ image, site, source, floor, seconds, seeds });
  const dir = path.join(RUNS, id), runFile = path.join(dir, 'run.json');
  if (fs.existsSync(runFile)) { const run = JSON.parse(fs.readFileSync(runFile, 'utf8')); emit('done', 'Loaded a saved run', run); return run; }
  fs.mkdirSync(dir, { recursive: true });
  image = normalizeRoom(image, path.join(dir, 'room.png'));

  emit('shaking', `Reading USGS ${SOURCES[source].short} at ${site.label}`);
  const shaking = await shakingAt({ lat: site.lat, lon: site.lon, source });
  emit('shaking', `PGA ${shaking.pga.toFixed(2)} g, PGV ${shaking.pgv.toFixed(0)} cm/s, MMI ${shaking.mmi.toFixed(1)}`, { shaking });

  emit('scene', 'Finding objects in the room');
  const { objects, scene, people } = await readScene(image);
  const objs = objects.map((o) => ({ ...o, flags: flags(o) }));
  emit('scene', `${objs.length} objects`, { objects: objs });

  const before = predict(objs, shaking, { floor, secs: seconds });
  const plan = suggestFixes(objs, before);
  const after = predict(applyFixes(objs, plan.fixes), shaking, { floor, secs: seconds });
  const hazards = (o) => o.filter((x) => x.hazard).length;
  emit('physics', `${hazards(before)} hazards before, ${hazards(after)} after fixes ($${plan.costLow}-$${plan.costHigh})`, { before, after, plan });

  const person = people.length ? { action: DCHO } : null;
  const captions = { before: buildCaption(scene, before, { seconds, person }), after: buildCaption(scene, after, { seconds, person }) };
  emit('render', `Rendering ${seeds.length * 2} clips on FastPAN2`);
  const [cb, ca] = await Promise.all([renderClips(image, captions.before, { seconds, seeds }), renderClips(image, captions.after, { seconds, seeds })]);
  emit('render', 'Clips ready; measuring them frame by frame');
  const [rb, ra] = await Promise.all([rankClips(cb, objs, before, seconds), rankClips(ca, objs, after, seconds)]);
  for (const [k, best] of [['before', rb[0]], ['after', ra[0]]]) {
    fs.copyFileSync(best.mp4, path.join(dir, `${k}.mp4`));
    writeHeat(best.m, path.join(dir, `${k}_heat.png`));
  }
  const verify = { before: withTiming(summary(rb[0].m), before), after: withTiming(summary(ra[0].m), after) };
  const t = (v) => `${v.trust.agrees}/${v.trust.agrees + v.trust.disagrees}`;
  emit('verify', `Video agrees with the physics for ${t(verify.before)} objects before and ${t(verify.after)} after`, { verify });

  const clipInfo = (list) => list.map((c) => ({ seed: c.seed, key: c.key, trust: c.m.trust, background: c.m.background, score: c.check.score, shown: c.check.shown, vanished: c.check.vanished }));
  const run = {
    id, createdAt: new Date().toISOString(), site, source, sourceLabel: SOURCES[source].label, floor, seconds,
    shaking, objects: objs, before, after, plan, people,
    counts: { before: hazards(before), after: hazards(after) },
    clips: { before: clipInfo(rb), after: clipInfo(ra) },
    verify, captions,
  };
  fs.writeFileSync(runFile, JSON.stringify(run, null, 2));
  emit('done', `Done: ${run.counts.before} hazards -> ${run.counts.after} for $${plan.costLow}-$${plan.costHigh}`, run);
  return run;
}
