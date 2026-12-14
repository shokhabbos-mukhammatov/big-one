// Big One demo: ten scenes, one per narration line (public/a1..a10.wav), joined by fades.
// Numbers shown are the project's measured or cited figures (see README "Results" and "Impact").
import React from 'react';
import { AbsoluteFill, Audio, Img, OffthreadVideo, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig, Easing } from 'remotion';
import { TransitionSeries, linearTiming } from '@remotion/transitions';
import { fade } from '@remotion/transitions/fade';
import dur from './durations.json';

export const FPS = 30;
const T = 15; // transition length in frames
const len = (k: keyof typeof dur) => Math.ceil((dur[k] + 1.0) * FPS); // narration + a beat
const SCENES = ['a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7', 'a8', 'a9', 'a10'] as const;
export const TOTAL = SCENES.reduce((s, k) => s + len(k), 0) - T * (SCENES.length - 1);

const ORANGE = '#ff7a3d', GREEN = '#39d98a', BG = '#07090a', CARD = '#10161a', FONT = '"Segoe UI", Inter, sans-serif';
const pop = (f: number, fps: number, delay = 0) => spring({ frame: f - delay, fps, config: { damping: 14, stiffness: 120 } });
const rise = (f: number, delay = 0, d = 18) => ({ opacity: interpolate(f, [delay, delay + d], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }), transform: `translateY(${interpolate(f, [delay, delay + d], [24, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic) })}px)` });
const Count: React.FC<{ to: number; dec?: number; pre?: string; suf?: string; start?: number; frames?: number }> = ({ to, dec = 0, pre = '', suf = '', start = 0, frames = 40 }) => {
  const f = useCurrentFrame();
  const v = interpolate(f, [start, start + frames], [0, to], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic) });
  return <>{pre}{v.toFixed(dec)}{suf}</>;
};
const Label: React.FC<{ text: string; delay?: number; top?: boolean }> = ({ text, delay = 8, top }) => {
  const f = useCurrentFrame();
  return <div style={{ position: 'absolute', left: 40, [top ? 'top' : 'bottom']: 40, ...rise(f, delay), background: 'rgba(7,9,10,.88)', borderLeft: `6px solid ${ORANGE}`, padding: '14px 22px', borderRadius: 8, color: '#fff', font: `700 28px ${FONT}` }}>{text}</div>;
};
const Stat: React.FC<{ big: React.ReactNode; small: string; color?: string; delay?: number; size?: number }> = ({ big, small, color = ORANGE, delay = 0, size = 96 }) => {
  const f = useCurrentFrame(); const { fps } = useVideoConfig(); const s = pop(f, fps, delay);
  return <div style={{ transform: `scale(${0.6 + 0.4 * s})`, opacity: s, background: 'rgba(16,22,26,.92)', border: '1px solid #26313a', borderRadius: 16, padding: '22px 28px', color: '#fff' }}>
    <div style={{ font: `900 ${size}px/1 ${FONT}`, color }}>{big}</div><div style={{ font: `500 24px/1.3 ${FONT}`, color: '#d4dadb', marginTop: 10, maxWidth: 440 }}>{small}</div></div>;
};
const Bars: React.FC<{ title: string; rows: [string, number, string][]; delay?: number; width?: number }> = ({ title, rows, delay = 0, width = 560 }) => {
  const f = useCurrentFrame(); const { fps } = useVideoConfig(); const mx = Math.max(...rows.map((r) => r[1]));
  return <div style={{ background: CARD, border: '1px solid #26313a', borderRadius: 16, padding: 26, width, ...rise(f, delay) }}>
    <div style={{ font: `700 18px ${FONT}`, letterSpacing: 2, color: '#93a0a5', textTransform: 'uppercase', marginBottom: 18 }}>{title}</div>
    {rows.map(([l, v, t], i) => { const g = pop(f, fps, delay + 10 + i * 8); return <div key={l} style={{ display: 'grid', gridTemplateColumns: '210px 1fr 90px', gap: 12, alignItems: 'center', margin: '12px 0' }}>
      <span style={{ color: '#d4dadb', font: `500 20px ${FONT}` }}>{l}</span>
      <span style={{ height: 22, background: '#1a2226', borderRadius: 5, overflow: 'hidden' }}><i style={{ display: 'block', height: '100%', width: `${Math.max(2, 100 * v / mx) * g}%`, background: `linear-gradient(90deg,#c2410c,${ORANGE})` }} /></span>
      <b style={{ color: '#fff', font: `800 22px ${FONT}`, textAlign: 'right' }}>{t}</b></div>; })}
  </div>;
};
const Chips: React.FC<{ items: string[]; delay?: number; hi?: string }> = ({ items, delay = 0, hi }) => {
  const f = useCurrentFrame(); const { fps } = useVideoConfig();
  return <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', justifyContent: 'center' }}>{items.map((t, i) => { const s = pop(f, fps, delay + i * 6); return <span key={t} style={{ transform: `scale(${s})`, padding: '12px 20px', borderRadius: 999, background: t === hi ? '#c2410c' : '#141b1f', border: `1px solid ${t === hi ? '#c2410c' : '#2c363c'}`, color: '#fff', font: `600 24px ${FONT}` }}>{t}</span>; })}</div>;
};
const Clip: React.FC<{ src: string; rate?: number; dim?: number }> = ({ src, rate = 1, dim = 0 }) => <AbsoluteFill><OffthreadVideo src={staticFile(src)} muted playbackRate={rate} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />{dim > 0 && <AbsoluteFill style={{ background: `rgba(7,9,10,${dim})` }} />}</AbsoluteFill>;

