# PEN FIGHT — Last Bench Edition

A physics-based, turn-based pen-flicking brawler that runs in the browser. Pull back, aim and flick your pen across a school desk, and knock your rivals off the edge. The pens are 3D models inspired by everyday Indian stationery. Each has its own mass, grip and spin, so every pen plays differently.

Built with **Three.js** (rendering), **cannon-es** (rigid-body physics), **React 19** and **Tailwind CSS 4**, bundled by **Vite**.

---

## Features

- **Real rigid-body physics.** Mass, centre of mass, Coulomb and Stribeck-style grip, restitution, rolling resistance and spin torque decide every flick.
- **Strike point matters.** Hitting the cap, rear, centre, grip or tip changes the spin you get (τ = r × F).
- **14 pens** with distinct archetypes, from the slick 9.6 g *045 Fine Carbure* to the heavy steel *Vector Steel*.
- **6 table surfaces** that change friction, bounce and damping: Teak Bench, Lab Laminate, Cork Board (raised rim), Felt Cloth, Glass Sheet and Marble Slab.
- **3 desk arenas.** *Classic Teak Bench* is an open desk. *Exam Hall Desk* adds rubber erasers for bank shots. *Last Bench Chaos* adds a steel ruler, a sharpener and an eraser.
- **Game modes**
  - **Quick Play** to jump straight in.
  - **Versus AI**, a best-of-3 duel with Easy, Medium and Hard AI.
  - **Same-Screen Duel**, a 1v1 on one screen (dual keyboard on desktop).
  - **Party (2–8 pens)** with any mix of local humans and AI, in free-for-all or teams.
  - **Pen Armory**, a 3D viewer showing each pen's stats and its friction zones (cap, barrel, grip).
- **Auto-scaling table.** The desk grows with the pen count so 8-pen brawls have room. You can also pick Compact, Standard or Grand.
- **Hop button** to jump over rulers and other pens.
- **Camera presets** (desk, top, low), orbit and zoom.
- **Procedural audio** (impacts, KOs) with a mute toggle.
- **Career stats** (wins and KOs) saved in `localStorage`.
- **Touch friendly**, with slingshot aiming, pinch-zoom and safe-area support.


## Customizing

**Add a pen.** Add an id to `PenBarrelStyle` in `src/game/types.ts`, then add a `PenSpec` entry to `PEN_SPECS` in `src/game/pensData.ts` (dimensions, mass, friction values and the 0–100 display stats). If it needs a new barrel look, extend `src/game/penModel.ts`.

**Add a table surface.** Add an id to `TableSurfaceId` and an entry to `TABLE_SURFACES` in `src/game/surfaces.ts`. `friction`, `bounce` and `damping` are multipliers on the physics. Set `lip: true` for a raised rim.

**Add an arena.** Add an entry to `ARENA_SPECS` in `src/game/pensData.ts`, with its size and obstacles (erasers, steel ruler, sharpener).

**Tune the match.** `MatchConfig` in `types.ts` covers player count (2–8), human count, FFA or Teams, difficulty, table scale and rounds to win. The default is set in `engine.ts`.

---

## Tech stack

| Area | Library |
| --- | --- |
| Rendering | three `^0.187` |
| Physics | cannon-es `^0.20` |
| UI | React 19, Tailwind CSS 4, lucide-react |
| Tooling | Vite 7, TypeScript 5.9, vite-plugin-singlefile |

---

## Credits

Pen names, brands and prices are playful parodies inspired by common Indian school stationery. They are not affiliated with or endorsed by any real brand.
