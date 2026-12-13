import React, { useEffect, useRef, useState } from 'react';
import { DangerMap, VideoCheck, VerifyTable, TrustLine } from './Overlays.jsx';

// Big One: Room -> Shaking -> Hazards -> Quake -> Fixes -> Report (+ Backtest). Terms: CONTEXT.md.
const STEPS = [
  { id: 'room', label: 'Room', group: 'Set up' },
  { id: 'shaking', label: 'Shaking', group: 'Simulate' }, { id: 'hazards', label: 'Hazards', group: 'Simulate' },
  { id: 'quake', label: 'Quake', group: 'Simulate' }, { id: 'fixes', label: 'Fixes', group: 'Simulate' },
  { id: 'report', label: 'Report', group: 'Result' },
  { id: 'backtest', label: 'Backtest', group: 'Proof' },
];
const SCENARIOS = ['sanandreas', 'hayward'];
const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
// 1931 Modified Mercalli scale, full version (Wood & Neumann), as reproduced by Caltech SCEDC
const MMI_TEXT = {
  4: 'Rattling of dishes, windows, doors; glassware and crockery clink and clash.',
  5: 'Overturned vases, small or unstable objects, in many instances, with occasional fall.',
  6: 'Broke dishes, fall of knick-knacks, books, pictures. Overturned furniture in many instances.',
  7: 'Overturned heavy furniture, with damage from breaking.',
  8: 'Moved conspicuously, overturned, very heavy furniture.',
};
const mmiText = (m) => MMI_TEXT[Math.min(8, Math.max(4, Math.round(m)))];
const LABEL = { breaks: 'breaks', falls: 'falls', topples: 'topples', slides: 'slides', shifts: 'shifts', rocks: 'rocks', rattles: 'rattles', swings: 'swings', stays: 'stays' };
const $ = (a, b) => (a === b ? `$${a}` : `$${a}–$${b}`);
const getJSON = (u, o) => fetch(u, o).then((r) => r.json());

