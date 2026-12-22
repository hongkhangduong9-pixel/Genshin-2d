# Schema Contract v1.0

Contract owner: Agent_A. Consumers: Agent_B (world and quest data), Agent_C (environment/VFX), Agent_D (UI/items/portraits).

This contract is the shared naming and data boundary for the first content pass. Runtime and authoring data use UTF-8 JSON, camelCase field names, double-quoted strings, and no comments or trailing commas. Each JSON document uses `schemaVersion: 1`. Adding a field is backward-compatible; changing an existing field's meaning or an enum value requires a new contract version and an integration note in `logs/AGENT_A.log.md`.

## 1. ID rules

- IDs are stable, lowercase ASCII `snake_case`, matching `^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$`.
- IDs are unique within their entity type. Do not derive IDs from display text, translated text, coordinates, or filenames that may change.
- Data records use a type-specific field (`zoneId`, `npcId`, etc.) instead of a generic `id` wherever the record's type is known.
- References must use the exact ID in the target record. Missing references are data errors; do not silently substitute a display name.
- Localized display text belongs in a display field or localization key. Never use it as a key.

Examples:

| Type | Field | Example IDs |
|---|---|---|
| Tile | `tileId` | `mondstadt_grass`, `mondstadt_stone_path`, `liyue_wood_bridge` |
| Zone | `zoneId` | `starfell_beach`, `starfell_lake`, `whispering_woods`, `windrise`, `mondstadt_city`, `stormterror_lair`, `stone_gate`, `wangshu_inn`, `liyue_harbor`, `jade_chamber`, `golden_house` |
| NPC | `npcId` | `paimon`, `traveler`, `amber`, `venti`, `kaeya`, `lisa`, `jean`, `diluc`, `zhongli`, `ningguang` |
| Enemy | `enemyId` | `slime`, `eye_of_the_storm`, `ruin_guard`, `stormterror_dvalin`, `childe` |
| Quest | `questId` | `wanderers_trail`, `bird_eye_view`, `the_outlander_who_caught_the_wind` |
| Item | `itemId` | `crimson_crystal`, `wind_glider`, `noctilucous_jade` |
| Animation | `animState` | `idle`, `walk`, `attack_combo`, `elemental_skill` |

Quest IDs should identify a quest consistently even if its displayed title is localized. Use distinct IDs for a chapter/act and for each quest where both are present (`prologue_act_i`, `wanderers_trail`).

## 2. Shared enums

`animState` uses the following values. An entity may implement only the states it needs; the value spelling is fixed.

```text
idle, walk, sprint, attack_combo, elemental_skill, elemental_burst,
dash, climb, swim, glide, hurt, ko, cook, sing
```

`direction` uses the eight compass values `north`, `north_east`, `east`, `south_east`, `south`, `south_west`, `west`, `north_west`.

Quest state uses `LOCKED`, `AVAILABLE`, `ACTIVE`, `STEP_IN_PROGRESS`, `COMPLETED`. Objective completion state is derived from its progress and does not add another quest state.

`objectiveType` is closed in v1.0 and uses exactly:

```text
GO_TO_ZONE, TALK_NPC, ELEMENTAL_SIGHT_TRACK, KILL_TARGET, INTERACT_PROP,
COLLECT_ITEM, SUBMIT_ITEM, COOK_ITEM, CRAFT_ITEM, STEALTH_ZONE,
ESCAPE_TIMER, TIME_WINDOW, ENTER_DOMAIN, BOSS_ENCOUNTER, PUZZLE_SEQUENCE,
NEGOTIATE_CHOICE, SING_INTERACT
```

Do not encode a new objective by changing the spelling of an existing type. Propose additions in the owning agent's log for Agent_A to review.

## 3. Story flags

- `flag` names are lowercase dot-separated namespaces, with snake_case segments: `quest.<questId>.<flag_name>`, `world.<scope>.<flag_name>`, or `player.<scope>.<flag_name>`.
- Boolean flags are monotonic (`false` to `true`) unless a record explicitly declares a reversible value. Reusable values such as time, currency, and inventory counts belong in typed state fields, not flags.
- Examples: `quest.wanderers_trail.statue_attuned`, `quest.wild_escape.lyre_recovered`, `world.mondstadt.wind_current_unlocked`, `player.traveler.element_anemo`.
- A flag's first writer and its completion meaning must be stated in the quest/objective record. Do not reuse one flag for two unrelated outcomes.

## 4. Data record conventions

Agent_B owns `public/data/**`. Suggested files remain grouped by the existing owner structure: `quests/*.json`, `dialogues/*.json`, `world/*.json`, `characters/*.json`, `enemies/*.json`, `items/*.json`, and `recipes/*.json`.

Every document has this envelope:

```json
{
  "schemaVersion": 1,
  "records": []
}
```

### Runtime manifest

The runtime reads `public/data/manifest.json` first. It is an optional schema-v1 document that lists data documents, packed assets, animation metadata and audio metadata. Data file paths are relative to `public/data/`; asset and metadata paths are relative to `public/`.

```json
{
  "schemaVersion": 1,
  "files": [
    { "path": "world/zones.json", "category": "zones" },
    { "path": "world/maps.json", "category": "maps" },
    { "path": "world/tiles.json", "category": "tiles" },
    { "path": "quests/main_story.json", "category": "quests" },
    { "path": "characters/characters.json", "category": "npcs" },
    { "path": "enemies/enemies.json", "category": "enemies" },
    { "path": "items/items.json", "category": "items" },
    { "path": "recipes/recipes.json", "category": "recipes" },
    { "path": "dialogues/dialogues.json", "category": "dialogues" }
  ],
  "assets": [
    { "assetKey": "amber", "kind": "atlas", "path": "assets/characters/amber/amber.png", "atlasPath": "assets/characters/amber/amber.atlas.json" }
  ],
  "animationFiles": ["assets/metadata/characters/amber.animations.json"],
  "audioMetadataFiles": ["assets/metadata/audio/sfx_attack.json"]
}
```

