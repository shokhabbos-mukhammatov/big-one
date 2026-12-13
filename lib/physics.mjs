// Demand vs Threshold -> Outcome for each Object, in three Futures. Terms: see CONTEXT.md.
// Sources: Housner 1963 / Ishiyama 1982 (rocking starts at g*b/h; toppling also needs velocity),
// ASCE 7-22 13.3 (floor factor Hf = 1 + 2.5 z/h; component factor C_AR), Worden 2012 (MMI sigma ~0.65),
// Engineering Toolbox friction ranges. How they are combined is our engineering judgement.
import fs from 'node:fs';

const G = 9.81;
export const FUTURES = [0.73, 1, 1.37]; // shaking x factor ~ -0.5 / 0 / +0.5 MMI (Worden 2012 slope 3.7 per log10 PGA)
export const MU = { // static friction [low, high] by base surface
  wood: [0.3, 0.5], glass: [0.3, 0.6], ceramic: [0.3, 0.6], paper: [0.2, 0.4], cardboard: [0.2, 0.4],
  rubber: [0.6, 0.85], felt: [0.05, 0.3], metal: [0.2, 0.6], plastic: [0.2, 0.4], fabric: [0.4, 0.6], stone: [0.4, 0.6],
};
const CAR = { floor: 1, table: 1, shelf: 2, wall: 2, hanging: 1, ceiling: 1 }; // shelf: ASCE 7-16 a_p 1-2.5 / 7-22 C_AR; we use 2
const SMALL_R = 0.3; // m: below this, acceleration alone decides toppling (size effect is small)
const CYCLES = 4; // strong shaking cycles that each add a slide (Konstantinidis & Makris 2005/2010)
const EDGE = 0.15; // m: assumed distance to the edge for sliding off a shelf or table
const FALLING = new Set(['topples', 'falls', 'breaks']);
export const isHazard = (status) => FALLING.has(status);
const CATALOG = JSON.parse(fs.readFileSync(new URL('../data/fixes.json', import.meta.url), 'utf8'));
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const r2 = (x) => Math.round(x * 100) / 100;

/** Demand an Object feels: A in g, V in m/s. floor = { n, of } (ground floor = 1). */
export function demand(obj, shaking, floor = { n: 1, of: 1 }) {
  const z = clamp((floor.n - 1) / Math.max(1, floor.of), 0, 1);
  const Hf = 1 + 2.5 * z;
  const car = CAR[obj.mount] ?? 1;
  return { A: shaking.pga * Hf * car, V: (shaking.pgv / 100) * Hf, Hf, car };
}

/** Thresholds of an Object: rocking and sliding start (g), toppling velocity (m/s). */
export function thresholds(obj) {
  const b = Math.min(obj.w, obj.d), h = obj.h, cg = obj.cg ?? 0.5;
  const [muLo, muHi] = MU[obj.surface] ?? MU.wood;
  const R = 0.5 * Math.hypot(b, h);
  return {
    aUp: (b / h) * (0.5 / cg),
    muLo, muHi,
    vCrit: (Math.sqrt((4 * G) / 3) * (b / 2)) / Math.sqrt(h / 2), // single-pulse energy bound, half-dims
    small: R <= SMALL_R,
  };
}

// The room's own parts (FEMA E-74 nonstructural components). One photo can't give the building's drift, which really
// drives glass and ceiling damage, so these use intensity: the USGS abridged MMI scale reports broken windows from V and
// fallen plaster from VI in ordinary buildings. Thresholds (glass VIII, unbraced lay-in tiles VII) are our judgement for
// modern storefront glass and suspended ceilings. Ducts, pipes and sprinklers sway (their bracing is flagged, not modelled).
function buildingAt(obj, A, mmi) {
  if (obj.kind === 'window') return mmi != null && mmi >= 8 ? 'breaks' : A > 0.05 ? 'rattles' : 'stays';
  if (obj.kind === 'ceiling') return mmi != null && mmi >= 7 && !obj.anchored ? 'falls' : A > 0.05 ? 'rattles' : 'stays';
  return null;
}

