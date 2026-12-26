<div align="center">

<!-- Hero Banner -->
<h1>🏹❄️ FROST ARCHERY GALLERY 3D ❄️🎯</h1>

<p><strong>First-Person 3D Alpine Winter Archery · 60-Level Campaign · Frost Golem Boss Battles · Elemental Quiver · Built for YouTube Playables &amp; the Open Web</strong></p>

<p>
  <a href="https://gayatri11980-hub.github.io/Frost-Archery-Gallery/">
    <img src="https://img.shields.io/badge/PLAY%20LIVE-GitHub%20Pages-0ea5e9?style=for-the-badge&logo=githubpages&logoColor=white" alt="Play Live on GitHub Pages" />
  </a>
  <a href="https://github.com/gayatri11980-hub/Frost-Archery-Gallery">
    <img src="https://img.shields.io/badge/YouTube%20Playables-SDK%20v1-ff0033?style=for-the-badge&logo=youtube&logoColor=white" alt="YouTube Playables SDK v1" />
  </a>
  <img src="https://img.shields.io/badge/Three.js-0.186.1-049ef4?style=for-the-badge&logo=threedotjs&logoColor=white" alt="Three.js 0.186.1" />
  <img src="https://img.shields.io/badge/TypeScript-5.9-3178c6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript 5.9" />
  <img src="https://img.shields.io/badge/Howler.js-2.2.4-f59e0b?style=for-the-badge" alt="Howler.js" />
  <img src="https://img.shields.io/badge/CSP-Playables%20Ready-10b981?style=for-the-badge" alt="CSP Ready" />
</p>

<img src="assets/backgrounds/winter_field.png" alt="Frost Archery Gallery 3D Alpine Winter Range" width="100%" />

<p>
  <em>Step onto a gliding crystalline ice platform under dancing northern lights. Draw your custom-carved recurve bow, read shifting alpine crosswinds, loose Fire, Chain Lightning, Frost Burst &amp; Piercing arrows, shatter guarded winter targets, topple towering Frost Golem bosses, and climb the Weekly Archery Tournament leaderboard.</em>
</p>

<p>
  <a href="#-highlights">Highlights</a> ·
  <a href="#-target-gallery">Targets</a> ·
  <a href="#-game-modes">Game Modes</a> ·
  <a href="#-60-level-alpine-campaign">Campaign</a> ·
  <a href="#-elemental-quiver">Quiver</a> ·
  <a href="#-bow-workshop">Workshop</a> ·
  <a href="#-controls">Controls</a> ·
  <a href="#-youtube-playables-sdk-v1">Playables SDK</a> ·
  <a href="#-architecture">Architecture</a> ·
  <a href="#-local-development">Local Setup</a>
</p>

</div>

---

## ✨ Highlights

- **Cinematic 3D Alpine Range** — Built on **Three.js 0.186.1** with AgX tone mapping, HDR `HalfFloatType` 4x MSAA `EffectComposer` + selective `UnrealBloomPass`, baked PMREM sky reflections, swaying pines, lantern posts, aurora sky ribbons, dynamic weather transitions (*Gentle Snow*, *Heavy Blizzard*, *Frosty Aurora*), and an optional **Night Blizzard** neon mode.
- **Gliding Ice Platform &amp; Wind Physics** — Fire from a moving crystalline ice platform (*Stationary*, *Glide*, *Figure-8*, *Drift Bob*) while compensating for real-time horizontal crosswind gusts, weather intensity presets (*Gentle Breeze*, *Standard Gale*, *Extreme Blizzard*), and a predictive drift-dot reticle.
- **Elemental 5-Arrow Quiver** — Switch on the fly between unlimited **Snow Arrows**, explosive **Frost Burst**, high-velocity **Piercing Icicle**, shield-melting **Blazing Fire**, and multi-target **Chain Lightning** arrows.
- **6 Frost Golem Boss Battles** — Every 10th campaign stage awakens a towering **Frost Golem** boss with an ice shield and incoming snowball barrages you can shoot right out of the air.
- **3D Spatial Valley Audio** — Combines **Howler.js** samples with a procedural Web Audio mountain-valley `ConvolverNode` reverb, stereo ridge slapback echo, HRTF 3D panners, dynamic howling crosswind, arrow whistling, and crackling ice sheets.
- **Fully Self-Contained &amp; CSP-Clean** — All `.glb` models, `.ttf` fonts (`Spectral`, `Varela Round`, `Lilita One`), sprites, backgrounds, and audio files are bundled locally alongside a minified `esbuild` bundle (`dist/bundle.js`). The **only** external script is the official YouTube Playables SDK.

