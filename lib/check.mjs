// Check: did each scripted Outcome actually show up in the Clip, and did anything vanish?
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { z } from 'zod';
import { askJSON, imageBlock } from './llm.mjs';

const Verdict = z.object({
  events: z.array(z.object({ id: z.string(), shown: z.boolean(), note: z.string() })),
  vanished: z.array(z.string()).describe('objects or people that disappear between frames instead of moving or falling'),
});
const SHOWN = new Set(['topples', 'falls', 'breaks', 'slides']);

function frameAt(mp4, t, out) {
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-ss', String(t), '-i', mp4, '-frames:v', '1', '-vf', 'scale=624:-1', out]);
  return out;
}

/** { shown: [{id, shown, note}], vanished: [], score } ; score 1 = every scripted outcome visible, nothing vanished. */
export async function checkClip(clip, outcomes, { seconds = 15 } = {}) {
  const cacheFile = path.join(clip.dir, 'check.json');
  if (fs.existsSync(cacheFile)) return JSON.parse(fs.readFileSync(cacheFile, 'utf8'));
  const expected = outcomes.filter((o) => SHOWN.has(o.status) || o.fixLabel);
  const times = [0, Math.round(seconds * 0.45), seconds - 0.5];
  const frames = times.map((t, i) => frameAt(clip.mp4, t, path.join(clip.dir, `check_${i}.jpg`)));
  const list = expected.map((o) => `- ${o.id}: the ${o.name} ${o.where} should ${o.fixLabel && !SHOWN.has(o.status) ? 'stay in place' : o.status === 'slides' ? 'have slid' : 'have fallen or tipped over'}`).join('\n');
  const v = await askJSON({
    system: 'You check simulated earthquake videos. Compare the first frame with later frames. Be strict: only mark shown=true if you can see it.',
    effort: 'low', schema: Verdict,
    content: [
      ...frames.flatMap((f, i) => [{ type: 'text', text: `Frame at ${times[i]} s:` }, imageBlock(f)]),
      { type: 'text', text: `Expected by the end:\n${list || '- nothing should move much'}\nFor each id, was it shown? Also list anything that vanished.` },
    ],
  });
  const res = v
    ? { shown: v.events, vanished: v.vanished, score: (v.events.filter((e) => e.shown).length / Math.max(1, expected.length)) - 0.25 * v.vanished.length }
    : { shown: [], vanished: [], score: 0, unchecked: true };
  fs.writeFileSync(cacheFile, JSON.stringify(res, null, 2));
  return res;
}
