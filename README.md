# Duo Breaker

A bright, glossy Wii-era 3D Arkanoid brick-breaking game designed specifically for the **Retroid Pocket Duo** dual-screen clamshell handheld (`1920×1080` 120Hz top AMOLED + `1280×960` 120Hz bottom AMOLED).

Built from a shared **Three.js / WebGL** core that runs both:
- **In any desktop/mobile browser** with a built-in Retroid Pocket Duo dual-screen clamshell simulator (`?display=dual`), or split across two windows (`?display=top` and `?display=bottom`).
- **As a native dual-screen Android APK** using Android `DisplayManager` + `Presentation` to drive both physical Retroid Pocket Duo screens at native full screen with hardware controller forwarding.

---

## SD Integer Upscale Math

| Display | Retroid Pocket Duo Panel | Internal SD Buffer | Integer Scale |
| :--- | :--- | :--- | :--- |
| **Top Screen (16:9)** | `1920 × 1080` @ 120Hz | **`640 × 360`** (default) | **3×** exact |
| **Top Screen (Sharp SD)** | `1920 × 1080` @ 120Hz | **`960 × 540`** (toggleable) | **2×** exact |
| **Bottom Screen (4:3)** | `1280 × 960` @ 120Hz | **`640 × 480`** | **2×** exact |

Both screens default to **nearest-neighbor integer scaling (`INT`)**, with a live toggle to **Wii-style smooth bilinear (`BLR`)** right on the bottom touch deck.

---

## Features

- **Wii-era 3D diorama visuals**: Bright sky gradients, puffy drifting clouds, floating torus beacons, beveled candy-ceramic bricks, metallic silver 2-HP cracked blocks, indestructible chrome gold bumpers, explosive star bricks, contact blob shadows, shatter shards, shockwave rings, and tapering ball trails.
- **8 pre-defined stages** with unique sky palettes:
  1. Sunny Court
  2. Sky Garden
  3. Coral Pier
  4. Citrus Plaza
  5. Marble Fortress
  6. Pinwheel Spire
  7. Cloud Citadel
  8. Crown Finale
- **8 3D capsule pickups** that drop from broken bricks:
  - `W` **WIDE** — Expand paddle width
  - `S` **SLIM** — Shrink paddle for **1.5× score multiplier**
  - `M` **MULTI** — Split ball into triple-ball chaos
  - `L` **LASER** — Twin pop-up blasters on the paddle
  - `C` **CATCH** — Magnetic sticky paddle for aimed launches
  - `F` **FIRE** — Blazing ball pierces straight through soft bricks
  - `D` **SLOW** — Gentle calm tempo for precision clears
  - `1` **+1 UP** — Extra ball life
- **Dual-screen 4:3 Touch Deck (`640×480`)**:
  - Giant precision touchpad with live **1:1 paddle projection**, **incoming ball-return chevron**, and **falling capsule warning pips**
  - Toggle between **Absolute (`ABS`)** 1:1 finger tracking and **Relative (`REL`)** trackpad drag
  - Dedicated **Launch / Fire Laser**, **Stage Prev / Next**, **Pause**, **Retry**, **360p / 540p**, **INT / BLR**, and **SFX Mute** controls
- **Procedural Wii-era Web Audio SFX**: Rising pentatonic combo chimes, glossy paddle boings, metallic clangs, explosions, lasers, capsule chimes, and stage-clear fanfare — zero external audio files required.

---

## Controls

| Input | Action |
| :--- | :--- |
| **Bottom Touch Deck** | Slide anywhere (`ABS`) or drag (`REL`) for precision paddle control |
| **Left / Right Stick or D-Pad** | Analog/digital paddle movement (quadratic precision curve on sticks) |
| **A / B / X / Y / R2** (or `Space` / `Enter` / `W` / `↑`) | Start · Launch ball · Fire lasers |
| **L1 / R1** (or `Q` / `E`) | Previous / Next stage |
| **L2** (or `1` / `2`) | Toggle `360p ×3` / `540p ×2` internal resolution |
| **Start** (or `P` / `Esc`) | Pause / Resume |
| **Select** (or `R`) | Retry stage |
| **`F` / `M`** | Toggle integer/smooth upscale · Toggle audio mute |

---

## Running & Building

### 1. Web Dual-Screen Simulator
```bash
cd web
npm install
npm run dev
```
Open the served URL to play in the simulated clamshell view. You can also open `?display=top` and `?display=bottom` in two separate browser windows (synced via `BroadcastChannel`).

### 2. Native Dual-Screen Android APK (Retroid Pocket Duo)
Requires JDK 17+, Gradle 8.8+, and Android SDK 36 (`ANDROID_HOME`).
```bash
./build-apk.sh
```
This builds `web/dist`, syncs it into `android/app/src/main/assets/www/`, and compiles:
```text
android/app/build/outputs/apk/debug/app-debug.apk
```
Install on your Retroid Pocket Duo via `adb install android/app/build/outputs/apk/debug/app-debug.apk` or by copying the APK directly onto the device.

### Android Architecture Notes
- `MainActivity.kt` launches the primary `1920×1080` WebView (`?display=top`) at the display's maximum refresh rate (up to `120Hz`) and forwards all hardware `KeyEvent` / `MotionEvent` controller input directly into the engine.
- `SecondaryDeckPresentation.kt` detects the secondary `1280×960` display via `DisplayManager` and mounts the bottom touch deck (`?display=bottom`) in an `android.app.Presentation` window.
- `WebViewFactory.kt` serves the bundled Vite assets over a synthetic local origin (`https://duobreaker.local/`) so ES modules load cleanly with zero `file://` CORS issues, and relays state between screens via an in-process `DuoBridge` `@JavascriptInterface`.
- On single-screen Android phones/tablets, the app automatically falls back to `?display=dual`.
