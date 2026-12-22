import { fallbackContent } from './campaign';
import type { AnimationRecord, AssetManifestEntry, AudioRecord, ContentBundle, DialogueDefinition, EnemyDefinition, ItemDefinition, NpcDefinition, PropDefinition, QuestDefinition, RecipeDefinition, TileDefinition, UiLayoutDefinition, WorldMapDefinition, ZoneDefinition } from '../core/model';

interface DataManifest {
  schemaVersion: number;
  files?: Array<string | { path: string; category?: string }>;
  assets?: AssetManifestEntry[];
  animationFiles?: string[];
  audioMetadataFiles?: string[];
}

interface AtlasCatalogEntry {
  assetKey?: string;
  imagePath?: string;
  atlasPath?: string;
  metadataPath?: string;
}

interface AssetCatalog {
  schemaVersion?: number;
  atlases?: Record<string, AtlasCatalogEntry>;
  portraits?: Record<string, AtlasCatalogEntry>;
}

type Category = 'zones' | 'maps' | 'tiles' | 'quests' | 'npcs' | 'enemies' | 'props' | 'items' | 'recipes' | 'dialogues';

const categoryByPath: Record<string, Category> = {
  world: 'zones', zones: 'zones', quests: 'quests', characters: 'npcs', npcs: 'npcs', enemies: 'enemies', props: 'props',
  maps: 'maps', tiles: 'tiles', items: 'items', recipes: 'recipes', dialogues: 'dialogues',
};

function publicPath(path: string): string {
  return `${import.meta.env.BASE_URL}${path.replace(/^\/+/, '')}`;
}

async function fetchJson(path: string): Promise<unknown | undefined> {
  try {
    const response = await fetch(publicPath(path), { cache: 'no-cache' });
    if (!response.ok) return undefined;
    return await response.json() as unknown;
  } catch {
    return undefined;
  }
}

function recordsFrom(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (value && typeof value === 'object' && 'schemaVersion' in value) {
    const document = value as { schemaVersion?: unknown; records?: unknown };
    if (document.schemaVersion !== 1) return [];
    if (Array.isArray(document.records)) return document.records;
    return [value];
  }
  return [];
}

function mergeById<T extends Record<string, unknown>>(base: T[], records: unknown[], key: string): T[] {
  const merged = new Map<string, T>();
  for (const record of base) merged.set(String(record[key]), record);
  for (const candidate of records) {
    if (!candidate || typeof candidate !== 'object') continue;
    const record = candidate as T;
    if (typeof record[key] === 'string') merged.set(String(record[key]), { ...merged.get(String(record[key])), ...record });
  }
  return [...merged.values()];
}

export interface LoadedContent {
  bundle: ContentBundle;
  assetErrors: string[];
  usedFallback: boolean;
}

