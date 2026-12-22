export const ELEMENTS = ['Pyro', 'Hydro', 'Cryo', 'Electro', 'Anemo', 'Geo'] as const;
export type Element = (typeof ELEMENTS)[number];

export const OBJECTIVE_TYPES = [
  'GO_TO_ZONE', 'TALK_NPC', 'ELEMENTAL_SIGHT_TRACK', 'KILL_TARGET', 'INTERACT_PROP',
  'COLLECT_ITEM', 'SUBMIT_ITEM', 'COOK_ITEM', 'CRAFT_ITEM', 'STEALTH_ZONE', 'ESCAPE_TIMER',
  'TIME_WINDOW', 'ENTER_DOMAIN', 'BOSS_ENCOUNTER', 'PUZZLE_SEQUENCE', 'NEGOTIATE_CHOICE', 'SING_INTERACT',
] as const;
export type ObjectiveType = (typeof OBJECTIVE_TYPES)[number];
export type QuestState = 'LOCKED' | 'AVAILABLE' | 'ACTIVE' | 'STEP_IN_PROGRESS' | 'COMPLETED';

export interface QuestStep {
  stepId: string;
  objectiveType: ObjectiveType;
  description: string;
  targetZoneId?: string;
  targetNpcId?: string;
  targetEnemyId?: string;
  targetPropId?: string;
  targetItemId?: string;
  requiredCount?: number;
  durationSeconds?: number;
  timeStartHour?: number;
  timeEndHour?: number;
  requiredElement?: Element;
  sequence?: Element[];
  minAdventureRank?: number;
  completionFlag?: string;
  choices?: string[];
}

export interface QuestDefinition {
  questId: string;
  actId: string;
  displayName: string;
  state?: QuestState;
  requiredAdventureRank?: number;
  steps: QuestStep[];
}

export interface ZoneDefinition {
  zoneId: string;
  regionId: 'mondstadt' | 'liyue';
  displayName: string;
  neighbors: string[];
  landmarks: string[];
  widthTiles?: number;
  heightTiles?: number;
  spawnPoints?: Array<{ spawnId: string; x: number; y: number }>;
  tileLayers?: TileLayerDefinition[];
}

export interface TileLayerDefinition {
  layerId: string;
  tileIds: string[];
  visible?: boolean;
}

export interface WorldMapDefinition {
  zoneId: string;
  widthTiles: number;
  heightTiles: number;
  tileLayers: TileLayerDefinition[];
}

export interface TileDefinition {
  tileId: string;
  tilesetId: string;
  frameKey: string;
  solid: boolean;
  terrainTag?: string;
  color?: string;
}

export interface NpcDefinition {
  npcId: string;
  zoneId: string;
  displayName: string;
  portraitKey?: string;
  line?: string;
  role?: 'story' | 'merchant' | 'cook' | 'guide';
  dialogueId?: string;
  x?: number;
  y?: number;
  facing?: string;
  assetKey?: string;
}

export interface ItemDefinition {
  itemId: string;
  displayName: string;
  kind?: 'material' | 'food' | 'quest' | 'currency' | 'key';
  assetKey?: string;
  shopPrice?: number;
}

export interface RecipeIngredient {
  itemId: string;
  count: number;
}

export interface RecipeDefinition {
  recipeId: string;
  displayName: string;
  outputItemId: string;
  outputCount?: number;
  ingredients: RecipeIngredient[];
  moraCost?: number;
  kind: 'cook' | 'craft';
}

export interface DialogueDefinition {
  dialogueId: string;
  npcId: string;
  lines: Array<string | { speaker?: string; text: string }>;
  choices?: string[];
}

export interface EnemyDefinition {
  enemyId: string;
  displayName: string;
  element?: Element;
  maxHp?: number;
  damage?: number;
  bossPhases?: number;
}

export interface PropDefinition {
  propId: string;
  zoneId: string;
  displayName: string;
  kind: 'npc' | 'waypoint' | 'statue' | 'chest' | 'domain' | 'puzzle' | 'cookpot' | 'crafting' | 'shop' | 'lyre' | 'exit' | 'collectible' | 'ballista' | 'generic';
  targetZoneId?: string;
  itemId?: string;
  element?: Element;
  x?: number;
  y?: number;
}

export interface AssetManifestEntry {
  assetKey: string;
  kind: 'image' | 'atlas' | 'audio';
  path: string;
  atlasPath?: string;
  role?: 'actor' | 'enemy' | 'portrait' | 'ui' | 'item' | 'environment' | 'audio';
}

