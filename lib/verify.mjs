// Verify: a pixel-level check, with no AI, that a Clip shows what the physics Outcomes said, and nothing else.
//   1. camera fit: every frame is lined up with the first frame (zoom + shift, robust to things that really moved);
//   2. local fit: each region (an Object's box, its fall zone, a background cell) then tries small extra offsets,
//      because when the camera moves near things shift more than far things (parallax);
//   3. a region "changed" by the share of its pixels that still differ after the best fit (3x3-smoothed);
//   4. per Object: change in its box at the end, change in its fall zone (where it would land), when it started
//      moving; compared with the predicted Outcome;
//   5. change outside every box and fall zone is "unexplained" (the video invented something).
// The same function measures real footage in the Backtest, so real and simulated clips get the same ruler.
import { execFileSync } from 'node:child_process';

const DIFF = 28;    // grey levels (of 255) that count as a real change, above codec noise
const STAY = 0.12;  // an Object that stayed has less than this share of its box changed at the end
const MOVE = 0.25;  // an Object that fell/broke/toppled has at least this share changed
const PRESENT = 0.75; // presence (correlation with its first look, best nearby fit) of an Object still there
const GONE = 0.6;     // below this the Object is no longer where it was (calibrated on real FastPAN2 clips: fallen 0.13-0.53, still there 0.79-0.97)
const DEBRIS = 0.08;  // fall-zone change meaning something landed below (just above the most seen where nothing fell: 0.05)
const BULKY = new Set(['furniture', 'appliance', 'tv', 'lamp']); // Object kinds (from the scene reading) that fall whole
const MOVING = new Set(['falls', 'breaks', 'topples']);
const STILL = new Set(['stays', 'rattles', 'shifts', 'rocks']);
const R = 0.06;     // largest camera shake to undo, as a share of frame width
const L = 0.05;     // largest local (parallax) offset per region after the camera fit, share of width
const GRID = [12, 8];
const ZOOMS = [-0.06, -0.03, 0, 0.03, 0.06]; // local zoom corrections tried for the end state (parallax)

/** The floor band where an Object lands if it falls: below it, a little wider than it. */
export function fallZone([x0, , x1, y1], floorY) {
  const w = x1 - x0, floor = Math.max(y1, floorY ?? y1);
  return [Math.max(0, x0 - 0.15 * w), Math.max(y1, floor - 0.12), Math.min(1, x1 + 0.15 * w), Math.min(1, floor + 0.05)];
}

const px = ([x0, y0, x1, y1], w, h) => [Math.max(0, Math.floor(x0 * w)), Math.max(0, Math.floor(y0 * h)), Math.min(w, Math.ceil(x1 * w)), Math.min(h, Math.ceil(y1 * h))];
function fillRect(mask, rect, w, h, v = 1) {
  const [a, b, c, d] = px(rect, w, h);
  for (let y = b; y < d; y++) mask.fill(v, y * w + a, y * w + c);
}

// ---- 1. camera fit --------------------------------------------------------------------------------------------
// The camera transform [s, dx, dy]: pixel (x, y) of the first frame is found at (cx + s*(x - cx) + dx, cy + s*(y - cy) + dy).
const IDENTITY = [1, 0, 0];
function warpCost(ref, f, w, h, skip, [s, dx, dy], step) {
  const cx = w / 2, cy = h / 2;
  let sum = 0, n = 0, all = 0;
  for (let y = 0; y < h; y += step) {
    const fy = Math.round(cy + s * (y - cy) + dy);
    for (let x = 0; x < w; x += step) {
      all++;
      const i = y * w + x; if (skip && skip[i]) continue;
      const fx = Math.round(cx + s * (x - cx) + dx);
      if (fy < 0 || fy >= h || fx < 0 || fx >= w) continue;
      sum += Math.min(DIFF, Math.abs(f[fy * w + fx] - ref[i])); n++; // truncated L1: a region that really changed can't drag the fit
    }
  }
  return n > 0.4 * all ? sum / n : Infinity; // need most of the frame to overlap
}

