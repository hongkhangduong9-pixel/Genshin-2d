import type { Element, EnemyDefinition } from '../core/model';
import type { ReactionResult } from '../systems/ElementSystem';

export type EnemyMode = 'approach' | 'telegraph' | 'attack' | 'recover' | 'frozen' | 'defeated';
export type BossAttackPattern =
  | 'ring'
  | 'dvalin_breath'
  | 'dvalin_corrupt_breath'
  | 'childe_hydro_lance'
  | 'childe_electro_dash'
  | 'childe_foul_cross'
  | 'osial_water_column'
  | 'osial_tidal_wave'
  | 'osial_three_heads';

export interface EnemyActor {
  actorId: string;
  definition: EnemyDefinition;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  element?: Element;
  aura?: Element;
  phase: number;
  phaseCount: number;
  mode: EnemyMode;
  modeSeconds: number;
  attackCooldown: number;
  frozenSeconds: number;
  weakPointOpen: boolean;
  weakPointSeconds: number;
  attackPattern: BossAttackPattern;
  targetX: number;
  targetY: number;
}

export interface EnemyAttack {
  radius: number;
  damage: number;
  pattern: BossAttackPattern;
  fromX: number;
  fromY: number;
  targetX: number;
  targetY: number;
}

export interface EnemyUpdate {
  attack?: EnemyAttack;
  phaseChanged?: boolean;
}

export interface DamageResult {
  damage: number;
  reaction?: ReactionResult;
  phaseChanged: boolean;
  defeated: boolean;
  weakPoint: boolean;
}

function isScriptedBoss(enemy: EnemyActor): boolean {
  return ['stormterror_dvalin', 'childe', 'osial'].includes(enemy.definition.enemyId);
}

function bossAttackPattern(enemy: EnemyActor): BossAttackPattern {
  const id = enemy.definition.enemyId;
  if (id === 'stormterror_dvalin') return enemy.phase === 1 ? 'dvalin_breath' : 'dvalin_corrupt_breath';
  if (id === 'childe') return enemy.phase === 1 ? 'childe_hydro_lance' : enemy.phase === 2 ? 'childe_electro_dash' : 'childe_foul_cross';
  return enemy.phase === 1 ? 'osial_water_column' : enemy.phase === 2 ? 'osial_tidal_wave' : 'osial_three_heads';
}

function bossTelegraphDuration(enemy: EnemyActor): number {
  if (enemy.definition.enemyId === 'stormterror_dvalin') return enemy.phase === 1 ? 1.25 : 1.05;
  if (enemy.definition.enemyId === 'childe') return enemy.phase === 3 ? 0.9 : 1.15;
  return enemy.phase === 3 ? 1.05 : 1.35;
}

function bossAttackCooldown(enemy: EnemyActor): number {
  if (enemy.definition.enemyId === 'stormterror_dvalin') return enemy.phase === 1 ? 2.8 : 2.1;
  if (enemy.definition.enemyId === 'childe') return [1.9, 1.55, 1.2][enemy.phase - 1] ?? 1.2;
  return [2.3, 1.85, 1.45][enemy.phase - 1] ?? 1.45;
}

export class EnemyActorFactory {
  private counter = 0;

  public create(definition: EnemyDefinition, x: number, y: number): EnemyActor {
    this.counter += 1;
    const maxHp = definition.maxHp ?? 60;
    return {
      actorId: `${definition.enemyId}_${this.counter}`,
      definition,
      x,
      y,
      hp: maxHp,
      maxHp,
      element: definition.element,
      aura: definition.element,
      phase: 1,
      phaseCount: definition.bossPhases ?? 1,
      mode: 'approach',
      modeSeconds: 0,
      attackCooldown: 1.2 + Math.random() * 1.4,
      frozenSeconds: 0,
      weakPointOpen: definition.enemyId === 'ruin_guard',
      weakPointSeconds: 0,
      attackPattern: 'ring',
      targetX: x,
      targetY: y,
    };
  }
}

export function updateEnemyActor(enemy: EnemyActor, player: { x: number; y: number }, deltaSeconds: number): EnemyUpdate {
  if (enemy.mode === 'defeated') return {};
  enemy.attackCooldown = Math.max(0, enemy.attackCooldown - deltaSeconds);
  if (enemy.weakPointSeconds > 0) {
    enemy.weakPointSeconds = Math.max(0, enemy.weakPointSeconds - deltaSeconds);
    if (!enemy.weakPointSeconds) enemy.weakPointOpen = false;
  }
  if (enemy.frozenSeconds > 0) {
    enemy.frozenSeconds = Math.max(0, enemy.frozenSeconds - deltaSeconds);
    enemy.mode = enemy.frozenSeconds > 0 ? 'frozen' : 'approach';
    return {};
  }
  enemy.modeSeconds -= deltaSeconds;
  if (isScriptedBoss(enemy)) return updateScriptedBoss(enemy, player);

  const distance = Math.hypot(player.x - enemy.x, player.y - enemy.y);
  if (enemy.mode === 'telegraph' && enemy.modeSeconds <= 0) {
    enemy.mode = 'recover';
    enemy.modeSeconds = 0.65;
    enemy.attackCooldown = Math.max(1.05, 2.25 - enemy.phase * 0.2);
    return {
      attack: {
        radius: 62,
        damage: enemy.definition.damage ?? 8,
        pattern: 'ring',
        fromX: enemy.x,
        fromY: enemy.y,
        targetX: player.x,
        targetY: player.y,
      },
    };
  }
  if (enemy.mode === 'recover' && enemy.modeSeconds <= 0) enemy.mode = 'approach';
  if (enemy.definition.enemyId === 'ruin_guard' && enemy.mode === 'recover' && enemy.modeSeconds < 0.4) enemy.weakPointOpen = true;
  if (enemy.mode === 'approach') {
    const targetDistance = enemy.definition.bossPhases ? 150 : 44;
    if (distance > targetDistance) {
      const speed = enemy.definition.bossPhases ? 58 : 78;
      enemy.x += ((player.x - enemy.x) / Math.max(1, distance)) * speed * deltaSeconds;
      enemy.y += ((player.y - enemy.y) / Math.max(1, distance)) * speed * deltaSeconds;
      enemy.x = Math.max(50, Math.min(1230, enemy.x));
      enemy.y = Math.max(115, Math.min(650, enemy.y));
    } else if (enemy.attackCooldown <= 0) {
      enemy.mode = 'telegraph';
      enemy.modeSeconds = enemy.definition.bossPhases ? 1 : 0.7;
      enemy.attackPattern = 'ring';
      enemy.targetX = player.x;
      enemy.targetY = player.y;
    }
  }
  return {};
}

