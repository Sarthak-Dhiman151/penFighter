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
  - **LAN Party (Android app)** — real phones, one WiFi: the host advertises a room, friends tap to join, up to 8 pens.
  - **Pen Armory**, a 3D viewer showing each pen's stats and its friction zones (cap, barrel, grip).
- **Auto-scaling table.** The desk grows with the pen count so 8-pen brawls have room. You can also pick Compact, Standard or Grand.
- **Hop button** to jump over rulers and other pens.
- **Camera presets** (desk, top, low), orbit and zoom.
- **Procedural audio** (impacts, KOs) with a mute toggle.
- **Career stats** (wins and KOs) saved in `localStorage`.
- **Touch friendly**, with slingshot aiming, pinch-zoom and safe-area support.

### Local WiFi multiplayer (LAN Party)

Android-app only (the WebView cannot open server sockets, so a small native
Capacitor plugin does the networking — `android/.../net/PenNetPlugin.java`):
the host advertises an NSD service (`_penfighter._tcp.`) and listens on TCP
port 47631; clients discover the room by mDNS and connect, no IP typing.

The host is authoritative: it runs the single cannon-es world and streams
`PenBodySnapshot`s (~20 Hz) to every client; each device sends flicks only for
the pens the host's match plan assigned to it. Protocol messages are
newline-delimited JSON (`src/game/net/protocol.ts`); the orchestration lives in
`src/game/net/link.ts` and the engine hooks in `src/game/engine.ts`
(`netStartMatch`, `netIngestState`, `pushNetSnapshot`, …).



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

## Deployment

The production build is a single self-contained `dist/index.html` — JS, CSS and markup are inlined by `vite-plugin-singlefile`, so anything that serves static files can host it.

```bash
npm ci            # install
npm run typecheck # tsc --noEmit
npm test          # physics + mesh-cache regression checks (scripts/verify-perf.ts)
npm run build     # → dist/
npm run preview   # serve the production build locally
```

### GitHub Pages

Two workflows ship with the repo:

| Workflow | Trigger | What it does |
| --- | --- | --- |
| `.github/workflows/ci.yml` | every pull request into `main` | `npm ci` → typecheck → test → build |
| `.github/workflows/deploy.yml` | every push to `main` | typecheck → test → build → publish `dist/` to GitHub Pages |

One-time setup: open **Settings → Pages → Build and deployment → Source** and select **GitHub Actions**. After the first push to `main`, the site is live at `https://sarthak-dhiman151.github.io/penFighter/`.

### Base path

`vite.config.ts` uses a relative `base` (`./`), so the same build works from the site root, from a sub-path (GitHub Pages project sites) or from a custom domain without rebuilding. Override it when you need an absolute base:

```bash
BASE_PATH=/penFighter/ npm run build
```

Requires Node.js 20.19 or newer (see `engines` in `package.json`).

---

## Android app

The same `dist/` bundle also ships as a native Android app. Capacitor wraps the static build in a WebView shell, so there is **no second codebase** — one `npm run build` feeds both the website and the APK.

| Path | What it is |
| --- | --- |
| `capacitor.config.ts` | app id `com.penfighter.app`, name, `webDir`, WebView background |
| `android/` | generated Gradle project (min SDK 24, target/compile SDK 36) |
| `android/icon-source.png` | 1024² launcher icon source art |
| `scripts/gen-android-icons.sh` | rebuilds every icon and splash from that source |
| `.github/workflows/android.yml` | builds a debug APK in CI (install testing) |
| `.github/workflows/release.yml` | on a `v*` tag: publishes the APK to Releases |

The display is kept awake while the app is in front — pen fights are slow, deliberate turns — the status bar stays hidden so the desk gets the whole screen (swipe down from the top edge to peek at it), and `android:isGame` tells the platform it is a game.

### Get an APK

No Android SDK is assumed on your machine, so CI does the building:

1. **Actions → Android → Run workflow.** It also runs on any push to `main` that touches `android/`, `capacitor.config.ts` or the workflow itself.
2. Download the **`pen-fight-android`** artifact when the run finishes.
3. Copy `app-debug.apk` onto a device and open it (allow installs from unknown sources).

`app-debug.apk` is signed with the debug key: perfect for your own devices, not for the Play Store.

### Build locally

```bash
npm ci && npm run build
npx cap sync android          # copies dist/ into android/app/src/main/assets
cd android && ./gradlew assembleDebug
# → android/app/build/outputs/apk/debug/app-debug.apk
```

Needs JDK 21+ and the Android SDK (Android Studio supplies both, with `ANDROID_HOME` set — Capacitor sets `sourceCompatibility` to 21) and Node 22+, because Capacitor 8's CLI requires it. `android/app/src/main/assets/public` is deliberately git-ignored, so `cap sync` must run before every Gradle build — CI does that for you.

### Releasing

Push a matching tag and CI publishes the APK on the repository's **Releases**
page. No signing setup, no secrets, nothing to configure:

```bash
git tag v1.0.0
git push origin v1.0.0
```

The `Release` workflow rebuilds the game, refuses the tag unless it equals
`versionName` in `android/app/build.gradle`, and attaches `PEN-FIGHT-1.0.0.apk`
plus a `.sha256` for checking the download. Re-running the same tag refreshes
the attached files instead of erroring.

Two things worth knowing:

- **It is a debug-signed build.** That is enough to install on any device, but
  the key belongs to the build environment rather than to you. If a later release
  ends up signed with a different key, Android refuses to install it over the old
  one - you have to uninstall first, which clears the career stats in
  `localStorage`. A keystore fixes it if that ever becomes a problem.
- **Bump `versionCode`** in `android/app/build.gradle` (an integer, every
  release) and keep `versionName` equal to the tag without its `v`.

### Updating the app

- **Version:** bump `versionCode` (an integer that must increase for every release) and `versionName` in `android/app/build.gradle`.
- **Icon:** edit `android/icon-source.png`, then run `bash scripts/gen-android-icons.sh`.
- **Game code:** nothing extra — the APK packages whatever `npm run build` produced.

---

## Credits

Pen names, brands and prices are playful parodies inspired by common Indian school stationery. They are not affiliated with or endorsed by any real brand.
