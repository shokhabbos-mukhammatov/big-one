// Front-page interactions. The page is complete without this file; it only adds motion and controls.
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
document.documentElement.classList.add('js');

// 1. before/after slider over two synced videos
const cmp = document.querySelector('[data-compare]');
if (cmp) {
  const [vb, va] = cmp.querySelectorAll('video'), range = cmp.querySelector('.c-range');
  cmp.classList.add('on');
  cmp.querySelectorAll('[hidden]').forEach((el) => (el.hidden = false));
  document.querySelector('.c-hint').hidden = false;
  const set = (v) => { cmp.style.setProperty('--pos', `${v}%`); };
  range.addEventListener('input', () => set(range.value));
  set(50);
  // keep the fixed room in step with the unfixed one, so the split shows the same second of the same quake
  vb.addEventListener('timeupdate', () => { if (Math.abs(va.currentTime - vb.currentTime) > 0.15) va.currentTime = vb.currentTime; });
  if (!reduce) { // a short "look, it moves" sweep the first time the hero is seen
    let t0 = null;
    const sweep = (t) => { t0 ??= t; const k = Math.min(1, (t - t0) / 2200); const v = 50 + 30 * Math.sin(k * Math.PI * 2) * (1 - k); range.value = v; set(v); if (k < 1) requestAnimationFrame(sweep); };
    setTimeout(() => requestAnimationFrame(sweep), 900);
  }
}

// 2. count-up numbers
const count = (el) => {
  const to = +el.dataset.count, dec = +(el.dataset.dec ?? 0), suf = el.dataset.suffix ?? '', pre = el.dataset.prefix ?? '';
  if (reduce) return;
  let t0 = null;
  const step = (t) => { t0 ??= t; const k = Math.min(1, (t - t0) / 1100), e = 1 - (1 - k) ** 3; el.textContent = pre + (to * e).toFixed(dec) + suf; if (k < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
};

// 3. reveal sections and start count-ups when they scroll into view
const io = new IntersectionObserver((entries) => entries.forEach((e) => {
  if (!e.isIntersecting) return;
  e.target.classList.add('in');
  e.target.querySelectorAll('[data-count]').forEach(count);
  io.unobserve(e.target);
}), { threshold: 0.12 });
document.querySelectorAll('.reveal, .stats').forEach((el) => io.observe(el));

// 4. place picker: USGS ShakeMap values Big One reads (PGA g, MMI), 1931 MMI wording
const DATA = {
  venue: { sanandreas: [0.34, 8.4], hayward: [0.24, 7.1] }, oakland: { sanandreas: [0.26, 7.6], hayward: [0.38, 8.5] },
  berkeley: { sanandreas: [0.23, 7.2], hayward: [0.55, 8.7] }, sanjose: { sanandreas: [0.29, 7.9], hayward: [0.34, 9.9] },
};
const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
const TEXT = {
  6: '"Broke dishes, fall of knick-knacks, books, pictures. Overturned furniture in many instances."',
  7: '"Overturned heavy furniture, with damage from breaking."',
  8: '"Moved conspicuously, overturned, very heavy furniture."',
};
const pk = document.querySelector('.picker');
if (pk) {
  let site = 'venue', src = 'sanandreas';
  const out = (k) => pk.querySelector(`[data-pk="${k}"]`), meter = pk.querySelector('.pk-meter');
  const show = () => {
    const [pga, mmi] = DATA[site][src], level = Math.round(mmi);
    out('pga').textContent = `${pga.toFixed(2)} g`;
    out('mmi').textContent = ROMAN[level];
    out('text').textContent = `${TEXT[Math.min(8, Math.max(6, level))]} (1931 Modified Mercalli scale${level > 8 ? '; at IX and above the scale is about structural damage' : ''})`;
    meter.style.setProperty('--amp', `${Math.round(pga * 26)}px`); // shake amplitude follows peak acceleration
    meter.style.setProperty('--fill', `${Math.min(100, pga / 0.6 * 100)}%`);
    meter.classList.remove('go'); void meter.offsetWidth; meter.classList.add('go');
  };
  pk.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.site) site = b.dataset.site;
    if (b.dataset.src) src = b.dataset.src;
    b.parentElement.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
    show();
  });
  show();
}
