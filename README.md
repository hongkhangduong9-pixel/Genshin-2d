# Genshin 2D Pixel

Playable Phaser 3 + TypeScript + Vite + Capacitor game core. The procedural fallback contains connected Mondstadt → Liyue zones and six act quest chains. Authored data and artwork are loaded when their manifest is present.

Shared IDs, records and the runtime manifest are documented in [SCHEMA_CONTRACT.md](docs/SCHEMA_CONTRACT.md). Texture and animation rules are in [ASSET_SPEC.md](docs/ASSET_SPEC.md).

## Web

Requires Node.js 20.19 or later.

```sh
npm ci
npm run dev
```

Build the relative-path web bundle with:

```sh
npm run build
```

## Controls

| Input | Action |
|---|---|
| WASD / arrows / left virtual stick | Move in eight directions |
| Shift | Sprint; consumes stamina |
| Space | Basic attack |
| Q / hold Q | Elemental skill; hold for the charged version |
| R | Elemental Burst when energy is full |
| Dash button | Dodge with a short invulnerability window |
| 1–4 / party buttons | Switch party member and active element |
| E / USE | Talk, open a chest, activate Waypoint, enter Domain, use a bench or travel through a road gate |
| F / SIGHT | Elemental Sight and quest trace tracking |
| C / CROUCH, G / BAIT | Stealth movement and guard distraction |
| V / GLIDE | Open or close the Wind Glider after receiving it |
| T / SING | Sing to nearby Glaze Lily or song props |
| N / +6H | Advance the world clock by six hours |
| M | World map; adjacent zones and activated Waypoints can be selected |
| I / J | Inventory / current quest objectives |
| F9 | Toggle Adventure Rank gate bypass for this save |

The game saves every 12 seconds and after major progress. Web uses `localStorage`; Capacitor Android uses `Preferences`.

## Data and assets

Add `public/data/manifest.json` using the schema-v1 format in [SCHEMA_CONTRACT.md](docs/SCHEMA_CONTRACT.md). It can list data documents, atlases/images/audio, animation metadata and audio metadata. If no manifest exists, the loader tries the common data paths named in the contract. Missing records and art use procedural world and actor drawing, so the game remains playable while other work is pending.

## Android debug APK

The Capacitor Android project is in `android/`. The project sets landscape orientation and re-applies immersive fullscreen after focus changes. Sync the web assets and Preferences plugin with:

```sh
npm run build
npx cap sync android
```

Then build the debug APK with Java 17 and the Android SDK:

```sh
cd android
./gradlew assembleDebug
```

The workflow [build-android.yml](.github/workflows/build-android.yml) runs on pushes to `main` or `workflow_dispatch`, builds the web app, syncs Capacitor, applies landscape/immersive settings, builds `assembleDebug`, and uploads `app-debug.apk`.