export default function App() {
  const [step, setStep] = useState('room');
  const [meta, setMeta] = useState(null);
  const [image, setImage] = useState('redbay');
  const [imageUrl, setImageUrl] = useState('/presets/redbay.png');
  const [site, setSite] = useState(null);
  const [siteKey, setSiteKey] = useState('venue');
  const [source, setSource] = useState('sanandreas');
  const [floor, setFloor] = useState({ n: 1, of: 1 });
  const [preview, setPreview] = useState({});
  const [runId, setRunId] = useState(null);
  const [log, setLog] = useState([]);
  const [live, setLive] = useState({}); // partial results while a run streams
  const [run, setRun] = useState(null);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [runs, setRuns] = useState([]);

  useEffect(() => { getJSON('/api/meta').then((m) => { setMeta(m); setSite(m.sites.venue); }); getJSON('/api/runs').then(setRuns); }, []);
  useEffect(() => { // shaking preview for both scenarios at the chosen site
    if (!site) return;
    for (const s of SCENARIOS) getJSON('/api/shaking', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...site, source: s }) })
      .then((r) => setPreview((p) => ({ ...p, [s]: r.error ? null : r })));
  }, [site]);

  const start = async () => {
    setErr(''); setLog([]); setLive({}); setRun(null); setBusy('Starting');
    const r = await getJSON('/api/run', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ image, site, source, floor, seconds: 15 }) });
    if (r.error) { setErr(r.error); setBusy(''); return; }
    setRunId(r.id); follow(r.id);
  };
  const follow = (id) => {
    const es = new EventSource(`/api/run/${id}/events`);
    es.onerror = () => { es.close(); setBusy(''); }; // no auto-reconnect: the server would replay every event again
    es.onmessage = (m) => {
      const ev = JSON.parse(m.data);
      setLog((l) => [...l, ev]);
      setBusy(ev.message);
      if (ev.stage === 'shaking' && ev.data?.shaking) { setLive((x) => ({ ...x, shaking: ev.data.shaking })); setStep('shaking'); }
      if (ev.stage === 'physics') setLive((x) => ({ ...x, ...ev.data }));
      if (ev.stage === 'scene') setLive((x) => ({ ...x, objects: ev.data?.objects ?? x.objects }));
      if (ev.stage === 'done') { setRun(ev.data); setBusy(''); es.close(); getJSON('/api/runs').then(setRuns); }
      if (ev.stage === 'error') { setErr(ev.message); setBusy(''); es.close(); }
    };
  };
  const openRun = (id) => { setRunId(id); setLog([]); setLive({}); setRun(null); follow(id); setStep('quake'); };

  const R = run ?? live; // what we know so far
  const groups = [...new Set(STEPS.map((s) => s.group))];
  const crumb = STEPS.find((s) => s.id === step).label;

  return (
    <div className="ds">
      <aside className="ds-side">
        <a className="ds-brand" href="/" style={{ textDecoration: 'none', color: 'inherit' }}><span className="dot" style={{ color: 'var(--orange)' }}>●</span> Big One</a>
        <div className="bo-side-sub">The next Bay Area quake, simulated in your room with USGS data, mechanics and FastPAN2.</div>
        <nav className="ds-nav">
          {groups.map((g) => (
            <div key={g} className="ds-group">
              <span className="ds-gh">{g}</span>
              {STEPS.filter((s) => s.group === g).map((s, i) => (
                <button key={s.id} className={step === s.id ? 'on' : ''} onClick={() => setStep(s.id)}><span>{s.label}</span></button>
              ))}
            </div>
          ))}
          {runs.length > 0 && (
            <div className="ds-group bo-runs">
              <span className="ds-gh">Saved runs</span>
              {runs.slice(0, 6).map((r) => (
                <button key={r.id} className={r.id === runId ? 'on' : ''} onClick={() => openRun(r.id)} title={`${r.site} · ${r.source}`}>
                  <span>{r.site.split(',')[0]} · {r.counts.before}→{r.counts.after}</span>
                </button>
              ))}
            </div>
          )}
        </nav>
        <div className="ds-foot"><span className="ds-co-t"><em>{busy ? busy : run ? 'Run ready' : 'Ready'}</em></span></div>
      </aside>

      <div className="ds-body dark">
        <div className="ds-top">
          <nav aria-label="Breadcrumb" className="ds-crumb">Big One <i>/</i> <b>{crumb}</b></nav>
          <span className="ds-top-r">
            {busy && <span className="ds-busy"><span className="si-spin dark" />{busy}</span>}
            <button className="ds-run-btn" onClick={start} disabled={!site || !!busy}>Run the quake</button>
          </span>
        </div>
        <main className="db-main">
          {err && <div className="rp"><div className="bo-note bo-warn">{err}</div></div>}
          {step === 'room' && <Room {...{ meta, image, setImage, imageUrl, setImageUrl, site, setSite, siteKey, setSiteKey, source, setSource, floor, setFloor, preview, start, busy }} />}
          {step === 'shaking' && <Shaking R={R} />}
          {step === 'hazards' && <Hazards R={R} runId={runId} />}
          {step === 'quake' && <Quake run={run} busy={busy} log={log} />}
          {step === 'fixes' && <Fixes R={R} />}
          {step === 'report' && <Report run={run} />}
          {step === 'backtest' && <Backtest />}
          <Next step={step} setStep={setStep} />
        </main>
      </div>
    </div>
  );
}

function Next({ step, setStep }) {
  const i = STEPS.findIndex((s) => s.id === step);
  if (i >= STEPS.length - 2) return null;
  return <div><button className="bo-btn ghost" onClick={() => setStep(STEPS[i + 1].id)}>Next: {STEPS[i + 1].label} →</button></div>;
}
const Head = ({ title, sub }) => <div className="bo-head"><h1>{title}</h1>{sub && <p>{sub}</p>}</div>;
const Wait = ({ what }) => <div className="rp"><div className="bo-note">{what ?? 'Run the quake to see this.'}</div></div>;