// ---- scenes
const S1 = () => { const f = useCurrentFrame(); const { fps } = useVideoConfig(); const s = pop(f, fps, 4);
  return <AbsoluteFill style={{ background: `radial-gradient(circle at 30% 40%, #1a0d06, ${BG} 60%)`, justifyContent: 'center', alignItems: 'center', fontFamily: FONT, color: '#fff' }}>
    <div style={{ font: `700 20px Consolas, monospace`, letterSpacing: 6, color: '#93a0a5', ...rise(f, 0) }}>IFM PAN 2 WORLD MODEL BUILD DAY · SAN FRANCISCO</div>
    <div style={{ font: `900 150px/1.05 ${FONT}`, margin: '18px 0', transform: `scale(${0.7 + 0.3 * s})`, opacity: s }}><span style={{ color: ORANGE }}>●</span> Big One</div>
    <div style={{ font: `600 38px ${FONT}`, ...rise(f, 18) }}>The next Bay Area earthquake, <span style={{ color: ORANGE }}>in your own room</span>.</div>
    <div style={{ marginTop: 34 }}><Chips items={['USGS shaking', 'Physics', 'FastPAN2', 'Pixel proof', 'Fixes']} delay={34} hi="FastPAN2" /></div>
  </AbsoluteFill>; };
const S2 = () => <AbsoluteFill><Clip src="before.mp4" rate={0.85} dim={0.45} />
  <AbsoluteFill style={{ padding: 60, flexDirection: 'row', gap: 28, alignItems: 'flex-start' }}>
    <Stat big={<Count to={72} suf="%" start={10} />} small="chance of a M6.7+ Bay Area quake by 2043 (USGS)" delay={6} />
    <Stat big="~½" small="of injuries in standing buildings: things that fall" delay={150} />
  </AbsoluteFill><Label text="Simulated: San Andreas M7.9 in a wine shop at 220 Montgomery St" delay={20} /></AbsoluteFill>;
