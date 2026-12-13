// Line a clip up for the hero before/after slider, using the pixel check's own camera fit.
//   node scripts/steady.mjs in.mp4 out.mp4 --follow other.mp4   give in.mp4 the camera motion of other.mp4 (halves line up)
//   node scripts/steady.mjs in.mp4 out.mp4 [zoom]               remove slow drift, keep fast shake (zoom hides uncovered edges)
import { spawn } from 'node:child_process';
import { measure, readFrames } from '../lib/verify.mjs';

const [src, dst, a3, a4] = process.argv.slice(2);
const W = 1248, H = 704, FPS = 24, cx = W / 2, cy = H / 2;
// camera fit: frame = c + s*(photo - c) + d, sampled at 4 fps in 312-px units
const fit = (file) => { const f = readFrames(file); return { fps: f.fps, kx: W / f.w, ky: H / f.h, shifts: measure(f, [], []).shifts }; };
const lerp = ({ fps, kx, ky, shifts }, t) => {
  const x = Math.min(shifts.length - 1, t * fps), i = Math.floor(x), f = x - i, a = shifts[i], b = shifts[Math.min(shifts.length - 1, i + 1)];
  return [a[0] + f * (b[0] - a[0]), (a[1] + f * (b[1] - a[1])) * kx, (a[2] + f * (b[2] - a[2])) * ky];
};
const own = fit(src);
let target, note;
if (a3 === '--follow') {
  const other = fit(a4);
  target = (t) => lerp(other, t);
  note = `follows ${a4}`;
} else {
  const K = 3; // drift = moving average over ±0.75 s
  own.shifts = own.shifts.map((_, i, r) => [0, 1, 2].map((j) => { const w = r.slice(Math.max(0, i - K), i + K + 1); return w.reduce((a, p) => a + p[j], 0) / w.length; }));
  // a fixed zoom so no output pixel maps outside any frame (Z >= s*c / (c - |d|) on both axes)
  const need = Math.max(1, ...own.shifts.map(([s, dx, dy]) => Math.max(s * cx / (cx - Math.abs(dx * own.kx)), s * cy / (cy - Math.abs(dy * own.ky)))));
  const Z = +a3 || Math.ceil(need * 100) / 100;
  target = () => [Z, 0, 0];
  note = `zoom ${Z} (needed ${need.toFixed(3)})`;
}

const dec = spawn('ffmpeg', ['-loglevel', 'error', '-i', src, '-vf', `fps=${FPS},scale=${W}:${H}`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']);
const enc = spawn('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W}x${H}`, '-r', `${FPS}`, '-i', '-', '-c:v', 'libx264', '-crf', '28', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', dst], { stdio: ['pipe', 'inherit', 'inherit'] });
const size = W * H * 3;
let buf = Buffer.alloc(0), n = 0, edge = 0;
const warp = (frame) => {
  // output pixel p sits at photo point c + (p - c - dT)/sT; that point is at c + sB*(photo - c) + dB in this frame
  const t = n++ / FPS, [sB, xB, yB] = lerp(own, t), [sT, xT, yT] = target(t), s = sB / sT, dx = xB - s * xT, dy = yB - s * yT;
  const out = Buffer.alloc(size);
  for (let y = 0; y < H; y++) {
    let fy = Math.round(cy + s * (y - cy) + dy);
    if (fy < 0 || fy >= H) { edge++; fy = Math.min(H - 1, Math.max(0, fy)); }
    for (let x = 0; x < W; x++) {
      let fx = Math.round(cx + s * (x - cx) + dx);
      if (fx < 0 || fx >= W) { edge++; fx = Math.min(W - 1, Math.max(0, fx)); }
      const i = (fy * W + fx) * 3, o = (y * W + x) * 3;
      out[o] = frame[i]; out[o + 1] = frame[i + 1]; out[o + 2] = frame[i + 2];
    }
  }
  return out;
};
dec.stdout.on('data', (chunk) => {
  buf = Buffer.concat([buf, chunk]);
  while (buf.length >= size) { if (!enc.stdin.write(warp(buf.subarray(0, size)))) dec.stdout.pause(); buf = buf.subarray(size); }
});
enc.stdin.on('drain', () => dec.stdout.resume());
dec.on('close', () => enc.stdin.end());
enc.on('close', (code) => { console.log(`${dst}: ${n} frames, ${note}; uncovered-edge samples ${(100 * edge / (n * W * H)).toFixed(2)}%`); process.exit(code); });
