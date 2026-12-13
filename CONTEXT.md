# Big One: glossary

**Scenario**: a USGS ShakeMap of one modeled future earthquake. We use Hayward M7.05 (HayWired) and Northern San Andreas M7.9 (1906-type). Each one is a single realization, not a forecast.
**Event**: a real past earthquake with its own ShakeMap (e.g. South Napa 2014). Used by the Backtest.
**Source**: either a Scenario or an Event; whatever supplies the Shaking.
**Site**: the place being simulated: an address (or preset) resolved to a latitude and longitude, plus which floor of how many.
**Shaking**: ground motion at the Site, read from the Source grid: PGA (peak ground acceleration, in g), PGV (peak ground velocity, in cm/s) and MMI (Modified Mercalli Intensity).
**Room**: the photo of the space being simulated.
**Object**: one thing in the Room that could move: a shelf item, furniture, a TV, a lamp. It has a size, a mount (floor, table, shelf, wall, hanging or ceiling) and a surface.
**Building part**: an Object that belongs to the room itself (FEMA E-74 nonstructural components): window glass, suspended ceiling tiles, ceiling ducts, pipes and sprinklers, pendant lamps, hung decorations. Glass and ceiling tiles get their Outcome from intensity, not mechanics, because one photo can't give the building's drift.
**Demand**: the acceleration and velocity an Object feels. That's the Shaking amplified by the floor it's on and by the shelf it sits on.
**Threshold**: the acceleration at which an Object starts to slide or rock, and the velocity it needs to topple.
**Outcome**: what happens to an Object: stays, rattles, swings, slides, rocks, topples, falls, or breaks.
**Hazard**: an Object whose Outcome is topples, falls or breaks.
**Future**: one version of the Shaking. We run three: the mapped value, and roughly ±0.5 MMI around it, so we can say "falls in 3 of 3 futures".
**Fix**: a cheap change that removes a Hazard, such as an anti-tip strap, a shelf rail, museum putty, or moving an item low. Each has a cost range and a source.
**Script**: the timed raw caption that tells FastPAN2 what happens and when. Only Outcomes go into a Script.
**Clip**: one FastPAN2 video rendered from the Room and a Script, with one seed.
**Check**: a vision pass over a Clip that asks whether each scripted Outcome actually appears and whether anything vanished.
**Run**: one simulation of a Room at a Site, either **before** (as the Room is) or **after** (with Fixes applied).
**Backtest**: running a real Event on the first frame of real footage and comparing predicted Hazards with what actually fell.

## Trust layer (lib/verify.mjs)
**Pixel check**: the no-AI measurement of a Clip (or of real footage) that says, per Object, whether the video shows what the Outcome said.
**Camera fit**: the zoom and shift that line each frame up with the first frame, undoing the scripted shake and any reframing.
**Local fit**: the extra small offset (and zoom) each region gets after the Camera fit, for parallax: near things move more than far things when the camera moves.
**Presence**: how strongly an Object's first-frame look is still found where it was (normalised correlation, 1 = still there, ~0 = something else is there now).
**Fall zone**: the floor band below an Object where it lands if it falls. Drawn hatched on the danger map.
**Debris**: change in a Fall zone at the end of a Clip, meaning something landed there. For loose contents (a row of bottles losing a few), this is the evidence of a fall.
**Observed**: what the pixels show for an Object, without looking at the prediction: gone, there or unclear. The Backtest uses it as ground truth on real footage.
**Verdict**: the Pixel check's comparison of Observed with the Outcome: agrees, disagrees or unclear.
**Trust score**: agreeing Objects ÷ (agreeing + disagreeing) for one Clip.
**Unexplained change**: the share of the picture outside every Object box and Fall zone that changed, meaning the video invented something the physics didn't say.
