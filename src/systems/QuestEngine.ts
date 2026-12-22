import type { ContentBundle, ObjectiveType, QuestDefinition, QuestStep, RuntimeEvent, SaveData } from '../core/model';

export interface QuestProgressChange {
  message: string;
  completedQuest?: QuestDefinition;
  completedStep?: QuestStep;
  rankUp?: boolean;
}

export class QuestEngine {
  private escapeRemaining = 0;

  public constructor(private readonly content: ContentBundle, private readonly save: SaveData) {
    this.ensureCurrentQuest();
  }

  public get currentQuest(): QuestDefinition | undefined {
    return this.content.quests.find((quest) => quest.questId === this.save.questId);
  }

  public get currentStep(): QuestStep | undefined {
    return this.currentQuest?.steps[this.save.stepIndex];
  }

  public get state(): SaveData['questState'] {
    return this.gated ? 'LOCKED' : this.save.questState === 'LOCKED' ? 'AVAILABLE' : this.save.questState;
  }

  public get stepLabel(): string {
    const step = this.currentStep;
    return step ? step.description : 'Explore, open chests and activate Waypoints to raise Adventure Rank.';
  }

  public get stepIndex(): number {
    return this.save.stepIndex;
  }

  public get totalSteps(): number {
    return this.currentQuest?.steps.length ?? 0;
  }

  public get escapeSeconds(): number {
    return Math.max(0, this.escapeRemaining);
  }

  public get gated(): boolean {
    const required = this.currentQuest?.requiredAdventureRank ?? 0;
    return required > this.save.adventureRank && !this.save.flags['player.system.ar_gate_bypassed'];
  }

  public progress(event: RuntimeEvent): QuestProgressChange | undefined {
    const quest = this.currentQuest;
    const step = this.currentStep;
    if (!quest || !step || this.gated || event.type !== step.objectiveType) return undefined;
    const target = this.targetFor(step);
    if (target && event.targetId !== target) return undefined;
    if (step.objectiveType === 'TIME_WINDOW') return undefined;

    const needed = step.requiredCount ?? 1;
    this.save.questState = 'ACTIVE';
    this.save.stepProgress += Math.max(1, event.count ?? 1);
    if (this.save.stepProgress < needed) {
      this.save.questState = 'STEP_IN_PROGRESS';
      return { message: `${step.description} (${this.save.stepProgress}/${needed})` };
    }
    return this.completeStep(quest, step);
  }

  public update(deltaMs: number): QuestProgressChange | undefined {
    const step = this.currentStep;
    if (!step || this.gated) return undefined;
    if (this.save.questState === 'LOCKED') this.save.questState = 'AVAILABLE';
    if (step.objectiveType === 'TIME_WINDOW') {
      const hour = Math.floor(this.save.timeMinutes / 60) % 24;
      const start = step.timeStartHour ?? 0;
      const end = step.timeEndHour ?? 24;
      if (start <= end ? hour >= start && hour <= end : hour >= start || hour <= end) {
        return this.completeStep(this.currentQuest!, step);
      }
    }
    if (step.objectiveType === 'ESCAPE_TIMER') {
      if (!this.escapeRemaining) this.escapeRemaining = step.durationSeconds ?? 50;
      this.escapeRemaining -= deltaMs / 1000;
      if (this.escapeRemaining <= 0) {
        this.escapeRemaining = step.durationSeconds ?? 50;
        return { message: 'Escape route missed. The 50-second chase begins again.' };
      }
    }
    if (step.objectiveType === 'STEALTH_ZONE' && this.save.flags['player.system.stealth_clear']) {
      this.save.flags['player.system.stealth_clear'] = false;
      return this.completeStep(this.currentQuest!, step);
    }
    return undefined;
  }

  public bypassAdventureRankGate(): string {
    this.save.flags['player.system.ar_gate_bypassed'] = !this.save.flags['player.system.ar_gate_bypassed'];
    this.save.questState = this.gated ? 'LOCKED' : 'AVAILABLE';
    return this.save.flags['player.system.ar_gate_bypassed'] ? 'Adventure Rank gates bypassed for this save.' : 'Adventure Rank gates restored.';
  }

  public getGateText(): string | undefined {
    const required = this.currentQuest?.requiredAdventureRank;
    return this.gated && required ? `Adventure Rank ${required} required · explore, open chests or press F9` : undefined;
  }

  public toSummary(): string {
    const quest = this.currentQuest;
    return quest ? `${quest.displayName} · ${Math.min(this.save.stepIndex + 1, quest.steps.length)}/${quest.steps.length}` : 'All available story chapters complete';
  }

