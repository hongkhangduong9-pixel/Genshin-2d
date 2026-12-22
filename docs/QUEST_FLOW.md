# Quest Flow — Mondstadt to Liyue

The runtime loads six ordered act records. Each step is a named story beat and uses one of the v1.0 objective types. `LOCKED → AVAILABLE → ACTIVE → STEP_IN_PROGRESS → COMPLETED` is the state path. The next act retains its prompt Adventure Rank gate.

```mermaid
flowchart TD
  A[Prologue Act I · Wanderer's Trail → 3 Temples] -->|Act complete| B{AR 10}
  B --> C[Prologue Act II · Cathedral → Fatui Hideout]
  C --> D[Fallen Tear → Hidden Tear → Stolen Tear]
  D --> E[Crystal Tears → Reunion with Dvalin]
  E -->|Act complete| F{AR 18}
  F --> G[Prologue Act III · Windwail → Stormterror's Lair]
  G --> H[Dvalin two phase fight → Mondstadt ending]
  H -->|Act complete| I{AR 23}
  I --> J[Chapter I Act I · Rite of Descension]
  J --> K[Wangshu → Mt. Hulao → Mt. Aocang]
  K --> L[Report to Childe]
  L -->|Act complete| M{AR 25}
  M --> N[Chapter I Act II · Jade → Perfumes → Teapot]
  N --> O[Workers → Guizhong Ballista → Dinner]
  O -->|Act complete| P{AR 28}
  P --> Q[Chapter I Act III · Floating Palace → Equilibrium]
  Q --> R[Solitary Fragrance → Childe, 3 phases]
  R --> S[Osial defense → Rite of Parting]
```

## Ordered step IDs

| Runtime act | Step order |
|---|---|
| `prologue_act_i` | `wanderers_trail` → `bird_eye_view` → `unexpected_power` → `forest_rendezvous` → `crimson_crystal` → `wind_riding_knight` → `going_upon_the_breeze` → `city_of_freedom` → `dragon_storm` → `knights_of_favonius` → `winds_of_the_past` → `crash_course` → `sparks_amongst_the_pages` → `dragon_tome` |
| `prologue_act_ii` | `shadow_over_mondstadt` → `anastasia_audience` → `unexpected_encounter` → `that_green_fellow` → `let_the_wind_lead` → `ventis_plan` → `ventis_new_plan` → `cathedral_stealth` → `holy_lyre_stolen` → `wild_escape` → `diluc_meeting` → `behind_the_scenes` → `chasing_shadows` → `fatui_hidden_key` → `zamenhoff_defeated` → `state_of_the_holy_lyre` → `fallen_tears` → `fallen_tear_recovered` → `hidden_tears` → `hidden_pyro_abyss_mage` → `hidden_tear_recovered` → `stolen_tears` → `stolen_tear_recovered` → `crystal_tears` → `reunion_with_the_dragon` → `abyss_ritual_interrupted` |
| `prologue_act_iii` | `abyss_mage` → `hurdle` → `empty_abode` → `light_guiding_ceremony` → `calm_before_the_storm` → `a_long_shot` → `barbara_awakened` → `when_the_wind_dies_down` → `ask_cyrus` → `ask_nimrod` → `ask_grace` → `return_lyre` → `signora_ambush` → `ending_note` |
| `chapter_i_act_i` | `rite_ask_lan` → `rite_ask_qiming` → `rite_ask_ekaterina` → `rite_of_descension` → `millelith_escape` → `childe_first_meeting` → `an_impromptu_change_of_plan` → `wangshu` → `wangshu_kitchen_request` → `wangshu_salad` → `wangshu_smiley` → `witness_sigil` → `dusky_ming` → `ruin_hunter` → `almond_tofu` → `report_to_xiao` → `moulder_of_mountains` → `li_dang_rescue` → `li_ding_report` → `li_dang_report` → `meet_mountain_shaper` → `cloud_offering_west` → `cloud_offering_southeast` → `cloud_offering_northeast` → `cloud_retainer_domain` → `cloud_retainer_puzzle` → `meet_cloud_retainer` → `dust_to_dust` |
| `chapter_i_act_ii` | `new_day_at_bank` → `ekaterina_briefing` → `an_organization_known_as_wangsheng` → `moonfinger_jade` → `moonfinger_tribute` → `moonfinger_offering` → `silk_flowers` → `three_poignant_perfumes` → `offer_perfumes` → `the_realm_within` → `teapot_domain` → `disappearing_stones` → `cleansing_bell` → `downtown` → `report_downtown` → `qiqi_at_bubu` → `guizhong_armory` → `guizhong_defense` → `everlasting_incense` → `zhonglis_treat` → `ganyu_invitation` |
| `chapter_i_act_iii` | `the_floating_palace` → `millelith_at_ballista` → `keqing_briefing` → `equilibrium_treasure_hoarders` → `cage_key` → `collect_extra_sweet_flower` → `equilibrium_rescue` → `hydro_slime_at_dunyu` → `tasty_slime_condensate` → `sugar_frosted_slime` → `ningguang_audience` → `solitary_fragrance_research` → `solitary_fragrance_zhongli` → `solitary_fragrance_song` → `whopperflower_attack` → `ganyu_glaze_lily` → `heart_of_glaze` → `childe_three_phases` → `turning_point` → `monolith_fragment` → `ferrylady_at_wangsheng` → `northland_bank_reveal` → `millelith_announcement` → `the_fond_farewell` |

## Completion flags

Flags use unique, namespaced first writers. Authored milestones include the Starfell attunement and Wind Glider, Amber recruitment, three temple clears, Holy Lyre recovery/repair, lost-sibling reveal, three Light Actuators and Dvalin defeat, the Mondstadt ending, completed adeptus reports, the perfume/Bell offering, worker hire, Jade Chamber invitation, Childe defeat, Osial defeat and the Rite of Parting.

## Known flow constraints

- Tear routes and the three adeptus routes run sequentially because the v1.0 quest engine advances only `stepIndex`; their data cannot express “complete these three in any order.”
- A single NPC record has one home zone. The runtime can create that NPC as the active target in a different quest zone; target IDs are still checked against the one authored NPC record.
- Choice labels are attached to the NPC dialogue record and displayed by the runtime. There are no authored response branches or choice conditions in the v1 contract.
- `QuestEngine` scales story-step EXP so a fresh save reaches each next act's required Adventure Rank at the end of the preceding act. The validator simulates the no-exploration route for the AR 10, 18, 23, 25 and 28 gates; optional rewards may reach those ranks sooner.
