import type { Element, QuestStep } from '../core/model';

export interface PuzzleResult {
  accepted: boolean;
  complete: boolean;
  progress: number;
  total: number;
  message: string;
}

const sequences: Record<string, Element[]> = {
  temple_falcon_seal: ['Pyro', 'Anemo'],
  temple_wolf_seal: ['Cryo', 'Pyro'],
  temple_lion_seal: ['Electro', 'Pyro'],
  light_actuator: ['Anemo', 'Geo', 'Anemo'],
  cloud_retainer_puzzle: ['Pyro', 'Pyro', 'Anemo', 'Pyro', 'Pyro'],
  teapot_domain: ['Geo', 'Anemo', 'Geo', 'Anemo'],
  anemo_pinwheel: ['Anemo'],
};

export class PuzzleSystem {
  private readonly progressById = new Map<string, number>();
  private readonly rotationById = new Map<string, number>();
  private readonly stonesById = new Map<string, number>();

  public feed(propId: string, element: Element, questStep?: QuestStep): PuzzleResult {
    const sequence = questStep?.targetPropId === propId ? questStep.sequence : sequences[propId];
    if (!sequence?.length) return { accepted: false, complete: false, progress: 0, total: 0, message: 'This mechanism needs a different interaction.' };
    const progress = this.progressById.get(propId) ?? 0;
    const expected = sequence[progress];
    if (element !== expected) {
      this.progressById.set(propId, 0);
      return { accepted: false, complete: false, progress: 0, total: sequence.length, message: `The seal resets. Its first resonance is ${sequence[0]}.` };
    }
    const next = progress + 1;
    this.progressById.set(propId, next === sequence.length ? 0 : next);
    return {
      accepted: true,
      complete: next === sequence.length,
      progress: next,
      total: sequence.length,
      message: next === sequence.length ? 'Puzzle complete. A chest or wind current appears.' : `Resonance ${next}/${sequence.length}`,
    };
  }

  public rotateBridge(propId: string): number {
    const rotation = ((this.rotationById.get(propId) ?? 0) + 1) % 4;
    this.rotationById.set(propId, rotation);
    return rotation;
  }

  public crossDisappearingStone(propId: string, holdingSprint: boolean): { crossed: boolean; finished: boolean; nextStone: number } {
    const nextStone = this.stonesById.get(propId) ?? 0;
    if (!holdingSprint) return { crossed: false, finished: false, nextStone };
    const advanced = nextStone + 1;
    this.stonesById.set(propId, advanced >= 4 ? 0 : advanced);
    return { crossed: true, finished: advanced >= 4, nextStone: advanced };
  }
}

