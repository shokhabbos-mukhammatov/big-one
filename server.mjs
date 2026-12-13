// Big One API + static files. Run: npm run serve (reads .env). The Vite dev server (npm run dev) proxies /api, /runs, /presets, /uploads here.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { simulate, runId, RUNS } from './lib/run.mjs';
import { shakingAt, geocode, SOURCES, SITES } from './lib/shaking.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));
const PORT = +(process.env.PORT || 5173);
const UPLOADS = path.join(root, 'cache', 'uploads');
const PRESETS = [
  { id: 'gourmet', label: 'Wine and gourmet shop (CC0 photo, Wikimedia Commons)', file: 'presets/gourmet.jpg' },
  { id: 'redbay', label: 'Red Bay Coffee shelf (YesSF lobby)', file: 'presets/redbay.png' },
  { id: 'redbay_dias', label: 'Red Bay shelf, with Dias', file: 'presets/redbay_dias.png' },
  { id: 'table', label: 'Hackathon table', file: 'presets/table.png' },
];
const TYPES = { '.mp4': 'video/mp4', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.json': 'application/json', '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const STATIC = ['/runs/', '/presets/', '/uploads/', '/assets/', '/media/', '/app.html', '/llms.txt'];
const jobs = new Map(); // run id -> { events: [], clients: Set<res>, done }

const json = (res, code, body) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
async function body(req, limit = 25e6) {
  const chunks = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > limit) throw new Error('body too large'); chunks.push(c); }
  return Buffer.concat(chunks);
}
function imagePath(image) { // a preset id or an uploads/ name; never an arbitrary path
  const p = PRESETS.find((x) => x.id === image);
  if (p) return path.join(root, p.file);
  const name = path.basename(String(image));
  const f = path.join(UPLOADS, name);
  if (!/^[a-f0-9]{16}\.(png|jpg|jpeg|webp)$/.test(name) || !fs.existsSync(f)) throw new Error('unknown image');
  return f;
}
function push(id, stage, message, data) {
  const job = jobs.get(id), ev = { stage, message, data, t: Date.now() };
  job.events.push(ev);
  for (const c of job.clients) c.write(`data: ${JSON.stringify(ev)}\n\n`);
}

async function startRun(opts) {
  const id = runId(opts);
  if (jobs.has(id) && !jobs.get(id).failed) return id;
  jobs.set(id, { events: [], clients: new Set() });
  simulate({ ...opts, emit: (s, m, d) => push(id, s, m, d) })
    .then(() => { jobs.get(id).done = true; })
    .catch((e) => { console.error(e); jobs.get(id).failed = true; push(id, 'error', String(e.message || e)); });
  return id;
}

