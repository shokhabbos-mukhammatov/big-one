import test from 'node:test';
import assert from 'node:assert/strict';
import { predict, suggestFixes, applyFixes, isHazard } from './physics.mjs';

const bookcase = { id: 'bc', name: 'tall bookcase', where: 'against the wall', w: 0.9, d: 0.3, h: 1.8, surface: 'wood', mount: 'floor' };
const cup = { id: 'cup', name: 'paper cup', where: 'on the table', w: 0.08, d: 0.08, h: 0.1, surface: 'paper', mount: 'table' };
const growler = { id: 'gr', name: 'amber glass growler', where: 'on the top shelf', w: 0.13, d: 0.13, h: 0.3, surface: 'glass', mount: 'shelf', brittle: true };
const SF_HAYWARD = { pga: 0.237, pgv: 21.5 }, SF_SANANDREAS = { pga: 0.336, pgv: 56.6 };

test('bookcase rocks but stays up at SF Hayward; borderline at SF San Andreas', () => {
  const [h] = predict([bookcase], SF_HAYWARD);
  assert.equal(h.status, 'rocks');
  assert.equal(h.futures, 0);
  const [s] = predict([bookcase], SF_SANANDREAS);
  assert.ok(['rocks', 'topples'].includes(s.status));
  assert.ok(s.futures >= 1, 'topples in at least the stronger future');
});

test('a paper cup never topples at 0.34 g', () => {
  const [c] = predict([cup], SF_SANANDREAS);
  assert.notEqual(c.status, 'topples');
  assert.ok(!c.statuses.includes('topples'));
});

test('growler on a shelf breaks at 0.34 g; a shelf rail keeps it there', () => {
  const [g] = predict([growler], SF_SANANDREAS);
  assert.equal(g.status, 'breaks');
  const { fixes, costLow } = suggestFixes([growler], [g]);
  assert.equal(fixes[0].fixId, 'putty');
  assert.ok(costLow > 0);
  const [after] = predict(applyFixes([growler], fixes), SF_SANANDREAS);
  assert.ok(!isHazard(after.status));
  const [railed] = predict([{ ...growler, rail: true }], SF_SANANDREAS);
  assert.ok(!isHazard(railed.status));
});

test('Callao 2025: a shelf bottle stays under mechanics alone but falls with the intensity check', () => {
  const bottle = { id: 'b', name: 'wine bottle', where: 'on the shelf', w: 0.08, d: 0.08, h: 0.3, surface: 'glass', mount: 'shelf', brittle: true };
  const callao = { pga: 0.10, pgv: 7, mmi: 5.4 };
  const [blind] = predict([bottle], callao, { intensity: false });
  assert.ok(!isHazard(blind.status), `blind rule: ${blind.status}`);
  const [checked] = predict([bottle], callao);
  assert.equal(checked.status, 'breaks');
  assert.ok(checked.byIntensity && checked.futures >= 2);
  const [railed] = predict([{ ...bottle, rail: true }], callao);
  assert.ok(!isHazard(railed.status), 'a shelf rail still holds it');
  const [bc] = predict([bookcase], { ...SF_HAYWARD, mmi: 7.06 });
  assert.equal(bc.status, 'rocks', 'furniture stays on the mechanics rule');
});

test('timing stays inside the strong-shaking window; futures are monotonic', () => {
  for (const o of predict([bookcase, cup, growler], SF_SANANDREAS, { secs: 15 })) {
    assert.ok(o.time >= 4 && o.time <= 13, `${o.id} at ${o.time}`);
    const hz = o.statuses.map(isHazard);
    assert.ok(!(hz[0] && !hz[1]) && !(hz[1] && !hz[2]), `${o.id} not monotonic: ${o.statuses}`);
  }
});

test('the room itself: glass breaks from intensity VIII, unbraced ceiling tiles fall from VII, ducts sway, bolted wall shelving only rattles', () => {
  const part = (id, kind, mount) => ({ id, name: id, where: 'here', kind, mount, w: 1, d: 0.1, h: 1, cg: 0.5, elevation: 2, surface: 'metal', brittle: kind === 'window', mass: 10 });
  const room = [part('glass', 'window', 'wall'), part('tiles', 'ceiling', 'ceiling'), part('duct', 'duct_pipe', 'ceiling'), part('shelves', 'furniture', 'wall')];
  const at = (mmi) => Object.fromEntries(predict(room, { pga: 0.34, pgv: 56, mmi }).map((o) => [o.id, o.status]));
  assert.deepEqual(at(8.4), { glass: 'breaks', tiles: 'falls', duct: 'swings', shelves: 'rattles' });
  assert.deepEqual(at(6.5), { glass: 'rattles', tiles: 'rattles', duct: 'swings', shelves: 'rattles' });
});

test('fixes fit the item: a row of bottles gets a rail, one vase gets putty, a register on a counter gets a strap', () => {
  const item = (id, extra) => ({ id, name: id, where: 'here', kind: 'shelf_item', mount: 'shelf', w: 0.1, d: 0.1, h: 0.3, cg: 0.5, elevation: 1, surface: 'glass', brittle: true, mass: 1, ...extra });
  const objs = [item('row', { w: 1.2, mass: 20 }), item('vase', {}), item('register', { kind: 'appliance', mount: 'table', w: 0.4, d: 0.4, h: 0.3, surface: 'plastic', brittle: false, mass: 8 })];
  const out = predict(objs, { pga: 0.6, pgv: 80, mmi: 9 });
  const fixOf = Object.fromEntries(suggestFixes(objs, out).fixes.flatMap((f) => f.objects.map((id) => [id, f.fixId])));
  assert.deepEqual(fixOf, { row: 'rail', vase: 'putty', register: 'strap' });
});
