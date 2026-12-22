import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataRoot = path.join(root, 'public', 'data');
const idPattern = /^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/;
const flagPattern = /^(?:quest\.[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*|world\.[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*|player\.[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*)$/;
const objectiveTypes = new Set([
  'GO_TO_ZONE', 'TALK_NPC', 'ELEMENTAL_SIGHT_TRACK', 'KILL_TARGET', 'INTERACT_PROP',
  'COLLECT_ITEM', 'SUBMIT_ITEM', 'COOK_ITEM', 'CRAFT_ITEM', 'STEALTH_ZONE', 'ESCAPE_TIMER',
  'TIME_WINDOW', 'ENTER_DOMAIN', 'BOSS_ENCOUNTER', 'PUZZLE_SEQUENCE', 'NEGOTIATE_CHOICE', 'SING_INTERACT',
]);
const elements = new Set(['Pyro', 'Hydro', 'Cryo', 'Electro', 'Anemo', 'Geo']);
const errors = [];
const warnings = [];

function fail(message) { errors.push(message); }
function warn(message) { warnings.push(message); }
function loadJson(relativePath) {
  const fullPath = path.join(dataRoot, relativePath);
  try {
    return JSON.parse(fs.readFileSync(fullPath, 'utf8'));
  } catch (error) {
    fail(`Cannot read public/data/${relativePath}: ${error.message}`);
    return undefined;
  }
}
function records(relativePath) {
  const document = loadJson(relativePath);
  if (!document || document.schemaVersion !== 1 || !Array.isArray(document.records)) {
    fail(`public/data/${relativePath} must use schemaVersion 1 and a records array.`);
    return [];
  }
  return document.records;
}
function publicJson(relativePath) {
  const fullPath = path.join(root, 'public', relativePath);
  try {
    return JSON.parse(fs.readFileSync(fullPath, 'utf8'));
  } catch (error) {
    fail(`Cannot read public/${relativePath}: ${error.message}`);
    return undefined;
  }
}
function uniqueById(rows, field, label) {
  const result = new Map();
  rows.forEach((record, index) => {
    const value = record?.[field];
    if (typeof value !== 'string' || !idPattern.test(value)) {
      fail(`${label}[${index}] has invalid ${field}: ${JSON.stringify(value)}.`);
      return;
    }
    if (result.has(value)) fail(`Duplicate ${label} ${field}: ${value}.`);
    else result.set(value, record);
  });
  return result;
}
function requireRef(value, index, label, collection, field) {
  if (typeof value !== 'string' || !collection.has(value)) fail(`${label} ${index} references missing ${field} ${JSON.stringify(value)}.`);
}
function inBounds(x, y, width, height) {
  return Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x < width && y < height;
}

const manifest = loadJson('manifest.json');
const allowedCategories = new Set(['zones', 'maps', 'tiles', 'quests', 'npcs', 'enemies', 'props', 'items', 'recipes', 'dialogues']);
if (!manifest || manifest.schemaVersion !== 1 || !Array.isArray(manifest.files)) {
  fail('manifest.json must use schemaVersion 1 and list data files.');
}
const listedPaths = new Set();
for (const entry of manifest?.files ?? []) {
  if (!entry || typeof entry.path !== 'string' || !allowedCategories.has(entry.category)) {
    fail(`Invalid manifest file entry: ${JSON.stringify(entry)}.`);
    continue;
  }
  if (listedPaths.has(entry.path)) fail(`Duplicate manifest path: ${entry.path}.`);
  listedPaths.add(entry.path);
  if (entry.path.startsWith('/') || entry.path.split('/').includes('..')) fail(`Manifest path must stay under public/data: ${entry.path}.`);
  if (!fs.existsSync(path.join(dataRoot, entry.path))) fail(`Manifest path does not exist: public/data/${entry.path}.`);
}

const expectedFiles = [
  ['world/zones.json', 'zones'], ['world/maps.json', 'maps'], ['world/tiles.json', 'tiles'],
  ['quests/main_story.json', 'quests'], ['characters/characters.json', 'npcs'], ['enemies/enemies.json', 'enemies'],
  ['world/props.json', 'props'], ['items/items.json', 'items'], ['recipes/recipes.json', 'recipes'], ['dialogues/dialogues.json', 'dialogues'],
];
for (const [relativePath, category] of expectedFiles) {
  if (!manifest?.files?.some((entry) => entry.path === relativePath && entry.category === category)) {
    fail(`Manifest is missing ${category} document ${relativePath}.`);
  }
}

const zonesRows = records('world/zones.json');
const mapRows = records('world/maps.json');
const tileRows = records('world/tiles.json');
const questRows = records('quests/main_story.json');
const npcRows = records('characters/characters.json');
const enemyRows = records('enemies/enemies.json');
const propRows = records('world/props.json');
const itemRows = records('items/items.json');
const recipeRows = records('recipes/recipes.json');
const dialogueRows = records('dialogues/dialogues.json');
const tileCatalogDocument = publicJson('assets/metadata/environment/tile_catalog.json');
if (!tileCatalogDocument || tileCatalogDocument.schemaVersion !== 1 || !Array.isArray(tileCatalogDocument.records)) {
  fail('Environment tile catalog must use schemaVersion 1 and a records array.');
}
const tileCatalogRows = Array.isArray(tileCatalogDocument?.records) ? tileCatalogDocument.records : [];
const environmentManifest = publicJson('assets/metadata/environment/environment_manifest.json');
if (!environmentManifest || environmentManifest.schemaVersion !== 1 || !environmentManifest.atlases || typeof environmentManifest.atlases !== 'object') {
  fail('Environment manifest must use schemaVersion 1 and an atlases object.');
}
const atlasFrameSets = new Map();
for (const [tilesetId, atlas] of Object.entries(environmentManifest?.atlases ?? {})) {
  if (!atlas || atlas.assetKey !== tilesetId || !Array.isArray(atlas.frames) || !Number.isInteger(atlas.frameCount)) {
    fail(`Environment manifest atlas ${tilesetId} must include a matching assetKey, frames array and frameCount.`);
    continue;
  }
  for (const relativePath of [atlas.imagePath, atlas.atlasPath]) {
    if (typeof relativePath !== 'string' || relativePath.startsWith('/') || relativePath.split('/').includes('..')) {
      fail(`Environment atlas ${tilesetId} has an invalid asset path ${JSON.stringify(relativePath)}.`);
    } else if (!fs.existsSync(path.join(root, 'public', relativePath))) {
      fail(`Environment atlas ${tilesetId} is missing public/${relativePath}.`);
    }
  }
  if (typeof atlas.atlasPath !== 'string' || atlas.atlasPath.startsWith('/') || atlas.atlasPath.split('/').includes('..')) continue;
  const atlasDocument = publicJson(atlas.atlasPath);
  if (!atlasDocument?.frames || typeof atlasDocument.frames !== 'object' || Array.isArray(atlasDocument.frames)) {
    fail(`Environment atlas ${tilesetId} JSON must contain a frames object.`);
    continue;
  }
  const actualFrames = new Set(Object.keys(atlasDocument.frames));
  const declaredFrames = new Set(atlas.frames);
  if (declaredFrames.size !== atlas.frames.length) fail(`Environment manifest atlas ${tilesetId} contains duplicate frame names.`);
  if (atlas.frameCount !== actualFrames.size || declaredFrames.size !== actualFrames.size
    || [...declaredFrames].some((frameKey) => !actualFrames.has(frameKey))
    || [...actualFrames].some((frameKey) => !declaredFrames.has(frameKey))) {
    fail(`Environment manifest atlas ${tilesetId} frame list does not match its atlas JSON.`);
  }
  atlasFrameSets.set(tilesetId, actualFrames);
}

const zones = uniqueById(zonesRows, 'zoneId', 'zone');
const maps = uniqueById(mapRows, 'zoneId', 'map');
const tiles = uniqueById(tileRows, 'tileId', 'tile');
const quests = uniqueById(questRows, 'questId', 'quest');
const npcs = uniqueById(npcRows, 'npcId', 'NPC');
const enemies = uniqueById(enemyRows, 'enemyId', 'enemy');
const props = uniqueById(propRows, 'propId', 'prop');
const items = uniqueById(itemRows, 'itemId', 'item');
const recipes = uniqueById(recipeRows, 'recipeId', 'recipe');
const dialogues = uniqueById(dialogueRows, 'dialogueId', 'dialogue');
const tileCatalog = uniqueById(tileCatalogRows, 'tileId', 'environment catalog tile');
const definedTilesets = new Set(tileCatalogRows.map((tile) => tile?.tilesetId).filter((tilesetId) => typeof tilesetId === 'string' && tilesetId.length > 0));
const specialMondstadtTilesets = new Set(['eagles_gate', 'temple_of_falcon', 'temple_of_wolf', 'temple_of_lion', 'stormterror_lair']);

for (const tile of tileCatalogRows) {
  if (typeof tile.tilesetId !== 'string' || !tile.tilesetId.trim() || typeof tile.frameKey !== 'string' || !tile.frameKey.trim()) {
    fail(`Environment catalog tile ${tile.tileId} needs non-empty tilesetId and frameKey.`);
    continue;
  }
  const frames = atlasFrameSets.get(tile.tilesetId);
  if (!frames) fail(`Environment catalog tile ${tile.tileId} references missing atlas ${tile.tilesetId}.`);
  else if (!frames.has(tile.frameKey)) fail(`Environment catalog tile ${tile.tileId} references missing frame ${tile.tilesetId}/${tile.frameKey}.`);
}

for (const zone of zonesRows) {
  if (!['mondstadt', 'liyue'].includes(zone.regionId)) fail(`Zone ${zone.zoneId} has invalid regionId ${zone.regionId}.`);
  if (typeof zone.tilesetId !== 'string' || !zone.tilesetId.trim()) fail(`Zone ${zone.zoneId} is missing a non-empty tilesetId.`);
  else if (!definedTilesets.has(zone.tilesetId)) fail(`Zone ${zone.zoneId} references undefined tilesetId ${zone.tilesetId}.`);
  const expectedTileset = zone.regionId === 'liyue'
    ? 'env_liyue_tiles'
    : specialMondstadtTilesets.has(zone.zoneId) ? 'env_stormterror_tiles' : 'env_mondstadt_tiles';
  if (zone.tilesetId !== expectedTileset) fail(`Zone ${zone.zoneId} should use primary tileset ${expectedTileset}.`);
  if (!Array.isArray(zone.neighbors) || !Array.isArray(zone.landmarks)) fail(`Zone ${zone.zoneId} must have neighbors and landmarks arrays.`);
  if (!Number.isInteger(zone.widthTiles) || !Number.isInteger(zone.heightTiles) || zone.widthTiles < 1 || zone.heightTiles < 1) {
    fail(`Zone ${zone.zoneId} needs positive integer map dimensions.`);
  }
  for (const neighborId of zone.neighbors ?? []) {
    requireRef(neighborId, zone.zoneId, 'Zone', zones, 'zoneId');
    if (zones.get(neighborId) && !zones.get(neighborId).neighbors.includes(zone.zoneId)) fail(`Zone link ${zone.zoneId} -> ${neighborId} is not reciprocal.`);
  }
  if (!Array.isArray(zone.spawnPoints) || !zone.spawnPoints.length) fail(`Zone ${zone.zoneId} needs at least one spawn point.`);
  for (const spawn of zone.spawnPoints ?? []) {
    if (!inBounds(spawn.x, spawn.y, zone.widthTiles, zone.heightTiles)) fail(`Spawn ${spawn.spawnId} in ${zone.zoneId} is outside its map.`);
  }
}

if (maps.size !== zones.size) fail(`Expected one world map per zone; found ${maps.size} maps for ${zones.size} zones.`);
for (const zone of zonesRows) {
  const map = maps.get(zone.zoneId);
  if (!map) { fail(`Zone ${zone.zoneId} has no map.`); continue; }
  if (map.widthTiles !== zone.widthTiles || map.heightTiles !== zone.heightTiles) fail(`Map dimensions do not match zone ${zone.zoneId}.`);
  if (!Array.isArray(map.tileLayers) || !map.tileLayers.length) { fail(`Map ${zone.zoneId} has no tile layers.`); continue; }
  const layerIds = new Set();
  for (const layer of map.tileLayers) {
    if (typeof layer.layerId !== 'string' || layerIds.has(layer.layerId)) fail(`Map ${zone.zoneId} has a missing or duplicate layerId.`);
    layerIds.add(layer.layerId);
    if (!Array.isArray(layer.tileIds) || layer.tileIds.length !== map.widthTiles * map.heightTiles) fail(`Map ${zone.zoneId}/${layer.layerId} tile count must equal widthTiles × heightTiles.`);
    for (const tileId of layer.tileIds ?? []) {
      requireRef(tileId, `${zone.zoneId}/${layer.layerId}`, 'Map', tiles, 'tileId');
      const tile = tiles.get(tileId);
      if (tile && typeof zone.tilesetId === 'string' && tile.tilesetId !== zone.tilesetId
        && !(tile.tilesetId === 'env_water_animated' && tile.terrainTag === 'water')) {
        fail(`Map ${zone.zoneId}/${layer.layerId} uses tile ${tileId} from incompatible tileset ${tile.tilesetId}; expected ${zone.tilesetId} or animated water.`);
      }
    }
  }
}
for (const tile of tileRows) {
  if (typeof tile.tilesetId !== 'string' || !tile.tilesetId.trim() || typeof tile.frameKey !== 'string' || !tile.frameKey.trim() || typeof tile.solid !== 'boolean') {
    fail(`Tile ${tile.tileId} needs non-empty tilesetId, non-empty frameKey and boolean solid.`);
  }
  const authored = tileCatalog.get(tile.tileId);
  if (!authored) fail(`Tile ${tile.tileId} is missing from the environment tile catalog.`);
  else if (tile.tilesetId !== authored.tilesetId || tile.frameKey !== authored.frameKey || tile.terrainTag !== authored.terrainTag) {
    fail(`Tile ${tile.tileId} does not match its environment catalog atlas, frame or terrain tag.`);
  }
}

const startZoneId = 'starfell_beach';
if (!zones.has(startZoneId)) fail(`Missing start zone ${startZoneId}.`);
const reached = new Set([startZoneId]);
const queue = [startZoneId];
while (queue.length) {
  const current = queue.shift();
  for (const neighbor of zones.get(current)?.neighbors ?? []) if (!reached.has(neighbor)) { reached.add(neighbor); queue.push(neighbor); }
}
for (const zoneId of zones.keys()) if (!reached.has(zoneId)) fail(`Zone ${zoneId} is unreachable from ${startZoneId}.`);

for (const npc of npcRows) {
  requireRef(npc.zoneId, npc.npcId, 'NPC', zones, 'zoneId');
  if (npc.dialogueId) requireRef(npc.dialogueId, npc.npcId, 'NPC', dialogues, 'dialogueId');
  if (!npc.displayName || !npc.portraitKey) fail(`NPC ${npc.npcId} needs displayName and portraitKey.`);
  const zone = zones.get(npc.zoneId);
  if (zone && npc.x !== undefined && !inBounds(npc.x, npc.y, zone.widthTiles, zone.heightTiles)) fail(`NPC ${npc.npcId} is outside ${npc.zoneId}.`);
}
for (const dialogue of dialogueRows) {
  requireRef(dialogue.npcId, dialogue.dialogueId, 'Dialogue', npcs, 'npcId');
  if (!Array.isArray(dialogue.lines) || dialogue.lines.length === 0) fail(`Dialogue ${dialogue.dialogueId} needs at least one line.`);
  for (const line of dialogue.lines ?? []) if (typeof line !== 'string' && (!line || typeof line.text !== 'string' || !line.text.trim())) fail(`Dialogue ${dialogue.dialogueId} contains an invalid line.`);
  if (dialogue.choices && (!Array.isArray(dialogue.choices) || dialogue.choices.some((choice) => typeof choice !== 'string' || !choice.trim()))) fail(`Dialogue ${dialogue.dialogueId} has invalid choices.`);
}

for (const prop of propRows) {
  requireRef(prop.zoneId, prop.propId, 'Prop', zones, 'zoneId');
  if (!prop.displayName || !['npc', 'waypoint', 'statue', 'chest', 'domain', 'puzzle', 'cookpot', 'crafting', 'shop', 'lyre', 'exit', 'collectible', 'ballista', 'generic'].includes(prop.kind)) {
    fail(`Prop ${prop.propId} has a missing displayName or unsupported kind.`);
  }
  if (prop.targetZoneId) requireRef(prop.targetZoneId, prop.propId, 'Prop', zones, 'targetZoneId');
  if (prop.itemId) requireRef(prop.itemId, prop.propId, 'Prop', items, 'itemId');
  const zone = zones.get(prop.zoneId);
  if (zone && prop.x !== undefined && !inBounds(prop.x, prop.y, zone.widthTiles, zone.heightTiles)) fail(`Prop ${prop.propId} is outside ${prop.zoneId}.`);
}

const actOrder = [
  ['prologue_act_i', 0], ['prologue_act_ii', 10], ['prologue_act_iii', 18],
  ['chapter_i_act_i', 23], ['chapter_i_act_ii', 25], ['chapter_i_act_iii', 28],
];
if (questRows.length !== 6) fail(`Expected exactly six runtime act records; found ${questRows.length}.`);
const usedFlags = new Set();
const allObjectiveTypes = new Set();
for (let index = 0; index < actOrder.length; index += 1) {
  const [questId, requiredRank] = actOrder[index];
  const quest = quests.get(questId);
  if (!quest) { fail(`Missing main story act ${questId}.`); continue; }
  if (quest.actId !== questId) fail(`Act ${questId} must retain a matching actId for runtime save compatibility.`);
  if ((quest.requiredAdventureRank ?? 0) !== requiredRank) fail(`Act ${questId} must use Adventure Rank ${requiredRank}.`);
  if (index === 0 && quest.state !== 'AVAILABLE') fail('The opening act must begin AVAILABLE.');
  if (index > 0 && quest.state !== 'LOCKED') fail(`Act ${questId} should begin LOCKED.`);
  if (!Array.isArray(quest.steps) || !quest.steps.length) fail(`Act ${questId} must contain ordered steps.`);
  const stepIds = new Set();
  for (const step of quest.steps ?? []) {
    if (!step || typeof step.stepId !== 'string' || !idPattern.test(step.stepId)) fail(`Act ${questId} contains a step with an invalid stepId.`);
    if (stepIds.has(step.stepId)) fail(`Act ${questId} has duplicate stepId ${step.stepId}.`);
    stepIds.add(step.stepId);
    if (!objectiveTypes.has(step.objectiveType)) fail(`Step ${questId}/${step.stepId} uses unsupported objectiveType ${step.objectiveType}.`);
    allObjectiveTypes.add(step.objectiveType);
    if (typeof step.description !== 'string' || !step.description.trim()) fail(`Step ${questId}/${step.stepId} needs a description.`);
    if (step.targetZoneId) requireRef(step.targetZoneId, `${questId}/${step.stepId}`, 'Step', zones, 'targetZoneId');
    if (step.targetNpcId) {
      requireRef(step.targetNpcId, `${questId}/${step.stepId}`, 'Step', npcs, 'targetNpcId');
      // GameScene creates a quest-scoped NPC prop at targetZoneId when the
      // target NPC's home-zone record is elsewhere. The v1 schema has no
      // separate appearances/itinerary list, so validate the typed NPC ID
      // here and leave scene placement to that runtime fallback.
    }
    if (step.targetEnemyId) requireRef(step.targetEnemyId, `${questId}/${step.stepId}`, 'Step', enemies, 'targetEnemyId');
    if (step.targetItemId) requireRef(step.targetItemId, `${questId}/${step.stepId}`, 'Step', items, 'targetItemId');
    if (step.targetPropId) {
      requireRef(step.targetPropId, `${questId}/${step.stepId}`, 'Step', props, 'targetPropId');
      const prop = props.get(step.targetPropId);
      if (prop && step.targetZoneId && prop.zoneId !== step.targetZoneId) fail(`Step ${questId}/${step.stepId} targets ${step.targetPropId} in ${prop.zoneId}, not ${step.targetZoneId}.`);
      if (step.objectiveType === 'ENTER_DOMAIN' && prop && prop.kind !== 'domain') fail(`Domain step ${questId}/${step.stepId} targets non-domain prop ${step.targetPropId}.`);
      if (step.objectiveType === 'PUZZLE_SEQUENCE' && prop && prop.kind !== 'puzzle') fail(`Puzzle step ${questId}/${step.stepId} targets non-puzzle prop ${step.targetPropId}.`);
      if (step.objectiveType === 'SING_INTERACT' && prop && prop.kind !== 'collectible') fail(`Sing step ${questId}/${step.stepId} targets non-collectible prop ${step.targetPropId}.`);
    }
    const need = {
      GO_TO_ZONE: ['targetZoneId'], TALK_NPC: ['targetNpcId'], KILL_TARGET: ['targetEnemyId'], BOSS_ENCOUNTER: ['targetEnemyId'],
      ELEMENTAL_SIGHT_TRACK: ['targetPropId'], INTERACT_PROP: ['targetPropId'], COLLECT_ITEM: ['targetItemId'], SUBMIT_ITEM: ['targetItemId', 'targetNpcId'],
      COOK_ITEM: ['targetItemId'], CRAFT_ITEM: ['targetItemId'], STEALTH_ZONE: ['targetPropId', 'targetZoneId'], ESCAPE_TIMER: ['targetPropId'],
      ENTER_DOMAIN: ['targetPropId'], PUZZLE_SEQUENCE: ['targetPropId'], NEGOTIATE_CHOICE: ['targetNpcId'], SING_INTERACT: ['targetPropId'], TIME_WINDOW: [],
    }[step.objectiveType] ?? [];
    for (const field of need) if (!step[field]) fail(`Step ${questId}/${step.stepId} (${step.objectiveType}) is missing ${field}.`);
    if (step.requiredCount !== undefined && (!Number.isInteger(step.requiredCount) || step.requiredCount < 1)) fail(`Step ${questId}/${step.stepId} has invalid requiredCount.`);
    if (['ESCAPE_TIMER', 'STEALTH_ZONE'].includes(step.objectiveType) && (!Number.isFinite(step.durationSeconds) || step.durationSeconds <= 0)) fail(`Step ${questId}/${step.stepId} needs a positive durationSeconds.`);
    if (step.objectiveType === 'ESCAPE_TIMER' && step.durationSeconds !== 50) fail(`Step ${questId}/${step.stepId} must preserve the 50-second escape timer.`);
    if (step.objectiveType === 'TIME_WINDOW') {
      if (!Number.isInteger(step.timeStartHour) || !Number.isInteger(step.timeEndHour) || step.timeStartHour < 0 || step.timeStartHour > 23 || step.timeEndHour < 0 || step.timeEndHour > 23) fail(`Step ${questId}/${step.stepId} has an invalid time window.`);
    }
    if (step.sequence && (!Array.isArray(step.sequence) || step.sequence.some((element) => !elements.has(element)))) fail(`Step ${questId}/${step.stepId} has an invalid elemental sequence.`);
    if (step.objectiveType === 'PUZZLE_SEQUENCE' && (!Array.isArray(step.sequence) || step.sequence.length === 0)) fail(`Puzzle step ${questId}/${step.stepId} needs a non-empty sequence.`);
    if (step.requiredElement && !elements.has(step.requiredElement)) fail(`Step ${questId}/${step.stepId} has invalid requiredElement.`);
    if (step.completionFlag) {
      if (!flagPattern.test(step.completionFlag)) fail(`Step ${questId}/${step.stepId} has malformed completionFlag ${step.completionFlag}.`);
      if (usedFlags.has(step.completionFlag)) fail(`Story flag is written by more than one step: ${step.completionFlag}.`);
      usedFlags.add(step.completionFlag);
    }
    if (step.objectiveType === 'NEGOTIATE_CHOICE' && (!Array.isArray(step.choices) || step.choices.length < 2)) fail(`Negotiation step ${questId}/${step.stepId} needs at least two choices.`);
  }
  const producedItems = new Set();
  for (const step of quest.steps ?? []) {
    if (['COLLECT_ITEM', 'COOK_ITEM', 'CRAFT_ITEM'].includes(step.objectiveType) && step.targetItemId) producedItems.add(step.targetItemId);
    if (step.objectiveType === 'SUBMIT_ITEM' && step.targetItemId && !producedItems.has(step.targetItemId)) fail(`Submit step ${questId}/${step.stepId} has no earlier collect/cook/craft source for ${step.targetItemId}.`);
    if (['COOK_ITEM', 'CRAFT_ITEM'].includes(step.objectiveType)) {
      const kind = step.objectiveType === 'COOK_ITEM' ? 'cook' : 'craft';
      if (![...recipes.values()].some((recipe) => recipe.kind === kind && recipe.outputItemId === step.targetItemId)) fail(`Step ${questId}/${step.stepId} has no ${kind} recipe for ${step.targetItemId}.`);
    }
  }
}
for (const type of objectiveTypes) if (!allObjectiveTypes.has(type)) fail(`Main story does not exercise required objective type ${type}.`);

for (const enemy of enemyRows) {
  if (enemy.element && !elements.has(enemy.element)) fail(`Enemy ${enemy.enemyId} has invalid element ${enemy.element}.`);
  if (enemy.maxHp !== undefined && enemy.maxHp <= 0) fail(`Enemy ${enemy.enemyId} has non-positive maxHp.`);
  if (enemy.bossPhases !== undefined && (!Number.isInteger(enemy.bossPhases) || enemy.bossPhases < 1)) fail(`Enemy ${enemy.enemyId} has invalid bossPhases.`);
}
for (const recipe of recipeRows) {
  requireRef(recipe.outputItemId, recipe.recipeId, 'Recipe', items, 'outputItemId');
  if (!['cook', 'craft'].includes(recipe.kind) || !Array.isArray(recipe.ingredients)) fail(`Recipe ${recipe.recipeId} has invalid kind or ingredients.`);
  if (recipe.outputCount !== undefined && (!Number.isInteger(recipe.outputCount) || recipe.outputCount < 1)) fail(`Recipe ${recipe.recipeId} has invalid outputCount.`);
  for (const ingredient of recipe.ingredients ?? []) {
    requireRef(ingredient.itemId, recipe.recipeId, 'Recipe', items, 'ingredient itemId');
    if (!Number.isInteger(ingredient.count) || ingredient.count < 1) fail(`Recipe ${recipe.recipeId} has invalid ingredient count.`);
  }
}
for (const item of itemRows) {
  if (item.shopPrice !== undefined && (!Number.isInteger(item.shopPrice) || item.shopPrice < 0)) fail(`Item ${item.itemId} has invalid shopPrice.`);
}

const requiredNpcIds = ['paimon', 'traveler', 'amber', 'venti', 'jean', 'kaeya', 'lisa', 'barbara', 'diluc', 'anastasia', 'cyrus', 'nimrod', 'grace', 'zhongli', 'childe', 'ningguang', 'keqing', 'xiao', 'verr_goldet', 'smiley_yanxiao', 'dusky_ming', 'li_ding', 'li_dang', 'mountain_shaper', 'cloud_retainer', 'madame_ping', 'qiqi', 'ganyu', 'bolai', 'lan', 'qiming', 'ying_er', 'ekaterina', 'toe', 'tac', 'tic', 'ferrylady', 'moon_carver'];
for (const id of requiredNpcIds) if (!npcs.has(id)) fail(`Required story NPC is missing: ${id}.`);
for (const [id, phases] of [['stormterror_dvalin', 2], ['childe', 3], ['osial', 3]]) {
  if (enemies.get(id)?.bossPhases !== phases) fail(`Boss ${id} must have ${phases} phase(s).`);
}
const chestCount = propRows.filter((prop) => prop.kind === 'chest').length;
const waypointCount = propRows.filter((prop) => prop.kind === 'waypoint').length;
if (propRows.filter((prop) => prop.zoneId === 'eagles_gate' && prop.kind === 'chest').length < 8) fail('Eagle’s Gate needs eight authored chests.');
if (propRows.filter((prop) => prop.zoneId === 'mt_aocang' && prop.kind === 'chest').length < 5) fail('Cloud Retainer’s Abode needs five authored chests.');
if (waypointCount < 20) fail(`Expected at least 20 authored Waypoints; found ${waypointCount}.`);
if (!propRows.some((prop) => prop.kind === 'statue' && prop.zoneId === 'liyue_harbor') && !propRows.some((prop) => prop.kind === 'statue' && prop.zoneId === 'sea_of_clouds')) fail('Liyue needs a Statue of the Seven.');

// Mirror QuestEngine.storyXpReward against a fresh save with no optional EXP.
// Every act should end with enough rank to open the next requiredAdventureRank gate.
let simulatedRank = 1;
let simulatedXp = 0;
const reachedGates = [];
for (let questIndex = 0; questIndex < questRows.length; questIndex += 1) {
  const quest = questRows[questIndex];
  for (let stepIndex = 0; stepIndex < quest.steps.length; stepIndex += 1) {
    const gateIndex = questRows.findIndex((item, index) => index > questIndex && (item.requiredAdventureRank ?? 0) > simulatedRank);
    let reward = 55;
    if (gateIndex >= 0) {
      const targetRank = questRows[gateIndex].requiredAdventureRank ?? 0;
      let stepsUntilGate = quest.steps.length - stepIndex;
      for (let index = questIndex + 1; index < gateIndex; index += 1) stepsUntilGate += questRows[index].steps.length;
      const currentProgress = 50 * simulatedRank * (simulatedRank - 1) + simulatedXp;
      const missingProgress = 50 * targetRank * (targetRank - 1) - currentProgress;
      if (targetRank > 0 && stepsUntilGate > 0 && missingProgress > 0) reward = Math.floor(missingProgress / stepsUntilGate);
    }
    simulatedXp += reward;
    while (simulatedXp >= simulatedRank * 100 && simulatedRank < 60) {
      simulatedXp -= simulatedRank * 100;
      simulatedRank += 1;
    }
  }
  const nextQuest = questRows[questIndex + 1];
  if (nextQuest?.requiredAdventureRank > simulatedRank) {
    fail(`Fresh-save story EXP leaves ${nextQuest.questId} gated at AR ${simulatedRank}; AR ${nextQuest.requiredAdventureRank} is required.`);
  } else if (nextQuest?.requiredAdventureRank > 0) {
    reachedGates.push(`AR ${nextQuest.requiredAdventureRank}`);
  }
}
warn('The validator confirms data reachability and typed references; it cannot verify free-order branches, dialogue emotion/response graphs, or a timed 20-minute playthrough because v1.0 has no fields for them and gameplay was not run.');

if (errors.length) {
  console.error(`FAIL: ${errors.length} data error(s), ${warnings.length} integration warning(s).`);
  errors.forEach((error) => console.error(`- ${error}`));
  warnings.forEach((warning) => console.error(`WARN: ${warning}`));
  process.exitCode = 1;
} else {
  console.log(`PASS: schema, manifest, atlas frames, references, reachability and fresh-save Adventure Rank gates verified (${zones.size} zones, ${maps.size} maps, ${tileRows.length} tiles, ${npcRows.length} NPCs, ${enemyRows.length} enemies, ${propRows.length} props, ${chestCount} chests, ${waypointCount} waypoints, ${questRows.length} acts, ${questRows.reduce((count, quest) => count + quest.steps.length, 0)} steps${reachedGates.length ? `, gates ${reachedGates.join(', ')}` : ''}).`);
  warnings.forEach((warning) => console.warn(`WARN: ${warning}`));
}
