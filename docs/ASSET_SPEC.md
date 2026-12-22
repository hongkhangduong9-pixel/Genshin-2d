# Asset Specification v1.0

Owner: Agent_A. Consumers: Agents B, C, and D. This specification follows the master prompt's 16 px tile grid and 32 px character scale. All dimensions below are source-pixel dimensions; do not resize exported pixel art with smoothing.

## 1. Export and pixel rules

- Use PNG RGBA for all pixel-art textures and transparent UI art. Use 8-bit color; keep alpha for transparent regions. Do not use JPEG, indexed palettes with inconsistent transparency, or baked text.
- Keep source images at native pixel size. Use nearest-neighbor scaling and integer zoom steps in runtime. No antialiasing, motion blur, or fractional-pixel frame offsets.
- Atlas width and height must be multiples of 16 px and no larger than 1024 × 1024 px per atlas. Keep a 1 px duplicated edge extrusion around packed frames when the packer supports it; the visible frame size remains unchanged.
- Use UTF-8 JSON with `schemaVersion: 1` for atlas and animation metadata. Paths are relative to `public/`, use `/`, and are case-sensitive.
- Filenames and frame keys use lowercase snake_case. File base IDs must match the corresponding typed ID in `SCHEMA_CONTRACT.md`.
- Use a 1 px transparent margin around independently packed frames. Do not trim individual sprite frames when stable pivots or collision boxes are required.

## 2. Folder ownership and file patterns

| Owner | Folder | Pattern / purpose |
|---|---|---|
| Agent_A | `public/assets/characters/<npcId>/` | `<npcId>.png`, `<npcId>.atlas.json`; reusable character texture atlas. Animation timing in `public/assets/metadata/characters/<npcId>.animations.json`. |
| Agent_A | `public/assets/enemies/<enemyId>/` | `<enemyId>.png`, `<enemyId>.atlas.json`; enemy texture atlas. Timing in `public/assets/metadata/enemies/<enemyId>.animations.json`. |
| Agent_A | `public/assets/audio/` | `<assetId>.ogg` plus optional `<assetId>.mp3` fallback. Sound metadata in `public/assets/metadata/audio/<assetId>.json`. |
| Agent_C | `public/assets/environment/` | `env_<regionId>_<setId>.png` with matching `.atlas.json`; tile, architecture, props, and vegetation frames. |
| Agent_C | `public/assets/vfx/` | `vfx_<elementOrEffect>_<name>.png` plus matching `.atlas.json`; VFX frames. |
| Agent_D | `public/assets/ui/` | `ui_<group>_<name>.png` plus matching `.atlas.json`; HUD, dialogue, menu, and controls. |
| Agent_D | `public/assets/items/` | `<itemId>.png` or `items_<group>.png` plus atlas JSON. |
| Agent_D | `public/assets/portraits/` | `<npcId>.png` or portrait atlas plus atlas JSON. |

Only the owning agent writes its folder and its matching `public/assets/metadata/<category>/**` folder. A shared atlas must not cross ownership boundaries. Runtime data may reference an asset by `assetKey`, which is the stable file/atlas key, not a translated display name.

## 3. Texture dimensions

| Asset category | Source size / grid | Notes |
|---|---:|---|
| Environment tiles | 16 × 16 px per tile | Tileset sheets are exact multiples of 16 in both axes. No scaled tiles. |
| Character frame | 32 × 32 px | Foot contact is the bottom-center pivot. Keep a compact approximate foot hitbox of 12 × 10 px. |
| Regular enemy frame | 32 × 32 px | Use 48 × 48 px only for clearly larger elite forms; align feet to the same bottom-center convention. |
| Boss frame | 64 × 64 px minimum; 96 × 96 px allowed | Keep a consistent canvas for every frame in an animation. Larger set pieces should use environment layers, not oversized actor textures. |
| Environment/VFX frame | 16, 32, 64, or 128 px square | Choose the smallest square that contains the full effect; each dimension remains a multiple of 16 px. |
| Item/element/status icon | 32 × 32 px | Center content and leave at least 2 px clear edge. |
| UI button state | 48 × 48 px | Export each state as a named atlas frame (`normal`, `pressed`, `disabled`, `focused`) or as a horizontal four-frame strip. |
| UI panel base | 32 × 32 px nine-slice | 8 × 8 px corners; the center and edge regions may stretch. Keep outlines in the fixed corners. |
| Portrait | 128 × 128 px | Square crop, face readable at 64 × 64 px display size; expression changes use the same canvas and pivot. |

## 4. Texture atlas convention

Each `<name>.atlas.json` uses Phaser 3's JSON Hash atlas format and points at its sibling PNG. Frames have untrimmed source dimensions, `rotated: false`, and deterministic names. Character/enemy frames are named `<animState>_<direction>_<index2>`, for example `walk_south_00`; static images use `<entityId>_icon` or the key declared by the owning metadata. UI button frames include the state suffix, such as `ui_button_attack_normal`.

Atlas metadata contains `schemaVersion: 1` and the standard Phaser 3 frame map. A consumer must be able to load a texture and reference its frame by the exact `frameKey`; do not make consumers infer frame order from atlas coordinates.

## 5. Animation metadata

Agent_A, Agent_C, and Agent_D each write metadata only in the category folder they own. One animation record follows this shape:

```json
{
  "schemaVersion": 1,
  "entityId": "amber",
  "state": "walk",
  "direction": "south",
  "frames": ["walk_south_00", "walk_south_01", "walk_south_02", "walk_south_03", "walk_south_04", "walk_south_05"],
  "durationMs": 100,
  "loop": true,
  "pivot": { "x": 16, "y": 30 },
  "hitboxFrame": null,
  "vfxSpawnFrame": null,
  "sfxTriggerFrame": 0,
  "nextState": null
}
```

- `durationMs` is per frame and must be a positive integer. Total loop length is `durationMs × frames.length`.
- `pivot` is in source-frame pixels from the top-left. For actors it is normally bottom-center (`x: 16`, `y: 30` for 32 × 32 frames).
- `hitboxFrame`, `vfxSpawnFrame`, and `sfxTriggerFrame` are zero-based frame indices or `null`. Optional event indices must be inside `frames`.
- `nextState` is an `animState` or `null`; looped states use `null`.
- Suggested key poses follow the master prompt: idle 4–6 frames; walk 6–8; water 4–6; attack combo 3–4 major beats with anticipation, impact, and recovery represented in order.

## 6. Audio format

Use OGG Vorbis as the default delivery format, 44.1 kHz stereo for music and 44.1 kHz mono for short effects. Keep effects short and normalized without clipping. Include MP3 only when a target WebView needs a fallback; both variants use the same asset ID. Metadata records `assetId`, `kind` (`music`, `sfx`, or `voice`), `loop`, and `volume` from `0` to `1`.

## 7. Delivery checklist

Before recording an asset as ready, check that the file is in its owner's folder, the base ID and frame keys match the contracts, dimensions match the table, alpha edges are clean, animation frames share a canvas/pivot, and atlas metadata parses as JSON. Record the command or visual inspection used in the owner's log; do not mark an uninspected asset PASS.

## 8. Runtime registration

Asset registration is data-driven through `public/data/manifest.json` (schema described in `SCHEMA_CONTRACT.md`). List atlas/image/audio file paths there and list the corresponding animation or audio metadata in `animationFiles` / `audioMetadataFiles`. The runtime queues registered textures and sounds at boot, uses animation records for matching actor atlas keys, and falls back to procedural actors and synthesized short sound cues when a referenced asset has not been delivered.