---

## 🎯 Target Gallery

<div align="center">

| Classic Bullseye | Snowman Target | Crystal Medallion | Golden Snowflake |
| :---: | :---: | :---: | :---: |
| <img src="assets/sprites/target_classic.png" width="110" alt="Classic Bullseye Target" /> | <img src="assets/sprites/target_snowman.png" width="110" alt="Snowman Target" /> | <img src="assets/sprites/target_crystal.png" width="110" alt="Crystal Medallion Target" /> | <img src="assets/sprites/target_golden_snowflake.png" width="110" alt="Golden Snowflake Target" /> |
| Inner ring awards precision **Bullseye** streaks &amp; Workshop unlocks | Aim high for bonus **Top Hat** hits | Fragile high-value ice medallions &amp; **Frost Rune** variants | Grants **+2 Combo**, bonus score &amp; elemental arrow refills |

</div>

> **Bonus &amp; Special Variants:** **Splitter** targets burst into mini targets, **Time-Freeze** crystals slow targets &amp; pause the clock (`4.5s+`), **Crystal Multiplier** orbs boost score `x2–x3` for 12s &amp; drop `💎`, **Rare Golden Frost** snowflakes award massive points + crystals, and **Shielded Targets** melt instantly under **Fire Arrows**.

---

## 🎮 Game Modes

| Mode | Format | Highlights |
| :--- | :--- | :--- |
| **🏔️ Campaign (1–60)** | 60 Handcrafted Levels | 5 alpine chapters, 180 collectible ★, 6 **Frost Golem** boss showdowns &amp; progressive wind/pattern mastery |
| **🏆 Archery Tournament** | 90s Weekly Cup | Rotating themed cups (*Aurora Crown Open*, *Glacier Summit Cup*, etc.), 5 escalating waves &amp; seeded weekly rival leaderboard |
| **♾️ Endless Rush** | 3-Miss Survival | Wave speed and crosswind gusts escalate every 6 hits; 3 misses ends the run |
| **⏱️ Time-Attack Rush** | 45s Arcade Sprint | Rapid target waves with `+2s` time bonus on Bullseyes &amp; Golden Snowflakes (`+3s` on Rare Golden Frost) |
| **🎯 Moving Endurance** | 5-Life Survival | Continuously accelerating moving targets; Golden Snowflakes restore `+1 ♥` |
| **📅 Daily Challenge Board** | 3 Daily Trials | Seeded daily mutators (*Gale Force Wind*, *Golden Rush*, *Frost Burst Frenzy*, *Aurora Precision*, *Night Blizzard Gauntlet*, *Combo Master*) awarding up to **+80 💎** daily |

---

## 🗺️ 60-Level Alpine Campaign

| Levels | Chapter | Tier | Boss Finale | Atmosphere |
| :---: | :--- | :---: | :--- | :--- |
| `1–12` | **Dawn Frost** | Novice | Lv 10 — *Frost Golem: Dawn Titan* | Crisp morning sunlight, gentle snow &amp; warm pine shadows |
| `13–24` | **Glacier Noon** | Marksman | Lv 20 — *Frost Golem: Glacier Colossus* | Bright glacial skies, crystal medallions &amp; splitter targets |
| `25–36` | **Alpenglow Dusk** | Veteran | Lv 30 — *Frost Golem: Alpenglow Giant* | Warm amber dusk lighting, pendulum targets &amp; gusts |
| `37–48` | **Starlit Aurora** | Master | Lv 40 — *Frost Golem: Aurora Behemoth* | Dancing emerald aurora curtains &amp; erratic movement |
| `49–60` | **Blizzard Summit** | Grandmaster | Lv 50 — *Summit Monarch* · Lv 60 — *Eternal Sovereign* | Heavy summit winds, tight scale &amp; high-stakes boss duels |

---

## ⚡ Elemental Quiver

| Key | Arrow | Capacity | Special Effect |
| :---: | :--- | :---: | :--- |
| `1` | **Snow Arrow** | `∞` | Standard precision arrow with full wind/gravity arc |
| `2` | **Frost Burst** | Up to `5` | Area-of-effect frost detonation shattering nearby targets |
| `3` | **Piercing Icicle** | Up to `5` | High-velocity, minimal wind drift, pierces multiple targets (`+25%` multi-hit bonus) |
| `4` | **🔥 Fire Arrow** | Up to `5` | Melts ice shields on Shielded Targets &amp; Frost Golem bosses for bonus combo |
| `5` | **⚡ Lightning Arrow** | Up to `5` | Arcs chain lightning across multiple nearby targets on impact |

