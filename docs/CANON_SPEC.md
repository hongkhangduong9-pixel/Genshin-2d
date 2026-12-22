# Canon and Content Coverage — Six Archon Quest Acts

Scope: the opening Mondstadt and Liyue main story in the master prompt, represented with Schema Contract v1.0. The six runtime act records retain the contract IDs and Adventure Rank gates. Each named quest beat appears as an ordered `stepId` with its own objective, typed target, description, and completion flag where a durable story milestone matters.

## Canon checklist

| Act | Gate | Canon coverage in data | Status |
|---|---:|---|---|
| Prologue Act I — *The Outlander Who Caught the Wind* | none | Starfell shore and lake, first statue, elemental tutorial, Venti and Crimson Crystal, Amber, Hilichurl camp, glider and city updraft, Stormterror overflight, Knights HQ, all three temples and Dragon Tome | Covered in order |
| Prologue Act II — *For a Tomorrow Without Tears* | AR 10 | Jean and Anastasia, Elemental Sight trace, Venti at Windrise and Eye of the Storm, cathedral night stealth, Lyre theft, 50 second escape, Diluc, Springvale Fatui hideout/key/Zamenhoff, Lyre restoration, three tears, Dawn Winery cleansing and Starsnatch reunion | Covered; tear pickups are serialized |
| Prologue Act III — *Song of the Dragon and Freedom* | AR 18 | Windwail Abyss ambush, Stormterror entrance, tower ascent, three Light Actuators, Dvalin two phase encounter, Barbara, Mondstadt witnesses, Lyre return, Signora and Anemo Gnosis, Venti at Windrise | Covered in order |
| Chapter I Act I — *Of the Land Amidst Monoliths* | AR 23 | Three harbor interviews, Rite of Descension, Millelith pursuit, Childe, Qingyun Peak/Moon Carver, Wangshu investigation, Mt. Hulao rescue, Cloud Retainer’s offerings/domain, return to Childe | Covered; three adeptus routes are serialized |
| Chapter I Act II — *Farewell, Archaic Lord* | AR 25 | Next-day bank visit, Childe/Zhongli, Noctilucous Jade, three perfumes, Sea of Clouds offering, Madame Ping/teapot, four disappearing stones, three workers, Qiqi, Ballista repairs, Everlasting Incense, dinner and Jade Chamber invitation | Covered in order |
| Chapter I Act III — *A New Star Approaches* | AR 28 | Floating Palace and Ballista, Keqing, Dunyu captive and ingredients, Jade Chamber Intel Wall, Fatui research, Zhongli/Glaze Lily/Ganyu, Childe’s three phases, Osial defense with three Ballistas, Monolith Fragment and Rite of Parting | Covered in order |

## World and cast coverage

- `world/zones.json` and `world/maps.json` define 32 linked zones from Starfell Beach through Mondstadt, Stone Gate, Liyue Harbor, Jade Chamber and Golden House. Galesong Hill is a separate connected zone so the coastal route is represented explicitly.
- Each zone selects the required `tilesetId` for its region (`mondstadt_terrain` or `liyue_terrain`). The validator requires the field, confirms the tileset is defined by tile records, and checks that every tile used by the zone map comes from that tileset.
- Zone landmarks include the required named interiors and services: Cathedral basement, Knights HQ, Angel’s Share, Good Hunter, Adventurers’ Guild, Wangshu rooftop/kitchen/Witness Sigil, Yujing Terrace, Northland Bank, Liuli Pavilion, Wangsheng Funeral Parlor, Wanmin, Wanyou/Bolai dock, Mingxing, Bubu, Toy Stall, Third-Round Knockout, Jade Mystery, lotus pond and Crafting Bench.
- Every map is 40 × 20 tiles and uses the same typed 16 px source tile scale from the contract. Ground, path, water, stone, rock and bridge tile IDs have explicit color fallbacks. All maps connect through reciprocal zone links.
- `characters/characters.json` includes 42 named NPCs and story contacts, including Traveler, Paimon, the Mondstadt cast, the three adepti and the Liyue cast. Quest scenes may place a visiting NPC at the current objective zone; the v1 schema has only one home zone per NPC.
- `enemies/enemies.json` includes 18 enemy records. Dvalin is two phase; Childe and Osial are three phase. Enemy records define combat identity and stats; the runtime owns phase behavior and spawn placement.
- `world/props.json` includes 147 props: 47 chests, 23 Waypoints, three Statues, domains, puzzles, material pickups, Ballistas, kitchens and story interaction points.
- `items/items.json` and `recipes/recipes.json` include quest objects, named dishes, ingredients, perfumes, the Cleansing Bell, incense and the finale fragment, with seven cook/craft recipes.
- `dialogues/dialogues.json` gives each NPC authored lines. Several key NPCs include choice labels so the runtime can present a dialogue choice.
- `quests/main_story.json` contains six act records and 127 authored story steps. Quest steps keep separate `stepId` values while the runtime’s save IDs remain the six act IDs.

## Model boundaries and integration notes

1. Contract v1.0 and `QuestEngine` expose a linear array of steps. The three Prologue Act II tears and the three Chapter I Act I adeptus routes are therefore stored sequentially. The prompt asks players to take both groups in any order. A free-order quest graph would need dependencies/alternative completion sets in a later contract and runtime change.
2. Dialogue v1.0 has ordered lines and one flat `choices` list per NPC. It has no per-line branch graph, conditional reply, or expression field. The authored choices are selectable prompts; runtime response branches and emotion changes are not encoded here.
3. Complex set pieces (the four-room Fatui hideout, moving platforms, exact stealth patrol layouts, Dvalin neck weak points, Childe phase attacks, Osial waves and Ballista firing) are described in quest steps and use the existing runtime’s behavior. Schema v1 does not carry their detailed encounter scripts.
4. The map data has authored tile layers and explicit `color` fallbacks. Each tile maps to the environment catalog's atlas and frame key; the validator checks those names against the delivered atlas JSON. Runtime keeps the color fallback if an atlas frame cannot load.
5. NPCs and enemies are authored records, not a full ambient spawn table. Current runtime creates a story target at the active quest scene and spawns the active quest enemy. Roaming enemy populations need a future spawn-table field if desired.
6. Several named NPC portrait keys do not exist in the current Agent_D portrait catalog: `nimrod`, `grace`, `li_ding`, `li_dang`, `lan`, `qiming`, `toe`, `tac`, `tic` and `felix`. Their NPC/dialogue records are still complete; Agent_D or Agent_A can supply portrait art or a fallback mapping. Thirty of 41 item IDs match the delivered item-atlas frame keys exactly; the other 11 lack an exact frame key and can fall back to text until art/runtime aliases are added.
7. The master prompt’s exact Adventure Rank gates are preserved. `QuestEngine` scales main-story EXP against the next gate, and `scripts/validate-data.mjs` simulates a fresh save to verify AR 10/18/23/25/28 are reached by the preceding act's end. This does not measure optional reward gains or real playthrough timing; see `PACING_AUDIT.md`.
8. Item records expose shop prices and quest pickups, but the runtime shop menu uses a fixed list. The Bolai stand and Jade Mystery are represented as props, while the actual stock/menu remains runtime-owned.

## File source of truth

`public/data/manifest.json` lists every data document and category. The documents use UTF-8 JSON with `schemaVersion: 1` and `records`. `scripts/validate-data.mjs` checks manifest coverage, schema, typed references, maps, adjacency, objective targets, recipes, NPC dialogue links and quest item production before any runtime playthrough.
