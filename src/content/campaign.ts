import type { ContentBundle, Element, QuestDefinition, QuestStep, ZoneDefinition } from '../core/model';

const areaNames = [
  ['starfell_beach', 'Starfell Beach'], ['starfell_lake', 'Starfell Lake'], ['whispering_woods', 'Whispering Woods'],
  ['windrise', 'Windrise'], ['mondstadt_city', 'Mondstadt City'], ['springvale', 'Springvale'], ['dawn_winery', 'Dawn Winery'],
  ['windwail_highland', 'Windwail Highland'], ['thousand_winds_temple', 'Thousand Winds Temple'], ['starsnatch_cliff', 'Starsnatch Cliff'],
  ['dadaupa_gorge', 'Dadaupa Gorge'], ['cape_oath', 'Cape Oath'], ['eagles_gate', "Eagle's Gate"], ['temple_of_the_falcon', 'Temple of the Falcon'],
  ['temple_of_the_wolf', 'Temple of the Wolf'], ['temple_of_the_lion', 'Temple of the Lion'], ['stormterror_lair', "Stormterror's Lair"],
  ['stone_gate', 'Stone Gate'], ['dihua_marsh', 'Dihua Marsh'], ['wangshu_inn', 'Wangshu Inn'], ['sea_of_clouds', 'Sea of Clouds'],
  ['luhua_pool', 'Luhua Pool'], ['dunyu_ruins', 'Dunyu Ruins'], ['jueyun_karst', 'Jueyun Karst'], ['qingyun_peak', 'Qingyun Peak'],
  ['mt_hulao', 'Mt. Hulao'], ['mt_aocang', 'Mt. Aocang'], ['mt_tianheng', 'Mt. Tianheng'], ['liyue_harbor', 'Liyue Harbor'],
  ['jade_chamber', 'Jade Chamber'], ['golden_house', 'Golden House'],
] as const;

export const fallbackZones: ZoneDefinition[] = areaNames.map(([zoneId, displayName], index) => ({
  zoneId,
  displayName,
  regionId: index < 17 ? 'mondstadt' : 'liyue',
  neighbors: [areaNames[index - 1]?.[0], areaNames[index + 1]?.[0]].filter((value) => value !== undefined),
  landmarks: zoneId === 'mondstadt_city'
    ? ['Favonius Cathedral', "Knights of Favonius HQ", "Angel's Share", 'Good Hunter']
    : zoneId === 'liyue_harbor'
      ? ['Yujing Terrace', 'Northland Bank', 'Liuli Pavilion', 'Wangsheng Funeral Parlor', 'Wanmin Restaurant', 'Mingxing Jewelry']
      : [],
}));

const step = (stepId: string, objectiveType: QuestStep['objectiveType'], description: string, fields: Partial<QuestStep> = {}): QuestStep => ({ stepId, objectiveType, description, ...fields });
const elementalSequence = (sequence: Element[]): Element[] => sequence;

