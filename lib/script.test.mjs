import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCaption } from './script.mjs';

const scene = { video_style: 'Live-action, one continuous shot.', lighting: 'Daylight.', perspective_view: 'Eye level.', init_frame_visual_description: 'A coffee shop with shelves.' };
const outs = [
  { name: 'glass growler', where: 'on the top shelf', status: 'breaks', time: 6 },
  { name: 'coffee bags', where: 'on the middle shelf', status: 'falls', time: 11.5 },
  { name: 'pendant lamp', where: 'by the window', status: 'swings', time: 4 },
  { name: 'glass jar', where: 'on the top shelf', status: 'stays', fixLabel: 'museum putty under the item', time: 9 },
];

test('caption has the 7 keys, contiguous events summing to seconds, and every scripted outcome', () => {
  for (const seconds of [5, 12, 15, 20]) {
    const s = buildCaption(scene, outs, { seconds });
    assert.ok(Buffer.byteLength(s) < 16 * 1024);
    const c = JSON.parse(s);
    assert.deepEqual(Object.keys(c), ['video_style', 'lighting', 'perspective_view', 'subjects_lifecycle', 'init_frame_visual_description', 'events', 'quality']);
    let t = 0;
    for (const e of c.events) {
      const [a, b] = e.time_range_sec.split(' to ').map(Number);
      assert.equal(a, t); assert.ok(b > a); t = b;
    }
    assert.equal(t, seconds);
    const text = c.events.map((e) => e.event_description).join(' ');
    if (seconds >= 12) for (const k of ['growler', 'coffee bags', 'swing', 'stuck to the shelf with museum putty']) assert.ok(text.includes(k), `${seconds}s missing ${k}`);
  }
});

test('a person gets the Drop, Cover, Hold On action and a subject entry', () => {
  const person = { subject: { subject_id: '<|Subject1|>', display_name: 'man', subject_attribute: 'a man' }, action: '<|Subject1|> drops, covers and holds on.' };
  const c = JSON.parse(buildCaption(scene, outs, { seconds: 15, person }));
  assert.equal(c.subjects_lifecycle.length, 1);
  assert.ok(c.events[1].event_description.includes('drops, covers'));
});

test('ongoing motion is restated in every strong window, so the room never calms mid-quake', () => {
  const c = JSON.parse(buildCaption(scene, outs, { seconds: 15 }));
  const strong = c.events.slice(2, -1);
  assert.ok(strong.length >= 2);
  for (const e of strong.slice(1)) assert.ok(/Throughout|continue throughout/.test(e.event_description) && !e.event_description.includes('stays in place'), e.event_description);
});
