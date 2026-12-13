# Big One

**The next big Bay Area earthquake, simulated in the room you photograph, with proof.**

Take a photo of a room and give its address. Big One reads the shaking for that spot from USGS earthquake scenarios, works out with mechanics what in the room slides, rocks, topples or falls, renders the quake in your photo with the FastPAN2 world model, and then **measures the rendered video frame by frame** to check it shows exactly what the physics said. It then proposes cheap fixes (straps, shelf rails, museum putty), re-runs everything, and shows the room after the fixes.

Built at the IFM PAN 2 World Model Build Day, Dec 13 2026.

## Why it can be trusted (three layers, none of them "the AI said so")

1. **What happens comes from science, not from the video model.**
   - Shaking at the address comes from USGS ShakeMap scenarios (Hayward M7.05 "HayWired", Northern San Andreas M7.9).
   - Whether each object slides, rocks or topples comes from rigid-block mechanics: Housner 1963 and Ishiyama 1982 for tipping thresholds, the ASCE 7-22 floor and shelf amplification factors, and friction ranges.
   - An intensity check from the 1931 Modified Mercalli scale adds the small, loose items the mechanics misses.
   - All of this runs in three versions of the shaking (about ±0.5 intensity level), so the app reports "falls in 2 of 3 futures" rather than a single guess.
2. **FastPAN2 only renders that script.** Our tests showed it renders a stated consequence convincingly (3/3 clips) but invents none on its own (0/6). So the video shows the physics instead of deciding it.
3. **A pixel check verifies every video, with no AI.** `lib/verify.mjs`:
   - lines every frame up with the first, undoing camera shake, zoom and parallax;
   - measures each object's presence and the change in its fall zone;
   - compares that with the prediction, and flags anything that changed where the physics predicted nothing.

   Of two seeds per video, the one the check trusts most is kept. The same check measures **real earthquake footage** in the backtest.

## The app

`npm run serve` runs the API on :5173. `npm run dev` runs the UI on :5174. Then open http://localhost:5174.

| Step | What you see |
|---|---|
| Room | Pick or upload a photo, set the address (US Census geocoder) or a preset, choose the scenario and floor |
| Shaking | PGA, PGV and intensity at the address, with the 1931 intensity scale's description |
| Hazards | **Danger map**: every object boxed and coloured by outcome, fall paths and landing zones hatched (toggle before/after fixes), plus a per-object table showing the numbers behind each outcome |
| Quake | Before/after clips with the **pixel check** drawn on them (boxes fill as pixels change, then ✓/✗ per object), a "what changed" heat overlay, and the verification table |
| Fixes | Fix list with approximate costs (Earthquake Country Alliance guidance) |
| Report | Summary, what to do this week, what to do when it shakes, how far to trust the video |
| Backtest | Real footage of a real quake against our prediction from its first frame, judged by two independent labelers (the pixel check, and Claude reading frames) |

## Command line

```bash
npm test                                  # unit tests (physics, script, shaking, pixel check)
npm run run -- --image presets/redbay.png --site venue --source sanandreas   # one full run
node scripts/verify.mjs <run id> [--write]                                   # re-measure a saved run's videos
node --env-file=.env scripts/backtest.mjs --video backtest/callao.webm --source lima2025 \
  --lat=-12.0566 --lon=-77.1181 --label "Callao, Peru" --credit "..." [--blind]
```

`.env` needs `ANTHROPIC_API_KEY` (to read the room and as a second-opinion check) and `REACTOR_API_KEY` (FastPAN2).

## How it's built

| Module | Does |
|---|---|
| `lib/shaking.mjs` | USGS ShakeMap grid (scenario or real event) → PGA/PGV/MMI at a lat/lon; Census geocoding |
| `lib/scene.mjs` | Claude reads the photo: objects, sizes, mounts, surfaces, **boxes and floor line**, frame description |
| `lib/physics.mjs` | Demand vs thresholds → outcome per object in 3 futures; fixes and costs |
| `lib/script.mjs` | Outcomes → FastPAN2's timed 7-key raw caption |
| `lib/render.mjs` | FastPAN2 client; every clip cached by content hash |
| `lib/verify.mjs` | The pixel check (camera fit, local fit, presence, fall zones, verdicts, heat maps) |
| `lib/check.mjs` | Claude's look at 3 frames (second opinion and tie-break) |
| `lib/run.mjs` | One run end to end, `runs/<id>/` |
| `lib/backtest.mjs` | Real footage vs prediction, two labelers |
| `server.mjs`, `web/` | API with live progress (SSE), React UI |

Domain words are defined in [CONTEXT.md](CONTEXT.md).

## Results so far

- **Red Bay Coffee shelf, 220 Montgomery St, San Andreas M7.9** (0.34 g, intensity VIII):
  - 8 hazards → 0 with about $55–87 of fixes (run 0aa6234885de).
  - Pixel check: as it is, **7/7 decidable objects agree** (4 unclear), 10% unexplained change; after fixes, 4 agree and **2 are flagged** (railed bag rows slump flat, read as changed; Claude's second look says they stay), 12% unexplained. The seated man vanishes in both clips: a known world-model glitch the Claude check reports.
- **Backtest, Lima/Callao M5.6 (2025), liquor-store CCTV** (public domain, Wikimedia Commons), 0.10 g at the camera:

  | Rule | Real falls caught (pixel labels / Claude labels) | Objects judged right (pixel / Claude) |
  |---|---|---|
  | Blind, mechanics only | 0% / 0% | 80% / 70% |
  | With the intensity check, added after seeing the miss | 50% / 100% | 70% / 90% |

  The two labelers agree on 80% of objects. It's one clip: a sanity check, not a validation.

## Limits (said up front)

- Object sizes and boxes come from one photo (about ±30%).
- The tipping rule is conservative for big furniture in short, sharp shaking, and not conservative for uneven bases, top-heavy loads, upper floors and resonant shelves.
- Scenario ShakeMaps are one realization of a possible quake, not a forecast.
- People in the photo can vanish in the video. The pixel check and Claude both flag it.
- Pixel-check thresholds (presence 0.6 / 0.75, debris 0.08) were set from our first real clips. The debris threshold sits just above the largest change measured where nothing fell.

## Sources

- USGS ShakeMap scenarios (HayWired; N. San Andreas) and events (`us6000qkg7`).
- Worden et al. 2012 (BSSA), converting PGA/PGV to intensity.
- 1931 Modified Mercalli scale, via Caltech SCEDC.
- Housner 1963 (BSSA); Ishiyama 1982 (EESD); Makris & Roussos (PEER 1998-05); Purvance et al. 2008.
- ASCE 7-16/7-22 Chapter 13; FEMA E-74.
- Earthquake Country Alliance "Secure Your Space"; ShakeOut recommended actions (2021).
- Injury evidence: Peek-Asa et al. 1998; Haraoka et al. 2013; Johnston et al. 2014.
- Backtest footage: "X-Tragos Licorería CCTV", Wikimedia Commons, public domain.