export const fallbackQuests: QuestDefinition[] = [
  {
    questId: 'prologue_act_i', actId: 'prologue_act_i', displayName: 'The Outlander Who Caught the Wind', steps: [
      step('wanderers_trail', 'GO_TO_ZONE', 'Follow Paimon to the Starfell shore.', { targetZoneId: 'starfell_beach' }),
      step('bird_eye_view', 'INTERACT_PROP', 'Attune to the Statue of the Seven at Starfell Lake.', { targetZoneId: 'starfell_lake', targetPropId: 'statue_seven', completionFlag: 'quest.wanderers_trail.statue_attuned' }),
      step('unexpected_power', 'KILL_TARGET', 'Defeat the slimes and learn the first elemental skill.', { targetEnemyId: 'slime', requiredCount: 3 }),
      step('forest_rendezvous', 'TALK_NPC', 'Meet Venti in Whispering Woods and recover the crimson crystal.', { targetZoneId: 'whispering_woods', targetNpcId: 'venti' }),
      step('wind_riding_knight', 'TALK_NPC', 'Speak with Amber and join the Knights of Favonius.', { targetZoneId: 'mondstadt_city', targetNpcId: 'amber' }),
      step('going_upon_the_breeze', 'KILL_TARGET', 'Clear the Hilichurl camp on the road.', { targetEnemyId: 'hilichurl', requiredCount: 4 }),
      step('city_of_freedom', 'INTERACT_PROP', 'Use Amber’s glider at the city wind current.', { targetZoneId: 'mondstadt_city', targetPropId: 'city_wind_current', completionFlag: 'player.traveler.wind_glider' }),
      step('knights_of_favonius', 'TALK_NPC', 'Report to Jean at the Knights of Favonius HQ.', { targetNpcId: 'jean' }),
      step('temple_of_the_falcon', 'PUZZLE_SEQUENCE', 'Use Pyro, then Anemo, to break the Falcon Temple seal.', { targetZoneId: 'temple_of_the_falcon', targetPropId: 'temple_falcon_seal', sequence: elementalSequence(['Pyro', 'Anemo']) }),
      step('temple_of_the_wolf', 'PUZZLE_SEQUENCE', 'Freeze the shallow water with Cryo, then melt the icebound seal with Pyro.', { targetZoneId: 'temple_of_the_wolf', targetPropId: 'temple_wolf_seal', sequence: elementalSequence(['Cryo', 'Pyro']) }),
      step('temple_of_the_lion', 'PUZZLE_SEQUENCE', 'Overload the Lion Temple seal with Electro and Pyro.', { targetZoneId: 'temple_of_the_lion', targetPropId: 'temple_lion_seal', sequence: elementalSequence(['Electro', 'Pyro']) }),
    ],
  },
  {
    questId: 'prologue_act_ii', actId: 'prologue_act_ii', displayName: 'For a Tomorrow Without Tears', requiredAdventureRank: 10, steps: [
      step('shadow_over_mondstadt', 'TALK_NPC', 'Meet Jean at the Knights of Favonius HQ.', { targetZoneId: 'mondstadt_city', targetNpcId: 'jean' }),
      step('unexpected_encounter', 'ELEMENTAL_SIGHT_TRACK', 'Use Elemental Sight to follow the green trace.', { targetZoneId: 'mondstadt_city', targetPropId: 'green_trace' }),
      step('let_the_wind_lead', 'BOSS_ENCOUNTER', 'Find Venti at Windrise and defeat the Eye of the Storm.', { targetZoneId: 'windrise', targetEnemyId: 'eye_of_the_storm' }),
      step('ventis_new_plan', 'TIME_WINDOW', 'Advance time to night, from 18:00 to 06:00.', { timeStartHour: 18, timeEndHour: 6 }),
      step('cathedral_stealth', 'STEALTH_ZONE', 'Crouch through the cathedral basement without being spotted.', { targetZoneId: 'mondstadt_city', targetPropId: 'cathedral_lyre', durationSeconds: 6 }),
      step('wild_escape', 'ESCAPE_TIMER', 'Reach Angel’s Share before the 50 second escape timer expires.', { targetZoneId: 'mondstadt_city', targetPropId: 'angel_share_exit', durationSeconds: 50 }),
      step('chasing_shadows', 'BOSS_ENCOUNTER', 'Search the Fatui hideout and defeat Agent Zamenhoff.', { targetZoneId: 'springvale', targetEnemyId: 'fatui_agent_zamenhoff' }),
      step('state_of_the_holy_lyre', 'INTERACT_PROP', 'Restore the Holy Lyre der Himmel with Anemo energy.', { targetZoneId: 'mondstadt_city', targetPropId: 'holy_lyre' }),
      step('fallen_tears', 'BOSS_ENCOUNTER', 'Defeat the Ruin Guard at Thousand Winds Temple.', { targetZoneId: 'thousand_winds_temple', targetEnemyId: 'ruin_guard' }),
      step('hidden_tears', 'ENTER_DOMAIN', 'Enter Eagle’s Gate and recover the hidden tear.', { targetZoneId: 'eagles_gate', targetPropId: 'eagles_gate_domain' }),
      step('stolen_tears', 'COLLECT_ITEM', 'Recover the stolen tear from the Eclipse Tribe camp.', { targetZoneId: 'dadaupa_gorge', targetItemId: 'stolen_tear' }),
      step('reunion_with_the_dragon', 'TALK_NPC', 'Meet Venti at Starsnatch Cliff.', { targetZoneId: 'starsnatch_cliff', targetNpcId: 'venti' }),
    ],
  },
  {
    questId: 'prologue_act_iii', actId: 'prologue_act_iii', displayName: 'Song of the Dragon and Freedom', requiredAdventureRank: 18, steps: [
      step('hurdle', 'KILL_TARGET', 'Clear the Abyss ambush at Windwail Highland.', { targetZoneId: 'windwail_highland', targetEnemyId: 'abyss_mage', requiredCount: 2 }),
      step('empty_abode', 'GO_TO_ZONE', 'Ride the updraft to Stormterror’s Lair.', { targetZoneId: 'stormterror_lair' }),
      step('light_guiding_ceremony', 'PUZZLE_SEQUENCE', 'Collect and place the three actuator components.', { targetPropId: 'light_actuator', targetZoneId: 'stormterror_lair', sequence: elementalSequence(['Anemo', 'Geo', 'Anemo']) }),
      step('a_long_shot', 'BOSS_ENCOUNTER', 'Dodge Dvalin’s corrupted platform attacks, then strike the exposed neck weak point.', { targetZoneId: 'stormterror_lair', targetEnemyId: 'stormterror_dvalin', completionFlag: 'quest.prologue_act_iii.dvalin_defeated' }),
      step('when_the_wind_dies_down', 'TALK_NPC', 'Speak with Amber after the battle.', { targetZoneId: 'mondstadt_city', targetNpcId: 'amber' }),
      step('ending_note', 'TALK_NPC', 'Return the Lyre to Jean, then meet Venti at Windrise.', { targetZoneId: 'windrise', targetNpcId: 'venti', completionFlag: 'quest.prologue_act_iii.dvalin_reconciled' }),
    ],
  },
  {
    questId: 'chapter_i_act_i', actId: 'chapter_i_act_i', displayName: 'Of the Land Amidst Monoliths', requiredAdventureRank: 23, steps: [
      step('rite_of_descension', 'NEGOTIATE_CHOICE', 'Witness the Rite of Descension and choose how to respond to Childe.', { targetZoneId: 'liyue_harbor', targetNpcId: 'childe', choices: ['Trust Childe for now', 'Ask for proof first'] }),
      step('an_impromptu_change_of_plan', 'BOSS_ENCOUNTER', 'Climb Qingyun Peak and face Moon Carver’s challenge.', { targetZoneId: 'qingyun_peak', targetEnemyId: 'adeptus_trial' }),
      step('wangshu', 'COOK_ITEM', 'Cook a Delicious Satisfying Salad for the inn.', { targetZoneId: 'wangshu_inn', targetItemId: 'satisfying_salad' }),
      step('moulder_of_mountains', 'COLLECT_ITEM', 'Break the amber on Mt. Hulao and rescue Li Dang.', { targetZoneId: 'mt_hulao', targetItemId: 'amber_fragment' }),
      step('custodian_of_clouds', 'PUZZLE_SEQUENCE', 'Solve Cloud Retainer’s rotating bridge and Pyro monument sequence.', { targetZoneId: 'mt_aocang', targetPropId: 'cloud_retainer_puzzle', sequence: elementalSequence(['Pyro', 'Pyro', 'Anemo', 'Pyro', 'Pyro']) }),
      step('dust_to_dust', 'TALK_NPC', 'Report to Childe at Northland Bank.', { targetZoneId: 'liyue_harbor', targetNpcId: 'childe' }),
    ],
  },
  {
    questId: 'chapter_i_act_ii', actId: 'chapter_i_act_ii', displayName: 'Farewell, Archaic Lord', requiredAdventureRank: 25, steps: [
      step('moonfinger', 'COLLECT_ITEM', 'Buy Noctilucous Jade and prepare the offering.', { targetZoneId: 'liyue_harbor', targetItemId: 'noctilucous_jade' }),
      step('three_poignant_perfumes', 'CRAFT_ITEM', 'Craft the three perfumes at the Crafting Bench.', { targetZoneId: 'liyue_harbor', targetItemId: 'three_perfumes' }),
      step('the_realm_within', 'PUZZLE_SEQUENCE', 'Sprint across four disappearing stones, then ring the Cleansing Bell.', { targetZoneId: 'wangshu_inn', targetPropId: 'disappearing_stones' }),
      step('downtown', 'NEGOTIATE_CHOICE', 'Agree terms with three workers for the Rite of Parting.', { targetZoneId: 'liyue_harbor', targetNpcId: 'toe', choices: ['Offer 8,000 Mora', 'Offer 16,000 Mora', 'Offer 12,000 Mora'] }),
      step('guizhong', 'KILL_TARGET', 'Defend the Guizhong Ballista from Treasure Hoarders.', { targetZoneId: 'mt_tianheng', targetEnemyId: 'treasure_hoarder', requiredCount: 3 }),
      step('zhonglis_treat', 'TIME_WINDOW', 'Meet Zhongli after 18:00.', { timeStartHour: 18, timeEndHour: 23 }),
    ],
  },
  {
    questId: 'chapter_i_act_iii', actId: 'chapter_i_act_iii', displayName: 'A New Star Approaches', requiredAdventureRank: 28, steps: [
      step('the_floating_palace', 'INTERACT_PROP', 'Use the Anemo pinwheel and return to the Guizhong Ballista.', { targetZoneId: 'mt_tianheng', targetPropId: 'anemo_pinwheel', requiredElement: 'Anemo' }),
      step('equilibrium', 'COLLECT_ITEM', 'Rescue the captive and recover the Sweet Flower.', { targetZoneId: 'dunyu_ruins', targetItemId: 'extra_sweet_sweet_flower' }),
      step('solitary_fragrance', 'SING_INTERACT', 'Sing to the Glaze Lily at Luhua Pool.', { targetZoneId: 'luhua_pool', targetPropId: 'wild_glaze_lily' }),
      step('heart_of_glaze', 'BOSS_ENCOUNTER', 'Challenge Childe in the Golden House through all three phases.', { targetZoneId: 'golden_house', targetEnemyId: 'childe' }),
      step('turning_point', 'BOSS_ENCOUNTER', 'Fire the three Guizhong Ballistas to interrupt Osial’s water attacks, then repel him.', { targetZoneId: 'jade_chamber', targetEnemyId: 'osial' }),
      step('the_fond_farewell', 'TALK_NPC', 'Attend the Rite of Parting and speak with Zhongli.', { targetZoneId: 'liyue_harbor', targetNpcId: 'zhongli', completionFlag: 'quest.chapter_i_act_iii.rite_of_parting_complete' }),
    ],
  },
];

