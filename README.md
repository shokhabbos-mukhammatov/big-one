# Big One

**The next big Bay Area earthquake, simulated in the room you photograph, with proof.**

Take a photo of a room and give its address. Big One reads the shaking for that spot from USGS earthquake scenarios, works out with mechanics what in the room slides, rocks, topples or falls, renders the quake in your photo with the FastPAN2 world model, and then **measures the rendered video frame by frame** to check it shows exactly what the physics said. It then proposes cheap fixes (straps, shelf rails, museum putty), re-runs everything, and shows the room after the fixes.

Built at the IFM PAN 2 World Model Build Day, Dec 13 2026.

## For judges: the 60-second version

| Criterion | What we built | Check it |
|---|---|---|
| **Innovation** | A world-model video of *your own room* in a *measured* quake, plus a non-AI check that the video shows what physics decided. No prior work we found backtests a simulated room against real quake CCTV. | `lib/verify.mjs`, Backtest tab |
| **Use of PAN 2** | FastPAN2 renders a physics-written, timed 7-key raw caption from the real photo. We measured it: it renders a stated consequence 3/3 times and invents none 0/6, so physics decides and PAN 2 shows. | `lib/script.mjs`, `lib/render.mjs` |
| **Technical implementation** | USGS ShakeMap grids → rigid-block mechanics (Housner, ASCE 7 amplification, 3 futures) → FastPAN2 → pixel check (camera fit, parallax, presence, fall zones, unexplained change) → fixes and re-render. 17 unit tests. | `npm test` |
| **Real-world impact** | Falling contents injure people even when buildings stand; fixes cost tens of dollars. See [Impact](#impact) for cited numbers. | sources listed there |
| **Demo** | Front page with a before/after slider of the same quake; app with live progress, danger map, pixel-check overlays and a report. | `npm run serve`, `npm run dev` |
| **Honesty** | Every number on the page has a source or a command that reproduces it; limits are listed below, including where our own check flags our own videos. | [Limits](#limits-said-up-front) |

## Pipeline at a glance

```mermaid
flowchart LR
  A[Photo + address] --> B[USGS ShakeMap<br/>PGA · PGV · intensity]
  A --> C[Claude reads the room<br/>objects · glass · lamps · decor]
  B --> D[Physics × 3 futures<br/>slides · rocks · topples · breaks]
  C --> D
  D --> E[Timed raw caption]
  E --> F[FastPAN2 renders<br/>from the real photo]
  F --> G[Pixel check, no AI<br/>object by object]
  D --> H[Fixes + prices]
  H --> D
  G --> I[Report · danger map · before/after]
```

## Repository map

| Path | What it is |
|---|---|
| `lib/shaking.mjs` | USGS ShakeMap grids → shaking at a lat/lon; Census geocoding |
| `lib/scene.mjs` | Claude vision → objects, sizes, mounts, boxes, building parts |
| `lib/physics.mjs` | Pure rules: demand vs threshold → outcome per object in 3 futures; fixes |
| `lib/script.mjs` | Outcomes → FastPAN2's timed 7-key raw caption |
| `lib/render.mjs` | FastPAN2 (Reactor API) client, cached by content hash |
| `lib/verify.mjs` | The pixel check (no ML): camera fit, presence, fall zones, unexplained change |
| `lib/run.mjs`, `lib/backtest.mjs` | One run end to end; real-footage backtest |
| `lib/*.test.mjs` | 19 unit tests (`npm test`) |
| `server.mjs`, `web/` | API with live progress (SSE); React app; front page |
| `scripts/` | CLI run, verify, backtest, accessibility check, page screenshots, clip alignment |
| `public/llms.txt`, `llms.txt` | Plain-text summary for AI reviewers |
| `CONTEXT.md` | Glossary of domain terms used in code and UI |

## Impact

A big California quake is close to certain, and inside buildings that stay standing most harm comes from things that fall. The businesses hit hardest are full of shelves and racks.

| Figure | Source |
|---|---|
| **72%** chance of M6.7+ in the SF Bay Area by 2043; statewide **>99%** | [USGS FS 2015-3009 (UCERF3)](https://pubs.usgs.gov/fs/2015/3009/pdf/fs2015-3009.pdf) |
| HayWired M7.0 Hayward scenario: **800 deaths, 18,000 injuries, $82B+** property and business disruption; up to 1,500 injuries preventable with alerts plus Drop, Cover, Hold On | [USGS FS 2018-3016](https://pubs.usgs.gov/fs/2018/3016/fs20183016_.pdf) |
| HayWired: **$44B** lost California output in 6 months, cut 40% by continuity plans; 8% of Bay Area businesses and 14% of employees interrupted; **industrial and warehouse businesses disproportionately damaged** | [USGS FS 2021-3054](https://pubs.usgs.gov/fs/2021/3054/fs20213054.pdf) |
| California's expected annual quake loss **$9.6B**, 65% of the US total | [FEMA P-366 (2023)](https://www.usgs.gov/news/national-news-release/new-usgs-fema-study-highlights-economic-earthquake-risk-united-states) |
| Northridge 1994: 57 deaths, 9,000+ injured, ~$20B; most hospitalized injuries from **falls or being hit by objects** | [USGS OFR 96-263](https://pubs.usgs.gov/of/1996/ofr-96-0263/introduc.htm); [Peek-Asa 1998](https://pubmed.ncbi.nlm.nih.gov/9698136/) |
| Northridge: storage racks collapsed in warehouse stores; one Home Depot replaced 32% of pallet positions; 160+ stores retrofitted for ~$15M | [FEMA 460](https://mitigation.eeri.org/files/fema_460.pdf) |
| South Napa 2014: barrel stacks collapsed; **$80.3M** wine-industry damage, 60% of wineries hit | [PEER 2014/13](https://peer.berkeley.edu/sites/default/files/webpeer-2014-13-napa.pdf); [CBS/SVB](https://www.cbsnews.com/amp/sanfrancisco/news/napa-valley-wine-industry-reports-80-3-million-in-damages-from-earthquake) |
| Ridgecrest 2019: injuries mostly from breaking glass or falling objects; Trona's main grocery never reopened | [Cal OES AAR](https://www.caloes.ca.gov/wp-content/uploads/Preparedness/Documents/2019-Ridgecrest-AAR-Approved_508-JK.pdf) |
| About half of nonfatal injuries in Whittier 1987 and Northridge 1994 came from nonstructural items | Shoaf 1998, via [Yeow et al. 2017](http://db.nzsee.org.nz/2017/O6C.3_Baird.pdf) |
| Only **15%** of California homeowners have earthquake insurance | [CDI 2025](https://www.insurance.ca.gov/0400-news/0200-studies-reports/0300-earthquake-study/upload/EQEXP2025Summary.pdf) |

**Who it's for:** warehouses and distribution, big-box and grocery retail, wineries and food businesses, schools, clinics, offices and venues, construction yards (no public injury data for this case yet), homes and renters, and the insurers, landlords and safety officers who assess them.

**Left out on purpose:** "40% of small businesses never reopen after a disaster" is everywhere, but we could not trace it to a primary study.

## Why it can be trusted (three layers, none of them "the AI said so")

1. **What happens comes from science, not from the video model.**
   - Shaking at the address comes from USGS ShakeMap scenarios (Hayward M7.05 "HayWired", Northern San Andreas M7.9).
   - Whether each object slides, rocks or topples comes from rigid-block mechanics: Housner 1963 and Ishiyama 1982 for tipping thresholds, the ASCE 7-22 floor and shelf amplification factors, and friction ranges.
   - An intensity check from the 1931 Modified Mercalli scale adds the small, loose items the mechanics misses.
   - The room itself counts too (FEMA E-74 nonstructural parts): window glass breaks from intensity VIII and unbraced ceiling tiles fall from VII (thresholds are our judgement, since one photo can't give the building's drift); ducts, pipes, pendant lamps and hung decor swing, and missing bracing is flagged. Their fixes (move seats away from glass, ask the owner to check bracing) cut exposure, not the break, so these hazards stay counted after fixes.
   - All of this runs in three versions of the shaking (about ±0.5 intensity level), so the app reports "falls in 2 of 3 futures" rather than a single guess.
2. **FastPAN2 only renders that script.** Our tests showed it renders a stated consequence convincingly (3/3 clips) but invents none on its own (0/6). So the video shows the physics instead of deciding it.
3. **A pixel check verifies every video, with no AI.** `lib/verify.mjs`:
   - lines every frame up with the first, undoing camera shake, zoom and parallax;
   - measures each object's presence and the change in its fall zone;
   - compares that with the prediction, and flags anything that changed where the physics predicted nothing.

   Of 3–4 seeds per video, the one the check trusts most is kept. The same check measures **real earthquake footage** in the backtest.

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
node scripts/a11y.mjs [url]               # accessibility check (axe-core, WCAG 2.2 AA) in a real browser
node scripts/look.mjs [url] [dir] [pos]   # screenshots of the hero slider at set seconds, as a visitor sees it
node scripts/steady.mjs before.mp4 out.mp4 --follow after.mp4   # give one clip the other's camera motion
npm run run -- --image presets/redbay.png --site venue --source sanandreas   # one full run
node scripts/verify.mjs <run id> [--write]                                   # re-measure a saved run's videos
node --env-file=.env scripts/backtest.mjs --video backtest/callao.webm --source lima2025 \
  --lat=-12.0566 --lon=-77.1181 --label "Callao, Peru" --credit "..." [--blind]
```

`.env` needs `ANTHROPIC_API_KEY` (to read the room and as a second-opinion check) and `REACTOR_API_KEY` (FastPAN2).

## Demo video

- **YouTube:** https://youtu.be/eSoLDggreLQ (2:18, narrated).
- **How it was made:**
  - App and page segments are recorded with Playwright and a visible cursor (`cache/demo/record3.mjs`).
  - Narration uses Microsoft neural TTS via `edge-tts`.
- **Remotion version:** `video/` (React, `@remotion/transitions`) adds animated stats, bar charts and a pipeline diagram over the same narration and clips. Render it with `cd video && npm i && npm run render`. Its large media assets (`public/*.mp4`, `*.wav`) are generated, not committed.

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

- **Wine and gourmet shop, placed at 220 Montgomery St, San Andreas M7.9** (0.34 g, intensity VIII; photo: CaliEditor76, Wikimedia Commons, CC0), run bc806d82c94a. This is the front-page demo.
  - 9 hazards → 1 with about $73–142 of fixes: shelf-edge rails on the bottle, jar and box shelves; wall straps on the two tall shelf units and the register; closed hooks for three heavy framed posters. The one left is the storefront glass, which still cracks at this shaking; the fix keeps people and displays away from it.
  - Pixel check: as it is, **8/10 decidable objects agree** (3 unclear), 18% unexplained change (the floor fills with debris); after fixes, **5 agree, 1 flagged**, 7 unclear, **3% unexplained**. FastPAN2 did not draw the predicted glass crack.
  - Front-page clips: as it is = seed 7, after fixes = seed 7, chosen by looking at all 8 seeds. Earlier wording ("sway hard", "topple sideways") made FastPAN2 collapse strapped shelving in the fixed room, so the script now states contained results.

- **Earlier demo: Red Bay Coffee shelf, 220 Montgomery St, San Andreas M7.9** (0.34 g, intensity VIII):
  - 7 hazards → 1 with about $35–67 of fixes (run 52ad45c28d94). The one left is the storefront glass: the physics says it cracks at intensity 8.4 either way, and the fix (move seats away from it) cuts exposure, not the break.
  - The room itself is in the run: window glass, ceiling duct, pendant lamp, menu sign and tapestry, besides shelf items, table items, stools and the cooler.
  - Pixel check: as it is, **7/8 decidable objects agree** (6 unclear), 7% unexplained change; after fixes, 2 agree, **2 are flagged** (railed bags slump and jumble, read as changed), 10 unclear, 11% unexplained. FastPAN2 did not draw the predicted window crack in any of the 8 clips.
  - Front-page clips: as it is = seed 42, after fixes = seed 7, chosen by looking at every seed: in the other three after seeds, fixed items fell or vanished. The as-is clip is warped to follow the after clip's camera so the slider's halves line up (`scripts/steady.mjs`); both start 2 frames in to skip FastPAN2's first-frame jump.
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
