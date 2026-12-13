// measure(): the pixel-level check that a Clip shows what the Outcomes said, and nothing else.
import test from 'node:test';
import assert from 'node:assert/strict';
import { measure } from './verify.mjs';

const W = 96, H = 54;
// a textured, non-repeating room so frames can be lined up (flat or periodic images can't be aligned)
const base = () => {
  let s = 12345;
  const rnd = () => ((s = (s * 1103515245 + 12345) >>> 0) >>> 16) % 200;
  const blocks = Array.from({ length: (W / 3) * Math.ceil(H / 3) }, () => rnd() + 20); // 3x3 patches, like image structure
  const d = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) d[y * W + x] = blocks[Math.floor(y / 3) * (W / 3) + Math.floor(x / 3)];
  return d;
};
const shifted = (src, dx, dy) => { // camera shake: the whole picture moves
  const d = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const sx = Math.min(W - 1, Math.max(0, x - dx)), sy = Math.min(H - 1, Math.max(0, y - dy));
    d[y * W + x] = src[sy * W + sx];
  }
  return d;
};
const paint = (src, [x0, y0, x1, y1], v) => { // something appears or disappears in a box
  const d = src.slice();
  for (let y = Math.round(y0 * H); y < Math.round(y1 * H); y++) for (let x = Math.round(x0 * W); x < Math.round(x1 * W); x++) d[y * W + x] = v;
  return d;
};
const clip = (frames) => ({ w: W, h: H, fps: 4, data: frames });

const shelfItem = { id: 'jar', box: [0.1, 0.1, 0.25, 0.35], floorY: 0.95 };
const table = { id: 'table', box: [0.6, 0.5, 0.9, 0.8], floorY: 0.85 };

test('a still clip where nothing was predicted to move: every object agrees, nothing unexplained', () => {
  const f = base();
  const r = measure(clip(Array(12).fill(f)), [shelfItem, table], [{ id: 'jar', status: 'stays' }, { id: 'table', status: 'stays' }]);
  assert.deepEqual(r.objects.map((o) => o.verdict), ['agrees', 'agrees']);
  assert.ok(r.background < 0.02, `background ${r.background}`);
  assert.equal(r.trust.score, 1);
});

test('camera shake alone is not mistaken for objects moving', () => {
  const f = base();
  const frames = [f, shifted(f, 3, 1), shifted(f, -4, 2), shifted(f, 2, -3), shifted(f, -1, 1), shifted(f, 0, 0), shifted(f, 0, 0)];
  const r = measure(clip(frames), [shelfItem, table], [{ id: 'jar', status: 'stays' }, { id: 'table', status: 'stays' }]);
  assert.deepEqual(r.objects.map((o) => o.verdict), ['agrees', 'agrees']);
  assert.ok(r.background < 0.05, `background ${r.background}`);
});

test('a clip that ends zoomed in and reframed is not mistaken for objects moving', () => {
  const f = base();
  const zoom = (src, s, dx, dy) => { // the camera settles closer and a little off-centre
    const d = new Uint8Array(W * H), cx = W / 2, cy = H / 2;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const sx = Math.round(cx + (x - cx - dx) / s), sy = Math.round(cy + (y - cy - dy) / s);
      d[y * W + x] = src[Math.min(H - 1, Math.max(0, sy)) * W + Math.min(W - 1, Math.max(0, sx))];
    }
    return d;
  };
  const end = zoom(f, 1.12, 3, -2);
  const r = measure(clip([f, shifted(f, 2, 1), end, end, end, end]), [shelfItem, table], [{ id: 'jar', status: 'stays' }, { id: 'table', status: 'stays' }]);
  assert.deepEqual(r.objects.map((o) => o.verdict), ['agrees', 'agrees'], JSON.stringify(r.objects.map((o) => o.change)));
  assert.ok(r.background < 0.08, `background ${r.background}`);
});