const npcRows: Array<[string, string, string, string, NonNullable<ContentBundle['npcs'][number]['role']>?]> = [
  ['paimon', 'starfell_beach', 'Paimon', 'Stay close. There’s a lake just ahead.', 'guide'],
  ['venti', 'whispering_woods', 'Venti', 'The wind carries a song from the old ruins.', 'story'],
  ['amber', 'mondstadt_city', 'Amber', 'An Outrider never leaves a traveler behind.', 'story'],
  ['jean', 'mondstadt_city', 'Jean', 'We must protect Mondstadt from the storm.', 'story'],
  ['kaeya', 'temple_of_the_wolf', 'Kaeya', 'A little frost can make a safe path.', 'story'],
  ['lisa', 'temple_of_the_lion', 'Lisa', 'Let us see what this old mechanism can do.', 'story'],
  ['diluc', 'mondstadt_city', 'Diluc', 'Keep your eyes on the exits.', 'story'],
  ['cyrus', 'mondstadt_city', 'Cyrus', 'The guild is always looking for capable help.', 'guide'],
  ['nimrod', 'mondstadt_city', 'Nimrod', 'The tavern gets lively after sunset.', 'guide'],
  ['grace', 'mondstadt_city', 'Grace', 'The wind will guide you home.', 'guide'],
  ['zhongli', 'liyue_harbor', 'Zhongli', 'A contract is only as good as its witnesses.', 'story'],
  ['childe', 'liyue_harbor', 'Childe', 'I have an interesting proposition for you.', 'story'],
  ['ningguang', 'jade_chamber', 'Ningguang', 'Every clue has a price, even when it is free.', 'story'],
  ['xiao', 'wangshu_inn', 'Xiao', 'Keep your distance from the inn’s shadows.', 'story'],
  ['verr_goldet', 'wangshu_inn', 'Verr Goldet', 'The kitchen could use a hand.', 'cook'],
  ['smiley_yanxiao', 'wangshu_inn', 'Smiley Yanxiao', 'The right ingredients make all the difference.', 'cook'],
  ['li_ding', 'mt_hulao', 'Li Ding', 'My brother is trapped in amber somewhere up the path!', 'guide'],
  ['li_dang', 'mt_hulao', 'Li Dang', 'Thank you for breaking the amber.', 'guide'],
  ['cloud_retainer', 'mt_aocang', 'Cloud Retainer', 'The mechanism will test both patience and precision.', 'story'],
  ['madame_ping', 'liyue_harbor', 'Madame Ping', 'Take your time with the melody.', 'story'],
  ['qiqi', 'liyue_harbor', 'Qiqi', 'Qiqi needs... a list.', 'story'],
  ['ganyu', 'liyue_harbor', 'Ganyu', 'I will send a letter when the time is right.', 'story'],
  ['ferrylady', 'liyue_harbor', 'Ferrylady', 'The ceremony is ready to begin.', 'guide'],
  ['toe', 'liyue_harbor', 'Toe', 'I can help with the preparations.', 'guide'],
];