/** k-times smaller copy, box-blurred so the coarse search has a wide basin. */
export function down(img, w, h, k) {
  const W = Math.floor(w / k), H = Math.floor(h / k), small = new Float32Array(W * H), out = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let s = 0; for (let yy = 0; yy < k; yy++) for (let xx = 0; xx < k; xx++) s += img[(y * k + yy) * w + x * k + xx];
    small[y * W + x] = s / (k * k);
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let s = 0, n = 0;
    for (let yy = Math.max(0, y - 1); yy <= Math.min(H - 1, y + 1); yy++) for (let xx = Math.max(0, x - 1); xx <= Math.min(W - 1, x + 1); xx++) { s += small[yy * W + xx]; n++; }
    out[y * W + x] = Math.round(s / n);
  }
  return out;
}

// Coarse search on a 3x smaller, blurred copy (a global grid, plus a finer neighbourhood around the previous frame's
// transform), then refine at full size. `skip`: pixels expected to move (left out of the fit).
function align(ref, f, w, h, skip, small, prev) {
  const { k, ref3, skip3, w3, h3 } = small, f3 = down(f, w, h, k);
  const r3 = Math.max(2, Math.round(R * w3) + 1), step = w3 >= 60 ? 2 : 1;
  const cands = [];
  for (let s = 0.9; s <= 1.241; s += 0.04) for (let dy = -r3; dy <= r3; dy++) for (let dx = -r3; dx <= r3; dx++) cands.push([s, dx, dy]);
  const [ps, px3, py3] = [prev[0], prev[1] / k, prev[2] / k];
  for (let s = ps - 0.02; s <= ps + 0.021; s += 0.01) for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) cands.push([s, Math.round(px3) + dx, Math.round(py3) + dy]);
  let best = IDENTITY, bc = warpCost(ref3, f3, w3, h3, skip3, IDENTITY, step);
  for (const c of cands) { const v = warpCost(ref3, f3, w3, h3, skip3, c, step); if (v < bc) { bc = v; best = c; } }
  const [bs, bx, by] = [best[0], best[1] * k, best[2] * k];
  let fine = [bs, bx, by], fc = Infinity;
  for (let s = bs - 0.015; s <= bs + 0.016; s += 0.005) for (let dy = by - k; dy <= by + k; dy++) for (let dx = bx - k; dx <= bx + k; dx++) {
    const v = warpCost(ref, f, w, h, skip, [s, dx, dy], 2); if (v < fc) { fc = v; fine = [s, dx, dy]; }
  }
  if (warpCost(ref, f, w, h, skip, IDENTITY, 2) <= fc) fine = IDENTITY; // no camera move beats a tie
  return [Math.round(fine[0] * 1000) / 1000, fine[1], fine[2]];
}

