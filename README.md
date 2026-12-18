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
| `.github/workflows/release.yml` | on a `v*` tag: signs and publishes the APK to Releases |

The display is kept awake while the app is in front — pen fights are slow, deliberate turns — and `android:isGame` tells the platform it is a game.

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

A release is a tagged build: push `vX.Y.Z` and CI signs the APK and publishes it
on the repository's **Releases** page as `PEN-FIGHT-X.Y.Z.apk`, alongside a
`.sha256` for checking the download. The tag must match `versionName` in
`android/app/build.gradle`, or the workflow refuses to publish.

Signing is set up once, in four steps.

**1. Create the keystore.** Needs a JDK — `keytool` ships with it, and
Android Studio's embedded JDK works too.

```bash
keytool -genkeypair -v -keystore release.jks -keyalg RSA -keysize 2048 \
  -validity 10000 -alias penfighter
```

It prompts for a password, then a name and organisation. Those only go into a
self-signed certificate that exists purely to sign the APK, so anything you like
works. `*.jks` is git-ignored at the repo root as well as under `android/`.

> **Back up `release.jks`.** If it is lost you can never ship another update
> under the same signature — existing installs could only be replaced by
> uninstalling first.

**2. Store the four secrets** — either in **Settings → Secrets and variables →
Actions**, or from a terminal:

```bash
base64 < release.jks | tr -d '\n' | gh secret set ANDROID_KEYSTORE_BASE64
gh secret set ANDROID_KEY_ALIAS --body penfighter

printf 'Keystore password: '; read -s P; echo
printf '%s' "$P" | gh secret set ANDROID_KEYSTORE_PASSWORD; unset P

printf 'Key password:       '; read -s P; echo
printf '%s' "$P" | gh secret set ANDROID_KEY_PASSWORD; unset P
```

| Secret | Value |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | the keystore, base64 encoded on one line |
| `ANDROID_KEYSTORE_PASSWORD` | password you gave `keytool` |
| `ANDROID_KEY_ALIAS` | `penfighter` |
| `ANDROID_KEY_PASSWORD` | the key password (same as the above if you accepted the default) |

**3. Bump the version** in `android/app/build.gradle` — `versionCode` is an
integer that must increase for every release, and `versionName` must equal the
tag without its `v`.

**4. Tag and push:**

```bash
git tag v1.0.0
git push origin v1.0.0
```

The `Release` workflow checks the tag against `versionName`, rebuilds the game,
signs it with your keystore and publishes it. If any secret is missing it fails
with an explicit error rather than quietly shipping an unsigned build. Re-running
the same tag refreshes the attached files instead of erroring.

### Updating the app

- **Version:** bump `versionCode` (an integer that must increase for every release) and `versionName` in `android/app/build.gradle`.
- **Icon:** edit `android/icon-source.png`, then run `bash scripts/gen-android-icons.sh`.
- **Game code:** nothing extra — the APK packages whatever `npm run build` produced.

---

## Credits

Pen names, brands and prices are playful parodies inspired by common Indian school stationery. They are not affiliated with or endorsed by any real brand.