export const fallbackNpcs = npcRows.map(([npcId, zoneId, displayName, line, role]) => ({ npcId, zoneId, displayName, line, role, portraitKey: npcId }));

export const fallbackEnemies: ContentBundle['enemies'] = [
  { enemyId: 'slime', displayName: 'Slime', element: 'Pyro', maxHp: 42, damage: 6 },
  { enemyId: 'hilichurl', displayName: 'Hilichurl', maxHp: 70, damage: 8 },
  { enemyId: 'abyss_mage', displayName: 'Abyss Mage', element: 'Cryo', maxHp: 110, damage: 10 },
  { enemyId: 'fatui_agent_zamenhoff', displayName: 'Fatui Agent Zamenhoff', element: 'Pyro', maxHp: 240, damage: 15, bossPhases: 1 },
  { enemyId: 'eye_of_the_storm', displayName: 'Eye of the Storm', element: 'Anemo', maxHp: 200, damage: 12, bossPhases: 1 },
  { enemyId: 'ruin_guard', displayName: 'Ruin Guard', element: 'Geo', maxHp: 320, damage: 16, bossPhases: 1 },
  { enemyId: 'stormterror_dvalin', displayName: 'Stormterror Dvalin', element: 'Anemo', maxHp: 360, damage: 17, bossPhases: 2 },
  { enemyId: 'adeptus_trial', displayName: 'Adeptus Trial', element: 'Geo', maxHp: 210, damage: 13, bossPhases: 1 },
  { enemyId: 'ruin_hunter', displayName: 'Ruin Hunter', element: 'Geo', maxHp: 260, damage: 15, bossPhases: 1 },
  { enemyId: 'treasure_hoarder', displayName: 'Treasure Hoarder', maxHp: 64, damage: 8 },
  { enemyId: 'cryo_whopperflower', displayName: 'Cryo Whopperflower', element: 'Cryo', maxHp: 150, damage: 12 },
  { enemyId: 'childe', displayName: 'Childe', element: 'Hydro', maxHp: 320, damage: 17, bossPhases: 3 },
  { enemyId: 'osial', displayName: 'Osial', element: 'Hydro', maxHp: 520, damage: 18, bossPhases: 3 },
];