function outcomeAt(obj, A, V, th) {
  if (obj.mount === 'hanging' || obj.mount === 'ceiling') return A > 0.05 ? 'swings' : 'stays';
  // wall-mounted shelving, cabinets and TVs are bolted: they shake with the wall, they don't swing
  if (obj.mount === 'wall' && ['furniture', 'appliance', 'tv'].includes(obj.kind)) return A > 0.05 ? 'rattles' : 'stays';
  if (obj.mount === 'wall') { // hung on a hook: it swings; heavy breakables can jump an open hook
    if (obj.brittle && !obj.anchored && (obj.mass ?? 0) > 2 && A > 0.4) return 'breaks';
    return A > 0.05 ? 'swings' : 'stays';
  }
  if (obj.anchored) return A > 0.5 * th.aUp ? 'rattles' : 'stays';
  const rocks = th.aUp < th.muHi && A > th.aUp; // base must grip to rock
  const topples = rocks && (th.small || V > th.vCrit) && !obj.putty;
  const rockFirst = th.aUp <= th.muLo; // the lower threshold sets the first mode
  const slides = A > th.muLo && !obj.putty && !(rockFirst && rocks);
  // heavy things (fridges, cabinets) stand on the floor even if the photo reading gives them a raised base
  const elevated = ['shelf', 'table', 'wall'].includes(obj.mount) || ((obj.elevation ?? 0) > 0.3 && (obj.mass ?? 0) < 20);
  // many seconds of back-and-forth, not one push: ~4 strong cycles (shake tables: free-standing items slide 0.6-0.7 m)
  const travel = slides ? CYCLES * (V * V) / (2 * th.muLo * G) : 0;
  if (elevated && !obj.rail && (topples || travel > EDGE)) return obj.brittle ? 'breaks' : 'falls';
  if (topples) return obj.rail ? 'rocks' : 'topples';
  if (slides) return travel >= 0.1 && !obj.rail ? 'slides' : 'shifts';
  if (rocks) return 'rocks';
  return A > 0.5 * Math.min(th.aUp, th.muLo) ? 'rattles' : 'stays';
}

// Intensity check (added after the Callao 2025 backtest, where mechanics alone missed bottles falling at 0.10 g / MMI 5.4).
// The 1931 Modified Mercalli scale: V "Overturned vases, small or unstable objects ... with occasional fall";
// VI "fall of knick-knacks, books, pictures". It covers small loose things only; furniture stays on the mechanics rule.
function intensityFall(obj, mmi, th) {
  if (mmi == null || obj.anchored || obj.rail || obj.putty || obj.mount === 'hanging' || obj.mount === 'ceiling' || obj.kind === 'window') return false;
  const raised = ['shelf', 'table', 'wall'].includes(obj.mount);
  const slender = Math.min(obj.w, obj.d) / obj.h < 0.5;
  return raised && th.small && (mmi >= 6 || (mmi >= 5 && slender));
}

/** Outcome of every Object in three Futures. The median Future drives the Script.
 *  intensity: also apply the MMI-scale check (needs shaking.mmi); false = mechanics only (the blind backtest rule). */
export function predict(objects, shaking, { floor = { n: 1, of: 1 }, secs = 15, intensity = true } = {}) {
  return objects.map((obj) => {
    const th = thresholds(obj);
    const per = FUTURES.map((f) => {
      const d = demand(obj, { pga: shaking.pga * f, pgv: shaking.pgv * f }, floor);
      const mmi = intensity && shaking.mmi != null ? shaking.mmi + 3.7 * Math.log10(f) : null; // same +-0.5 MMI as the shaking factor
      const building = buildingAt(obj, d.A, mmi);
      let status = building ?? outcomeAt(obj, d.A, d.V, th), byIntensity = building != null && isHazard(building);
      if (!isHazard(status) && intensityFall(obj, mmi, th)) { status = obj.brittle ? 'breaks' : 'falls'; byIntensity = true; }
      return { ...d, mmi, status, byIntensity };
    });
    const mid = per[1];
    const thr = ['slides', 'shifts'].includes(mid.status) ? th.muLo : th.aUp;
    const time = mid.byIntensity ? Math.round((4 + 0.6 * (secs - 6)) * 10) / 10
      : Math.round((4 + (1 - clamp((mid.A / thr - 1) / 2, 0, 1)) * (secs - 6)) * 10) / 10;
    let reason = `${r2(mid.A)} g at the item (x${r2(mid.Hf)} floor, x${mid.car} mount) vs rocks at ${r2(th.aUp)} g, slides at ${r2(th.muLo)} g; toppling needs ${r2(th.vCrit)} m/s, it gets ${r2(mid.V)} m/s`;
    if (['window', 'ceiling'].includes(obj.kind)) reason = `building part: intensity ${mid.mmi?.toFixed(1) ?? 'n/a'}; glass breaks from VIII, unbraced ceiling tiles fall from VII (USGS MMI scale; thresholds our judgement)`;
    else if (per.some((p) => p.byIntensity)) reason += `; intensity check: at MMI ${mid.mmi?.toFixed(1)} the 1931 scale has small, unstable objects falling`;
    return {
      id: obj.id, name: obj.name, where: obj.where, kind: obj.kind, fixLabel: obj.fixLabel ?? null,
      status: mid.status, hazard: isHazard(mid.status), futures: per.filter((p) => isHazard(p.status)).length,
      statuses: per.map((p) => p.status), byIntensity: per.some((p) => p.byIntensity),
      A: r2(mid.A), V: r2(mid.V), aUp: r2(th.aUp), muLo: th.muLo, vCrit: r2(th.vCrit), time, reason,
    };
  });
}