*Earn refills by hitting Golden Snowflakes, Time-Freeze Crystals, 4-hit combo streaks, or advancing Tournament waves.*

---

## 🛠️ Bow Workshop

Customize your first-person archer kit using **Campaign Stars ★**, **Consecutive Bullseye Streaks 🎯**, or **Frost Crystals 💎** earned in Daily Challenges (and optional rewarded ads inside YouTube Playables):

| Category | Options |
| :--- | :--- |
| **Wooden Bows (7)** | *Classic Pine* · *Carved Birchwood* · *Burnished Walnut* · *Frost-Inlaid Cedar* · *Nordic Rune Oak* · *Frost-Gilded Birch* · *Obsidian-Inlaid Cedar* |
| **Archer Gloves (4)** | *Alpine Leather* · *Fur-Trimmed Crimson Mittens* · *Frosted Stag-Leather* · *Aurora-Threaded Gauntlets* |
| **Frost Strings (4)** | *Hemp Twine* · *Ice-Blue Glow* · *Aurora Emerald Glow* · *Golden Starlight* |
| **Arrow Trails (4)** | *Standard Frost* · *Peppermint Swirl* · *Golden Sparkle* · *Aurora Ribbon* |

---

## 🕹️ Controls

| Action | Desktop | Mobile / Touch | Gamepad |
| :--- | :--- | :--- | :--- |
| **Aim** | Mouse Move / Arrow Keys / `WASD` | Drag anywhere on screen | Left / Right Stick |
| **Draw &amp; Shoot** | Hold &amp; Release Left Click or `Space` | Hold &amp; Release drag | `RT` / `A` button |
| **Switch Arrow** | `1–5`, `Q` / `E`, or Right-Click | Tap Quiver slot | `LB` / `RB` bumpers |
| **Mute / Unmute** | `M` or HUD speaker button | HUD speaker button | — |
| **Pause / Back** | `P` / `Esc` or HUD Pause button | HUD Pause button | — |
| **Night Blizzard (Title)** | `B` or toggle button | Toggle button | — |

---

## 📺 YouTube Playables SDK (v1)

**Frost Archery Gallery 3D** integrates the official **YouTube Playables SDK** (`https://www.youtube.com/game_api/v1`), loaded in [`index.html`](index.html) strictly **before** `dist/bundle.js`, with full Content Security Policy compliance and automatic local fallbacks.

| SDK API | Tier | Implementation |
| :--- | :---: | :--- |
| `ytgame.IN_PLAYABLES_ENV` | Required | Gates cloud save/load, YouTube locale lookup, and ad calls cleanly |
| `ytgame.game.firstFrameReady()` | Required | Called immediately after the first WebGL frame renders (before `gameReady`) |
| `ytgame.game.gameReady()` | Required | Called once cloud progress &amp; locale are hydrated and the title UI is interactive |
| `ytgame.system.isAudioEnabled()` | Required | Synced at startup and layered with player mute, pause, and ad audio gates |
| `ytgame.system.onAudioEnabledChange()` | Required | Live-updates Howler + Web Audio synth bus and suspends/resumes `AudioContext` |
| `ytgame.system.onPause()` / `onResume()` | Required | Stops RAF loop, releases inputs, suspends audio, pauses active gameplay &amp; flushes save/score immediately |
| `ytgame.game.loadData()` / `saveData()` | Required | Well-formed UTF-16 JSON save (`isWellFormed`/`toWellFormed` + surrogate fallback, `<= 3 MiB`), `localStorage` fallback only outside Playables |
| `ytgame.system.getLanguage()` | Recommended | Updates `<html lang>` &amp; formats all UI numbers via `ytPlayables.formatNumber()` (never `navigator.language`, never persisted to cloud) |
| `ytgame.engagement.sendScore()` | Recommended | Sends integer `bestScore` (`0..MAX_SAFE_INTEGER`) aligned with the in-game high score |
| `ytgame.engagement.openYTContent()` | Recommended | Safe bridge wrapper supporting `VIDEO` &amp; `PLAYABLE` content types |
| `ytgame.health.logError()` / `logWarning()` | Recommended | Rate-limited global `error`, `unhandledrejection`, boot, and SDK failure reporting |
| `ytgame.ads.requestInterstitialAd()` | Recommended | Cooldown-guarded natural breakpoints between rounds (audio &amp; loop safely gated) |
| `ytgame.ads.requestRewardedAd(id)` | Recommended | Static readable IDs: `frost-archery-second-chance-v1` (Second Chance retry/revive on non-boss failure) &amp; `frost-archery-25-crystals-v1` (Workshop `+25 💎`) |