test('parallax (near things shift more than far things when the camera moves) is not mistaken for objects moving', () => {
  const f = base();
  const parallax = (src) => { // left half (far wall) moves 2 px, right half (near table) moves 7 px
    const a = shifted(src, 2, 1), b = shifted(src, 7, 1), d = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) d[y * W + x] = x < W / 2 ? a[y * W + x] : b[y * W + x];
    return d;
  };
  const end = parallax(f);
  const r = measure(clip([f, end, end, end, end, end]), [shelfItem, table], [{ id: 'jar', status: 'stays' }, { id: 'table', status: 'stays' }]);
  assert.deepEqual(r.objects.map((o) => o.verdict), ['agrees', 'agrees'], JSON.stringify(r.objects.map((o) => o.change)));
  assert.ok(r.background < 0.08, `background ${r.background}`);
});

test('an object that left its place and landed in its fall zone agrees with a predicted fall', () => {
  const f = base();
  const gone = paint(paint(f, shelfItem.box, 0), [0.1, 0.85, 0.25, 0.95], 250); // jar gone from shelf, debris on the floor below
  const frames = [f, f, shifted(f, 2, 1), shifted(gone, -2, 1), gone, gone, gone, gone];
  const r = measure(clip(frames), [shelfItem, table], [{ id: 'jar', status: 'breaks' }, { id: 'table', status: 'stays' }]);
  const jar = r.objects.find((o) => o.id === 'jar');
  assert.equal(jar.verdict, 'agrees');
  assert.equal(jar.observed, 'gone', 'what the pixels show, independent of the prediction');
  assert.equal(r.objects.find((o) => o.id === 'table').observed, 'there');
  assert.ok(jar.change > 0.5, `jar change ${jar.change}`);
  assert.ok(jar.zoneChange > 0.1, `fall zone change ${jar.zoneChange}`);
  assert.ok(jar.onset >= 0.5 && jar.onset <= 1.25, `onset ${jar.onset} s`);
  assert.equal(r.objects.find((o) => o.id === 'table').verdict, 'agrees');
});

test('a shelf row that lost a few items is still "there", but debris below it counts as a fall', () => {
  const f = base();
  const row = { id: 'row', box: [0.1, 0.05, 0.5, 0.3], floorY: 0.95 };
  const lostAFew = paint(paint(f, [0.12, 0.08, 0.17, 0.2], 0), [0.15, 0.88, 0.35, 0.97], 250); // two bottles gone, glass on the floor
  const r = measure(clip([f, f, lostAFew, lostAFew, lostAFew, lostAFew]), [row], [{ id: 'row', status: 'breaks' }]);
  const o = r.objects[0];
  assert.equal(o.observed, 'there', `presence ${o.presence}`);
  assert.equal(o.debris, true, `zone change ${o.zoneChange}`);
  assert.equal(o.verdict, 'agrees');
  // a shelf unit itself doesn't "partly fall": debris below it is its contents', not evidence about the unit
  const unit = measure(clip([f, f, lostAFew, lostAFew, lostAFew, lostAFew]), [{ ...row, kind: 'furniture' }], [{ id: 'row', status: 'breaks' }]).objects[0];
  assert.equal(unit.debris, false);
  assert.equal(unit.verdict, 'disagrees');
});

test('video disagreeing with physics is caught both ways, and the trust score counts it', () => {
  const f = base();
  const tableGone = paint(f, table.box, 0);
  const frames = [f, f, tableGone, tableGone, tableGone];
  // physics said the jar breaks (video: it stays) and the table stays (video: it vanished)
  const r = measure(clip(frames), [shelfItem, table], [{ id: 'jar', status: 'breaks' }, { id: 'table', status: 'stays' }]);
  assert.deepEqual(r.objects.map((o) => o.verdict), ['disagrees', 'disagrees']);
  assert.equal(r.trust.score, 0);
});

test('change outside every object and fall zone is reported as unexplained', () => {
  const f = base();
  const chaos = paint(f, [0.4, 0.05, 0.55, 0.3], 255); // something appears where nothing was predicted
  const r = measure(clip([f, f, chaos, chaos, chaos]), [shelfItem, table], [{ id: 'jar', status: 'stays' }, { id: 'table', status: 'stays' }]);
  assert.ok(r.background > 0.02, `background ${r.background}`);
  assert.ok(r.unexplained.length > 0, 'the changed region is listed');
});