function Room({ meta, image, setImage, imageUrl, setImageUrl, site, setSite, siteKey, setSiteKey, source, setSource, floor, setFloor, preview, start, busy }) {
  const [address, setAddress] = useState('');
  const [geoErr, setGeoErr] = useState('');
  const file = useRef();
  const upload = async (f) => {
    if (!f) return;
    const r = await getJSON('/api/upload', { method: 'POST', headers: { 'content-type': f.type }, body: f });
    if (r.error) return setGeoErr(r.error);
    setImage(r.image); setImageUrl(r.url);
  };
  const find = async () => {
    setGeoErr('');
    const r = await getJSON(`/api/geocode?address=${encodeURIComponent(address)}`);
    if (r.error) return setGeoErr(r.error);
    setSite(r); setSiteKey('address');
  };
  if (!meta) return <Wait what="Loading…" />;
  return (
    <>
      <Head title="Which room, where?" sub="Pick or upload a photo of a room, set where it is, and choose the earthquake. The shaking comes from USGS ShakeMap scenarios; what moves comes from mechanics; FastPAN2 renders it in your photo." />
      <section className="rp">
        <div className="rp-h"><span>Room photo</span><span>landscape works best</span></div>
        <div className="bo-photos">
          {meta.presets.map((p) => (
            <button key={p.id} className={`bo-photo ${image === p.id ? 'on' : ''}`} onClick={() => { setImage(p.id); setImageUrl(p.url); }}>
              <img src={p.url} alt="" /><span>{p.label}</span>
            </button>
          ))}
          {!meta.presets.some((p) => p.id === image) && <div className="bo-photo on"><img src={imageUrl} alt="your room" /><span>Your photo</span></div>}
          <label className="bo-upload">+ Upload a room photo<input ref={file} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => upload(e.target.files[0])} /></label>
        </div>
      </section>
      <section className="rp">
        <div className="rp-h"><span>Where is it?</span><span>{site?.label}</span></div>
        <div className="bo-row">
          {Object.entries(meta.sites).map(([k, s]) => <button key={k} className={`bo-chip ${siteKey === k ? 'on' : ''}`} onClick={() => { setSite(s); setSiteKey(k); }}>{s.label.split(',')[0]}</button>)}
        </div>
        <div className="bo-row">
          <input className="bo-input" placeholder="or type a Bay Area address" value={address} onChange={(e) => setAddress(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && find()} />
          <button className="bo-btn ghost" onClick={find} disabled={!address}>Find</button>
          <span className="label">floor</span>
          <input className="bo-input bo-num" aria-label="Floor number" type="number" min="1" value={floor.n} onChange={(e) => setFloor({ ...floor, n: +e.target.value || 1 })} />
          <span className="label">of</span>
          <input className="bo-input bo-num" aria-label="Floors in the building" type="number" min="1" value={floor.of} onChange={(e) => setFloor({ ...floor, of: +e.target.value || 1 })} />
        </div>
        {geoErr && <div className="bo-note bo-warn">{geoErr}</div>}
      </section>
      <div className="bo-grid2">
        {SCENARIOS.map((s) => {
          const p = preview[s];
          return (
            <button key={s} className={`bo-scen ${source === s ? 'on' : ''}`} onClick={() => setSource(s)}>
              <b>{meta.sources[s].label}</b>
              <em>USGS ShakeMap scenario: one modeled earthquake, not a forecast.</em>
              <div className="bo-big">{p ? p.pga.toFixed(2) : '…'}<small>g PGA</small> {p ? ROMAN[Math.round(p.mmi)] : ''}<small>MMI</small></div>
            </button>
          );
        })}
      </div>
      <div><button className="bo-btn" onClick={start} disabled={!site || !!busy}>Run the quake</button></div>
    </>
  );
}