`files` categories are `zones`, `maps`, `tiles`, `quests`, `npcs`, `enemies`, `props`, `items`, `recipes`, or `dialogues`. Asset `kind` is `image`, `atlas`, or `audio`. For assets, `path` points at the image/audio file; an atlas also provides `atlasPath`. Atlas keys must match the animation metadata `entityId` so runtime frame names can resolve. If the manifest is absent, runtime tries conventional files for each category (`world/zones.json`, `world/maps.json`, `world/tiles.json`, `quests/quests.json`, `characters/characters.json`, `enemies/enemies.json`, `world/props.json`, `items/items.json`, `recipes/recipes.json`, and `dialogues/dialogues.json`), then uses the built-in procedural fallback for missing records.

The loader also discovers the optional Agent_D asset catalogs at `assets/metadata/ui/ui_manifest.json`, `assets/metadata/items/items_manifest.json`, and `assets/metadata/portraits/portraits_manifest.json`. Their `imagePath`, `atlasPath`, and portrait `metadataPath` are relative to `public/`. Portrait atlas keys are namespaced as `portrait_<npcId>` at runtime so dialogue portraits do not replace the compact actor sprites. UI and item atlases keep their catalog `assetKey`. The optional audio catalog at `assets/metadata/audio/audio_manifest.json` may list metadata files; audio file registrations still belong in `public/data/manifest.json`.

Records are objects and arrays preserve authored order where order has meaning. World coordinates are integer tile coordinates with origin at the zone's top-left; pixel positions are derived as `tile coordinate × 16`. `zoneId`, `tileId`, `npcId`, `enemyId`, `itemId`, `questId`, and `assetKey` references are case-sensitive.

Minimum shared fields:

- Zone: `zoneId`, `regionId`, `displayName`, `tilesetId`, `widthTiles`, `heightTiles`; `spawnPoints` use `{ "spawnId", "x", "y" }`.
- Tile definition: `tileId`, `tilesetId`, `frameKey`, `solid`, and optional `terrainTag`.
- World map: `zoneId`, `widthTiles`, `heightTiles`, and ordered `tileLayers`; each layer has `layerId` and a flattened row-major `tileIds` array. Runtime draws loaded atlas frames at 2× pixel scale and checks `solid` tiles for movement collision.
- NPC: `npcId`, `zoneId`, `x`, `y`, `displayName`, `portraitKey`; optional `dialogueId` and `facing`.
- Prop: `propId`, `zoneId`, `displayName`, and a `kind`; `ballista` props are interactive weapons. During fallback Osial’s Jade Chamber encounter, runtime creates `guizhong_ballista_west`, `guizhong_ballista_center`, and `guizhong_ballista_east` if the data does not already define them.
- Quest: `questId`, `actId`, `displayName`, `state`, ordered `steps`; a step has `stepId`, `objectiveType`, target reference(s), and `completionFlag` when it writes a story flag.
- Item: `itemId`, `displayName`; optional `kind`, `assetKey`, and `shopPrice`.
- Recipe: `recipeId`, `displayName`, `kind` (`cook` or `craft`), `outputItemId`, `ingredients` as `{ "itemId", "count" }[]`; optional `outputCount` and `moraCost`.
- Dialogue: `dialogueId`, `npcId`, ordered `lines`; a line may be a string or `{ "speaker", "text" }`, with optional `choices`.
- An objective target uses the typed reference that matches its kind (`targetZoneId`, `targetNpcId`, `targetEnemyId`, `targetItemId`, or `targetPropId`). Do not use a polymorphic free-text target.
- Animation metadata uses `entityId`, `state`, `direction`, `frames`, `durationMs`, `loop`, `pivot`, `hitboxFrame`, `vfxSpawnFrame`, `sfxTriggerFrame`, and `nextState` as specified in `ASSET_SPEC.md`.

Example quest step:

```json
{
  "stepId": "reach_starfell_lake",
  "objectiveType": "GO_TO_ZONE",
  "targetZoneId": "starfell_lake",
  "completionFlag": "quest.wanderers_trail.reached_starfell_lake"
}
```

## 5. Ownership and integration

| Owner | Write scope | Shared obligation |
|---|---|---|
| Agent_A | `src/**`, Android/config/workflow/root setup, this contract, `docs/ASSET_SPEC.md`, character/enemy/audio assets and their metadata, `logs/AGENT_A.log.md` | Owns runtime interpretation and versioned contract changes. |
| Agent_B | `public/data/**`, `docs/CANON_SPEC.md`, `docs/QUEST_FLOW.md`, `docs/PACING_AUDIT.md`, `scripts/validate-data.mjs`, `logs/AGENT_B.log.md` | Uses the enums and ID formats here; reports requested additions in its own log. |
| Agent_C | `public/assets/environment/**`, `public/assets/vfx/**`, corresponding metadata folders, `logs/AGENT_C.log.md` | Publishes asset IDs and frame keys that match `ASSET_SPEC.md`. |
| Agent_D | `public/assets/ui/**`, `public/assets/items/**`, `public/assets/portraits/**`, corresponding metadata folders, `logs/AGENT_D.log.md` | Publishes asset IDs and frame keys that match `ASSET_SPEC.md`. |

Do not create placeholders or change files under another owner's write scope. Integration questions use `[NOTE FOR INTEGRATION]` in the owner's log. This v1.0 contract defines IDs and data shape only; it does not imply that content or artwork already exists.
