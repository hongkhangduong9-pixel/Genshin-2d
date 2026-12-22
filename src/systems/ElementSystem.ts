import type { Element } from '../core/model';

export type ReactionName = 'Melt' | 'Vaporize' | 'Freeze' | 'Overload' | 'Electro-Charged' | 'Superconduct' | 'Swirl' | 'Crystallize';

export interface ReactionResult {
  name: ReactionName;
  multiplier: number;
  radius: number;
  durationMs: number;
  push: number;
}

const pairs: Partial<Record<Element, Partial<Record<Element, ReactionResult>>>> = {
  Pyro: {
    Cryo: { name: 'Melt', multiplier: 2, radius: 56, durationMs: 100, push: 0 },
    Hydro: { name: 'Vaporize', multiplier: 1.8, radius: 50, durationMs: 90, push: 14 },
    Electro: { name: 'Overload', multiplier: 1.5, radius: 105, durationMs: 90, push: 82 },
  },
  Hydro: {
    Pyro: { name: 'Vaporize', multiplier: 1.5, radius: 50, durationMs: 90, push: 14 },
    Cryo: { name: 'Freeze', multiplier: 1.1, radius: 40, durationMs: 1800, push: 0 },
    Electro: { name: 'Electro-Charged', multiplier: 1.35, radius: 90, durationMs: 280, push: 0 },
  },
  Cryo: {
    Pyro: { name: 'Melt', multiplier: 1.5, radius: 56, durationMs: 100, push: 0 },
    Hydro: { name: 'Freeze', multiplier: 1, radius: 40, durationMs: 1500, push: 0 },
    Electro: { name: 'Superconduct', multiplier: 1.4, radius: 105, durationMs: 100, push: 12 },
  },
  Electro: {
    Pyro: { name: 'Overload', multiplier: 1.5, radius: 105, durationMs: 90, push: 82 },
    Hydro: { name: 'Electro-Charged', multiplier: 1.35, radius: 90, durationMs: 280, push: 0 },
    Cryo: { name: 'Superconduct', multiplier: 1.4, radius: 105, durationMs: 100, push: 12 },
  },
};

export class ElementSystem {
  public react(incoming: Element, aura?: Element): ReactionResult | undefined {
    if (!aura || aura === incoming) return undefined;
    if (incoming === 'Anemo' || aura === 'Anemo') return { name: 'Swirl', multiplier: 1.25, radius: 115, durationMs: 160, push: 18 };
    if (incoming === 'Geo' || aura === 'Geo') return { name: 'Crystallize', multiplier: 1.15, radius: 64, durationMs: 5000, push: 0 };
    return pairs[incoming]?.[aura];
  }
}