---

## 🏗️ Architecture

```mermaid
flowchart TD
    HTML["index.html<br/>(Playables SDK v1 first, local CSS &amp; fonts)"] --> MAIN["src/main.ts<br/>FrostArchery3D Game Loop &amp; Lifecycle"]
    MAIN --> YT["src/ytPlayables.ts<br/>YouTube Playables SDK Bridge"]
    YT --> SDK["ytgame global<br/>(ads, game, system, engagement, health)"]
    MAIN --> PLAT["src/platform.ts<br/>Cloud Save / localStorage Fallback"]
    PLAT --> YT
    MAIN --> RENDER["Three.js 0.186.1 Pipeline<br/>EffectComposer + UnrealBloomPass + AgX"]
    RENDER --> ENV["environment.ts · icePlatform.ts · textures.ts · shaderWarmup.ts"]
    RENDER --> ENT["bow.ts · arrows.ts · targets.ts · targetRigs.ts · boss.ts"]
    MAIN --> AUDIO["src/audio.ts<br/>Howler.js + 3D Valley Reverb &amp; Wind"]
    MAIN --> UI["src/hud.ts · customisation.ts · daily.ts · tournament.ts · levels.ts"]
```

### Project Structure

```text
Frost-Archery-Gallery/
├── index.html                  # Root HTML (Playables SDK v1 loaded before bundle)
├── dist/bundle.js              # Minified production ES module bundle (1.0 MB)
├── src/
│   ├── main.ts                 # Core loop, input, modes, ads, pause/resume & lifecycle
│   ├── ytPlayables.ts          # YouTube Playables SDK v1 bridge & UTF-16/score guards
│   ├── ytgame.d.ts             # Ambient TypeScript declarations for ytgame
│   ├── platform.ts             # Cloud save (IN_PLAYABLES_ENV) + local fallback
│   ├── audio.ts                # Howler.js + procedural 3D mountain valley Web Audio
│   ├── hud.ts                  # HUD, reticle, modals, Workshop, Daily & Tournament UI
│   ├── levels.ts               # 60-level campaign & 6 Frost Golem boss configs
│   ├── customisation.ts        # Bows, gloves, strings, trails & unlock rules
│   ├── daily.ts                # Seeded daily challenges & modifiers
│   ├── tournament.ts           # Weekly tournament waves & rival leaderboard
│   ├── bow.ts                  # First-person bow, arms, draw tension & skins
│   ├── arrows.ts               # Ballistics, crosswind drift & elemental VFX
│   ├── targets.ts              # Target spawning, shields, runes & hit detection
│   ├── targetRigs.ts           # Dynamic alpine target track rigs
│   ├── boss.ts                 # Frost Golem boss AI, ice shield & snowballs
│   ├── environment.ts          # Dynamic sky, aurora ribbons, pines & weather
│   ├── icePlatform.ts          # Moving crystalline ice archer platform
│   ├── textures.ts             # Procedural PBR canvas textures & sky PMREM
│   ├── shaderWarmup.ts         # Pre-compile WebGL2 shaders & composer passes
│   └── types.ts                # Shared game interfaces & snapshot types
├── assets/
│   ├── audio/                  # 11 WAV SFX + winter_bgm.mp3
│   ├── backgrounds/            # winter_field.png & snow_ridge_mid.png
│   ├── fonts/                  # Spectral, Varela Round, Lilita One (OFL)
│   ├── models/                 # 11 optimized GLB 3D assets
│   └── sprites/                # Bow, snow arrow & target artwork
├── package.json
├── tsconfig.json
├── LICENSES.txt
├── .nojekyll
└── .gitignore
```

---

## 💻 Local Development

```bash
# Install dependencies
npm install

# Type-check TypeScript strictly
npm run typecheck

# Build minified production bundle (dist/bundle.js)
npm run build

# Build unminified bundle for debugging
npm run build:dev
```

Serve locally over HTTP (with proper MIME types for `.js` ES modules) to play in the browser — when running outside YouTube, the Playables SDK operates cleanly as a no-op and progress persists in `localStorage`.

---

## 📄 License &amp; Attributions

Third-party asset and font licenses are documented in [`LICENSES.txt`](LICENSES.txt) and [`assets/fonts/OFL.txt`](assets/fonts/OFL.txt). Built with **Three.js**, **Howler.js**, **esbuild**, and **TypeScript**.