http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host}`), p = url.pathname;
    if (p === '/api/meta') return json(res, 200, { sources: SOURCES, sites: SITES, presets: PRESETS.map((x) => ({ ...x, url: '/' + x.file })) });
    if (p === '/api/geocode') return json(res, 200, (await geocode(url.searchParams.get('address') || '')) ?? { error: 'Address not found' });
    if (p === '/api/shaking' && req.method === 'POST') {
      const b = JSON.parse(await body(req, 1e4));
      return json(res, 200, await shakingAt({ lat: +b.lat, lon: +b.lon, source: b.source }));
    }
    if (p === '/api/upload' && req.method === 'POST') {
      const buf = await body(req), ext = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' }[req.headers['content-type']];
      if (!ext) return json(res, 400, { error: 'PNG, JPEG or WebP only' });
      fs.mkdirSync(UPLOADS, { recursive: true });
      const name = `${crypto.createHash('sha1').update(buf).digest('hex').slice(0, 16)}.${ext}`;
      fs.writeFileSync(path.join(UPLOADS, name), buf);
      return json(res, 200, { image: name, url: `/uploads/${name}` });
    }
    if (p === '/api/run' && req.method === 'POST') {
      const b = JSON.parse(await body(req, 1e5));
      const site = { lat: +b.site.lat, lon: +b.site.lon, label: String(b.site.label || '').slice(0, 120) };
      const floor = { n: Math.max(1, +b.floor?.n || 1), of: Math.max(1, +b.floor?.of || 1) };
      const id = await startRun({ image: imagePath(b.image), site, source: SOURCES[b.source] ? b.source : 'sanandreas', floor, seconds: [10, 15, 20].includes(+b.seconds) ? +b.seconds : 15, seeds: [7, 21] });
      return json(res, 200, { id });
    }
    let m = p.match(/^\/api\/run\/(\w{12})\/events$/);
    if (m) {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' });
      const file = path.join(RUNS, m[1], 'run.json');
      if (!jobs.has(m[1]) && fs.existsSync(file)) { res.write(`data: ${JSON.stringify({ stage: 'done', message: 'saved run', data: JSON.parse(fs.readFileSync(file, 'utf8')) })}\n\n`); return; }
      const job = jobs.get(m[1]);
      if (!job) { res.write(`data: ${JSON.stringify({ stage: 'error', message: 'unknown run' })}\n\n`); return res.end(); }
      for (const ev of job.events) res.write(`data: ${JSON.stringify(ev)}\n\n`);
      job.clients.add(res);
      req.on('close', () => job.clients.delete(res));
      return;
    }
    m = p.match(/^\/api\/run\/(\w{12})$/);
    if (m) {
      const f = path.join(RUNS, m[1], 'run.json');
      return fs.existsSync(f) ? json(res, 200, JSON.parse(fs.readFileSync(f, 'utf8'))) : json(res, 404, { error: 'not found' });
    }
    if (p === '/api/backtests') { // saved backtests (made with scripts/backtest.mjs), newest first
      const list = fs.existsSync(RUNS) ? fs.readdirSync(RUNS).filter((d) => fs.existsSync(path.join(RUNS, d, 'backtest.json'))) : [];
      return json(res, 200, list.map((d) => JSON.parse(fs.readFileSync(path.join(RUNS, d, 'backtest.json'), 'utf8'))).sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
    }
    if (p === '/api/runs') { // saved runs, newest first
      const list = fs.existsSync(RUNS) ? fs.readdirSync(RUNS).filter((d) => fs.existsSync(path.join(RUNS, d, 'run.json'))) : [];
      return json(res, 200, list.map((d) => { const r = JSON.parse(fs.readFileSync(path.join(RUNS, d, 'run.json'), 'utf8')); return { id: r.id, createdAt: r.createdAt, site: r.site.label, source: r.sourceLabel, counts: r.counts }; }).sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
    }
    // static: runs/, presets/, uploads/ (and dist/ when built)
    if (STATIC.some((s) => p.startsWith(s)) || p === '/' ) {
      const rel = p === '/' ? 'dist/index.html' : p === '/app.html' ? 'dist/app.html' : p === '/llms.txt' ? 'dist/llms.txt' : p.startsWith('/uploads/') ? path.join('cache', p) : p.startsWith('/assets/') ? path.join('dist', p) : p;
      const file = path.resolve(root, '.' + path.sep + decodeURIComponent(rel));
      // only files inside the served folders, after decoding (an encoded ..%2f must not climb out, e.g. to .env)
      const allowed = ['runs', 'presets', 'media', path.join('cache', 'uploads'), 'dist'].map((d) => path.join(root, d) + path.sep);
      if (!allowed.some((d) => file.startsWith(d)) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return json(res, 404, { error: 'not found' });
      const size = fs.statSync(file).size, type = TYPES[path.extname(file)] || 'application/octet-stream';
      const range = req.headers.range?.match(/bytes=(\d*)-(\d*)/); // video seeking
      if (range) {
        const start = +range[1] || 0, end = range[2] ? +range[2] : size - 1;
        res.writeHead(206, { 'content-type': type, 'content-range': `bytes ${start}-${end}/${size}`, 'accept-ranges': 'bytes', 'content-length': end - start + 1 });
        return fs.createReadStream(file, { start, end }).pipe(res);
      }
      res.writeHead(200, { 'content-type': type, 'content-length': size, 'accept-ranges': 'bytes', 'cache-control': 'no-cache' });
      return fs.createReadStream(file).pipe(res);
    }
    json(res, 404, { error: 'not found' });
  } catch (e) {
    console.error(e);
    json(res, 500, { error: String(e.message || e) });
  }
}).listen(PORT, () => console.log(`Big One API on http://localhost:${PORT}`));