export interface UiLayoutButtonDefinition {
  id: string;
  icon: string;
  action?: string;
  label?: string;
  offsetX?: number;
  offsetY?: number;
  displaySize?: number;
  hitRadius?: number;
  role?: string;
  holdRingAtlas?: string;
  holdRingPrefix?: string;
}

export interface UiLayoutPanelDefinition {
  anchor?: string;
  offsetX?: number;
  offsetY?: number;
  offsetYWithoutBoss?: number;
  width?: number;
  widthCompact16x9?: number;
  height?: number;
  frameKey?: string;
  fillKey?: string;
  iconFrame?: string;
  playerMarkerFrame?: string;
  collapseButtonFrame?: string;
  collapseButtonSize?: number;
  hideDefaultKeyboardHintOnTouch?: boolean;
  maxLines?: number;
  mapInnerInsetPx?: number;
}

export interface UiLayoutDefinition {
  version?: string;
  referenceHeightPx?: number;
  safeMargins?: { x: number; y: number };
  hud?: {
    minimap?: UiLayoutPanelDefinition;
    zoneStatusPill?: UiLayoutPanelDefinition;
    questTracker?: UiLayoutPanelDefinition;
    bossBar?: UiLayoutPanelDefinition;
    toastBanner?: UiLayoutPanelDefinition;
    vitalsBar?: UiLayoutPanelDefinition;
    contextPrompt?: UiLayoutPanelDefinition;
  };
  topUtilityStrip?: {
    offsetY?: number;
    buttonSize?: number;
    hitRadius?: number;
    buttons?: UiLayoutButtonDefinition[];
  };
  partyColumn?: {
    offsetX?: number;
    startOffsetY?: number;
    cardWidth?: number;
    cardHeight?: number;
    gap?: number;
    slots?: number;
    cardFrame?: string;
    activeCardFrame?: string;
    activeRingFrame?: string;
    avatarSize?: number;
    miniHpBar?: { width?: number; height?: number };
    holdToPickMs?: number;
  };
  joystick?: {
    offsetX?: number;
    offsetY?: number;
    baseSize?: number;
    knobSize?: number;
    radius?: number;
    captureHitRadius?: number;
    deadzoneRatio?: number;
    baseNormalFrame?: string;
    baseActiveFrame?: string;
    knobNormalFrame?: string;
    knobPressedFrame?: string;
  };
  actionCluster?: { buttons?: UiLayoutButtonDefinition[] };
  toolsDrawer?: {
    defaultOpen?: boolean;
    panelOffsetX?: number;
    panelOffsetY?: number;
    panelWidth?: number;
    panelHeight?: number;
    panelFrameKey?: string;
    buttonSize?: number;
    hitRadius?: number;
    gap?: number;
    padding?: number;
    columns?: number;
    buttons?: UiLayoutButtonDefinition[];
  };
}

export interface AnimationRecord {
  entityId: string;
  state: string;
  direction: string;
  frames: string[];
  durationMs: number;
  loop: boolean;
  pivot?: { x: number; y: number };
  hitboxFrame?: number | null;
  vfxSpawnFrame?: number | null;
  sfxTriggerFrame?: number | null;
  nextState?: string | null;
}

export interface AudioRecord {
  assetId: string;
  kind: 'music' | 'sfx' | 'voice';
  loop: boolean;
  volume: number;
}

export interface ContentBundle {
  schemaVersion: 1;
  zones: ZoneDefinition[];
  worldMaps: WorldMapDefinition[];
  tiles: TileDefinition[];
  quests: QuestDefinition[];
  npcs: NpcDefinition[];
  enemies: EnemyDefinition[];
  props: PropDefinition[];
  items: ItemDefinition[];
  recipes: RecipeDefinition[];
  dialogues: DialogueDefinition[];
  assets: AssetManifestEntry[];
  animations: AnimationRecord[];
  audio: AudioRecord[];
  uiLayout?: UiLayoutDefinition;
}

export interface SaveData {
  schemaVersion: 1;
  version: number;
  zoneId: string;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  stamina: number;
  energy: number;
  adventureRank: number;
  adventureXp: number;
  mora: number;
  party: string[];
  roster: string[];
  partyIndex: number;
  travelerElement: 'Anemo' | 'Geo';
  inventory: Record<string, number>;
  flags: Record<string, boolean>;
  activatedWaypoints: string[];
  openedChests: string[];
  completedQuestIds: string[];
  questId: string;
  questState: QuestState;
  stepIndex: number;
  stepProgress: number;
  timeMinutes: number;
  savedAt: number;
}

export interface RuntimeEvent {
  type: ObjectiveType;
  targetId?: string;
  count?: number;
  value?: string;
}