function Shaking({ R }) {
  const s = R.shaking;
  if (!s) return <Wait />;
  return (
    <>
      <Head title={`${s.short} at this site`} sub={`${s.label}. Values are read from the USGS ShakeMap grid at ${s.lat.toFixed(4)}, ${s.lon.toFixed(4)}.`} />
      <div className="bo-grid3">
        <div className="rp bo-stat"><span className="label">Peak ground acceleration</span><div className="bo-big">{s.pga.toFixed(2)}<small>g</small></div></div>
        <div className="rp bo-stat"><span className="label">Peak ground velocity</span><div className="bo-big">{s.pgv.toFixed(0)}<small>cm/s</small></div></div>
        <div className="rp bo-stat"><span className="label">Intensity</span><div className="bo-big">{ROMAN[Math.round(s.mmi)]}<small>MMI {s.mmi.toFixed(1)}</small></div></div>
      </div>
      <section className="rp">
        <div className="rp-h"><span>What intensity {ROMAN[Math.round(s.mmi)]} means indoors</span></div>
        <div className="bo-quote">"{mmiText(s.mmi)}"<cite>Modified Mercalli Intensity scale, 1931 full version (Wood & Neumann), via Caltech SCEDC</cite></div>
        <div className="bo-note">A mapped intensity is uncertain by about ±0.65 MMI (Worden et al. 2012), so every object is simulated in three futures: the mapped shaking, and about half a level weaker and stronger.</div>
      </section>
    </>
  );
}

function Hazards({ R, runId }) {
  const [fixed, setFixed] = useState(false);
  if (!R.before) return <Wait />;
  const objs = new Map((R.objects ?? []).map((o) => [o.id, o]));
  const rows = [...R.before].sort((a, b) => b.futures - a.futures || (b.hazard - a.hazard));
  const outs = fixed && R.after ? R.after : R.before;
  return (
    <>
      <Head title={`${R.before.filter((o) => o.hazard).length} hazards in this room`} sub="Each object is checked against when it starts to slide or rock (its shape and grip) and whether the shaking is strong and fast enough to tip it over (Housner 1963; Ishiyama 1982). Items on shelves feel about twice the floor shaking (ASCE 7 component amplification). Hover a box for the numbers." />
      {R.objects?.some((o) => o.box) && runId && (
        <section className="rp">
          <div className="rp-h"><span>Danger map</span>
            <span className="bo-row" style={{ padding: 0 }}>
              <button className={`bo-chip ${!fixed ? 'on' : ''}`} onClick={() => setFixed(false)}>As it is</button>
              <button className={`bo-chip ${fixed ? 'on' : ''}`} onClick={() => setFixed(true)} disabled={!R.after}>After fixes</button>
            </span>
          </div>
          <DangerMap src={`/runs/${runId}/room.png`} objects={R.objects} outcomes={outs} />
        </section>
      )}
      <section className="rp">
        <div className="rp-h"><span>Objects</span><span>falls in how many of 3 futures</span></div>
        <table className="rp-t"><tbody>
          {rows.map((o) => (
            <tr key={o.id}>
              <td style={{ width: 90 }}><span className={`bo-badge ${o.status}`}>{LABEL[o.status]}</span></td>
              <td><b style={{ color: '#fff', fontWeight: 500 }}>{o.name}</b> {o.where}
                <div className="bo-why">{o.reason}</div>
                {objs.get(o.id)?.flags?.length > 0 && <div className="bo-why bo-warn">{objs.get(o.id).flags.join(' · ')}</div>}
              </td>
              <td style={{ width: 70 }}><span className="bo-dots">{[0, 1, 2].map((i) => <i key={i} className={i < o.futures ? 'on' : ''} />)}</span></td>
            </tr>
          ))}
        </tbody></table>
      </section>
    </>
  );
}

