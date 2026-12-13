import React, { useEffect, useRef, useState } from 'react';

// Drawing the evidence: where the danger is (from the physics) and what the video actually shows (from the pixels).
// Boxes are fractions of the 1248x704 frame, so one viewBox fits the photo, the clips and the heat maps.
const VW = 1248, VH = 704;
const FALLS = new Set(['falls', 'breaks', 'topples']);
const MOVES = new Set(['slides', 'shifts', 'rocks']);
export const outcomeColor = (s, held) => (held ? '#39d98a' : FALLS.has(s) ? '#ff4d1f' : MOVES.has(s) ? '#ffd166' : s === 'swings' ? '#4ea3ff' : '#39d98a');
const VERDICT = { agrees: '#39d98a', disagrees: '#ff3cc8', unclear: '#8d979a' };
const rect = ([x0, y0, x1, y1]) => ({ x: x0 * VW, y: y0 * VH, width: Math.max(2, (x1 - x0) * VW), height: Math.max(2, (y1 - y0) * VH) });

/** The photo with every Object's box coloured by its Outcome, and the fall path and landing zone of each Hazard. */
export function DangerMap({ src, objects, outcomes, zones = true }) {
  const [hover, setHover] = useState(null);
  const byId = new Map((outcomes ?? []).map((o) => [o.id, o]));
  const list = (objects ?? []).filter((o) => o.box && byId.has(o.id));
  const fallZone = ([x0, , x1, y1], floorY) => { // same rule as lib/verify.mjs fallZone
    const w = x1 - x0, floor = Math.max(y1, floorY ?? y1);
    return [Math.max(0, x0 - 0.15 * w), Math.max(y1, floor - 0.12), Math.min(1, x1 + 0.15 * w), Math.min(1, floor + 0.05)];
  };
  const h = hover && byId.get(hover);
  return (
    <div className="bo-map">
      <img src={src} alt="room" />
      <svg viewBox={`0 0 ${VW} ${VH}`} preserveAspectRatio="none">
        <defs>
          <pattern id="hatch" width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="14" height="14" fill="rgba(255,77,31,.18)" /><line x1="0" y1="0" x2="0" y2="14" stroke="rgba(255,77,31,.55)" strokeWidth="5" />
          </pattern>
        </defs>
        {zones && list.filter((o) => byId.get(o.id).futures > 0).map((o) => {
          const z = fallZone(o.box, o.floorY), [x0, , x1, y1] = o.box;
          const path = `M ${x0 * VW} ${y1 * VH} L ${x1 * VW} ${y1 * VH} L ${z[2] * VW} ${z[1] * VH} L ${z[0] * VW} ${z[1] * VH} Z`;
          return (
            <g key={`z-${o.id}`} opacity={hover && hover !== o.id ? 0.25 : 1}>
              <path d={path} fill="rgba(255,77,31,.10)" />
              <rect {...rect(z)} fill="url(#hatch)" stroke="rgba(255,77,31,.8)" strokeDasharray="8 6" strokeWidth="2" />
            </g>
          );
        })}
        {list.map((o, i) => {
          const out = byId.get(o.id), c = outcomeColor(out.status, !!out.fixLabel && !FALLS.has(out.status)), r = rect(o.box);
          return (
            <g key={o.id} onMouseEnter={() => setHover(o.id)} onMouseLeave={() => setHover(null)} style={{ cursor: 'pointer' }} opacity={hover && hover !== o.id ? 0.35 : 1}>
              <rect {...r} fill={FALLS.has(out.status) ? 'rgba(255,77,31,.18)' : 'transparent'} stroke={c} strokeWidth={hover === o.id ? 5 : 3} rx="4" />
              <rect x={r.x} y={Math.max(0, r.y - 26)} width="30" height="24" fill={c} rx="3" />
              <text x={r.x + 15} y={Math.max(0, r.y - 26) + 17} textAnchor="middle" fontSize="16" fontWeight="700" fill="#07090a">{i + 1}</text>
            </g>
          );
        })}
      </svg>
      {h && (
        <div className="bo-tip">
          <b>{h.name}</b> {h.where}<br />
          <span style={{ color: outcomeColor(h.status) }}>{h.status}{h.fixLabel ? ` · held by ${h.fixLabel}` : ''}</span> · falls in {h.futures}/3 futures
          <div className="bo-why">{h.reason}</div>
        </div>
      )}
      <div className="bo-legend">
        <span><i style={{ background: '#ff4d1f' }} />falls / breaks</span><span><i style={{ background: '#ffd166' }} />moves, stays up</span>
        <span><i style={{ background: '#39d98a' }} />stays / held by a fix</span><span><i className="hatch" />where it lands</span>
      </div>
    </div>
  );
}