// ---- 2-3. local fit and change of one region ---------------------------------------------------------------------
// { share, n, mask, x0, y0, rw, rh }: share of the region's valid pixels that differ after the camera transform T plus
// the best small local fit (an offset, and with `scales` a small zoom about the region's centre, for parallax);
// mask holds 1 changed / 0 same / 255 not comparable, for drawing.
function regionChange(ref, f, w, h, T, rect, exclude, scales = [0]) {
  const [x0, y0, x1, y1] = px(rect, w, h);
  const rw = x1 - x0, rh = y1 - y0;
  if (rw <= 0 || rh <= 0) return { share: 0, n: 0 };
  const [s, tx, ty] = T, cx = w / 2, cy = h / 2, r = Math.max(1, Math.round(L * w));
  const mx = (x) => cx + s * (x - cx) + tx, my = (y) => cy + s * (y - cy) + ty; // camera transform
  const rcx = mx((x0 + x1) / 2), rcy = my((y0 + y1) / 2);                      // region centre, in the later frame
  const at = (x, y, [ds, ox, oy]) => { // grey value of f where pixel (x, y) went, or -1 outside the frame
    const fx = Math.round(rcx + (1 + ds) * (mx(x) - rcx) + ox), fy = Math.round(rcy + (1 + ds) * (my(y) - rcy) + oy);
    return fx < 0 || fx >= w || fy < 0 || fy >= h ? -1 : f[fy * w + fx];
  };
  const raw = (p, step) => {
    let sum = 0, n = 0;
    for (let y = y0; y < y1; y += step) for (let x = x0; x < x1; x += step) {
      const i = y * w + x; if (exclude?.[i]) continue;
      const v = at(x, y, p); if (v < 0) continue;
      sum += Math.min(DIFF, Math.abs(v - ref[i])); n++;
    }
    return [sum, n];
  };
  // coverage is judged against the region's own in-frame pixels at the camera transform, so an offset can't win
  // just by pulling more of a half-visible edge region into view
  const n0 = { 1: raw([0, 0, 0], 1)[1], 2: raw([0, 0, 0], 2)[1] };
  if (!n0[1]) return { share: 0, n: 0 };
  const cost = (p, step) => { const [sum, n] = raw(p, step); return n >= 0.8 * n0[step] && n > 0 ? sum / n : Infinity; };
  let best = [0, 0, 0], bc = cost(best, 2);
  for (const ds of scales) for (let oy = -r; oy <= r; oy += 2) for (let ox = -r; ox <= r; ox += 2) { const v = cost([ds, ox, oy], 2); if (v < bc) { bc = v; best = [ds, ox, oy]; } }
  let fine = best, fc = cost(best, 1);
  for (let oy = best[2] - 1; oy <= best[2] + 1; oy++) for (let ox = best[1] - 1; ox <= best[1] + 1; ox++) { const v = cost([best[0], ox, oy], 1); if (v < fc) { fc = v; fine = [best[0], ox, oy]; } }
  const diff = new Float32Array(rw * rh).fill(-1);
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const i = y * w + x; if (exclude?.[i]) continue;
    const v = at(x, y, fine); if (v >= 0) diff[(y - y0) * rw + (x - x0)] = Math.abs(v - ref[i]);
  }
  // presence: normalised correlation between the region's first-frame look and where it was best found
  // (1 = same thing, still there; ~0 = something else is there now). Insensitive to brightness and contrast.
  let sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0, m = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const i = y * w + x; if (exclude?.[i]) continue;
    const b = at(x, y, fine); if (b < 0) continue;
    const a = ref[i]; sa += a; sb += b; saa += a * a; sbb += b * b; sab += a * b; m++;
  }
  const va = saa - (sa * sa) / m, vb = sbb - (sb * sb) / m;
  const presence = m && va > m * 25 ? (sab - (sa * sb) / m) / Math.sqrt(va * Math.max(vb, 1)) : null; // flat regions: no verdict
  const mask = new Uint8Array(rw * rh);
  let on = 0, n = 0;
  for (let y = 0; y < rh; y++) for (let x = 0; x < rw; x++) {
    const j = y * rw + x;
    if (diff[j] < 0) { mask[j] = 255; continue; }
    let sum = 0, m = 0;
    for (let yy = Math.max(0, y - 1); yy <= Math.min(rh - 1, y + 1); yy++) for (let xx = Math.max(0, x - 1); xx <= Math.min(rw - 1, x + 1); xx++) {
      const v = diff[yy * rw + xx]; if (v >= 0) { sum += v; m++; }
    }
    mask[j] = sum / m > DIFF ? 1 : 0; on += mask[j]; n++;
  }
  return { share: n ? on / n : 0, n, presence, mask, x0, y0, rw, rh };
}
const median = (a) => { const s = [...a].sort((p, q) => p - q); return s.length ? s[Math.floor(s.length / 2)] : 0; };

/**
 * clip: { w, h, fps, data: Uint8Array[] } grey frames; objects: [{ id, box:[x0,y0,x1,y1] (0..1), floorY }];
 * outcomes: [{ id, status }] from physics.predict.
 * Returns per-Object { change, zoneChange, onset, expected, verdict, series }, background (unexplained share),
 * unexplained (cells), trust { agrees, disagrees, unclear, score }, the camera fit per frame, and maps for drawing.
 */
