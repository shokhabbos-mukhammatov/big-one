// Script: the timed raw 7-key caption FastPAN2 renders. Only Outcomes from physics.predict go in.
const QUALITY = { video_quality: 'Sharp, realistic live-action with natural motion blur on fast movement.', text_logos_overlays: null, artifacts: null };
const SAY = {
  // spell out the whole path to the floor: FastPAN2 makes small objects vanish if the fall is vague
  breaks: (o) => `the ${o.name} ${o.where} tips over the edge, drops all the way down to the floor in plain view and shatters, leaving broken pieces visible on the floor`,
  falls: (o) => `the ${o.name} ${o.where} tips over the edge and drops all the way down to the floor in plain view, where it lies`,
  topples: (o) => `the ${o.name} ${o.where} tips over and crashes onto the floor in plain view, where it lies`,
  slides: (o) => `the ${o.name} ${o.where} slide violently back and forth, bumping and jolting across the surface`,
  shifts: (o) => `the ${o.name} ${o.where} jolt and judder back and forth a few centimetres with every shake`,
  rocks: (o) => `the ${o.name} ${o.where} rocks back and forth but stays upright`,
};
// FastPAN2 invents falls for anything left vague, so everything not scripted to move is named as staying put
const STILL = new Set(['stays', 'rattles']);
// what each restraint visibly does, so the fixed room still moves like a real quake (vague wording made FastPAN2 spin objects)
const held = (o) => {
  const f = o.fixLabel ?? '';
  if (/rail|cord/.test(f)) return `the ${o.name} ${o.where} slide forward and lean hard against the clear shelf-edge rail, which stops them right at the edge; they tip back and stay on the shelf`;
  if (/putty/.test(f)) return `the ${o.name} ${o.where} wobbles and tilts on its base, which stays stuck to the shelf with museum putty; it does not spin or travel and ends upright where it started`;
  return `the ${o.name} ${o.where} sways hard with the wall but the ${f} holds it upright`;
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
  const kept = outcomes.filter((o) => o.fixLabel && !SAY[o.status]);
  const events = [ev(0, 0, calm, 'The room is calm and still; nothing moves.', ['static'])];
  const tremor = ['A strong earthquake begins: the room trembles and loose things rattle', ...swings].join('; ') + '.';
  events.push(ev(1, calm, strongStart, tremor + (person ? ` ${person.action}` : ''), ['unstable']));
  for (let k = 0; k < cuts.length - 1; k++) {
    const [a, b] = [cuts[k], cuts[k + 1]];
    const here = outcomes.filter((o) => SAY[o.status] && tOf(o) >= a && tOf(o) < b);
    const parts = here.map((o) => SAY[o.status](o));
    if (k === 0) {
      parts.push(...kept.map(held));
      const still = outcomes.filter((o) => STILL.has(o.status) && !o.fixLabel).map((o) => `the ${short(o.name)}`);
      if (still.length) parts.push(`${still.join(', ')} rattle but stay in place`);
    }
    // the camera shakes in place: a reframed or zoomed ending breaks the before/after comparison and the pixel check
    const lead = k === 0 ? 'Violent earthquake shaking: the whole room jolts hard side to side; the camera shakes in place around its starting position without zooming or panning away.' : 'The violent shaking continues, the camera still jolting in place.';
    const body = parts.length ? ` Then ${parts.join('; then ')}.` : ' Everything else rattles but stays in place.';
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
