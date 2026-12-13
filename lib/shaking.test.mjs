// Needs network on first run (downloads and caches the USGS grids under cache/grids).
import test from 'node:test';
import assert from 'node:assert/strict';
import { shakingAt, SITES } from './shaking.mjs';

test('venue shaking matches the values checked by hand', async () => {
  const h = await shakingAt({ ...SITES.venue, source: 'hayward' });
  assert.ok(Math.abs(h.pga - 0.237) < 0.03, `hayward pga ${h.pga}`);
  const s = await shakingAt({ ...SITES.venue, source: 'sanandreas' });
  assert.ok(Math.abs(s.pga - 0.336) < 0.03, `san andreas pga ${s.pga}`);
  assert.ok(s.mmi > 7.5 && s.mmi < 9, `mmi ${s.mmi}`);
  const b = await shakingAt({ ...SITES.berkeley, source: 'hayward' });
  assert.ok(b.pga > 0.45, `berkeley hayward pga ${b.pga}`);
});