export function measure(clip, objects, outcomes, { endSeconds = 1 } = {}) {
  const { w, h, fps, data } = clip;
  const status = new Map(outcomes.map((o) => [o.id, o.status]));
  const ref = data[0];
  const skip = new Uint8Array(w * h), explained = new Uint8Array(w * h);
  const zones = new Map(objects.map((o) => [o.id, fallZone(o.box, o.floorY)]));
  for (const o of objects) {
    fillRect(explained, o.box, w, h);
    if (MOVING.has(status.get(o.id))) { fillRect(skip, o.box, w, h); fillRect(skip, zones.get(o.id), w, h); fillRect(explained, zones.get(o.id), w, h); }
  }
  // 1. camera fit for every frame
  const k = 3, w3 = Math.floor(w / k), h3 = Math.floor(h / k);
  const skip3 = new Uint8Array(w3 * h3); // a coarse block is skipped if any of its pixels is
  for (let y = 0; y < h3 * k; y++) for (let x = 0; x < w3 * k; x++) if (skip[y * w + x]) skip3[Math.floor(y / k) * w3 + Math.floor(x / k)] = 1;
  const small = { k, w3, h3, ref3: down(ref, w, h, k), skip3 };
  const shifts = [];
  let prev = IDENTITY;
  for (const f of data) { prev = align(ref, f, w, h, skip, small, prev); shifts.push(prev); }
  const ends = [];
  for (let t = Math.max(0, data.length - Math.max(1, Math.round(fps * endSeconds))); t < data.length; t++) ends.push(t);
  const lastT = data.length - 1;
  const heat = new Uint8Array(w * h); // 1 where the last frame differs from the first (drawn as an overlay)
  const paint = (rc) => { if (!rc.mask) return; for (let y = 0; y < rc.rh; y++) for (let x = 0; x < rc.rw; x++) if (rc.mask[y * rc.rw + x] === 1) heat[(rc.y0 + y) * w + rc.x0 + x] = 1; };

  // 2-4. per Object
  const r2 = (x) => Math.round(x * 100) / 100;
  const objs = objects.map((o) => {
    const st = status.get(o.id) ?? 'stays', zone = zones.get(o.id);
    const ownBox = new Uint8Array(w * h); fillRect(ownBox, o.box, w, h);
    const series = data.map((f, t) => r2(regionChange(ref, f, w, h, shifts[t], o.box).share));
    const endFits = ends.map((t) => regionChange(ref, data[t], w, h, shifts[t], o.box, null, ZOOMS));
    const change = median(endFits.map((x) => x.share));
    const pres = endFits.map((x) => x.presence).filter((x) => x != null);
    const presence = pres.length ? median(pres) : null;
    const zoneChange = median(ends.map((t) => regionChange(ref, data[t], w, h, shifts[t], zone, ownBox, ZOOMS).share));
    paint(regionChange(ref, data[lastT], w, h, shifts[lastT], o.box, null, ZOOMS));
    if (MOVING.has(st)) paint(regionChange(ref, data[lastT], w, h, shifts[lastT], zone, ownBox, ZOOMS));
    let onset = null;
    for (let t = 1; t < series.length; t++) if (series[t] >= MOVE && (t === series.length - 1 || series[t + 1] >= MOVE)) { onset = t / fps; break; }
    const expected = MOVING.has(st) ? 'moves' : STILL.has(st) ? 'stays' : 'not scored';
    // presence (is the same thing still there, maybe nudged?) decides; changed-pixel share is the fallback for flat regions
    // debris: something landed in the fall zone. For a group (a row of bottles) losing a few items, this is the evidence.
    // only loose contents (not furniture, appliances, TVs or lamps) can partly fall
    const debris = zoneChange >= DEBRIS && !BULKY.has(o.kind);
    let verdict = 'unclear';
    if (presence != null) {
      if (expected === 'moves') verdict = presence < GONE || debris ? 'agrees' : presence >= 0.8 ? 'disagrees' : 'unclear';
      if (expected === 'stays') verdict = presence >= PRESENT ? 'agrees' : presence < 0.5 ? 'disagrees' : 'unclear';
    } else {
      if (expected === 'moves') verdict = change >= MOVE || debris ? 'agrees' : change < STAY ? 'disagrees' : 'unclear';
      if (expected === 'stays') verdict = change < STAY ? 'agrees' : change >= MOVE ? 'disagrees' : 'unclear';
    }
    // what the pixels show, with no reference to the prediction (the Backtest uses this on real footage)
    const observed = presence != null
      ? (presence < GONE ? 'gone' : presence >= PRESENT ? 'there' : 'unclear')
      : (change >= MOVE ? 'gone' : change < STAY ? 'there' : 'unclear');
    return { id: o.id, status: st, expected, verdict, observed, debris, change: r2(change), presence: presence == null ? null : r2(presence), zoneChange: r2(zoneChange), onset, box: o.box, zone, series };
  });

  // 5. unexplained: background cells (outside every box and fall zone) that changed after their own local fit
  const unexplained = [];
  let bgOn = 0, bgN = 0;
  for (let gy = 0; gy < GRID[1]; gy++) for (let gx = 0; gx < GRID[0]; gx++) {
    const cell = [gx / GRID[0], gy / GRID[1], (gx + 1) / GRID[0], (gy + 1) / GRID[1]];
    const [a, b, c, d] = px(cell, w, h);
    const fits = ends.map((t) => regionChange(ref, data[t], w, h, shifts[t], cell, explained, ZOOMS));
    const n = median(fits.map((x) => x.n)), share = median(fits.map((x) => x.share));
    if (!n) continue;
    bgOn += share * n; bgN += n;
    if (n > 0.3 * (c - a) * (d - b) && share > 0.3) { unexplained.push(cell); paint(fits.at(-1)); }
  }
  const agrees = objs.filter((o) => o.verdict === 'agrees').length, disagrees = objs.filter((o) => o.verdict === 'disagrees').length;
  return {
    w, h, fps, frames: data.length, shifts,
    objects: objs, background: bgN ? Math.round((bgOn / bgN) * 1000) / 1000 : 0, unexplained,
    trust: { agrees, disagrees, unclear: objs.length - agrees - disagrees, score: agrees + disagrees ? Math.round((agrees / (agrees + disagrees)) * 100) / 100 : null },
    heat, explained,
  };
}