  private ensureCurrentQuest(): void {
    if (this.currentQuest) return;
    const next = this.content.quests.find((quest) => !this.save.completedQuestIds.includes(quest.questId));
    if (next) {
      this.save.questId = next.questId;
      this.save.questState = next.requiredAdventureRank && next.requiredAdventureRank > this.save.adventureRank && !this.save.flags['player.system.ar_gate_bypassed'] ? 'LOCKED' : 'AVAILABLE';
      this.save.stepIndex = 0;
      this.save.stepProgress = 0;
    }
  }

  private targetFor(step: QuestStep): string | undefined {
    switch (step.objectiveType) {
      case 'GO_TO_ZONE': return step.targetZoneId;
      case 'TALK_NPC':
      case 'NEGOTIATE_CHOICE': return step.targetNpcId;
      case 'ELEMENTAL_SIGHT_TRACK':
      case 'INTERACT_PROP':
      case 'STEALTH_ZONE':
      case 'ENTER_DOMAIN':
      case 'PUZZLE_SEQUENCE':
      case 'SING_INTERACT': return step.targetPropId ?? step.targetZoneId;
      case 'KILL_TARGET':
      case 'BOSS_ENCOUNTER': return step.targetEnemyId;
      case 'COLLECT_ITEM':
      case 'SUBMIT_ITEM':
      case 'COOK_ITEM':
      case 'CRAFT_ITEM': return step.targetItemId;
      case 'ESCAPE_TIMER': return step.targetPropId ?? step.targetZoneId;
      case 'TIME_WINDOW': return undefined;
    }
  }

  private completeStep(quest: QuestDefinition, step: QuestStep): QuestProgressChange {
    if (step.completionFlag) this.save.flags[step.completionFlag] = true;
    this.save.flags[`quest.${quest.questId}.${step.stepId}_complete`] = true;
    const oldRank = this.save.adventureRank;
    this.save.adventureXp += this.storyXpReward(quest);
    while (this.save.adventureXp >= this.save.adventureRank * 100 && this.save.adventureRank < 60) {
      this.save.adventureXp -= this.save.adventureRank * 100;
      this.save.adventureRank += 1;
    }
    this.save.stepProgress = 0;
    this.save.stepIndex += 1;
    this.save.questState = 'ACTIVE';
    this.escapeRemaining = 0;
    const rankUp = this.save.adventureRank > oldRank;
    if (this.save.stepIndex >= quest.steps.length) {
      this.save.completedQuestIds.push(quest.questId);
      this.save.questState = 'COMPLETED';
      const index = this.content.quests.findIndex((item) => item.questId === quest.questId);
      const next = this.content.quests[index + 1];
      this.save.questId = next?.questId ?? quest.questId;
      this.save.stepIndex = next ? 0 : quest.steps.length;
      if (next) this.save.questState = this.gated ? 'LOCKED' : 'AVAILABLE';
      return {
        message: next ? `Chapter complete: ${quest.displayName}. Next: ${next.displayName}.` : `Story complete: ${quest.displayName}.`,
        completedQuest: quest,
        completedStep: step,
        rankUp,
      };
    }
    return { message: `Objective complete: ${step.description}`, completedStep: step, rankUp };
  }

  private storyXpReward(quest: QuestDefinition): number {
    if (this.save.flags['player.system.ar_gate_bypassed']) return 55;
    const questIndex = this.content.quests.findIndex((item) => item.questId === quest.questId);
    if (questIndex < 0) return 55;
    const gateIndex = this.content.quests.findIndex((item, index) => index > questIndex && (item.requiredAdventureRank ?? 0) > this.save.adventureRank);
    if (gateIndex < 0) return 55;

    const targetRank = this.content.quests[gateIndex]?.requiredAdventureRank ?? 0;
    let stepsUntilGate = quest.steps.length - this.save.stepIndex;
    for (let index = questIndex + 1; index < gateIndex; index += 1) {
      stepsUntilGate += this.content.quests[index]?.steps.length ?? 0;
    }
    if (targetRank <= 0 || stepsUntilGate <= 0) return 55;

    const progressAtRank = (rank: number): number => 50 * rank * (rank - 1);
    const currentProgress = progressAtRank(this.save.adventureRank) + this.save.adventureXp;
    const missingProgress = progressAtRank(targetRank) - currentProgress;
    if (missingProgress <= 0) return 55;
    return Math.floor(missingProgress / stepsUntilGate);
  }
}

export function objectiveMatches(type: ObjectiveType, expected: ObjectiveType): boolean {
  return type === expected;
}

