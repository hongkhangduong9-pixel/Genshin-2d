import { Capacitor } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';
import type { SaveData } from '../core/model';

const STORAGE_KEY = 'genshin_2d_pixel_save_v1';

export function newSave(): SaveData {
  return {
    schemaVersion: 1, version: 1, zoneId: 'starfell_beach', x: 238, y: 365,
    hp: 100, maxHp: 100, stamina: 100, energy: 0, adventureRank: 1, adventureXp: 0, mora: 2400,
    party: ['traveler', 'amber', 'kaeya', 'lisa'], roster: ['traveler', 'amber', 'kaeya', 'lisa'], partyIndex: 0, travelerElement: 'Anemo',
    inventory: { sweet_flower: 3, mushroom: 2, wheat: 2, meat: 2, noctilucous_jade: 0 },
    flags: {}, activatedWaypoints: [], openedChests: [], completedQuestIds: [],
    questId: 'prologue_act_i', questState: 'AVAILABLE', stepIndex: 0, stepProgress: 0, timeMinutes: 8 * 60, savedAt: Date.now(),
  };
}

function normalizeSave(candidate: unknown): SaveData {
  const fallback = newSave();
  if (!candidate || typeof candidate !== 'object') return fallback;
  const value = candidate as Partial<SaveData>;
  if (value.schemaVersion !== 1) return fallback;
  return {
    ...fallback,
    ...value,
    inventory: { ...fallback.inventory, ...(value.inventory ?? {}) },
    flags: { ...fallback.flags, ...(value.flags ?? {}) },
    activatedWaypoints: Array.isArray(value.activatedWaypoints) ? value.activatedWaypoints : [],
    openedChests: Array.isArray(value.openedChests) ? value.openedChests : [],
    completedQuestIds: Array.isArray(value.completedQuestIds) ? value.completedQuestIds : [],
    party: Array.isArray(value.party) && value.party.length ? value.party.slice(0, 4) : fallback.party,
    roster: Array.isArray(value.roster) && value.roster.length ? [...new Set(value.roster)] : fallback.roster,
  };
}

export class SaveStore {
  public async load(): Promise<SaveData> {
    try {
      const serialized = Capacitor.isNativePlatform()
        ? (await Preferences.get({ key: STORAGE_KEY })).value
        : localStorage.getItem(STORAGE_KEY);
      return serialized ? normalizeSave(JSON.parse(serialized) as unknown) : newSave();
    } catch (error) {
      console.warn('Save load failed; starting with a new expedition.', error);
      return newSave();
    }
  }

  public async save(state: SaveData): Promise<void> {
    const payload = JSON.stringify({ ...state, savedAt: Date.now() });
    if (Capacitor.isNativePlatform()) await Preferences.set({ key: STORAGE_KEY, value: payload });
    else localStorage.setItem(STORAGE_KEY, payload);
  }

  public async clear(): Promise<void> {
    if (Capacitor.isNativePlatform()) await Preferences.remove({ key: STORAGE_KEY });
    else localStorage.removeItem(STORAGE_KEY);
  }
}