export const fallbackProps: ContentBundle['props'] = [
  { propId: 'statue_seven', zoneId: 'starfell_lake', displayName: 'Statue of the Seven', kind: 'statue' },
  { propId: 'city_wind_current', zoneId: 'mondstadt_city', displayName: 'Wind Current', kind: 'generic', element: 'Anemo' },
  { propId: 'green_trace', zoneId: 'mondstadt_city', displayName: 'Elemental Trace', kind: 'generic' },
  { propId: 'cathedral_lyre', zoneId: 'mondstadt_city', displayName: 'Cathedral Lyre', kind: 'lyre' },
  { propId: 'holy_lyre', zoneId: 'mondstadt_city', displayName: 'Holy Lyre der Himmel', kind: 'lyre' },
  { propId: 'temple_falcon_seal', zoneId: 'temple_of_the_falcon', displayName: 'Falcon Temple Seal', kind: 'puzzle' },
  { propId: 'temple_wolf_seal', zoneId: 'temple_of_the_wolf', displayName: 'Wolf Temple Seal', kind: 'puzzle' },
  { propId: 'temple_lion_seal', zoneId: 'temple_of_the_lion', displayName: 'Lion Temple Seal', kind: 'puzzle' },
  { propId: 'light_actuator', zoneId: 'stormterror_lair', displayName: 'Light Actuator', kind: 'puzzle' },
  { propId: 'eagles_gate_domain', zoneId: 'eagles_gate', displayName: 'Eagle’s Gate Domain', kind: 'domain' },
  { propId: 'cloud_retainer_puzzle', zoneId: 'mt_aocang', displayName: 'Cloud Retainer’s Mechanism', kind: 'puzzle' },
  { propId: 'teapot_domain', zoneId: 'wangshu_inn', displayName: 'Adeptal Teapot Domain', kind: 'domain' },
  { propId: 'disappearing_stones', zoneId: 'wangshu_inn', displayName: 'Disappearing Stone Path', kind: 'puzzle' },
  { propId: 'anemo_pinwheel', zoneId: 'mt_tianheng', displayName: 'Anemo Pinwheel', kind: 'puzzle', element: 'Anemo' },
  { propId: 'wild_glaze_lily', zoneId: 'luhua_pool', displayName: 'Wild Glaze Lily', kind: 'collectible' },
  { propId: 'mondstadt_waypoint', zoneId: 'windrise', displayName: 'Teleport Waypoint', kind: 'waypoint' },
  { propId: 'liyue_waypoint', zoneId: 'liyue_harbor', displayName: 'Teleport Waypoint', kind: 'waypoint' },
  { propId: 'mondstadt_chest', zoneId: 'whispering_woods', displayName: 'Exquisite Chest', kind: 'chest' },
  { propId: 'liyue_chest', zoneId: 'wangshu_inn', displayName: 'Precious Chest', kind: 'chest' },
];