function updateScriptedBoss(enemy: EnemyActor, player: { x: number; y: number }): EnemyUpdate {
  const id = enemy.definition.enemyId;
  if (enemy.mode === 'telegraph' && enemy.modeSeconds <= 0) {
    const fromX = enemy.x;
    const fromY = enemy.y;
    const pattern = enemy.attackPattern;
    enemy.mode = 'recover';
    enemy.modeSeconds = id === 'stormterror_dvalin' ? 0.75 : 0.55;
    enemy.attackCooldown = bossAttackCooldown(enemy);
    if (id === 'stormterror_dvalin') {
      enemy.weakPointOpen = true;
      enemy.weakPointSeconds = enemy.phase === 1 ? 2.8 : 2.3;
    }
    return {
      attack: {
        pattern,
        radius: id === 'stormterror_dvalin' ? (enemy.phase === 1 ? 110 : 135) : id === 'osial' ? 80 : 66,
        damage: (enemy.definition.damage ?? 8) + (enemy.phase - 1) * 3,
        fromX,
        fromY,
        targetX: enemy.targetX,
        targetY: enemy.targetY,
      },
    };
  }
  if (enemy.mode === 'recover' && enemy.modeSeconds <= 0) enemy.mode = 'approach';
  if (enemy.mode !== 'approach' || enemy.attackCooldown > 0) return {};

  const distance = Math.hypot(player.x - enemy.x, player.y - enemy.y);
  if (id === 'childe') {
    const dx = (player.x - enemy.x) / Math.max(1, distance);
    const dy = (player.y - enemy.y) / Math.max(1, distance);
    if (distance > 280) { enemy.x += dx * 34; enemy.y += dy * 34; }
    else if (distance < 150) { enemy.x -= dx * 48; enemy.y -= dy * 48; }
  }
  enemy.targetX = player.x;
  enemy.targetY = player.y;
  enemy.attackPattern = bossAttackPattern(enemy);
  enemy.mode = 'telegraph';
  enemy.modeSeconds = bossTelegraphDuration(enemy);
  return {};
}

export function damageEnemy(enemy: EnemyActor, damage: number, incoming: Element, reaction?: ReactionResult, playerPosition?: { x: number; y: number }, playerFacing?: { x: number; y: number }): DamageResult {
  const towardEnemyX = enemy.x - (playerPosition?.x ?? 0);
  const towardEnemyY = enemy.y - (playerPosition?.y ?? 0);
  const facingDot = playerFacing ? ((towardEnemyX * playerFacing.x + towardEnemyY * playerFacing.y) / Math.max(1, Math.hypot(towardEnemyX, towardEnemyY))) : 0;
  const weakPoint = enemy.weakPointOpen && facingDot > 0.55;
  const armor = enemy.definition.enemyId === 'stormterror_dvalin' && !weakPoint ? 0.22 : 1;
  const applied = Math.max(1, Math.round(damage * armor * (weakPoint ? 1.8 : 1) * (reaction?.multiplier ?? 1)));
  if (reaction?.name === 'Freeze') {
    enemy.frozenSeconds = 1.35;
    enemy.mode = 'frozen';
  }
  if (enemy.weakPointOpen && enemy.definition.enemyId === 'ruin_guard') {
    enemy.weakPointOpen = false;
    enemy.frozenSeconds = weakPoint ? 1.2 : 0.25;
  }
  if (weakPoint && enemy.definition.enemyId === 'stormterror_dvalin') {
    enemy.weakPointOpen = false;
    enemy.weakPointSeconds = 0;
  }
  enemy.aura = incoming;
  enemy.hp -= applied;
  let phaseChanged = false;
  if (enemy.hp <= 0) {
    if (enemy.phase < enemy.phaseCount) {
      enemy.phase += 1;
      enemy.maxHp = Math.round((enemy.definition.maxHp ?? 60) * (enemy.definition.enemyId === 'osial' ? 0.72 : 0.62));
      enemy.hp = enemy.maxHp;
      enemy.element = enemy.definition.enemyId === 'childe' ? (enemy.phase === 1 ? 'Hydro' : 'Electro') : enemy.definition.element;
      enemy.aura = undefined;
      enemy.weakPointOpen = false;
      enemy.weakPointSeconds = 0;
      enemy.mode = 'recover';
      enemy.modeSeconds = 1.35;
      enemy.attackCooldown = 1.6;
      phaseChanged = true;
    } else {
      enemy.mode = 'defeated';
    }
  }
  return { damage: applied, reaction, phaseChanged, defeated: enemy.mode === 'defeated', weakPoint };
}
