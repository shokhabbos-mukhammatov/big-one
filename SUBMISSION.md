# Big One: submission texts (paste into the form)

**Project Name:** Big One

**One-line Description:**
See the next Bay Area earthquake in your own room before it happens: USGS shaking plus physics decide what falls, FastPAN2 renders it from your photo, and a pixel check proves the video matches.

**Track:** Build an application

**Project Description:**
Big One turns one photo of a room and its address into a verified earthquake simulation, then shows the cheap fixes that stop the damage.

How it works: we read the expected shaking at that address from USGS ShakeMap scenarios (San Andreas M7.9, Hayward M7.05). Claude reads the photo: every object, its size, what it stands on, and the room's own parts (window glass, ceiling, lamps, hung decor). Published rigid-block mechanics (Housner, ASCE 7 amplification, an intensity-scale check) decide what slides, rocks, topples or breaks, in three possible futures. That outcome becomes a timed raw caption, and FastPAN2 renders exactly that quake from the real photo. We measured that FastPAN2 renders stated consequences (3/3) and invents none (0/6), so physics decides and PAN 2 shows. A no-AI pixel check then lines up every frame and verifies, object by object, that the video shows what the physics said, and flags what it doesn't. Fixes (shelf rails, wall straps, closed hooks) come with prices, and the room is re-simulated after them.

Demo: a wine and gourmet shop at 220 Montgomery St. As it is: posters fall and bottles smash (9 hazards). After $73–142 of fixes: it shakes, nothing falls. We also backtested on real quake CCTV.

Who it's for: shops, warehouses, schools, offices and homes in California, where a magnitude 6.7+ Bay Area quake has a 72% chance by 2043 (USGS) and most injuries in standing buildings come from falling contents.

**GitHub / Code Repo Link:** https://github.com/shokhabbos-mukhammatov/big-one

---

## X / LinkedIn post (draft; you post it)

We built Big One at the @IFM_AI PAN 2 World Model Build Day

Photograph a room + give its address → USGS shaking + physics decide what falls → FastPAN2 renders that quake in YOUR room → a pixel check proves the video matches the physics → $73 of fixes, re-simulated.

72% chance of a M6.7+ Bay Area quake by 2043. Most injuries come from things that fall. Now you can see them before they do.

[attach the demo video]
#PAN2 #FastPAN2 #WorldModels #Earthquake
