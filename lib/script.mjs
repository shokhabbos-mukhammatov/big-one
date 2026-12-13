// Script: the timed raw 7-key caption FastPAN2 renders. Only Outcomes from physics.predict go in.
const QUALITY = { video_quality: 'Sharp, realistic live-action with natural motion blur on fast movement.', text_logos_overlays: null, artifacts: null };
const SAY = {
  // spell out the whole path to the floor: FastPAN2 makes small objects vanish if the fall is vague
  breaks: (o) => o.kind === 'window' ? `the ${o.name} ${o.where} cracks across and part of the glass shatters, shards dropping to the floor inside`
    : `the ${o.name} ${o.where} tips over the edge, drops all the way down to the floor in plain view and shatters, leaving broken pieces visible on the floor`,
  falls: (o) => o.kind === 'ceiling' ? `several ${o.name} ${o.where} drop out of the ceiling grid onto the floor`
    : `the ${o.name} ${o.where} tips over the edge and drops all the way down to the floor in plain view, where it lies`,
  topples: (o) => `the ${o.name} ${o.where} tips over and crashes onto the floor in plain view, where it lies`,
  slides: (o) => /fridge|cooler/i.test(o.name) ? `the ${o.name} ${o.where} shudders and rocks on its base while the bottles inside rattle and clink against the glass door` : `the ${o.name} ${o.where} judders a hand's width back and forth, staying one solid piece`,
  shifts: (o) => `the ${o.name} ${o.where} jolt and judder back and forth a few centimetres with every shake`,
  rocks: (o) => `the ${o.name} ${o.where} rocks back and forth but stays upright`,
};
// FastPAN2 invents falls for anything left vague, so everything not scripted to move is named as staying put
const STILL = new Set(['stays', 'rattles']);
// falls happen once at their time; sliding/rocking/swinging lasts the whole strong shaking and is restated in every window
const FALL = new Set(['breaks', 'falls', 'topples']);
const KEEP = { slides: 'keep juddering back and forth', shifts: 'keep juddering', rocks: 'keep rocking', swings: 'keeps swinging wildly' };
// what each restraint visibly does, so the fixed room still moves like a real quake (vague wording made FastPAN2 spin objects)
// [fix match, first description, restated "throughout" phrase]
const HOLD = [
  [/rail|cord/, 'jostle, tip and clink against each other behind clear shelf-edge rails, which keep every one on its shelf', 'keep jostling behind their rails'],
  [/tray/, 'rattle and jump, and several cups tip over inside a lipped tray, whose rim keeps them on the table', 'keep rattling in the tray'],
  [/putty/, 'stay standing upright the whole time, only jiggling on bases stuck to the shelf with museum putty', 'keep jiggling upright on their putty'],
  [/glass|ceiling/, 'rattle and flex but hold this time', 'keep rattling'],
  [/hook/, 'swing and knock against the wall but stay hung on closed hooks', 'keep swinging on their hooks'],
  // 'sway hard' made FastPAN2 topple strapped shelving; state the result instead
  [/(?:)/, 'shake but stay standing in place, held to the wall by straps', 'keep shaking, strapped upright'],
];
const byHold = (kept) => HOLD.map((h) => [h, kept.filter((o) => HOLD.find(([re]) => re.test(o.fixLabel ?? '')) === h)]).filter(([, l]) => l.length);

// several items with the same fate in one window share one sentence (keeps the caption under FastPAN2's token limit)
const MANY = {
  breaks: 'tip over the edge, drop all the way down to the floor in plain view and shatter, leaving broken pieces visible on the floor',
  falls: 'tip over the edge and drop all the way down to the floor in plain view, where they lie',
  topples: 'tip over and crash onto the floor in plain view, where they lie',
};
const say = (list) => {
  const own = list.filter((o) => !MANY[o.status] || ['window', 'ceiling'].includes(o.kind));
  const shared = Object.keys(MANY).map((st) => list.filter((o) => o.status === st && !own.includes(o))).filter((l) => l.length);
  return [...own.map((o) => SAY[o.status](o)), ...shared.map((l) => (l.length === 1 ? SAY[l[0].status](l[0]) : `${l.map((o) => `the ${o.name} ${o.where}`).join(', ')} ${MANY[l[0].status]}`))];
};

const short = (name) => name.split(/\s+/).slice(0, 4).join(' ');
const VERB = { breaks: 'falls and shatters', falls: 'falls to the floor', topples: 'tips over', slides: 'slides', shifts: 'shifts', rocks: 'rocks' };
const MAX_CHARS = 5000; // FastPAN2 limit is 1536 tokens; JSON runs ~3.3 chars/token