/** A clip with the pixel check drawn on it: boxes fill as their pixels change, outlined by verdict; optional heat map. */
export function VideoCheck({ src, verify, heat, tag, badge, credit, videoRef }) {
  const own = useRef(), ref = videoRef ?? own;
  const [t, setT] = useState(0), [showHeat, setShowHeat] = useState(false), [showBoxes, setShowBoxes] = useState(true);
  useEffect(() => {
    const v = ref.current; if (!v) return undefined;
    const on = () => setT(v.currentTime);
    v.addEventListener('timeupdate', on); v.addEventListener('seeked', on);
    return () => { v.removeEventListener('timeupdate', on); v.removeEventListener('seeked', on); };
  }, [ref, src]);
  const fps = verify?.fps ?? 4, objs = verify?.objects ?? [];
  const i = Math.max(0, Math.min((verify?.frames ?? 1) - 1, Math.round(t * fps)));
  const ended = ref.current && ref.current.duration && t >= ref.current.duration - 0.6;
  return (
    <div className="bo-vid">
      <video ref={ref} src={src} muted playsInline controls />
      {heat && showHeat && <img className="bo-heat" src={heat} alt="where the picture changed" />}
      {showBoxes && objs.length > 0 && (
        <svg className="bo-vsvg" viewBox={`0 0 ${VW} ${VH}`} preserveAspectRatio="none">
          {objs.map((o) => {
            const r = rect(o.box), live = o.series?.[i] ?? 0, c = ended ? VERDICT[o.verdict] ?? '#8d979a' : '#ffd166';
            return (
              <g key={o.id}>
                <rect {...r} fill={`rgba(255,170,40,${Math.min(0.55, live * 0.8)})`} stroke={c} strokeWidth="3" strokeDasharray={o.expected === 'not scored' ? '8 6' : ''} rx="4" />
                {ended && o.expected !== 'not scored' && <text x={r.x + 8} y={r.y + 26} fontSize="24" fontWeight="800" fill={c}>{o.verdict === 'agrees' ? '✓' : o.verdict === 'disagrees' ? '✗' : '?'}</text>}
              </g>
            );
          })}
        </svg>
      )}
      <span className="bo-tag">{tag}</span>
      {badge && <span className="bo-sim">{badge}</span>}
      {credit && <span className="bo-credit">{credit}</span>}
      <div className="bo-vtools">
        <button className={`bo-chip ${showBoxes ? 'on' : ''}`} onClick={() => setShowBoxes((x) => !x)}>Pixel check</button>
        {heat && <button className={`bo-chip ${showHeat ? 'on' : ''}`} onClick={() => setShowHeat((x) => !x)}>What changed</button>}
      </div>
    </div>
  );
}

/** Per Object: what the physics said, what the pixels show, timing, verdict. */
export function VerifyTable({ verify, names }) {
  if (!verify) return null;
  const pct = (x) => `${Math.round(x * 100)}%`;
  return (
    <table className="rp-t"><tbody>
      {verify.objects.map((o) => (
        <tr key={o.id}>
          <td><b style={{ color: '#fff', fontWeight: 500 }}>{names?.get(o.id) ?? o.id}</b>
            <div className="bo-why">physics: {o.status} · pixels: {o.observed === 'gone' ? 'gone from its place' : o.observed === 'there' ? 'still there' : 'unclear'}{o.debris ? ', debris landed below' : ''} (presence {o.presence ?? '–'}, changed {pct(o.change)})
              {o.expected === 'moves' && o.onset != null && o.predictedTime != null && <> · moved at {o.onset}s, predicted {o.predictedTime}s{o.onTime ? ' ✓' : ''}</>}
            </div>
          </td>
          <td style={{ width: 110 }}><span className={`bo-badge ${o.verdict === 'agrees' ? 'ok' : o.verdict === 'disagrees' ? 'bad' : ''}`}>{o.expected === 'not scored' ? 'not scored' : o.verdict}</span></td>
        </tr>
      ))}
    </tbody></table>
  );
}

/** One-line trust summary for a measured clip. */
export function TrustLine({ verify }) {
  if (!verify) return null;
  const { agrees, disagrees, unclear } = verify.trust;
  return <span>{agrees}/{agrees + disagrees} objects agree{unclear ? ` · ${unclear} unclear` : ''} · {Math.round(verify.background * 100)}% unexplained change</span>;
}