/** Grey frames of a video for measure(): fps frames a second, downscaled to w x h. */
export function readFrames(video, { fps = 4, w = 312, h = 176 } = {}) {
  const buf = execFileSync('ffmpeg', ['-loglevel', 'error', '-i', video, '-vf', `fps=${fps},scale=${w}:${h},format=gray`, '-f', 'rawvideo', '-'], { maxBuffer: 256e6 });
  const n = Math.floor(buf.length / (w * h)), data = [];
  for (let i = 0; i < n; i++) data.push(new Uint8Array(buf.buffer, buf.byteOffset + i * w * h, w * h));
  return { w, h, fps, data };
}

/** A transparent PNG of what differs at the end: amber inside predicted areas, magenta where unexplained. */
export function writeHeat(result, out, { w = 1248, h = 704 } = {}) {
  const { heat, explained } = result, n = result.w * result.h;
  const rgba = Buffer.alloc(n * 4);
  for (let i = 0; i < n; i++) {
    if (!heat[i]) continue;
    const [r, g, b] = explained[i] ? [255, 170, 40] : [255, 40, 200];
    rgba[i * 4] = r; rgba[i * 4 + 1] = g; rgba[i * 4 + 2] = b; rgba[i * 4 + 3] = 170;
  }
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${result.w}x${result.h}`, '-i', '-', '-vf', `scale=${w}:${h}:flags=neighbor`, out], { input: rgba });
  return out;
}

/** JSON-safe summary of a measure() result (drops the pixel maps). */
export function summary(result) {
  const { heat, explained, ...rest } = result;
  return rest;
}