/** Screening flags from FEMA / code triggers (tall-slender, heavy-high, brittle on open shelf, over people). */
export function flags(obj) {
  const f = [];
  if (obj.h >= 1.2 && obj.h / Math.min(obj.w, obj.d) >= 3) f.push('tall and slender');
  if ((obj.mass ?? 0) > 9 && ((obj.elevation ?? 0) + obj.h * (obj.cg ?? 0.5)) > 1.2) f.push('heavy and high');
  if (obj.brittle && obj.mount === 'shelf') f.push('breakable on an open shelf');
  if (obj.nearPeople) f.push('over or next to where people sit or walk');
  if (obj.kind === 'duct_pipe') f.push('ceiling ducts or pipes: ask the owner whether they are seismically braced (ASCE 7 ch. 13)');
  return f;
}

function pickFix(obj) {
  if (obj.fix && CATALOG.some((c) => c.id === obj.fix)) return obj.fix;
  if (obj.kind === 'window') return 'glass_away';
  if (obj.kind === 'ceiling') return 'ceiling_check';
  if (obj.kind === 'tv') return 'tv_strap';
  if (obj.mount === 'wall') return 'hook';
  // putty is for a single piece; a row of bottles or jars needs a shelf-edge rail (ECA: lips or rails on open shelves)
  if (obj.mount === 'shelf') return obj.brittle && obj.w <= 0.5 ? 'putty' : 'rail';
  if (obj.mount === 'floor') return 'strap';
  if (obj.mount === 'table') return ['appliance', 'tv'].includes(obj.kind) ? 'strap' : 'tray'; // a register is strapped down; putty on cups people use is not realistic advice
  return null;
}

/** Fixes for every Object that is a Hazard in any Future. Per-group fixes (rail, putty) are costed once per place. */
export function suggestFixes(objects, outcomes) {
  const byId = new Map(objects.map((o) => [o.id, o]));
  const fixes = new Map();
  for (const out of outcomes) {
    const loose = out.statuses.some((s) => s === 'slides' || s === 'shifts') && byId.get(out.id)?.mount === 'shelf'; // ECA: restrain open shelves
    if (out.futures === 0 && !loose) continue;
    const obj = byId.get(out.id), fixId = pickFix(obj);
    if (!fixId) continue;
    const c = CATALOG.find((x) => x.id === fixId);
    const key = c.perGroup ? `${fixId}|${obj.where}` : `${fixId}|${obj.id}`;
    const fx = fixes.get(key) ?? { fixId, label: c.label, tier: c.tier, source: c.source, costLow: c.costLow, costHigh: c.costHigh, where: obj.where, objects: [] };
    fx.objects.push(obj.id);
    fixes.set(key, fx);
  }
  const list = [...fixes.values()];
  return { fixes: list, costLow: list.reduce((s, f) => s + f.costLow, 0), costHigh: list.reduce((s, f) => s + f.costHigh, 0) };
}

/** Objects with the Fixes applied (pure). */
export function applyFixes(objects, fixes) {
  const fixOf = new Map();
  for (const f of fixes) for (const id of f.objects) fixOf.set(id, f);
  return objects.map((o) => {
    const f = fixOf.get(o.id);
    if (!f) return o;
    const effect = CATALOG.find((c) => c.id === f.fixId).effect;
    const base = { ...o, fixLabel: f.label };
    if (effect === 'anchored') return { ...base, anchored: true };
    if (effect === 'rail') return { ...base, rail: true };
    if (effect === 'putty') return { ...base, putty: true };
    if (effect === 'moved') return { ...base, mount: 'floor', elevation: 0, where: 'moved down onto the floor' };
    return base;
  });
}