function Quake({ run, busy, log }) {
  const a = useRef(), b = useRef();
  const both = (fn) => [a.current, b.current].forEach((v) => v && fn(v));
  if (!run) return (
    <>
      <Head title="Rendering the quake" sub="FastPAN2 renders each scripted outcome from your photo: before, and after the fixes. Two seeds each; the clip that best shows the script is kept." />
      <section className="rp"><div className="rp-h"><span>Progress</span></div><div className="bo-log">{log.length ? log.map((e, i) => <div key={i}><b>{e.stage}</b> {e.message}</div>) : 'Run the quake to start.'}</div></section>
    </>
  );
  const check = (k) => run.clips[k][0];
  const names = new Map(run.objects.map((o) => [o.id, o.name]));
  return (
    <>
      <Head title={`${run.counts.before} hazards → ${run.counts.after} after ${$(run.plan.costLow, run.plan.costHigh)} of fixes`} sub={`${run.sourceLabel} at ${run.site.label}. Simulated video: what moves is decided by USGS shaking and mechanics; the pixel check below measures whether the video shows exactly that.`} />
      <div className="bo-vids">
        {[['before', 'AS IT IS', a], ['after', 'AFTER FIXES', b]].map(([k, tag, ref]) => (
          <VideoCheck key={k} videoRef={ref} src={`/runs/${run.id}/${k}.mp4`} verify={run.verify?.[k]} heat={run.verify ? `/runs/${run.id}/${k}_heat.png` : null} tag={tag} badge="SIMULATION" />
        ))}
      </div>
      <div className="bo-row" style={{ padding: 0 }}>
        <button className="bo-btn" onClick={() => both((v) => { v.currentTime = 0; v.play(); })}>Play both</button>
        <button className="bo-btn ghost" onClick={() => both((v) => v.pause())}>Pause</button>
        <span className="bo-why" style={{ marginLeft: 8 }}>Boxes fill as their pixels change; at the end each is marked ✓ (video matches the physics) or ✗. "What changed" shows every pixel that differs from the first frame: amber where the physics expected it, magenta where it didn't.</span>
      </div>
      {run.verify && (
        <div className="bo-grid2">
          {['before', 'after'].map((k) => (
            <section key={k} className="rp">
              <div className="rp-h"><span>Pixel check · {k === 'before' ? 'as it is' : 'after fixes'}</span><span><TrustLine verify={run.verify[k]} /></span></div>
              <VerifyTable verify={run.verify[k]} names={names} />
            </section>
          ))}
        </div>
      )}
      <div className="bo-grid2">
        {['before', 'after'].map((k) => (
          <section key={k} className="rp">
            <div className="rp-h"><span>Second opinion · Claude looks at 3 frames · {k}</span><span>score {check(k).score.toFixed(2)}</span></div>
            <ul className="rp-list">{check(k).shown.map((e) => <li key={e.id}>{e.shown ? '✓' : '✗'} {e.note}</li>)}</ul>
            {check(k).vanished.length > 0 && <div className="bo-note bo-warn">Glitch: {check(k).vanished.join('; ')}</div>}
          </section>
        ))}
      </div>
    </>
  );
}

function Fixes({ R }) {
  if (!R.plan) return <Wait />;
  return (
    <>
      <Head title={`${R.plan.fixes.length} fixes, ${$(R.plan.costLow, R.plan.costHigh)}`} sub="Fixes from the Earthquake Country Alliance 'Secure Your Space' guidance; prices are approximate retail, Dec 2026." />
      <section className="rp">
        <table className="rp-t"><tbody>
          {R.plan.fixes.map((f, i) => (
            <tr key={i}><td><b style={{ color: '#fff', fontWeight: 500 }}>{f.label}</b> {f.where}<div className="bo-why">{f.tier} · {f.source}</div></td><td style={{ width: 110, textAlign: 'right' }}>{$(f.costLow, f.costHigh)}</td></tr>
          ))}
        </tbody></table>
      </section>
      {R.after && <section className="rp"><div className="bo-headline">Hazards: <em>{R.before.filter((o) => o.hazard).length}</em> → <em>{R.after.filter((o) => o.hazard).length}</em> with these fixes.</div></section>}
    </>
  );
}