const S3 = () => <AbsoluteFill><Clip src="c3.mp4" rate={0.96} /><Label text="Live: a photo, an address, run the quake" delay={10} top /></AbsoluteFill>;
const NODES = ['USGS shaking', 'Read the room', 'Physics decides', 'FastPAN2 renders', 'Pixel check', 'Fixes + prices'];
const S4 = () => { const f = useCurrentFrame(); const sec = f / FPS; const active = sec < 8.5 ? 1 : sec < 15.5 ? 2 : 3;
  return <AbsoluteFill style={{ background: BG, fontFamily: FONT, color: '#fff', padding: '50px 56px' }}>
    <div style={{ font: `800 46px ${FONT}`, ...rise(f, 0) }}>While it runs: <span style={{ color: ORANGE }}>physics decides, PAN 2 shows it</span></div>
    <div style={{ display: 'flex', gap: 12, marginTop: 34 }}>{NODES.map((n, i) => { const on = i === active, done = i < active;
      return <div key={n} style={{ flex: 1, padding: '18px 14px', borderRadius: 12, textAlign: 'center', font: `700 21px ${FONT}`, background: on ? '#c2410c' : CARD, border: `2px solid ${on ? ORANGE : done ? '#3b4a52' : '#1f272c'}`, color: on || done ? '#fff' : '#66737a', boxShadow: on ? `0 0 40px rgba(255,122,61,.45)` : 'none', transform: on ? 'translateY(-6px)' : 'none', transition: 'none' }}>
        <div style={{ font: `900 26px ${FONT}`, color: on ? '#fff' : ORANGE, marginBottom: 6 }}>{String(i + 1).padStart(2, '0')}</div>{n}</div>; })}</div>
    <div style={{ marginTop: 34, display: 'flex', gap: 28, alignItems: 'center' }}>
      {active === 1 && <><Img src={staticFile('danger-map.jpg')} style={{ width: 640, borderRadius: 12, ...rise(f, 4) }} /><Stat big="13" small="objects and building parts read from one photo" delay={20} /></>}
      {active === 2 && <><div style={{ display: 'grid', gap: 18 }}><Stat big="a > g·b/h" small="it rocks" size={64} delay={0} /><Stat big="a > μg" small="it slides" size={64} delay={10} /></div><Stat big="3" small="futures: ±0.5 intensity, so 'falls in 2 of 3'" delay={25} color={GREEN} /></>}
      {active === 3 && <><Stat big={<>3/3</>} small="stated consequences FastPAN2 rendered" delay={0} color={GREEN} /><Stat big="0/6" small="consequences it invented on its own" delay={12} /><Img src={staticFile('before-mid.jpg')} style={{ width: 380, borderRadius: 12, ...rise(f, 30) }} /></>}
    </div></AbsoluteFill>; };
const S5 = () => { const f = useCurrentFrame();
  return <AbsoluteFill style={{ background: BG, fontFamily: FONT, color: '#fff', padding: '50px 56px' }}>
    <div style={{ font: `800 46px ${FONT}`, ...rise(f, 0) }}>Why it matters</div>
    <div style={{ display: 'flex', gap: 28, marginTop: 30, alignItems: 'flex-start' }}>
      <Bars title="Losses per quake, $ billions" rows={[['Loma Prieta 1989', 5.9, '$5.9B'], ['Northridge 1994', 20, '$20B'], ['HayWired (scenario)', 82, '$82B'], ['ShakeOut (scenario)', 213, '$213B']]} delay={6} width={640} />
      <div style={{ display: 'grid', gap: 18 }}><Stat big="~½" small="of nonfatal injuries: contents, glass, fixtures" delay={40} /><Stat big="$10" small="a shelf rail stops most of it" delay={80} color={GREEN} /></div>
    </div></AbsoluteFill>; };
const S6 = () => { const f = useCurrentFrame(); const { fps } = useVideoConfig(); const s = pop(f, fps, 20);
  return <AbsoluteFill><Clip src="c6.mp4" rate={0.96} /><div style={{ position: 'absolute', right: 44, top: 90, transform: `scale(${s})`, background: '#ff3b30', color: '#fff', borderRadius: 18, padding: '18px 30px', font: `900 64px ${FONT}`, boxShadow: '0 10px 40px rgba(0,0,0,.5)' }}>9 hazards</div><Label text="Done: the danger map" delay={6} top /></AbsoluteFill>; };
