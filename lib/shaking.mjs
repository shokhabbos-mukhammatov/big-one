// Shaking at a Site from a USGS ShakeMap grid (scenario or real event), plus Census geocoding.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const CACHE = fileURLToPath(new URL('../cache/grids/', import.meta.url));
export const SOURCES = {
  sanandreas: { kind: 'scenario', id: 'nclegacynpsanandreassaosansapsasm7p9_se', label: 'Northern San Andreas M7.9 (1906-type USGS scenario)', short: 'San Andreas M7.9' },
  hayward: { kind: 'scenario', id: 'gllegacyhaywiredm7p05_se', label: 'Hayward M7.05 (USGS HayWired scenario)', short: 'Hayward M7.05' },
  napa2014: { kind: 'event', id: 'nc72282711', label: 'South Napa M6.0, Aug 24 2014 (real event)', short: 'South Napa 2014' },
  ridgecrest2019: { kind: 'event', id: 'ci38457511', label: 'Ridgecrest M7.1, Jul 5 2019 (real event)', short: 'Ridgecrest 2019' },
  lima2025: { kind: 'event', id: 'us6000qkg7', label: 'Lima/Callao M5.6, Jun 15 2025 (real event)', short: 'Callao 2025' },
};
export const SITES = JSON.parse(fs.readFileSync(new URL('../data/sites.json', import.meta.url), 'utf8'));
const grids = new Map();

async function gridUrl(src) {
  const feed = src.kind === 'scenario' ? 'scenario' : 'event';
  const r = await fetch(`https://earthquake.usgs.gov/fdsnws/${feed}/1/query?eventid=${src.id}&format=geojson`);
  if (!r.ok) throw new Error(`USGS ${src.id}: HTTP ${r.status}`);
  const prods = (await r.json()).properties.products[src.kind === 'scenario' ? 'shakemap-scenario' : 'shakemap'] ?? [];
  for (const p of prods) {
    const c = p.contents;
    if (c['download/grid.xml']) return { url: c['download/grid.xml'].url, zip: false };
    if (c['download/grid.xml.zip']) return { url: c['download/grid.xml.zip'].url, zip: true };
  }
  throw new Error(`USGS ${src.id}: no ShakeMap grid`);
}

async function gridFile(src) {
  const file = path.join(CACHE, `${src.id}.xml`);
  if (fs.existsSync(file)) return file;
  fs.mkdirSync(CACHE, { recursive: true });
  const { url, zip } = await gridUrl(src);
  const r = await fetch(url);
  if (!r.ok) throw new Error(`grid download ${r.status}`);
  const buf = Buffer.from(await r.arrayBuffer());
  if (!zip) { fs.writeFileSync(file, buf); return file; }
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'grid-'));
  fs.writeFileSync(path.join(tmp, 'g.zip'), buf);
  execFileSync('tar', ['-xf', 'g.zip'], { cwd: tmp }); // bsdtar on Windows/macOS reads zip
  fs.copyFileSync(path.join(tmp, 'grid.xml'), file);
  return file;
}

function parseGrid(xml) {
  const spec = Object.fromEntries([...xml.match(/<grid_specification[^>]*>/)[0].matchAll(/(\w+)="([^"]+)"/g)].map((m) => [m[1], m[2]]));
  const col = Object.fromEntries([...xml.matchAll(/<grid_field index="(\d+)" name="(\w+)"/g)].map((m) => [m[2], +m[1] - 1]));
  const nlon = +spec.nlon, nlat = +spec.nlat;
  const body = xml.slice(xml.indexOf('<grid_data>') + 11, xml.indexOf('</grid_data>')).trim().split('\n');
  if (body.length !== nlon * nlat) throw new Error(`grid rows ${body.length} != ${nlon * nlat}`);
  // rows run west->east, then north->south; file coords are rounded, so spacing comes from the extent
  return { lonMin: +spec.lon_min, latMax: +spec.lat_max, nlon, nlat,
    dlon: (+spec.lon_max - +spec.lon_min) / (nlon - 1), dlat: (+spec.lat_max - +spec.lat_min) / (nlat - 1), body, col };
}

async function grid(source) {
  if (!grids.has(source)) {
    const src = SOURCES[source];
    if (!src) throw new Error(`unknown source ${source}`);
    grids.set(source, gridFile(src).then((f) => parseGrid(fs.readFileSync(f, 'utf8'))));
  }
  return grids.get(source);
}

/** Shaking at lat/lon from a Source: { pga (g), pgv (cm/s), mmi, source, label }. Bilinear between grid nodes. */
export async function shakingAt({ lat, lon, source }) {
  const g = await grid(source);
  const fx = (lon - g.lonMin) / g.dlon, fy = (g.latMax - lat) / g.dlat;
  const j = Math.floor(fx), i = Math.floor(fy);
  if (i < 0 || j < 0 || i >= g.nlat - 1 || j >= g.nlon - 1) throw new Error('site is outside this ShakeMap');
  const row = (ii, jj) => g.body[ii * g.nlon + jj].trim().split(/\s+/).map(Number);
  const [a, b, c, d] = [row(i, j), row(i, j + 1), row(i + 1, j), row(i + 1, j + 1)];
  const tx = fx - j, ty = fy - i;
  const at = (k) => (a[k] * (1 - tx) + b[k] * tx) * (1 - ty) + (c[k] * (1 - tx) + d[k] * tx) * ty;
  const src = SOURCES[source];
  return { pga: at(g.col.PGA) / 100, pgv: at(g.col.PGV), mmi: at(g.col.MMI), source, label: src.label, short: src.short, lat, lon };
}

/** US address -> { lat, lon, label } via the Census geocoder (server-side; no key), or null. */
export async function geocode(address) {
  const u = `https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?address=${encodeURIComponent(address)}&benchmark=Public_AR_Current&format=json`;
  const r = await fetch(u, { signal: AbortSignal.timeout(8000) });
  if (!r.ok) return null;
  const m = (await r.json()).result?.addressMatches?.[0];
  return m ? { lat: m.coordinates.y, lon: m.coordinates.x, label: m.matchedAddress } : null;
}