function ev(i, a, b, desc, cam, acts = []) {
  return {
    event_index: i, time_range_sec: `${a} to ${b}`, event_description: desc,
    camera_motion: [{ time_range_sec: `${a} to ${b}`, camera_motion: cam }],
    contained_actions: [{ time_range_sec: `${a} to ${b}`, action: acts.length ? acts.join('; ') : 'The room shakes.' }],
  };
}

/**
 * scene: { video_style, lighting, perspective_view, init_frame_visual_description, subjects? }
 * person: { subject: {subject_id, display_name, subject_attribute}, action } (Drop, Cover, Hold On)
 */
export function buildCaption(scene, outcomes, { seconds = 15, person = null } = {}) {
  const long = seconds >= 10; // short clips get a 1 s calm and a 1 s tremor
  const [calm, strongStart, strongEnd] = long ? [2, 4, seconds - 2] : [1, 2, seconds - 1];
  const cuts = [strongStart];
  while (cuts.at(-1) + 3 < strongEnd) cuts.push(cuts.at(-1) + 3);
  cuts.push(strongEnd);
  const tOf = (o) => Math.min(strongEnd - 0.01, Math.max(strongStart, o.time)); // keep every outcome in the window
  const swings = outcomes.filter((o) => o.status === 'swings').map((o) => `the ${o.name} ${o.where} starts to swing`);
  const kept = outcomes.filter((o) => o.fixLabel && !FALL.has(o.status));
  const movers = outcomes.filter((o) => !o.fixLabel && SAY[o.status] && !FALL.has(o.status));
  const keeps = [...byHold(kept).map(([h, l]) => `the ${[...new Set(l.map((o) => short(o.name)))].join(', ')} ${h[2]}`),
    ...outcomes.filter((o) => !o.fixLabel && KEEP[o.status]).map((o) => `the ${short(o.name)} ${KEEP[o.status]}`)];
  const events = [ev(0, 0, calm, 'The room is calm and still; nothing moves.', ['static'])];
  const tremor = ['A strong earthquake begins: the room trembles and loose things rattle', ...swings].join('; ') + '.';
  events.push(ev(1, calm, strongStart, tremor + (person ? ` ${person.action}` : ''), ['unstable']));
  for (let k = 0; k < cuts.length - 1; k++) {
    const [a, b] = [cuts[k], cuts[k + 1]];
    const here = [...(k === 0 ? movers : []), ...outcomes.filter((o) => FALL.has(o.status) && tOf(o) >= a && tOf(o) < b)];
    const parts = say(here);
    if (k === 0) {
      parts.push(...byHold(kept).map(([h, l]) => `${l.map((o) => `the ${o.name} ${o.where}`).join(', ')} ${h[1]}`));
      const still = outcomes.filter((o) => STILL.has(o.status) && !o.fixLabel).map((o) => `the ${short(o.name)}`);
      if (still.length) parts.push(`${still.join(', ')} rattle but stay in place`);
    }
    // the camera shakes in place: a reframed or zoomed ending breaks the before/after comparison and the pixel check
    const lead = k === 0 ? 'Violent earthquake shaking: the whole room and everything in it jolts hard side to side; the camera shakes in place without zooming or panning.' : 'Violent shaking continues, the camera jolting in place.';
    // the full list once, then a short reminder: never 'stays in place' mid-quake, and the caption stays under budget
    const go = !keeps.length || k === 0 ? '' : k === 1 ? ` Throughout, ${keeps.join(', ')}.` : ' The same shaking and motions continue throughout.';
    const body = (parts.length ? ` Then ${parts.join('; then ')}.` : '') + go || ' Everything else rattles but stays in place.';
    const acts = here.map((o) => `${short(o.name)} ${VERB[o.status]}`);
    events.push(ev(events.length, a, b, lead + body, ['unstable'], acts));
  }
  events.push(ev(events.length, strongEnd, seconds, 'The shaking fades and stops; the camera settles back to exactly its starting framing; anything hanging keeps swinging gently.', ['static']));
  const cap = {
    video_style: scene.video_style,
    lighting: scene.lighting,
    perspective_view: scene.perspective_view,
    subjects_lifecycle: [...(scene.subjects ?? []), ...(person?.subject ? [person.subject] : [])],
    init_frame_visual_description: scene.init_frame_visual_description,
    events,
    quality: QUALITY,
  };
  // over budget: the frame description is the only part we can trim without losing a scripted Outcome
  const over = JSON.stringify(cap).length - MAX_CHARS;
  if (over > 0) cap.init_frame_visual_description = cap.init_frame_visual_description.slice(0, Math.max(200, cap.init_frame_visual_description.length - over - 20));
  return JSON.stringify(cap);
}