function Report({ run }) {
  if (!run) return <Wait />;
  const hz = run.before.filter((o) => o.futures > 0).sort((a, b) => b.futures - a.futures);
  const word = run.counts.before === 0 ? 'LOW RISK' : run.counts.after === 0 ? 'FIX IT TODAY' : 'FIX + REARRANGE';
  return (
    <div className="memo">
      <header className="memo-h">
        <div><span className="rp-k">Big One report · {run.site.label}</span><h1>{run.sourceLabel}</h1></div>
        <span className="memo-badge">{word}</span>
      </header>
      <div className="rp-grid">
        <div className="rp-col">
          <section className="rp"><div className="rp-h"><span>Summary</span></div>
            <div className="bo-quote">At this site the scenario shakes the ground at <b>{run.shaking.pga.toFixed(2)} g</b> (intensity {ROMAN[Math.round(run.shaking.mmi)]}). In this room <b>{run.counts.before}</b> object(s) fall or break in the mapped shaking and <b>{hz.length}</b> in at least one of three futures. <b>{run.plan.fixes.length}</b> fixes costing about <b>{$(run.plan.costLow, run.plan.costHigh)}</b> bring that to <b>{run.counts.after}</b>.</div>
          </section>
          <section className="rp"><div className="rp-h"><span>Do this week</span></div>
            <ol className="rp-list">{run.plan.fixes.map((f, i) => <li key={i}>{f.label} — {f.where} ({$(f.costLow, f.costHigh)})</li>)}</ol>
          </section>
          <section className="rp"><div className="rp-h"><span>When it shakes</span></div>
            <ul className="rp-list"><li>Drop, Cover, and Hold On where you are.</li><li>Don't run outside and don't stand in a doorway.</li><li>Stay away from shelves, glass and hanging things; in a shop, get low next to a large cart or unit.</li></ul>
            <div className="rp-f">ShakeOut / Earthquake Country Alliance recommended actions (2021).</div>
          </section>
        </div>
        <div className="rp-col">
          <section className="rp"><div className="rp-h"><span>What falls</span><span>futures</span></div>
            <table className="rp-t"><tbody>{hz.map((o) => <tr key={o.id}><td>{o.name}</td><td className="n">{o.futures}/3</td></tr>)}</tbody></table>
          </section>
          {run.verify && (
            <section className="rp"><div className="rp-h"><span>Can you trust the video?</span></div>
              <ul className="rp-list">
                <li>As it is: <TrustLine verify={run.verify.before} /></li>
                <li>After fixes: <TrustLine verify={run.verify.after} /></li>
              </ul>
              <div className="rp-f">Measured frame by frame with no AI: each object's pixels are compared with the first frame after undoing the camera shake, zoom and parallax.</div>
            </section>
          )}
          <section className="rp"><div className="rp-h"><span>How sure we are</span></div>
            <ul className="rp-list">
              <li>Shaking: USGS scenario, one realization; mapped intensity ±0.65 MMI.</li>
              <li>Sizes are estimated from one photo (about ±30%).</li>
              <li>The tipping rule is conservative for large furniture in short, sharp shaking, and not conservative for uneven bases, top-heavy loads and upper floors.</li>
              <li>The video is a rendering of these outcomes, not a physics simulation; glitches are flagged by the clip check.</li>
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}

function Backtest() {
  const [list, setList] = useState(null);
  const a = useRef(), b = useRef();
  useEffect(() => { getJSON('/api/backtests').then(setList); }, []);
  // newest real (non-smoke) clip measured by the pixel check; its blind run (mechanics only) and its run with the intensity check
  const real = (list ?? []).filter((x) => !String(x.credit).startsWith('SMOKE') && x.verifyReal);
  const same = real.filter((x) => x.source === real[0]?.source);
  const blind = same.find((x) => x.rule?.startsWith('mechanics only'));
  const bt = same.find((x) => x.rule?.includes('intensity')) ?? same[0];
  if (!bt) return <><Head title="Backtest: does it match a real quake?" sub="Real footage of a real earthquake: we take its first frame, read that quake's own USGS ShakeMap at the camera, predict what falls, and compare with what actually fell." /><Wait what={list ? 'No backtest yet. Run scripts/backtest.mjs with a real clip.' : 'Loading…'} /></>;
  const pct = (x) => (x == null ? '–' : `${Math.round(x * 100)}%`);
  const both = (fn) => [a.current, b.current].forEach((v) => v && fn(v));
  const Row = ({ name, why, x }) => (
    <tr><td><b style={{ color: '#fff', fontWeight: 500 }}>{name}</b><div className="bo-why">{why}</div></td>
      {['recall', 'precision', 'accuracy'].map((k) => <td key={k} style={{ width: 84 }}><span className="bo-big" style={{ fontSize: 24 }}>{pct(x?.[k])}</span></td>)}</tr>
  );
  return (
    <>
      <Head title={`Backtest: ${bt.sourceLabel}`} sub={`Camera at ${bt.site.label}. USGS ShakeMap there: ${bt.shaking.pga.toFixed(2)} g, ${bt.shaking.pgv.toFixed(0)} cm/s, intensity ${ROMAN[Math.round(bt.shaking.mmi)]}. Same first frame, two endings. The same pixel check that verifies our simulations measures what really fell in the real footage.`} />
      <div className="bo-vids">
        <VideoCheck videoRef={a} src={`/runs/${bt.id}/real.mp4`} verify={bt.verifyReal} heat={`/runs/${bt.id}/real_heat.png`} tag="REAL FOOTAGE" credit={bt.credit} />
        <VideoCheck videoRef={b} src={`/runs/${bt.id}/sim.mp4`} verify={bt.verifySim} heat={`/runs/${bt.id}/sim_heat.png`} tag="BIG ONE PREDICTION" badge="SIMULATION" />
      </div>
      <div className="bo-row" style={{ padding: 0 }}><button className="bo-btn" onClick={() => both((v) => { v.currentTime = 0; v.play(); })}>Play both</button></div>
      <section className="rp">
        <div className="rp-h"><span>Two rules, judged by two independent labellers</span><span>real falls caught · predicted falls that happened · objects right</span></div>
        <table className="rp-t"><tbody>
          {blind && <Row name="Blind: mechanics only · pixel labels" why="The rule before this clip. At 0.10 g the tipping rule says the bottles hold." x={blind.metrics} />}
          {blind && <Row name="Blind: mechanics only · Claude labels" why="Same predictions, judged by Claude reading frames of the real clip." x={blind.metricsClaude} />}
          <Row name="With intensity check · pixel labels" why="Added after the blind miss: the 1931 intensity scale says small, unstable objects fall from intensity V." x={bt.metrics} />
          <Row name="With intensity check · Claude labels" why="Same predictions, judged by Claude." x={bt.metricsClaude} />
        </tbody></table>
        <div className="bo-note">The pixel and Claude labellers agree on {pct(bt.labelAgreement)} of objects. Pixel labels: an object is "fell" if it is gone from its place, or if debris landed in its fall zone (for loose contents); Claude is used only where the pixels are unclear. One clip, {bt.metrics.n} objects: a sanity check, not a validation; the intensity check was added after seeing the blind miss.</div>
      </section>
      <section className="rp">
        <div className="rp-h"><span>Object by object</span><span>predicted · pixels · Claude</span></div>
        <table className="rp-t"><tbody>
          {bt.rows.map((r) => (
            <tr key={r.id}>
              <td><b style={{ color: '#fff', fontWeight: 500 }}>{r.name}</b> {r.where}<div className="bo-why">{r.reason}</div>
                {r.pixels && <div className="bo-why">pixels: presence {r.pixels.presence ?? '–'}, fall zone changed {Math.round((r.pixels.zoneChange ?? 0) * 100)}%{r.pixels.debris ? ' (debris)' : ''}</div>}
                {r.claude?.note && <div className="bo-why">Claude: {r.claude.note}</div>}
              </td>
              <td style={{ width: 100 }}><span className={`bo-badge ${r.predicted ? 'falls' : ''}`}>{r.predicted ? `falls ${r.futures}/3` : 'stays'}</span></td>
              <td style={{ width: 80 }}><span className={`bo-badge ${r.actualBy === 'pixels' && r.actual ? 'falls' : ''}`}>{r.actualBy !== 'pixels' ? 'unclear' : r.actual ? 'fell' : 'stayed'}</span></td>
              <td style={{ width: 80 }}><span className={`bo-badge ${r.claude?.fell ? 'falls' : ''}`}>{r.claude == null ? '–' : r.claude.fell ? 'fell' : 'stayed'}</span></td>
              <td style={{ width: 26 }}>{r.actual == null ? '' : r.actual === r.predicted ? '✓' : '✗'}</td>
            </tr>
          ))}
        </tbody></table>
      </section>
    </>
  );
}
