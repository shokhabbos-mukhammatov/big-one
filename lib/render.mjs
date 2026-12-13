// FastPAN2 Clips (Reactor Generations API), port of ../fastpan2.py. Every Clip is cached by
// hash(image + caption + seed + seconds); with BIGONE_REPLAY=1 only cached Clips are served (demo never waits).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const API = 'https://api.reactor.inc', MODEL = 'reactor/fast-pan2';
const CACHE = fileURLToPath(new URL('../cache/clips/', import.meta.url));
const uploads = new Map(); // image hash -> { fileId, at }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const auth = () => {
  if (!process.env.REACTOR_API_KEY) throw new Error('REACTOR_API_KEY is not set');
  return { Authorization: `Bearer ${process.env.REACTOR_API_KEY}` };
};
async function ok(r) {
  if (!r.ok) throw new Error(`${r.url} -> ${r.status}: ${(await r.text()).slice(0, 300)}`);
  return r;
}

async function upload(image) {
  const buf = fs.readFileSync(image), key = crypto.createHash('sha1').update(buf).digest('hex');
  const hit = uploads.get(key);
  if (hit && Date.now() - hit.at < 20 * 3600e3) return hit.fileId; // file ids live 24 h
  const mime = image.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg';
  const f = await (await ok(await fetch(`${API}/files`, {
    method: 'POST', headers: { ...auth(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: path.basename(image), size: buf.length, mime_type: mime }),
  }))).json();
  await ok(await fetch(f.presigned_url, { method: 'PUT', headers: { 'Content-Type': mime }, body: buf })); // signed URL: no key
  uploads.set(key, { fileId: f.file_id, at: Date.now() });
  return f.file_id;
}

async function submit(input) {
  for (;;) {
    const r = await fetch(`${API}/generations`, {
      method: 'POST', headers: { ...auth(), 'Content-Type': 'application/json' }, body: JSON.stringify({ model: MODEL, input }),
    });
    if (r.status === 429) { await sleep(1000 * +(r.headers.get('retry-after') ?? 10)); continue; }
    return (await (await ok(r)).json()).id;
  }
}

async function wait(id) {
  for (;;) {
    const r = await fetch(`${API}/generations/${id}`, { headers: auth() });
    if (r.status !== 503) {
      const g = await (await ok(r)).json();
      if (g.status === 'succeeded') return g;
      if (g.status === 'failed') throw new Error(`generation ${id} failed: ${JSON.stringify(g.error)}`);
    }
    await sleep(1000 * +(r.headers.get('retry-after') ?? 4));
  }
}

let active = 0;
const queue = [];
async function slot(fn) { // at most 3 generations in flight (burst limit)
  if (active >= 3) await new Promise((r) => queue.push(r));
  active++;
  try { return await fn(); } finally { active--; queue.shift()?.(); }
}

/** One Clip: { seed, dir, mp4, lastFrame, cached }. raw = the caption is a 7-key JSON script. */
export async function renderClip(image, caption, { seconds = 15, seed = 7, raw = true } = {}) {
  const key = crypto.createHash('sha1').update(fs.readFileSync(image)).update(caption).update(`${seed}|${seconds}|${raw}`).digest('hex').slice(0, 16);
  const dir = path.join(CACHE, key), mp4 = path.join(dir, 'output.mp4');
  const clip = { seed, dir, mp4, lastFrame: path.join(dir, 'last_frame.png'), key };
  if (fs.existsSync(mp4)) return { ...clip, cached: true };
  if (process.env.BIGONE_REPLAY === '1') throw new Error('replay mode: clip not cached');
  return slot(async () => {
    const t0 = Date.now();
    const frame = await upload(image);
    const g = await wait(await submit({ prompt: caption, seconds, seed, starting_frame: frame, prompt_mode: raw ? 'raw' : 'rewrite' }));
    fs.mkdirSync(dir, { recursive: true });
    for (const f of g.files) fs.writeFileSync(path.join(dir, f.name), Buffer.from(await (await ok(await fetch(f.url))).arrayBuffer()));
    fs.writeFileSync(path.join(dir, 'caption.json'), caption);
    return { ...clip, cached: false, ms: Date.now() - t0, generation: g.id };
  });
}

export const renderClips = (image, caption, { seconds = 15, seeds = [7, 21], raw = true } = {}) =>
  Promise.all(seeds.map((seed) => renderClip(image, caption, { seconds, seed, raw })));