export const fallbackItems: ContentBundle['items'] = [
  { itemId: 'sweet_flower', displayName: 'Sweet Flower', kind: 'material', shopPrice: 20 },
  { itemId: 'mushroom', displayName: 'Mushroom', kind: 'material', shopPrice: 30 },
  { itemId: 'wheat', displayName: 'Wheat', kind: 'material', shopPrice: 25 },
  { itemId: 'meat', displayName: 'Raw Meat', kind: 'material', shopPrice: 40 },
  { itemId: 'satisfying_salad', displayName: 'Delicious Satisfying Salad', kind: 'food' },
  { itemId: 'grilled_travelers_choice', displayName: 'Grilled Traveler’s Choice', kind: 'food' },
  { itemId: 'noctilucous_jade', displayName: 'Noctilucous Jade', kind: 'material', shopPrice: 300 },
  { itemId: 'silk_flower', displayName: 'Silk Flower', kind: 'material', shopPrice: 200 },
  { itemId: 'crystal_chunk', displayName: 'Crystal Chunk', kind: 'material' },
  { itemId: 'three_perfumes', displayName: 'Three Poignant Perfumes', kind: 'quest' },
  { itemId: 'condensed_crystal', displayName: 'Condensed Crystal', kind: 'material' },
  { itemId: 'stolen_tear', displayName: 'Stolen Tear', kind: 'quest' },
  { itemId: 'amber_fragment', displayName: 'Amber Fragment', kind: 'quest' },
  { itemId: 'extra_sweet_sweet_flower', displayName: 'Extra-Sweet Sweet Flower', kind: 'quest' },
  { itemId: 'wind_glider', displayName: 'Wind Glider', kind: 'quest' },
  { itemId: 'crimson_crystal', displayName: 'Crimson Crystal', kind: 'quest' },
];

export const fallbackRecipes: ContentBundle['recipes'] = [
  { recipeId: 'satisfying_salad', displayName: 'Delicious Satisfying Salad', outputItemId: 'satisfying_salad', ingredients: [{ itemId: 'sweet_flower', count: 1 }, { itemId: 'wheat', count: 1 }], kind: 'cook' },
  { recipeId: 'grilled_travelers_choice', displayName: 'Grilled Traveler’s Choice', outputItemId: 'grilled_travelers_choice', ingredients: [{ itemId: 'meat', count: 1 }, { itemId: 'mushroom', count: 1 }], kind: 'cook' },
  { recipeId: 'three_perfumes', displayName: 'Three Poignant Perfumes', outputItemId: 'three_perfumes', ingredients: [{ itemId: 'silk_flower', count: 3 }], moraCost: 300, kind: 'craft' },
  { recipeId: 'condensed_crystal', displayName: 'Condensed Crystal', outputItemId: 'condensed_crystal', ingredients: [{ itemId: 'crystal_chunk', count: 2 }], moraCost: 100, kind: 'craft' },
];

export const fallbackDialogues: ContentBundle['dialogues'] = fallbackNpcs.map((npc) => ({
  dialogueId: `dialogue_${npc.npcId}`,
  npcId: npc.npcId,
  lines: [npc.line ?? 'The world opens a little farther with every step.'],
}));

export const fallbackContent: ContentBundle = {
  schemaVersion: 1,
  zones: fallbackZones,
  worldMaps: [],
  tiles: [],
  quests: fallbackQuests,
  npcs: fallbackNpcs,
  enemies: fallbackEnemies,
  props: fallbackProps,
  items: fallbackItems,
  recipes: fallbackRecipes,
  dialogues: fallbackDialogues,
  assets: [],
  animations: [],
  audio: [],
};