export class ContentLoader {
  public async load(): Promise<LoadedContent> {
    const manifestValue = await fetchJson('data/manifest.json');
    const manifest = manifestValue && typeof manifestValue === 'object' ? manifestValue as DataManifest : undefined;
    const byCategory = new Map<Category, unknown[]>();
    const assetErrors: string[] = [];
    let loadedDocuments = 0;

    const conventionalFiles: Array<{ path: string; category: Category }> = [
      { path: 'world/zones.json', category: 'zones' }, { path: 'world/regions.json', category: 'zones' },
      { path: 'world/maps.json', category: 'maps' }, { path: 'world/tiles.json', category: 'tiles' },
      { path: 'quests/quests.json', category: 'quests' }, { path: 'quests/main_story.json', category: 'quests' },
      { path: 'characters/characters.json', category: 'npcs' }, { path: 'world/npcs.json', category: 'npcs' },
      { path: 'enemies/enemies.json', category: 'enemies' }, { path: 'world/props.json', category: 'props' },
      { path: 'items/items.json', category: 'items' }, { path: 'recipes/recipes.json', category: 'recipes' },
      { path: 'dialogues/dialogues.json', category: 'dialogues' },
    ];
    for (const entry of manifest?.files ?? conventionalFiles) {
      const path = typeof entry === 'string' ? entry : entry.path;
      const explicitCategory = typeof entry === 'string' ? undefined : entry.category;
      if (!path) continue;
      const pathParts = path.split('/');
      const categoryName = explicitCategory ?? (pathParts[0] === 'world' ? pathParts[1] : pathParts[0]) ?? '';
      const category = categoryByPath[categoryName] ?? (['zones', 'maps', 'tiles', 'quests', 'npcs', 'enemies', 'props', 'items', 'recipes', 'dialogues'].includes(categoryName) ? categoryName as Category : undefined);
      if (!category || !['zones', 'maps', 'tiles', 'quests', 'npcs', 'enemies', 'props', 'items', 'recipes', 'dialogues'].includes(category)) continue;
      const data = await fetchJson(path.startsWith('data/') ? path : `data/${path}`);
      if (data === undefined) continue;
      const records = recordsFrom(data);
      if (!records.length) {
        assetErrors.push(`Data document did not match schema v1: ${path}`);
        continue;
      }
      loadedDocuments += 1;
      byCategory.set(category, [...(byCategory.get(category) ?? []), ...records]);
    }

    const zones = mergeById(fallbackContent.zones as unknown as Record<string, unknown>[], byCategory.get('zones') ?? [], 'zoneId') as unknown as ZoneDefinition[];
    zones.forEach((zone, index) => {
      const raw = (byCategory.get('zones') ?? []).find((candidate) => candidate && typeof candidate === 'object' && (candidate as Record<string, unknown>).zoneId === zone.zoneId) as Record<string, unknown> | undefined;
      const rawLinks = raw?.neighbors ?? raw?.connectedZoneIds ?? raw?.connections;
      const fallback = fallbackContent.zones.find((candidate) => candidate.zoneId === zone.zoneId);
      if (Array.isArray(rawLinks)) {
        zone.neighbors = rawLinks.map((link) => typeof link === 'string' ? link : link && typeof link === 'object' ? String((link as Record<string, unknown>).targetZoneId ?? (link as Record<string, unknown>).toZoneId ?? (link as Record<string, unknown>).zoneId ?? '') : '').filter(Boolean);
      } else if (!Array.isArray(zone.neighbors)) zone.neighbors = fallback?.neighbors ?? [zones[index - 1]?.zoneId, zones[index + 1]?.zoneId].filter((id): id is string => Boolean(id));
      if (!Array.isArray(zone.landmarks)) zone.landmarks = fallback?.landmarks ?? [];
      if (zone.regionId !== 'liyue') zone.regionId = fallback?.regionId ?? 'mondstadt';
      if (!zone.displayName) zone.displayName = zone.zoneId;
    });

    const bundle: ContentBundle = {
      schemaVersion: 1,
      zones,
      worldMaps: mergeById([], byCategory.get('maps') ?? [], 'zoneId') as unknown as WorldMapDefinition[],
      tiles: mergeById([], byCategory.get('tiles') ?? [], 'tileId') as unknown as TileDefinition[],
      quests: mergeById(fallbackContent.quests as unknown as Record<string, unknown>[], byCategory.get('quests') ?? [], 'questId') as unknown as QuestDefinition[],
      npcs: mergeById(fallbackContent.npcs as unknown as Record<string, unknown>[], byCategory.get('npcs') ?? [], 'npcId') as unknown as NpcDefinition[],
      enemies: mergeById(fallbackContent.enemies as unknown as Record<string, unknown>[], byCategory.get('enemies') ?? [], 'enemyId') as unknown as EnemyDefinition[],
      props: mergeById(fallbackContent.props as unknown as Record<string, unknown>[], byCategory.get('props') ?? [], 'propId') as unknown as PropDefinition[],
      items: mergeById(fallbackContent.items as unknown as Record<string, unknown>[], byCategory.get('items') ?? [], 'itemId') as unknown as ItemDefinition[],
      recipes: mergeById(fallbackContent.recipes as unknown as Record<string, unknown>[], byCategory.get('recipes') ?? [], 'recipeId') as unknown as RecipeDefinition[],
      dialogues: mergeById(fallbackContent.dialogues as unknown as Record<string, unknown>[], byCategory.get('dialogues') ?? [], 'dialogueId') as unknown as DialogueDefinition[],
      assets: [],
      animations: [],
      audio: [],
    };

    const [uiCatalog, itemCatalog, portraitCatalog, environmentCatalog, vfxCatalog, uiLayoutValue] = await Promise.all([
      fetchJson('assets/metadata/ui/ui_manifest.json'),
      fetchJson('assets/metadata/items/items_manifest.json'),
      fetchJson('assets/metadata/portraits/portraits_manifest.json'),
      fetchJson('assets/metadata/environment/environment_manifest.json'),
      fetchJson('assets/metadata/vfx/vfx_manifest.json'),
      fetchJson('assets/metadata/ui/ui_layout.json'),
    ]);
    if (uiLayoutValue && typeof uiLayoutValue === 'object') bundle.uiLayout = uiLayoutValue as UiLayoutDefinition;
    const animationFiles = [...(manifest?.animationFiles ?? [])];
    const portraitAnimationFiles = new Set<string>();
    const addCatalogAtlases = (value: unknown, role: AssetManifestEntry['role'], field: 'atlases' | 'portraits', namespace = ''): void => {
      if (!value || typeof value !== 'object') return;
      const catalog = value as AssetCatalog;
      if (catalog.schemaVersion !== 1) {
        assetErrors.push(`Asset catalog did not match schema v1: ${field}`);
        return;
      }
      for (const entry of Object.values(catalog[field] ?? {})) {
        if (!entry.assetKey || !entry.imagePath || !entry.atlasPath) continue;
        const assetKey = `${namespace}${entry.assetKey}`;
        bundle.assets.push({ assetKey, kind: 'atlas', path: entry.imagePath, atlasPath: entry.atlasPath, role });
        if (entry.metadataPath) {
          animationFiles.push(entry.metadataPath);
          if (role === 'portrait') portraitAnimationFiles.add(entry.metadataPath);
        }
      }
    };
    addCatalogAtlases(uiCatalog, 'ui', 'atlases');
    addCatalogAtlases(itemCatalog, 'item', 'atlases');
    addCatalogAtlases(portraitCatalog, 'portrait', 'portraits', 'portrait_');
    addCatalogAtlases(environmentCatalog, 'environment', 'atlases');
    addCatalogAtlases(vfxCatalog, 'environment', 'atlases');
    const audioCatalog = await fetchJson('assets/metadata/audio/audio_manifest.json');
    if (audioCatalog && typeof audioCatalog === 'object') {
      const catalog = audioCatalog as { schemaVersion?: number; files?: string[] };
      if (catalog.schemaVersion === 1) {
        for (const path of catalog.files ?? []) {
          if (!path) continue;
          const value = await fetchJson(path);
          const records = recordsFrom(value).filter((item): item is AudioRecord => {
            if (!item || typeof item !== 'object') return false;
            const record = item as Partial<AudioRecord>;
            return typeof record.assetId === 'string' && typeof record.kind === 'string' && typeof record.volume === 'number';
          });
          bundle.audio.push(...records);
        }
      }
    }
    const assetRoles: Record<string, NonNullable<AssetManifestEntry['role']>> = {
      characters: 'actor', enemies: 'enemy', environment: 'environment', vfx: 'environment', audio: 'audio',
    };
    for (const asset of manifest?.assets ?? []) {
      if (!asset.assetKey || !asset.path) continue;
      const firstFolder = asset.path.replace(/^\/+/, '').split('/')[1] ?? '';
      bundle.assets.push({ ...asset, role: asset.role ?? assetRoles[firstFolder] });
    }
    const uniqueAssets = new Map<string, AssetManifestEntry>();
    for (const asset of bundle.assets) uniqueAssets.set(asset.assetKey, asset);
    bundle.assets = [...uniqueAssets.values()];

    for (const path of new Set(animationFiles)) {
      const document = await fetchJson(path);
      bundle.animations.push(...recordsFrom(document).filter((item): item is AnimationRecord => {
        if (!item || typeof item !== 'object') return false;
        const record = item as Partial<AnimationRecord>;
        return typeof record.entityId === 'string' && typeof record.state === 'string' && Array.isArray(record.frames) && typeof record.durationMs === 'number';
      }).map((record) => portraitAnimationFiles.has(path) ? { ...record, entityId: `portrait_${record.entityId}` } : record));
    }
    for (const path of manifest?.audioMetadataFiles ?? []) {
      const document = await fetchJson(path);
      bundle.audio.push(...recordsFrom(document).filter((item): item is AudioRecord => {
        if (!item || typeof item !== 'object') return false;
        const record = item as Partial<AudioRecord>;
        return typeof record.assetId === 'string' && typeof record.kind === 'string' && typeof record.volume === 'number';
      }));
    }

    return { bundle, assetErrors, usedFallback: loadedDocuments === 0 };
  }
}