const S7 = () => <AbsoluteFill><Clip src="c7.mp4" rate={0.96} /><div style={{ position: 'absolute', right: 36, top: 120, display: 'grid', gap: 14 }}><Stat big={<Count to={8} suf="/10" start={20} />} small="objects verified, no AI" color={GREEN} delay={14} size={64} /><Stat big={<Count to={3} suf="%" start={90} />} small="unexplained change after fixes" delay={84} size={64} /></div><Label text="Pixel check: the video vs the physics" delay={6} top /></AbsoluteFill>;
const S8 = () => { const f = useCurrentFrame(); const { fps } = useVideoConfig(); const s = pop(f, fps, 60);
  return <AbsoluteFill style={{ background: BG }}>
    <div style={{ position: 'absolute', top: 120, left: 0, width: 640, height: 361 }}><OffthreadVideo src={staticFile('before.mp4')} muted style={{ width: '100%' }} /></div>
    <div style={{ position: 'absolute', top: 120, left: 640, width: 640, height: 361 }}><OffthreadVideo src={staticFile('after.mp4')} muted style={{ width: '100%' }} /></div>
    <div style={{ position: 'absolute', top: 60, left: 24, background: '#ff3b30', color: '#fff', padding: '8px 16px', borderRadius: 6, font: `800 24px ${FONT}` }}>AS IT IS</div>
    <div style={{ position: 'absolute', top: 60, left: 664, background: GREEN, color: BG, padding: '8px 16px', borderRadius: 6, font: `800 24px ${FONT}` }}>AFTER FIXES</div>
    <div style={{ position: 'absolute', bottom: 46, left: 0, right: 0, textAlign: 'center', transform: `scale(${0.6 + 0.4 * s})`, opacity: s, color: '#fff', font: `900 64px ${FONT}` }}>9 → <span style={{ color: GREEN }}>1</span> hazards · <span style={{ color: GREEN }}>$73–142</span></div>
    <div style={{ position: 'absolute', bottom: 22, left: 0, right: 0, textAlign: 'center', color: '#93a0a5', font: `500 18px ${FONT}`, opacity: s }}>shelf-edge rails · wall straps · closed poster hooks · the storefront glass still cracks</div>
  </AbsoluteFill>; };
const S9 = () => { const f = useCurrentFrame();
  return <AbsoluteFill style={{ background: BG, fontFamily: FONT, color: '#fff', padding: '46px 56px' }}>
    <div style={{ font: `800 44px ${FONT}`, ...rise(f, 0) }}>Backtested on <span style={{ color: ORANGE }}>real earthquake CCTV</span></div>
    <div style={{ display: 'flex', gap: 26, marginTop: 26, alignItems: 'center' }}>
      <Img src={staticFile('backtest.jpg')} style={{ width: 560, borderRadius: 12, ...rise(f, 6) }} />
      <Bars title="Real falls caught (Callao 2025)" rows={[['Blind rule', 0.5, '0%'], ['+ intensity check', 50, '50%'], ['+ check, Claude labels', 100, '100%']]} delay={20} width={560} />
    </div>
    <div style={{ marginTop: 34 }}><Chips items={['Warehouses', 'Grocery', 'Wineries', 'Schools', 'Offices', 'Homes']} delay={170} /></div>
  </AbsoluteFill>; };
const S10 = () => { const f = useCurrentFrame(); const { fps } = useVideoConfig(); const s = pop(f, fps, 2);
  return <AbsoluteFill style={{ background: `radial-gradient(circle at 50% 40%, #1a0d06, ${BG} 60%)`, justifyContent: 'center', alignItems: 'center', fontFamily: FONT, color: '#fff' }}>
    <div style={{ font: `900 120px ${FONT}`, transform: `scale(${0.7 + 0.3 * s})`, opacity: s }}><span style={{ color: ORANGE }}>●</span> Big One</div>
    <div style={{ font: `600 30px ${FONT}`, ...rise(f, 10) }}>Built on <b style={{ color: ORANGE }}>FastPAN2</b> · github.com/shokhabbos-mukhammatov/big-one</div>
    <div style={{ font: `500 18px ${FONT}`, color: '#93a0a5', marginTop: 18, ...rise(f, 20) }}>Shop photo: CaliEditor76, Wikimedia Commons, CC0 · Shaking: USGS ShakeMap · All shop videos are simulations · AI voice</div>
  </AbsoluteFill>; };

const VIEWS = [S1, S2, S3, S4, S5, S6, S7, S8, S9, S10];
const Progress = () => { const f = useCurrentFrame(); return <div style={{ position: 'absolute', left: 0, bottom: 0, height: 5, width: `${(100 * f) / TOTAL}%`, background: ORANGE }} />; };

export const BigOne: React.FC = () => (
  <AbsoluteFill style={{ background: BG }}>
    <TransitionSeries>
      {SCENES.flatMap((k, i) => {
        const View = VIEWS[i];
        const seq = <TransitionSeries.Sequence key={k} durationInFrames={len(k)}><View /><Audio src={staticFile(`${k}.wav`)} /></TransitionSeries.Sequence>;
        return i === 0 ? [seq] : [<TransitionSeries.Transition key={`t${k}`} presentation={fade()} timing={linearTiming({ durationInFrames: T })} />, seq];
      })}
    </TransitionSeries>
    <Progress />
  </AbsoluteFill>
);
