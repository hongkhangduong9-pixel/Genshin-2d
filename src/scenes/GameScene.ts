import Phaser from 'phaser';
import type { ContentBundle, Element, PropDefinition, QuestStep, SaveData } from '../core/model';
import { ElementSystem } from '../systems/ElementSystem';
import { QuestEngine } from '../systems/QuestEngine';
import { SaveStore } from '../systems/SaveStore';
import { StealthSystem, type GuardSensor } from '../systems/StealthSystem';
import { WorldClock } from '../systems/WorldClock';
import { PuzzleSystem } from '../systems/PuzzleSystem';
import { AudioSystem } from '../systems/AudioSystem';
import { EnemyActorFactory, damageEnemy, updateEnemyActor, type EnemyActor, type EnemyAttack } from '../entities/EnemyActor';
import { TouchControls } from '../ui/TouchControls';

interface GameSceneData {
  content: ContentBundle;
  save: SaveData;
  usingFallback: boolean;
}

interface RuntimeProp {
  definition: PropDefinition;
  x: number;
  y: number;
  visual: Phaser.GameObjects.Container;
}

interface EnemyView {
  sprite: Phaser.GameObjects.Sprite;
  telegraph: Phaser.GameObjects.Graphics;
  hpBar: Phaser.GameObjects.Graphics;
  name: Phaser.GameObjects.Text;
}

interface BossHazard {
  x: number;
  y: number;
  radius: number;
  warningSeconds: number;
  lifetimeSeconds: number;
  damage: number;
  triggered: boolean;
  graphic: Phaser.GameObjects.Graphics;
}

type ModalKind = 'dialog' | 'map' | 'inventory' | 'menu' | 'cook' | 'craft' | 'shop' | 'message';

const ELEMENT_BY_CHARACTER: Record<string, Element> = {
  amber: 'Pyro', kaeya: 'Cryo', lisa: 'Electro', barbara: 'Hydro', diluc: 'Pyro',
};

const CHARACTER_COLORS: Record<string, [string, string, string]> = {
  traveler: ['#d8c899', '#789b75', '#43595c'], amber: ['#d77a49', '#e7bd68', '#60464a'],
  kaeya: ['#7b9eb4', '#e5d6a0', '#3f5568'], lisa: ['#90669f', '#d4b76d', '#533e5c'],
  barbara: ['#6eacc2', '#f4e9ce', '#4c667b'], diluc: ['#b75845', '#d7a95e', '#493b48'],
};

const PROP_COLORS: Record<RuntimeProp['definition']['kind'], number> = {
  npc: 0xd8c899, waypoint: 0x70c7d1, statue: 0xc9d8cf, chest: 0xe0b44e,
  domain: 0x9276ba, puzzle: 0x72a4cf, cookpot: 0xd88954, crafting: 0xc49d62,
  shop: 0xd6ad54, lyre: 0x83b88f, exit: 0xa7c585, collectible: 0xb9d88a, ballista: 0xd3a45e, generic: 0x90b882,
};

const TILE_SIZE = 32;
const DESIGN_HEIGHT = 720;

export class GameScene extends Phaser.Scene {
  private content!: ContentBundle;
  private save!: SaveData;
  private quest!: QuestEngine;
  private clock!: WorldClock;
  private readonly saveStore = new SaveStore();
  private readonly elementSystem = new ElementSystem();
  private readonly puzzleSystem = new PuzzleSystem();
  private readonly stealth = new StealthSystem();
  private readonly enemyFactory = new EnemyActorFactory();
  private audio!: AudioSystem;
  private enemyActors: EnemyActor[] = [];
  private enemyViews = new Map<string, EnemyView>();
  private bossHazards: BossHazard[] = [];
  private readonly ballistaShots = new Set<string>();
  private ballistaCooldownUntil = 0;
  private props: RuntimeProp[] = [];
  private worldObjects: Phaser.GameObjects.GameObject[] = [];
  private player!: Phaser.GameObjects.Sprite;
  private touch!: TouchControls;
  private keys: Record<string, Phaser.Input.Keyboard.Key> = {};
  private readonly moveInput = new Phaser.Math.Vector2();
  private facing = new Phaser.Math.Vector2(0, 1);
  private moveAnimationTime = 0;
  private attackCombo = 0;
  private lastAttackAt = 0;
  private actionAnimationUntil = 0;
  private saveTimer = 0;
  private heldSkillStart = 0;
  private skillWasDown = false;
  private skillCooldown = 0;
  private burstCooldown = 0;
  private invulnerableUntil = 0;
  private hitStopUntil = 0;
  private crystalShieldUntil = 0;
  private isCrouching = false;
  private isGliding = false;
  private isClimbing = false;
  private drownTimer = 0;
  private sightActive = false;
  private modalKind?: ModalKind;
  private modalObjects: Phaser.GameObjects.GameObject[] = [];
  private modalChoiceLabels: Phaser.GameObjects.Text[] = [];
  private modalChoices: string[] = [];
  private modalChoiceIndex = 0;
  private modalCallback?: (index: number) => void;
  private toast?: Phaser.GameObjects.Text;
  private toastUntil = 0;
  private zoneTitle!: Phaser.GameObjects.Text;
  private questTitle!: Phaser.GameObjects.Text;
  private questDescription!: Phaser.GameObjects.Text;
  private statusText!: Phaser.GameObjects.Text;
  private promptText!: Phaser.GameObjects.Text;
  private hpText!: Phaser.GameObjects.Text;
  private staminaText!: Phaser.GameObjects.Text;
  private energyText!: Phaser.GameObjects.Text;
  private timeText!: Phaser.GameObjects.Text;
  private rankText!: Phaser.GameObjects.Text;
  private enemyHudText!: Phaser.GameObjects.Text;
  private sightTint!: Phaser.GameObjects.Rectangle;
  private minimapMarker?: Phaser.GameObjects.Image;
  private minimapZoneId?: string;
  private questCollapsed = false;
  private bossHudGraphics?: Phaser.GameObjects.Graphics;
  private bossHudPanel?: Phaser.GameObjects.GameObject;
  private vitalsHudPanel?: Phaser.GameObjects.GameObject;
  private contextHudPanel?: Phaser.GameObjects.GameObject;
  private questCollapseButton?: Phaser.GameObjects.Image;
  private eventLog: string[] = [];
  private guardSensors: GuardSensor[] = [];
  private guardGraphics?: Phaser.GameObjects.Graphics;
  private stealthClearSeconds = 0;
  private detected: boolean = false;
  private usingFallback = true;
  private pendingSave = false;

  public constructor() {
    super('GameScene');
  }

  public init(data: GameSceneData): void {
    this.content = data.content;
    this.save = data.save;
    this.audio = new AudioSystem(this, this.content);
    this.usingFallback = data.usingFallback;
    this.quest = new QuestEngine(this.content, this.save);
    this.clock = new WorldClock(this.save);
  }

  public create(): void {
    this.cameras.main.setBounds(0, 0, this.mapPixelWidth(), this.viewHeight());
    this.registerAuthoredAnimations();
    this.createActorTextures();
    this.createHud();
    this.createTouchControls();
    this.bindKeys();
    this.renderZone(true);
    this.audio.startRegion(this.currentZone.regionId);
    this.syncUnlockedPartyMembers();
    this.sightTint = this.add.rectangle(this.viewWidth() / 2, this.viewHeight() / 2, this.viewWidth(), this.viewHeight(), 0x5ac282, 0.12).setDepth(800).setScrollFactor(0).setVisible(false);
    this.toast = this.add.text(this.viewWidth() / 2, 127, '', {
      fontFamily: 'monospace', fontSize: '18px', color: '#fff2c9', backgroundColor: '#172b32dd',
      padding: { x: 12, y: 7 }, align: 'center',
    }).setOrigin(0.5).setDepth(850).setScrollFactor(0).setVisible(false);
    const initial = this.quest.progress({ type: 'GO_TO_ZONE', targetId: this.save.zoneId });
    if (initial) this.showToast(initial.message);
    if (this.usingFallback) this.eventLog.unshift('Procedural world active · waiting for shared data manifest');
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off(Phaser.Scale.Events.RESIZE, this.onViewportResize, this);
      this.touch?.destroy();
      this.audio?.stop();
      void this.saveNow();
    });
    this.scale.on(Phaser.Scale.Events.RESIZE, this.onViewportResize, this);
  }

  public update(_time: number, deltaMs: number): void {
    if (Date.now() < this.hitStopUntil) {
      this.updateHud();
      return;
    }
    this.clock.update(deltaMs);
    this.skillCooldown = Math.max(0, this.skillCooldown - deltaMs / 1000);
    this.burstCooldown = Math.max(0, this.burstCooldown - deltaMs / 1000);
    this.readInput();
    this.movePlayer(deltaMs);
    this.updateEnemies(deltaMs);
    this.updateStealth(deltaMs);
    const questChange = this.quest.update(deltaMs);
    if (questChange) this.onQuestChange(questChange.message, questChange.rankUp ?? false);
    this.saveTimer += deltaMs;
    if (this.saveTimer >= 12000 || this.pendingSave) {
      this.saveTimer = 0;
      this.pendingSave = false;
      void this.saveNow();
    }
    if (this.toast?.visible && Date.now() > this.toastUntil) this.toast.setVisible(false);
    this.updateHud();
  }

  private registerAuthoredAnimations(): void {
    for (const animation of this.content.animations) {
      if (!animation.frames.length) continue;
      const textureKey = this.textures.exists(animation.entityId)
        ? animation.entityId
        : this.atlasKeyForFrame(animation.frames[0]!);
      if (!textureKey) continue;
      const key = `${animation.entityId}_${animation.state}_${animation.direction}`;
      if (this.anims.exists(key)) continue;
      try {
        this.anims.create({
          key,
          frames: animation.frames.map((frame) => ({ key: textureKey, frame })),
          frameRate: Math.max(1, 1000 / animation.durationMs),
          repeat: animation.loop ? -1 : 0,
        });
      } catch (error) {
        console.warn(`Could not register animation ${key}`, error);
      }
    }
  }

  private atlasKeyForFrame(frameKey: string): string | undefined {
    const asset = this.content.assets.find((entry) => {
      if (entry.kind !== 'atlas' || !this.textures.exists(entry.assetKey)) return false;
      try {
        return this.textures.get(entry.assetKey).has(frameKey);
      } catch {
        return false;
      }
    });
    return asset?.assetKey;
  }

  private addAnimatedAtlasSprite(entityId: string, state: string, x: number, y: number, width: number, height: number, depth: number): Phaser.GameObjects.Sprite | undefined {
    const animation = this.content.animations.find((entry) => entry.entityId === entityId && entry.state === state);
    const frame = animation?.frames[0] ?? `${entityId}_00`;
    const textureKey = this.atlasKeyForFrame(frame);
    if (!textureKey) return undefined;
    const sprite = this.add.sprite(x, y, textureKey, frame).setDisplaySize(width, height).setDepth(depth);
    this.worldObjects.push(sprite);
    const animationKey = animation ? `${animation.entityId}_${animation.state}_${animation.direction}` : undefined;
    if (animationKey && this.anims.exists(animationKey)) sprite.play(animationKey);
    return sprite;
  }

  private addAtlasImage(frameKey: string, x: number, y: number, width: number, height: number, depth: number): Phaser.GameObjects.Image | undefined {
    const textureKey = this.atlasKeyForFrame(frameKey);
    if (!textureKey) return undefined;
    const image = this.add.image(x, y, textureKey, frameKey).setDisplaySize(width, height).setDepth(depth);
    this.worldObjects.push(image);
    return image;
  }

  private spawnVfx(entityId: string, x: number, y: number, scale = 1, depth = y + 40): void {
    const animation = this.content.animations.find((entry) => entry.entityId === entityId);
    const frame = animation?.frames[0] ?? `${entityId}_00`;
    const textureKey = this.atlasKeyForFrame(frame);
    if (!textureKey) return;
    const sprite = this.add.sprite(x, y, textureKey, frame).setScale(scale).setDepth(depth);
    this.worldObjects.push(sprite);
    const animationKey = animation ? `${animation.entityId}_${animation.state}_${animation.direction}` : undefined;
    if (animation && animationKey && this.anims.exists(animationKey)) {
      if (!animation.loop) sprite.once(Phaser.Animations.Events.ANIMATION_COMPLETE, () => sprite.destroy());
      sprite.play(animationKey);
      return;
    }
    this.tweens.add({ targets: sprite, alpha: 0, scaleX: scale * 1.2, scaleY: scale * 1.2, duration: 360, onComplete: () => sprite.destroy() });
  }

  private spawnBossVfx(pattern: EnemyAttack['pattern'], x: number, y: number): void {
    const entityByPattern: Partial<Record<EnemyAttack['pattern'], string>> = {
      dvalin_breath: 'vfx_dvalin_breath',
      dvalin_corrupt_breath: 'vfx_dvalin_corrupt_breath',
      childe_hydro_lance: 'vfx_childe_hydro_lance',
      childe_electro_dash: 'vfx_childe_electro_dash',
      childe_foul_cross: 'vfx_childe_foul_cross',
      osial_water_column: 'vfx_osial_water_column',
      osial_tidal_wave: 'vfx_osial_tidal_wave',
      osial_three_heads: 'vfx_osial_dragon_head',
    };
    const entityId = entityByPattern[pattern];
    if (entityId) this.spawnVfx(entityId, x, y, pattern === 'osial_tidal_wave' ? 2.1 : 1.5);
  }

  private reactionVfxId(reaction: string): string {
    const slug = reaction.toLowerCase().replace(/[^a-z]+/g, '_').replace(/^_|_$/g, '');
    return `vfx_reaction_${slug}`;
  }

  private drawZoneEnvironment(zoneId: string, regionId: 'mondstadt' | 'liyue'): void {
    const architecture: Record<string, Array<{ frame: string; x: number; y: number; width: number; height: number }>> = {
      mondstadt_city: [
        { frame: 'mond_cathedral', x: 725, y: 230, width: 255, height: 180 },
        { frame: 'mond_fountain_00', x: 520, y: 318, width: 78, height: 78 },
      ],
      windrise: [{ frame: 'mond_windmill_tower', x: 948, y: 266, width: 150, height: 200 }],
      dawn_winery: [{ frame: 'mond_dawn_winery', x: 925, y: 278, width: 250, height: 172 }],
      stormterror_lair: [{ frame: 'stormterror_ruin_tower', x: 990, y: 256, width: 240, height: 230 }],
      liyue_harbor: [
        { frame: 'liyue_house_gold', x: 1000, y: 270, width: 250, height: 180 },
        { frame: 'liyue_stall_wanmin', x: 392, y: 380, width: 118, height: 94 },
      ],
      wangshu_inn: [{ frame: 'liyue_wangshu_inn', x: 975, y: 264, width: 238, height: 215 }],
      jade_chamber: [{ frame: 'liyue_jade_chamber', x: 980, y: 252, width: 265, height: 190 }],
    };
    for (const item of architecture[zoneId] ?? []) {
      const entityId = item.frame.replace(/_\d\d$/, '');
      const animated = this.addAnimatedAtlasSprite(entityId, 'idle', item.x, item.y, item.width, item.height, item.y - 8);
      if (!animated) this.addAtlasImage(item.frame, item.x, item.y, item.width, item.height, item.y - 8);
    }

    const treeFrame = regionId === 'liyue' ? 'liyue_tree_ginkgo_00' : 'mond_tree_oak_a_00';
    const treeEntity = regionId === 'liyue' ? 'liyue_tree_ginkgo' : 'mond_tree_oak_a';
    for (const [x, y, width, height] of [[82, 268, 114, 130], [1182, 566, 112, 128]] as const) {
      const tree = this.addAnimatedAtlasSprite(treeEntity, 'idle', x, y, width, height, y + 4);
      if (!tree) this.addAtlasImage(treeFrame, x, y, width, height, y + 4);
    }
  }

  private createActorTextures(): void {
    for (const characterId of this.save.party) {
      const asset = this.content.assets.find((entry) => entry.assetKey === characterId && this.textures.exists(entry.assetKey));
      if (!asset) {
        const palette = CHARACTER_COLORS[characterId] ?? CHARACTER_COLORS.traveler;
        this.createPixelTexture(`actor_${characterId}`, palette, false);
        this.createPixelTexture(`actor_${characterId}_walk`, palette, false, true);
      }
    }
    for (const enemy of this.content.enemies) {
      const asset = this.content.assets.find((entry) => entry.assetKey === enemy.enemyId && this.textures.exists(entry.assetKey));
      if (!asset) this.createPixelTexture(`actor_${enemy.enemyId}`, enemy.enemyId === 'slime' ? ['#db8572', '#ffc981', '#6a464b'] : ['#817d72', '#d4bc82', '#3d4645'], true);
    }
  }

  private createPixelTexture(key: string, palette: [string, string, string], enemy: boolean, walking = false): void {
    if (this.textures.exists(key)) return;
    const texture = this.textures.createCanvas(key, 32, 32);
    if (!texture) return;
    const context = texture.getContext();
    context.clearRect(0, 0, 32, 32);
    const pixel = (x: number, y: number, w: number, h: number, color: string): void => {
      context.fillStyle = color;
      context.fillRect(x, y, w, h);
    };
    pixel(10, 27, 12, 3, '#263739');
    if (enemy) {
      pixel(7, 15, 18, 10, palette[0]); pixel(5, 17, 4, 7, palette[0]); pixel(23, 17, 4, 7, palette[0]);
      pixel(10, 18, 3, 3, '#f5e9c8'); pixel(20, 18, 3, 3, '#f5e9c8'); pixel(14, 20, 5, 3, palette[1]);
      pixel(10, 25, 4, 3, palette[2]); pixel(19, 25, 4, 3, palette[2]);
    } else {
      pixel(11, 3, 10, 10, palette[1]); pixel(8, 12, 16, 12, palette[0]);
      pixel(7, 15, 3, 10, palette[2]); pixel(22, 15, 3, 10, palette[2]);
      pixel(13, 7, 2, 2, '#263739'); pixel(18, 7, 2, 2, '#263739');
      pixel(walking ? 9 : 12, walking ? 25 : 24, 5, 4, palette[2]); pixel(walking ? 19 : 18, walking ? 23 : 24, 5, 4, palette[2]);
      pixel(12, 14, 8, 2, palette[1]);
    }
    texture.refresh();
  }

  private createHud(): void {
    const layout = this.content.uiLayout?.hud;
    const safeX = this.content.uiLayout?.safeMargins?.x ?? 20;
    const width = this.viewWidth();
    const height = this.viewHeight();
    const statusPill = layout?.zoneStatusPill;
    const questTracker = layout?.questTracker;
    const vitalsBar = layout?.vitalsBar;
    const contextPrompt = layout?.contextPrompt;
    const label = (x: number, y: number, text: string, size = 14): Phaser.GameObjects.Text => this.add.text(x, y, text, {
      fontFamily: 'monospace', fontSize: `${size}px`, color: '#f5e9c8', stroke: '#172b32', strokeThickness: 3,
    }).setDepth(700).setScrollFactor(0);
    this.zoneTitle = label((statusPill?.offsetX ?? 142) + 9, (statusPill?.offsetY ?? 14) + 8, '', 10);
    this.questTitle = label((questTracker?.offsetX ?? safeX) + 12, (questTracker?.offsetY ?? 138) + 9, '', 12);
    this.questDescription = label((questTracker?.offsetX ?? safeX) + 12, (questTracker?.offsetY ?? 138) + 32, '', 10);
    this.questTitle.setWordWrapWidth((questTracker?.width ?? 236) - 48);
    this.questDescription.setWordWrapWidth((questTracker?.width ?? 236) - 24);
    this.statusText = label((statusPill?.offsetX ?? 142) + 9, (statusPill?.offsetY ?? 14) + 23, '', 9);
    this.promptText = label(width / 2, height + (contextPrompt?.offsetY ?? -66) - (contextPrompt?.height ?? 28) / 2, '', 12).setOrigin(0.5, 0.5);
    this.hpText = label(width / 2 - (vitalsBar?.width ?? 280) / 2 + 12, height - 44, '', 10);
    this.staminaText = label(width / 2 - (vitalsBar?.width ?? 280) / 2 + 12, height - 32, '', 9);
    this.energyText = label(width / 2 + 64, height - 32, '', 9);
    this.timeText = label((statusPill?.offsetX ?? 142) + (statusPill?.width ?? 232) - 10, (statusPill?.offsetY ?? 14) + 7, '', 10).setOrigin(1, 0);
    this.rankText = label((statusPill?.offsetX ?? 142) + (statusPill?.width ?? 232) - 10, (statusPill?.offsetY ?? 14) + 21, '', 9).setOrigin(1, 0);
    this.enemyHudText = label(width / 2, (layout?.bossBar?.offsetY ?? 16) + 14, '', 12).setOrigin(0.5, 0).setColor('#f5b9a5');
    this.createHudPanels();
  }

  private createHudPanels(): void {
    const layout = this.content.uiLayout?.hud;
    const width = this.viewWidth();
    const height = this.viewHeight();
    const hasPanel = this.textures.exists('ui_panels_core') && this.textures.get('ui_panels_core').has('ui_panel_hud_parchment');
    const addPanel = (frameKey: string | undefined, x: number, y: number, panelWidth: number, panelHeight: number): Phaser.GameObjects.GameObject => {
      if (hasPanel && frameKey && this.textures.get('ui_panels_core').has(frameKey)) {
        return this.add.nineslice(x, y, 'ui_panels_core', frameKey, panelWidth, panelHeight, 8, 8, 8, 8).setOrigin(0).setDepth(690).setScrollFactor(0);
      } else {
        return this.add.rectangle(x, y, panelWidth, panelHeight, 0x102128, 0.76).setOrigin(0)
          .setStrokeStyle(1, 0xc4d6b2, 0.28).setDepth(690).setScrollFactor(0);
      }
    };

    const minimap = layout?.minimap;
    const minimapX = minimap?.offsetX ?? 20;
    const minimapY = minimap?.offsetY ?? 14;
    addPanel(minimap?.frameKey ?? 'ui_panel_minimap_frame', minimapX, minimapY, minimap?.width ?? 112, minimap?.height ?? 112);

    const status = layout?.zoneStatusPill;
    addPanel(status?.frameKey ?? 'ui_panel_hud_pill', status?.offsetX ?? 142, status?.offsetY ?? 14, status?.width ?? 232, status?.height ?? 34);

    const quest = layout?.questTracker;
    const questX = quest?.offsetX ?? 20;
    const questY = quest?.offsetY ?? 138;
    const questWidth = quest?.width ?? 236;
    const questHeight = quest?.height ?? 62;
    addPanel(quest?.frameKey ?? 'ui_panel_quest_tracker', questX, questY, questWidth, questHeight);
    const collapseFrame = quest?.collapseButtonFrame ?? 'ui_button_expand_normal';
    if (this.textures.exists('ui_buttons_mobile') && this.textures.get('ui_buttons_mobile').has(collapseFrame)) {
      this.questCollapseButton = this.add.image(questX + questWidth - 17, questY + 17, 'ui_buttons_mobile', collapseFrame)
        .setDisplaySize(quest?.collapseButtonSize ?? 26, quest?.collapseButtonSize ?? 26).setDepth(704).setScrollFactor(0);
      this.questCollapseButton.setInteractive(new Phaser.Geom.Circle(this.questCollapseButton.displayOriginX, this.questCollapseButton.displayOriginY, 16), Phaser.Geom.Circle.Contains);
      this.questCollapseButton.on('pointerdown', () => {
        this.questCollapsed = !this.questCollapsed;
        this.questDescription.setVisible(!this.questCollapsed);
        this.questCollapseButton?.setFlipY(this.questCollapsed);
      });
    }

    const vitals = layout?.vitalsBar;
    const vitalsWidth = vitals?.width ?? 280;
    const vitalsHeight = vitals?.height ?? 42;
    this.vitalsHudPanel = addPanel(vitals?.frameKey ?? 'ui_panel_hud_pill', (width - vitalsWidth) / 2, height - 14 - vitalsHeight, vitalsWidth, vitalsHeight);

    const context = layout?.contextPrompt;
    const contextHeight = context?.height ?? 28;
    this.contextHudPanel = addPanel(context?.frameKey ?? 'ui_panel_toast_banner', width / 2 - 210, height + (context?.offsetY ?? -66) - contextHeight, 420, contextHeight);

    const boss = layout?.bossBar;
    const bossWidth = width <= 1280 ? boss?.widthCompact16x9 ?? 380 : boss?.width ?? 420;
    const bossHeight = boss?.height ?? 42;
    this.bossHudPanel = addPanel(boss?.frameKey ?? 'ui_panel_boss_frame', (width - bossWidth) / 2, boss?.offsetY ?? 16, bossWidth, bossHeight);
    this.setVisible(this.bossHudPanel, false);
    this.bossHudGraphics = this.add.graphics().setDepth(692).setScrollFactor(0).setVisible(false);

    this.add.graphics().setName('minimap').setDepth(691).setScrollFactor(0);
    this.add.graphics().setName('minimap-player').setDepth(693).setScrollFactor(0);
    if (this.textures.exists('ui_touch_joystick') && this.textures.get('ui_touch_joystick').has(minimap?.playerMarkerFrame ?? 'ui_hud_minimap_player')) {
      this.minimapMarker = this.add.image(0, 0, 'ui_touch_joystick', minimap?.playerMarkerFrame ?? 'ui_hud_minimap_player')
        .setDisplaySize(12, 12).setDepth(694).setScrollFactor(0);
    }
  }

  private createTouchControls(): void {
    this.touch = new TouchControls(this, {
      move: (x, y) => this.moveInput.set(x, y),
      attack: () => this.performAttack(15, 82, this.activeElement, 'attack'),
      skill: (holdMs) => this.useSkill(holdMs),
      burst: () => this.useBurst(),
      dash: () => this.dash(),
      interact: () => this.interact(),
      sight: () => this.toggleElementalSight(),
      sing: () => this.sing(),
      distract: () => this.throwDistraction(),
      sneak: () => { this.isCrouching = !this.isCrouching; this.showToast(this.isCrouching ? 'Crouching · footsteps quiet' : 'Standing'); },
      glide: () => this.toggleGlider(),
      climb: () => this.toggleClimb(),
      advanceTime: () => this.advanceTime(6),
      map: () => this.openMap(),
      inventory: () => this.openInventory(),
      quest: () => this.openQuestMenu(),
      menu: () => this.openGameMenu(),
      audio: () => this.toggleAudio(),
      switchParty: (index) => this.switchParty(index),
      choosePartySlot: (index) => this.openPartyPicker(index),
      partyState: (index) => ({
        characterId: this.save.party[index] ?? 'traveler',
        element: ELEMENT_BY_CHARACTER[this.save.party[index] ?? 'traveler'] ?? this.save.travelerElement,
        active: index === this.save.partyIndex,
        hpRatio: this.save.hp / Math.max(1, this.save.maxHp),
      }),
    }, this.content.uiLayout);
  }

  private bindKeys(): void {
    const keyboard = this.input.keyboard;
    if (!keyboard) return;
    this.keys = keyboard.addKeys('W,A,S,D,UP,DOWN,LEFT,RIGHT,SPACE,Q,R,E,SHIFT,F,T,C,G,V,X,N,M,I,J,ONE,TWO,THREE,FOUR,ESC,ENTER,PLUS,MINUS') as Record<string, Phaser.Input.Keyboard.Key>;
    this.keys.F9 = keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.F9);
  }

  private readInput(): void {
    if (this.modalKind) {
      this.readModalInput();
      return;
    }
    if (Phaser.Input.Keyboard.JustDown(this.keys.M)) this.openMap();
    if (Phaser.Input.Keyboard.JustDown(this.keys.I)) this.openInventory();
    if (Phaser.Input.Keyboard.JustDown(this.keys.J)) this.openQuestMenu();
    if (Phaser.Input.Keyboard.JustDown(this.keys.E)) this.interact();
    if (Phaser.Input.Keyboard.JustDown(this.keys.F)) this.toggleElementalSight();
    if (Phaser.Input.Keyboard.JustDown(this.keys.T)) this.sing();
    if (Phaser.Input.Keyboard.JustDown(this.keys.C)) {
      this.isCrouching = !this.isCrouching;
      this.showToast(this.isCrouching ? 'Crouching · footsteps quiet' : 'Standing');
    }
    if (Phaser.Input.Keyboard.JustDown(this.keys.G)) this.throwDistraction();
    if (Phaser.Input.Keyboard.JustDown(this.keys.V)) this.toggleGlider();
    if (Phaser.Input.Keyboard.JustDown(this.keys.X)) this.toggleClimb();
    if (Phaser.Input.Keyboard.JustDown(this.keys.N)) this.advanceTime(6);
    if (Phaser.Input.Keyboard.JustDown(this.keys.F9)) this.showToast(this.quest.bypassAdventureRankGate());
    if (Phaser.Input.Keyboard.JustDown(this.keys.ONE)) this.switchParty(0);
    if (Phaser.Input.Keyboard.JustDown(this.keys.TWO)) this.switchParty(1);
    if (Phaser.Input.Keyboard.JustDown(this.keys.THREE)) this.switchParty(2);
    if (Phaser.Input.Keyboard.JustDown(this.keys.FOUR)) this.switchParty(3);
    if (Phaser.Input.Keyboard.JustDown(this.keys.SPACE)) this.performAttack(15, 82, this.activeElement, 'attack');
    if (Phaser.Input.Keyboard.JustDown(this.keys.R)) this.useBurst();

    const skillDown = this.keys.Q.isDown;
    if (skillDown && !this.skillWasDown) this.heldSkillStart = Date.now();
    if (!skillDown && this.skillWasDown) this.useSkill(Math.min(2000, Date.now() - this.heldSkillStart));
    this.skillWasDown = skillDown;

    let x = Number(this.keys.D.isDown || this.keys.RIGHT.isDown) - Number(this.keys.A.isDown || this.keys.LEFT.isDown);
    let y = Number(this.keys.S.isDown || this.keys.DOWN.isDown) - Number(this.keys.W.isDown || this.keys.UP.isDown);
    if (x !== 0 || y !== 0) {
      const magnitude = Math.hypot(x, y);
      x /= magnitude;
      y /= magnitude;
      if (this.moveInput.lengthSq() === 0) this.moveInput.set(x, y);
      else this.moveInput.add(new Phaser.Math.Vector2(x, y)).normalize();
    }
    if (this.moveInput.lengthSq() > 1) this.moveInput.normalize();
  }

  private movePlayer(deltaMs: number): void {
    if (!this.player || this.modalKind) return;
    const delta = deltaMs / 1000;
    const moving = this.moveInput.lengthSq() > 0.02;
    const sprint = this.keys.SHIFT?.isDown && moving && !this.isCrouching && !this.isClimbing && this.save.stamina > 0;
    const swimming = this.isInWater();
    if (sprint) this.save.stamina = Math.max(0, this.save.stamina - delta * 14);
    else if (swimming) this.save.stamina = Math.max(0, this.save.stamina - delta * 6);
    else if (this.isClimbing) this.save.stamina = Math.max(0, this.save.stamina - delta * 9);
    else if (this.isGliding) this.save.stamina = Math.max(0, this.save.stamina - delta * 8);
    else this.save.stamina = Math.min(100, this.save.stamina + delta * 18);
    if (this.save.stamina <= 0) {
      this.isGliding = false;
      if (this.isClimbing) { this.isClimbing = false; this.save.y = this.clampWorldY(this.save.y + 28); this.showToast('Out of stamina · dropped back to the ledge.'); }
    }
    if (swimming && this.save.stamina <= 0) {
      this.drownTimer += delta;
      if (this.drownTimer >= 2) { this.drownTimer = 0; this.takeDamage(4, 'cold water'); }
    } else this.drownTimer = 0;

    const speed = this.isCrouching ? 82 : this.isClimbing ? 92 : this.isGliding ? 220 : sprint ? 275 : swimming ? 105 : 172;
    if (moving) {
      this.facing.copy(this.moveInput).normalize();
      const nextX = this.clampWorldX(this.save.x + this.moveInput.x * speed * delta);
      const nextY = this.clampWorldY(this.save.y + this.moveInput.y * speed * delta);
      if (!this.isSolidAt(nextX, this.save.y)) this.save.x = nextX;
      if (!this.isSolidAt(this.save.x, nextY)) this.save.y = nextY;
      this.moveAnimationTime += deltaMs;
    }
    this.save.x = this.clampWorldX(this.save.x);
    this.save.y = this.clampWorldY(this.save.y);
    this.player.setPosition(this.save.x, this.save.y).setDepth(this.save.y + 20);
    if (Date.now() >= this.actionAnimationUntil) {
      const externalAsset = this.getPartyAsset(this.activeCharacter);
      const actorState = swimming ? 'swim' : this.isClimbing ? 'climb' : this.isGliding ? 'glide' : moving ? 'walk' : 'idle';
      if (externalAsset && this.content.animations.some((item) => item.entityId === externalAsset && item.state === actorState)) {
        const direction = this.directionName(this.facing);
        const animKey = `${externalAsset}_${actorState}_${direction}`;
        if (this.anims.exists(animKey) && (!this.player.anims.isPlaying || this.player.anims.currentAnim?.key !== animKey)) this.player.play(animKey, true);
      } else {
        const idleKey = this.getPartyTextureKey(this.activeCharacter);
        const walkKey = `${idleKey}_walk`;
        this.player.setTexture(moving && this.moveAnimationTime % 270 < 135 && this.textures.exists(walkKey) ? walkKey : idleKey);
        this.player.setFlipX(this.facing.x < -0.2);
      }
    }
    this.player.setTint(this.isCrouching ? 0xa2b0a4 : 0xffffff);
    this.player.setAlpha(this.isGliding ? 0.85 : 1);
    if (!moving) this.moveAnimationTime = 0;
  }

  private directionName(vector: Phaser.Math.Vector2): string {
    const compass = ['east', 'south_east', 'south', 'south_west', 'west', 'north_west', 'north', 'north_east'];
    const angle = Phaser.Math.Angle.Wrap(Math.atan2(vector.y, vector.x));
    return compass[Math.round(angle / (Math.PI / 4) + 8) % 8] ?? 'south';
  }

  private renderZone(firstLoad = false): void {
    const current = this.currentZone;
    this.clearWorldObjects();
    this.enemyActors = [];
    this.enemyViews.clear();
    this.bossHazards = [];
    this.ballistaShots.clear();
    this.drawProceduralFloor(current.zoneId, current.regionId);
    this.drawLandmarks(current.landmarks);
    this.drawZoneEnvironment(current.zoneId, current.regionId);
    if (!firstLoad && (!Number.isFinite(this.save.x) || !Number.isFinite(this.save.y))) {
      this.save.x = this.mapPixelWidth() / 2;
      this.save.y = this.worldMapTop() + this.mapPixelHeight() / 2;
    }
    if (this.save.x < 60 || this.save.x > this.mapPixelWidth() - 60) this.save.x = this.mapPixelWidth() / 2;
    this.save.x = this.clampWorldX(this.save.x);
    if (this.save.y < 120 || this.save.y > this.viewHeight() - 70) this.save.y = this.worldMapTop() + this.mapPixelHeight() / 2;
    this.save.y = this.clampWorldY(this.save.y);
    this.createPropsForZone();
    this.createPlayerSprite();
    this.configureWorldCamera();
    this.spawnEnemiesForZone();
    this.guardSensors = this.currentStep?.objectiveType === 'STEALTH_ZONE'
      ? [{ x: 600, y: 340, facingX: 1, facingY: 0, range: 240, halfAngleRadians: 0.42 }, { x: 830, y: 430, facingX: -1, facingY: 0, range: 210, halfAngleRadians: 0.48 }]
      : [];
    this.guardGraphics = this.add.graphics().setDepth(10);
    this.worldObjects.push(this.guardGraphics);
    if (this.player) this.player.setPosition(this.save.x, this.save.y).setDepth(this.save.y + 20);
    this.zoneTitle.setText(`${current.regionId.toUpperCase()} · ${current.displayName}`);
    this.questTitle.setText(this.quest.toSummary());
  }

  private clearWorldObjects(): void {
    for (const object of this.worldObjects) object.destroy();
    this.worldObjects = [];
    if (this.player) this.player.destroy();
  }

  private drawProceduralFloor(zoneId: string, regionId: 'mondstadt' | 'liyue'): void {
    const graphics = this.add.graphics().setDepth(-30);
    this.worldObjects.push(graphics);
    const base = regionId === 'mondstadt' ? 0x648c62 : 0x957b56;
    const dark = regionId === 'mondstadt' ? 0x557a59 : 0x81684c;
    const hasAuthoredTiles = this.getTileLayers().length > 0 && this.content.tiles.length > 0;
    const worldWidth = this.mapPixelWidth();
    const viewWidth = this.viewWidth();
    const margin = Math.max(0, (viewWidth - worldWidth) / 2);
    const floorX = -margin;
    const floorWidth = Math.max(worldWidth, viewWidth);
    const top = this.worldMapTop();
    const mapBottom = top + this.mapPixelHeight();
    const xScale = floorWidth / 1280;
    const worldX = (x: number): number => floorX + x * xScale;
    const worldY = (y: number): number => top + y - 96;
    graphics.fillStyle(regionId === 'mondstadt' ? 0x203b40 : 0x392f38, 1).fillRect(floorX, 0, floorWidth, this.viewHeight());
    graphics.fillStyle(base, 1).fillRect(floorX, top, floorWidth, this.mapPixelHeight());
    if (!hasAuthoredTiles) {
      for (let y = top; y < mapBottom; y += TILE_SIZE) {
        for (let x = floorX; x < floorX + floorWidth; x += TILE_SIZE) {
          const hash = this.hash(`${zoneId}_${x}_${y}`);
          graphics.fillStyle(hash % 5 === 0 ? dark : base, hash % 9 === 0 ? 0.84 : 1).fillRect(x, y, TILE_SIZE, TILE_SIZE);
          if (hash % 4 === 0) {
            graphics.fillStyle(regionId === 'mondstadt' ? 0x9bb97a : 0xd0b77e, 0.6);
            graphics.fillRect(x + (hash % 20), y + ((hash >> 4) % 22), 2, 3);
          }
        }
      }
      graphics.fillStyle(regionId === 'mondstadt' ? 0x957c57 : 0xb88c55, 1);
      graphics.fillPoints([
        new Phaser.Geom.Point(worldX(0), worldY(500)), new Phaser.Geom.Point(worldX(220), worldY(460)), new Phaser.Geom.Point(worldX(560), worldY(500)),
        new Phaser.Geom.Point(worldX(850), worldY(450)), new Phaser.Geom.Point(worldX(1280), worldY(488)), new Phaser.Geom.Point(worldX(1280), worldY(550)),
        new Phaser.Geom.Point(worldX(850), worldY(512)), new Phaser.Geom.Point(worldX(560), worldY(558)), new Phaser.Geom.Point(worldX(220), worldY(520)), new Phaser.Geom.Point(worldX(0), worldY(560)),
      ], true, true);
      graphics.lineStyle(3, regionId === 'mondstadt' ? 0xc5a76c : 0xddbd7a, 0.48);
      graphics.strokePoints([
        new Phaser.Geom.Point(worldX(0), worldY(531)), new Phaser.Geom.Point(worldX(240), worldY(490)), new Phaser.Geom.Point(worldX(520), worldY(528)),
        new Phaser.Geom.Point(worldX(842), worldY(480)), new Phaser.Geom.Point(worldX(1280), worldY(520)),
      ], false);
    }
    if (!hasAuthoredTiles && zoneId === 'starfell_lake') {
      const centerX = floorX + floorWidth / 2;
      graphics.fillStyle(0x397d92, 0.92).fillEllipse(centerX, top + 252, 360 * xScale, 235);
      graphics.lineStyle(5, 0x9ed6ce, 0.38).strokeEllipse(centerX, top + 252, 360 * xScale, 235);
      graphics.fillStyle(0x477444, 1).fillEllipse(centerX, top + 252, 130 * xScale, 85);
    }
    if (!hasAuthoredTiles && (zoneId === 'golden_house' || zoneId === 'jade_chamber')) {
      graphics.fillStyle(0xc8aa72, 1).fillRoundedRect(floorX + floorWidth * 0.25, top + 114, floorWidth * 0.5, 355, 16);
      graphics.lineStyle(6, 0x6f6a59, 0.85).strokeRoundedRect(floorX + floorWidth * 0.25, top + 114, floorWidth * 0.5, 355, 16);
    }
    if (hasAuthoredTiles) this.drawAuthoredTiles();
    else this.drawTreeClusters(graphics, zoneId, regionId);
  }

  private get worldMap(): ContentBundle['worldMaps'][number] | undefined {
    return this.content.worldMaps.find((map) => map.zoneId === this.save.zoneId);
  }

  private get worldWidthTiles(): number {
    return this.worldMap?.widthTiles ?? this.currentZone.widthTiles ?? 40;
  }

  private get worldHeightTiles(): number {
    return this.worldMap?.heightTiles ?? this.currentZone.heightTiles ?? 18;
  }

  private worldMapTop(): number {
    return Math.max(0, Math.floor((this.viewHeight() - this.worldHeightTiles * TILE_SIZE) / 2));
  }

  private mapPixelWidth(): number {
    return this.worldWidthTiles * TILE_SIZE;
  }

  private mapPixelHeight(): number {
    return this.worldHeightTiles * TILE_SIZE;
  }

  private getTileLayers(): ContentBundle['worldMaps'][number]['tileLayers'] {
    return this.worldMap?.tileLayers ?? this.currentZone.tileLayers ?? [];
  }

  private viewWidth(): number {
    return Phaser.Math.Clamp(this.scale.width, 1280, 1680);
  }

  private viewHeight(): number {
    return this.scale.height || DESIGN_HEIGHT;
  }

  private clampWorldX(x: number): number {
    return Phaser.Math.Clamp(x, 42, Math.max(42, this.mapPixelWidth() - 42));
  }

  private clampWorldY(y: number): number {
    const top = this.worldMapTop();
    return Phaser.Math.Clamp(y, Math.max(120, top + 24), Math.min(this.viewHeight() - 20, top + this.mapPixelHeight() - 16));
  }

  private configureWorldCamera(): void {
    const camera = this.cameras.main;
    const viewWidth = this.viewWidth();
    const worldWidth = this.mapPixelWidth();
    const horizontalMargin = Math.max(0, (viewWidth - worldWidth) / 2);
    camera.stopFollow();
    camera.setBounds(-horizontalMargin, 0, Math.max(viewWidth, worldWidth), this.viewHeight());
    if (worldWidth > viewWidth && this.player) camera.startFollow(this.player, true, 1, 1, 0, 0);
    else camera.centerOn(worldWidth / 2, this.viewHeight() / 2);
  }

  private onViewportResize(): void {
    const width = this.viewWidth();
    const height = this.viewHeight();
    const vitals = this.content.uiLayout?.hud?.vitalsBar;
    const context = this.content.uiLayout?.hud?.contextPrompt;
    const boss = this.content.uiLayout?.hud?.bossBar;
    const vitalsWidth = vitals?.width ?? 280;
    const vitalsHeight = vitals?.height ?? 42;
    const contextHeight = context?.height ?? 28;
    const bossWidth = width <= 1280 ? boss?.widthCompact16x9 ?? 380 : boss?.width ?? 420;
    const bossY = boss?.offsetY ?? 16;
    this.sightTint?.setPosition(width / 2, height / 2).setSize(width, height);
    this.toast?.setPosition(width / 2, 127);
    this.promptText?.setPosition(width / 2, height + (context?.offsetY ?? -66) - contextHeight / 2);
    this.hpText?.setPosition(width / 2 - vitalsWidth / 2 + 12, height - 44);
    this.staminaText?.setPosition(width / 2 - vitalsWidth / 2 + 12, height - 32);
    this.energyText?.setPosition(width / 2 + 64, height - 32);
    this.enemyHudText?.setPosition(width / 2, bossY + 14);
    this.positionObject(this.vitalsHudPanel, (width - vitalsWidth) / 2, height - 14 - vitalsHeight);
    this.positionObject(this.contextHudPanel, width / 2 - 210, height + (context?.offsetY ?? -66) - contextHeight);
    this.positionObject(this.bossHudPanel, (width - bossWidth) / 2, bossY);
    if (this.modalKind) this.closeModal();
    if (this.player?.active) this.configureWorldCamera();
  }

  private drawAuthoredTiles(): void {
    const width = this.worldWidthTiles;
    const top = this.worldMapTop();
    for (const layer of this.getTileLayers()) {
      if (layer.visible === false) continue;
      layer.tileIds.forEach((tileId, index) => {
        const tile = this.content.tiles.find((item) => item.tileId === tileId);
        if (!tile) return;
        const tileX = index % width;
        const tileY = Math.floor(index / width);
        const x = tileX * TILE_SIZE;
        const y = top + tileY * TILE_SIZE;
        if (this.textures.exists(tile.tilesetId)) {
          try {
            const frame = this.textures.get(tile.tilesetId).get(tile.frameKey);
            if (frame) {
              const image = this.add.image(x + 16, y + 16, tile.tilesetId, tile.frameKey).setDisplaySize(TILE_SIZE, TILE_SIZE).setDepth(-25);
              this.worldObjects.push(image);
              return;
            }
          } catch {
            // A bad optional atlas frame leaves the procedural background visible.
          }
        }
        if (tile.color) {
          const graphics = this.add.graphics().setDepth(-24);
          graphics.fillStyle(Number.parseInt(tile.color.replace('#', ''), 16), 1).fillRect(x, y, TILE_SIZE, TILE_SIZE);
          this.worldObjects.push(graphics);
        }
      });
    }
  }

  private isSolidAt(x: number, y: number): boolean {
    return this.tileAtWorld(x, y)?.solid === true;
  }

  private tileAtWorld(x: number, y: number): ContentBundle['tiles'][number] | undefined {
    if (!this.content.tiles.length || !this.getTileLayers().length) return undefined;
    const column = Math.floor(x / TILE_SIZE);
    const row = Math.floor((y - this.worldMapTop()) / TILE_SIZE);
    if (column < 0 || row < 0 || column >= this.worldWidthTiles || row >= this.worldHeightTiles) return undefined;
    const index = row * this.worldWidthTiles + column;
    for (const layer of this.getTileLayers()) {
      const tileId = layer.tileIds[index];
      const tile = tileId ? this.content.tiles.find((item) => item.tileId === tileId) : undefined;
      if (tile) return tile;
    }
    return undefined;
  }

  private drawTreeClusters(graphics: Phaser.GameObjects.Graphics, zoneId: string, region: 'mondstadt' | 'liyue'): void {
    const color = region === 'mondstadt' ? 0x315946 : 0x3c5142;
    const leaf = region === 'mondstadt' ? 0x769657 : 0x8c7950;
    const positions = [[88, 176], [1188, 190], [105, 622], [1170, 602], [1020, 142], [280, 152], [940, 617], [352, 614]];
    for (const [x, y] of positions) {
      const [px, py] = [x ?? 0, y ?? 0];
      const offset = this.hash(`${zoneId}_${px}`) % 18;
      graphics.fillStyle(0x504b3f).fillRect(px - 5, py + 8, 10, 32);
      graphics.fillStyle(color).fillEllipse(px, py, 64 + offset, 53 + offset);
      graphics.fillStyle(leaf, 0.62).fillEllipse(px - 9, py - 7, 27, 17);
      graphics.fillStyle(0xd4bd7f, region === 'liyue' ? 0.7 : 0.28).fillRect(px - 19, py + 28, 8, 2);
    }
  }

  private drawLandmarks(landmarks: string[]): void {
    if (!landmarks.length) return;
    const text = this.add.text(this.mapPixelWidth() / 2, this.worldMapTop() + 28, landmarks.slice(0, 3).join('  ·  '), {
      fontFamily: 'monospace', fontSize: '12px', color: '#f1d99f', stroke: '#293c36', strokeThickness: 3,
    }).setOrigin(0.5).setDepth(5);
    this.worldObjects.push(text);
  }

  private createPropsForZone(): void {
    this.props = [];
    const currentZone = this.currentZone;
    const definitions = this.content.props.filter((item) => item.zoneId === currentZone.zoneId);
    const npcDefinitions = this.content.npcs.filter((item) => item.zoneId === currentZone.zoneId);
    for (const npc of npcDefinitions) {
      definitions.push({ propId: `npc_${npc.npcId}`, zoneId: npc.zoneId, displayName: npc.displayName, kind: 'npc', x: npc.x, y: npc.y });
    }
    if (currentZone.zoneId === 'mondstadt_city') {
      definitions.push({ propId: 'good_hunter_cookpot', zoneId: currentZone.zoneId, displayName: 'Good Hunter Kitchen', kind: 'cookpot' });
      definitions.push({ propId: 'good_hunter_shop', zoneId: currentZone.zoneId, displayName: 'Good Hunter', kind: 'shop' });
    }
    if (currentZone.zoneId === 'liyue_harbor') {
      definitions.push({ propId: 'wanmin_cookpot', zoneId: currentZone.zoneId, displayName: 'Wanmin Restaurant', kind: 'cookpot' });
      definitions.push({ propId: 'crafting_bench', zoneId: currentZone.zoneId, displayName: 'Crafting Bench', kind: 'crafting' });
      definitions.push({ propId: 'jade_mystery', zoneId: currentZone.zoneId, displayName: 'Jade Mystery', kind: 'shop' });
    }
    if (currentZone.zoneId === 'wangshu_inn') definitions.push({ propId: 'wangshu_kitchen', zoneId: currentZone.zoneId, displayName: 'Wangshu Kitchen', kind: 'cookpot' });
    const step = this.currentStep;
    if (currentZone.zoneId === 'jade_chamber' && step?.targetEnemyId === 'osial') {
      const ballistas = [
        { propId: 'guizhong_ballista_west', displayName: 'Guizhong Ballista · West', x: 5 },
        { propId: 'guizhong_ballista_center', displayName: 'Guizhong Ballista · Center', x: Math.floor(this.worldWidthTiles / 2) },
        { propId: 'guizhong_ballista_east', displayName: 'Guizhong Ballista · East', x: this.worldWidthTiles - 6 },
      ];
      for (const ballista of ballistas) {
        if (!definitions.some((item) => item.propId === ballista.propId)) {
          definitions.push({ ...ballista, zoneId: currentZone.zoneId, kind: 'ballista', y: 13 });
        }
      }
    }
    if (step?.targetPropId && (!step.targetZoneId || step.targetZoneId === currentZone.zoneId) && !definitions.some((item) => item.propId === step.targetPropId)) {
      const kind = step.objectiveType === 'ENTER_DOMAIN' ? 'domain' : step.objectiveType === 'SING_INTERACT' ? 'collectible' : step.objectiveType === 'ESCAPE_TIMER' ? 'generic' : 'puzzle';
      definitions.push({ propId: step.targetPropId, zoneId: currentZone.zoneId, displayName: this.prettyId(step.targetPropId), kind });
    }
    if (step?.objectiveType === 'COLLECT_ITEM' && step.targetItemId && (!step.targetZoneId || step.targetZoneId === currentZone.zoneId)) {
      definitions.push({ propId: `collect_${step.targetItemId}`, zoneId: currentZone.zoneId, displayName: this.prettyId(step.targetItemId), kind: 'collectible', itemId: step.targetItemId });
    }
    const mapTop = this.worldMapTop();
    const mapMiddleY = mapTop + this.mapPixelHeight() / 2;
    for (const [index, zoneId] of currentZone.neighbors.entries()) {
      definitions.push({ propId: `exit_${zoneId}`, zoneId: currentZone.zoneId, displayName: `Road → ${this.zone(zoneId).displayName}`, kind: 'exit', targetZoneId: zoneId });
      const x = index === 0 ? 80 : this.mapPixelWidth() - 80;
      const y = mapMiddleY + (index === 0 ? 38 : 0);
      this.addProp(definitions[definitions.length - 1]!, x, y, index);
    }
    const placed = definitions.filter((item) => item.kind !== 'exit');
    placed.forEach((definition, index) => {
      const x = definition.x === undefined
        ? 300 + ((index * 193) % Math.max(220, this.mapPixelWidth() - 420))
        : Phaser.Math.Clamp(definition.x * TILE_SIZE + 16, 88, this.mapPixelWidth() - 88);
      const y = definition.y === undefined
        ? mapTop + 150 + (Math.floor(index / 4) % 3) * 82 + (index % 2) * 16
        : Phaser.Math.Clamp(mapTop + definition.y * TILE_SIZE, mapTop + 48, mapTop + this.mapPixelHeight() - 48);
      this.addProp(definition, x, y, index + 2);
    });
  }

  private addProp(definition: PropDefinition, x: number, y: number, index: number): void {
    const color = PROP_COLORS[definition.kind] ?? 0x90b882;
    const container = this.add.container(x, y).setDepth(y + 3);
    container.add(this.add.circle(0, 0, definition.kind === 'exit' ? 20 : 21, 0x172b32, 0.86).setStrokeStyle(2, color, 0.9));
    const propArt = this.propArt(definition);
    const artAnimation = propArt ? this.content.animations.find((entry) => entry.entityId === propArt.entityId && entry.state === 'idle') : undefined;
    const artFrame = artAnimation?.frames[0] ?? propArt?.frame;
    const artTexture = artFrame ? this.atlasKeyForFrame(artFrame) : undefined;
    if (propArt && artTexture && artFrame) {
      const sprite = this.add.sprite(0, -1, artTexture, artFrame).setDisplaySize(38, 38);
      if (artAnimation) {
        const animationKey = `${artAnimation.entityId}_${artAnimation.state}_${artAnimation.direction}`;
        if (this.anims.exists(animationKey)) sprite.play(animationKey);
      }
      container.add(sprite);
    } else {
      const mark = definition.kind === 'npc' ? '•' : definition.kind === 'exit' ? '›' : definition.kind === 'chest' ? '▣' : definition.kind === 'waypoint' ? '◆' : definition.kind === 'statue' ? '♙' : definition.kind === 'cookpot' ? '♨' : definition.kind === 'puzzle' ? '✧' : definition.kind === 'domain' ? '◈' : definition.kind === 'shop' ? 'M' : definition.kind === 'lyre' ? '♫' : definition.kind === 'collectible' ? '✿' : definition.kind === 'ballista' ? '⌖' : '•';
      container.add(this.add.text(0, -1, mark, { fontFamily: 'monospace', fontSize: '18px', color: `#${color.toString(16).padStart(6, '0')}` }).setOrigin(0.5));
    }
    const name = this.add.text(0, 24, definition.displayName, { fontFamily: 'monospace', fontSize: '10px', color: '#f2e5bc', stroke: '#263a39', strokeThickness: 3 }).setOrigin(0.5);
    container.add(name);
    const interactCircle = this.add.circle(0, 0, 33, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
    interactCircle.on('pointerdown', () => {
      if (Math.hypot(this.save.x - x, this.save.y - y) < 124) this.interact(definition.propId);
      else this.showToast(`Move closer to ${definition.displayName}.`);
    });
    container.add(interactCircle);
    this.worldObjects.push(container);
    this.props.push({ definition, x, y, visual: container });
    if (definition.kind === 'npc') {
      const person = this.content.npcs.find((item) => `npc_${item.npcId}` === definition.propId);
      if (person) {
        const step = this.currentStep;
        if (step?.targetNpcId === person.npcId && step.targetZoneId === this.save.zoneId) container.setScale(1.16);
      }
    }
    if (index % 5 === 0) container.setAlpha(0.97);
  }

  private propArt(definition: PropDefinition): { entityId: string; frame?: string } | undefined {
    switch (definition.kind) {
      case 'waypoint': return { entityId: 'prop_waypoint' };
      case 'statue': return { entityId: this.currentZone.regionId === 'liyue' ? 'prop_statue_geo' : 'prop_statue_anemo' };
      case 'chest': return { entityId: 'prop_chest_common_closed', frame: 'prop_chest_common_closed' };
      case 'domain': return { entityId: this.currentZone.regionId === 'liyue' ? 'prop_domain_liyue' : 'prop_domain_mond' };
      case 'cookpot': return { entityId: 'prop_cookpot' };
      case 'crafting': return { entityId: 'prop_crafting_bench' };
      case 'ballista': return { entityId: 'prop_guizhong_ballista_idle', frame: 'prop_guizhong_ballista_idle' };
      case 'lyre': return { entityId: 'prop_holy_lyre_intact', frame: 'prop_holy_lyre_intact' };
      case 'collectible': return { entityId: 'mond_tuft_dandelion' };
      default: return undefined;
    }
  }

  private createPlayerSprite(): void {
    if (this.player && this.player.active) this.player.destroy();
    const textureKey = this.getPartyTextureKey(this.activeCharacter);
    this.player = this.add.sprite(this.save.x, this.save.y, textureKey).setDepth(this.save.y + 20).setScale(1.6).setOrigin(0.5, 0.82);
    this.worldObjects.push(this.player);
  }

  private spawnEnemiesForZone(): void {
    const step = this.currentStep;
    let enemyId: string | undefined;
    let count = 0;
    if (step?.targetEnemyId && (!step.targetZoneId || step.targetZoneId === this.save.zoneId)) {
      enemyId = step.targetEnemyId;
      count = step.objectiveType === 'KILL_TARGET' ? Math.max(1, step.requiredCount ?? 1) : 1;
    } else if (this.save.zoneId === 'starfell_beach' && this.save.stepIndex < 4) {
      enemyId = 'slime'; count = 3;
    } else if (this.save.zoneId === 'dadaupa_gorge' || this.save.zoneId === 'springvale') {
      enemyId = 'hilichurl'; count = 3;
    }
    if (!enemyId) return;
    const definition = this.content.enemies.find((item) => item.enemyId === enemyId);
    if (!definition) return;
    const bossSpawn: Record<string, { x: number; y: number }> = {
      stormterror_dvalin: { x: 900, y: 290 }, childe: { x: 920, y: 365 }, osial: { x: 1040, y: 280 },
    };
    for (let i = 0; i < count; i += 1) {
      const position = bossSpawn[definition.enemyId] ?? { x: 480 + i * 112, y: 300 + (i % 2) * 110 };
      this.spawnEnemy(definition, position.x, position.y);
    }
  }

  private spawnEnemy(definition: ContentBundle['enemies'][number], x: number, y: number): void {
    const enemy = this.enemyFactory.create(definition, x, y);
    this.enemyActors.push(enemy);
    const assetKey = this.content.assets.find((asset) => asset.assetKey === definition.enemyId && this.textures.exists(asset.assetKey))?.assetKey;
    const textureKey = assetKey ?? `actor_${definition.enemyId}`;
    const sprite = this.add.sprite(x, y, textureKey).setDepth(y + 8).setScale(definition.bossPhases ? 2.2 : 1.45).setOrigin(0.5, 0.78);
    const telegraph = this.add.graphics().setDepth(y - 2);
    const hpBar = this.add.graphics().setDepth(y + 12);
    const name = this.add.text(x, y - 51, definition.displayName, {
      fontFamily: 'monospace', fontSize: definition.bossPhases ? '13px' : '10px', color: '#ffe4ce', stroke: '#422f3b', strokeThickness: 3,
    }).setOrigin(0.5).setDepth(y + 14);
    const view = { sprite, telegraph, hpBar, name };
    this.enemyViews.set(enemy.actorId, view);
    this.worldObjects.push(sprite, telegraph, hpBar, name);
  }

  private updateEnemies(deltaMs: number): void {
    const delta = deltaMs / 1000;
    for (const enemy of this.enemyActors) {
      const view = this.enemyViews.get(enemy.actorId);
      if (!view || enemy.mode === 'defeated') continue;
      const update = updateEnemyActor(enemy, { x: this.save.x, y: this.save.y }, delta);
      if (update.attack?.pattern === 'childe_electro_dash') {
        enemy.x = update.attack.targetX;
        enemy.y = update.attack.targetY;
      }
      view.sprite.setPosition(enemy.x, enemy.y).setDepth(enemy.y + 8);
      view.name.setPosition(enemy.x, enemy.y - 54).setDepth(enemy.y + 14);
      if (enemy.definition.enemyId === 'stormterror_dvalin' && enemy.weakPointOpen) view.sprite.setTint(0xf0d6ff);
      else if (enemy.definition.enemyId === 'childe' && enemy.phase === 2) view.sprite.setTint(0xb3a4e8);
      else if (enemy.definition.enemyId === 'childe' && enemy.phase === 3) view.sprite.setTint(0x9980d1);
      else if (enemy.definition.enemyId === 'osial' && enemy.phase > 1) view.sprite.setTint(enemy.phase === 2 ? 0x84cfda : 0x9aaff0);
      else view.sprite.clearTint();
      view.hpBar.clear();
      view.hpBar.fillStyle(0x2b2429, 0.82).fillRect(enemy.x - 34, enemy.y - 39, 68, 7);
      view.hpBar.fillStyle(enemy.phase > 1 ? 0xd08baf : 0xc46454, 0.95).fillRect(enemy.x - 33, enemy.y - 38, 66 * Phaser.Math.Clamp(enemy.hp / enemy.maxHp, 0, 1), 5);
      view.telegraph.clear();
      if (enemy.mode === 'telegraph') {
        const duration = enemy.definition.enemyId === 'stormterror_dvalin' ? (enemy.phase === 1 ? 1.25 : 1.05)
          : enemy.definition.enemyId === 'childe' ? (enemy.phase === 3 ? 0.9 : 1.15)
            : enemy.definition.enemyId === 'osial' ? (enemy.phase === 3 ? 1.05 : 1.35) : enemy.definition.bossPhases ? 1 : 0.7;
        this.drawEnemyTelegraph(view.telegraph, enemy, Phaser.Math.Clamp(1 - enemy.modeSeconds / duration, 0, 1));
      }
      if (update.attack) {
        this.spawnBossVfx(update.attack.pattern, update.attack.targetX, update.attack.targetY);
        if (enemy.definition.enemyId === 'stormterror_dvalin') {
          this.createDvalinHazard(update.attack.targetX, update.attack.targetY, enemy.phase);
          this.showToast('Dvalin’s neck is exposed · evade the purple floor and strike the weak point.');
        }
        if (this.bossAttackHitsPlayer(update.attack) && Date.now() > this.invulnerableUntil) {
          this.takeDamage(update.attack.damage, enemy.definition.displayName);
        }
      }
    }
    this.enemyActors = this.enemyActors.filter((enemy) => enemy.mode !== 'defeated');
    this.updateBossHazards(delta);
  }

  private drawEnemyTelegraph(graphics: Phaser.GameObjects.Graphics, enemy: EnemyActor, progress: number): void {
    const x = enemy.targetX;
    const y = enemy.targetY;
    const red = 0xf77563;
    const fill = 0xe14e46;
    graphics.lineStyle(3, red, 0.82);
    graphics.fillStyle(fill, 0.12 + progress * 0.2);
    switch (enemy.attackPattern) {
      case 'dvalin_breath':
        graphics.fillRect(90, y - 48, 1100, 96);
        graphics.strokeRect(90, y - 48, 1100, 96);
        graphics.lineBetween(enemy.x, enemy.y, 90, y);
        graphics.lineBetween(enemy.x, enemy.y, 1190, y);
        break;
      case 'dvalin_corrupt_breath':
        graphics.lineStyle(7, 0xb75cd2, 0.72).lineBetween(enemy.x, enemy.y, x, y);
        graphics.lineStyle(3, red, 0.9).strokeCircle(x, y, 78);
        graphics.fillStyle(0x9a48b5, 0.22 + progress * 0.24).fillCircle(x, y, 78);
        break;
      case 'childe_hydro_lance':
        graphics.lineBetween(enemy.x, enemy.y, x, y);
        graphics.fillStyle(0x5bd2e8, 0.2 + progress * 0.25).fillCircle(x, y, 54);
        graphics.lineStyle(3, 0x83e8f5, 0.94).strokeCircle(x, y, 54);
        break;
      case 'childe_electro_dash':
        graphics.lineStyle(7, 0xa469e8, 0.35 + progress * 0.45).lineBetween(enemy.x, enemy.y, x, y);
        graphics.lineStyle(3, red, 0.92).strokeCircle(x, y, 48);
        graphics.fillStyle(0x9c56da, 0.17 + progress * 0.23).fillCircle(x, y, 48);
        break;
      case 'childe_foul_cross':
        graphics.lineBetween(x - 145, y - 38, x + 145, y + 38);
        graphics.lineBetween(x - 145, y + 38, x + 145, y - 38);
        graphics.lineStyle(3, red, 0.94).strokeCircle(x, y, 70);
        break;
      case 'osial_water_column':
        graphics.fillStyle(0x3eb8d0, 0.2 + progress * 0.22).fillCircle(x, y, 78);
        graphics.lineStyle(3, 0x8af0f4, 0.92).strokeCircle(x, y, 78);
        graphics.lineBetween(enemy.x, enemy.y, x, y);
        break;
      case 'osial_tidal_wave':
        graphics.fillStyle(0x287eaa, 0.2 + progress * 0.25).fillRect(90, y - 64, 1100, 128);
        graphics.lineStyle(3, 0x8af0f4, 0.9).strokeRect(90, y - 64, 1100, 128);
        break;
      case 'osial_three_heads':
        for (const offset of [-140, 0, 140]) {
          const headX = Phaser.Math.Clamp(x + offset, 96, 1184);
          graphics.fillStyle(0x287eaa, 0.18 + progress * 0.23).fillCircle(headX, y, 55);
          graphics.lineStyle(3, 0x8af0f4, 0.9).strokeCircle(headX, y, 55);
          graphics.lineBetween(enemy.x, enemy.y, headX, y);
        }
        break;
      default: {
        const radius = enemy.definition.bossPhases ? 118 : 62;
        graphics.fillCircle(enemy.x, enemy.y + 8, radius * (0.65 + progress * 0.35));
        graphics.strokeCircle(enemy.x, enemy.y + 8, radius);
      }
    }
  }

  private bossAttackHitsPlayer(attack: EnemyAttack): boolean {
    const px = this.save.x;
    const py = this.save.y;
    const tx = attack.targetX;
    const ty = attack.targetY;
    switch (attack.pattern) {
      case 'dvalin_breath': return px >= 90 && px <= 1190 && Math.abs(py - ty) <= 48;
      case 'dvalin_corrupt_breath': return this.distanceToSegment(px, py, attack.fromX, attack.fromY, tx, ty) <= 62;
      case 'childe_hydro_lance':
      case 'osial_water_column': return Math.hypot(px - tx, py - ty) <= attack.radius;
      case 'childe_electro_dash': return this.distanceToSegment(px, py, attack.fromX, attack.fromY, tx, ty) <= 42;
      case 'childe_foul_cross': {
        const dx = Math.abs(px - tx);
        const dy = Math.abs(py - ty);
        return (dx <= 38 && dy <= 150) || (dy <= 38 && dx <= 150);
      }
      case 'osial_tidal_wave': return px >= 90 && px <= 1190 && Math.abs(py - ty) <= 64;
      case 'osial_three_heads': return [-140, 0, 140].some((offset) => Math.hypot(px - Phaser.Math.Clamp(tx + offset, 96, 1184), py - ty) <= 55);
      case 'ring': return Math.hypot(px - attack.fromX, py - attack.fromY) <= attack.radius;
    }
  }

  private distanceToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
    const dx = bx - ax;
    const dy = by - ay;
    const lengthSquared = dx * dx + dy * dy;
    if (!lengthSquared) return Math.hypot(px - ax, py - ay);
    const t = Phaser.Math.Clamp(((px - ax) * dx + (py - ay) * dy) / lengthSquared, 0, 1);
    return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
  }

  private createDvalinHazard(x: number, y: number, phase: number): void {
    const graphic = this.add.graphics().setDepth(1);
    const hazard: BossHazard = {
      x: Phaser.Math.Clamp(x, 115, 1165), y: Phaser.Math.Clamp(y, 165, 625), radius: phase === 1 ? 90 : 112,
      warningSeconds: 1.2, lifetimeSeconds: 2.7, damage: phase === 1 ? 14 : 19, triggered: false, graphic,
    };
    this.bossHazards.push(hazard);
    this.worldObjects.push(graphic);
  }

  private updateBossHazards(deltaSeconds: number): void {
    for (const hazard of this.bossHazards) {
      const graphics = hazard.graphic;
      graphics.clear();
      if (hazard.warningSeconds > 0) {
        hazard.warningSeconds -= deltaSeconds;
        const pulse = 0.42 + 0.25 * Math.sin((1.2 - hazard.warningSeconds) * 12);
        graphics.fillStyle(0x752b8d, pulse).fillCircle(hazard.x, hazard.y, hazard.radius);
        graphics.lineStyle(4, 0xe18dff, 0.9).strokeCircle(hazard.x, hazard.y, hazard.radius);
        graphics.lineStyle(3, 0xe9b2ff, 0.85)
          .lineBetween(hazard.x - 35, hazard.y - 20, hazard.x - 9, hazard.y + 6)
          .lineBetween(hazard.x - 9, hazard.y + 6, hazard.x + 12, hazard.y - 18)
          .lineBetween(hazard.x + 12, hazard.y - 18, hazard.x + 34, hazard.y + 17);
        continue;
      }
      if (!hazard.triggered) {
        hazard.triggered = true;
        if (Math.hypot(this.save.x - hazard.x, this.save.y - hazard.y) <= hazard.radius && Date.now() > this.invulnerableUntil) {
          this.takeDamage(hazard.damage, 'Dvalin’s corrupted platform');
        }
      }
      hazard.lifetimeSeconds -= deltaSeconds;
      graphics.fillStyle(0x622678, 0.32).fillCircle(hazard.x, hazard.y, hazard.radius);
      graphics.lineStyle(3, 0xc875e0, 0.68).strokeCircle(hazard.x, hazard.y, hazard.radius);
      if (hazard.lifetimeSeconds <= 0) graphics.setVisible(false);
    }
    this.bossHazards = this.bossHazards.filter((hazard) => {
      if (hazard.lifetimeSeconds > 0 || hazard.warningSeconds > 0) return true;
      hazard.graphic.destroy();
      return false;
    });
  }

  private interact(propId?: string): void {
    if (this.modalKind) {
      this.readModalInput(true);
      return;
    }
    let prop = propId ? this.props.find((candidate) => candidate.definition.propId === propId) : undefined;
    if (!prop) prop = this.props.filter((candidate) => Math.hypot(candidate.x - this.save.x, candidate.y - this.save.y) <= 88)
      .sort((a, b) => Math.hypot(a.x - this.save.x, a.y - this.save.y) - Math.hypot(b.x - this.save.x, b.y - this.save.y))[0];
    if (!prop) {
      this.showToast('Move beside a character or prop, then press E.');
      return;
    }
    const definition = prop.definition;
    if (definition.kind === 'exit' && definition.targetZoneId) {
      this.travelTo(definition.targetZoneId, false);
      return;
    }
    if (definition.kind === 'npc') {
      const npc = this.content.npcs.find((item) => `npc_${item.npcId}` === definition.propId);
      if (npc) this.talkToNpc(npc.npcId, npc.displayName, npc.line ?? 'The wind carries a story from far away.');
      return;
    }
    if (definition.kind === 'ballista' || definition.propId.startsWith('guizhong_ballista_')) {
      this.fireGuizhongBallista(definition.propId, prop.x, prop.y, prop.visual);
      return;
    }
    if (definition.kind === 'waypoint') {
      this.activateWaypoint(definition.propId);
      return;
    }
    if (definition.kind === 'statue') {
      this.save.hp = this.save.maxHp;
      this.save.stamina = 100;
      this.save.travelerElement = this.save.travelerElement === 'Anemo' ? 'Geo' : 'Anemo';
      this.save.flags['player.traveler.statue_attuned'] = true;
      this.dispatch('INTERACT_PROP', definition.propId);
      this.rewardAdventureXp(50);
      this.showToast(`Statue resonated · Traveler is now ${this.save.travelerElement} · HP restored.`);
      this.scheduleSave();
      return;
    }
    if (definition.kind === 'chest') {
      if (this.save.openedChests.includes(definition.propId)) { this.showToast('This chest has already been opened.'); return; }
      this.save.openedChests.push(definition.propId);
      this.audio.play('reward', undefined, 'sfx_chest_open');
      const reward = definition.displayName.toLowerCase().includes('precious') ? 240 : 90;
      this.save.mora += reward;
      this.save.inventory.sweet_flower = (this.save.inventory.sweet_flower ?? 0) + 1;
      this.rewardAdventureXp(80);
      this.audio.play('reward');
      this.dispatch('INTERACT_PROP', definition.propId);
      this.showToast(`Chest opened · +${reward} Mora · +1 Sweet Flower · +80 Adventure EXP`);
      this.scheduleSave();
      return;
    }
    if (definition.kind === 'domain') {
      this.dispatch('ENTER_DOMAIN', definition.propId);
      this.save.flags[`world.${this.save.zoneId}.domain_entered`] = true;
      this.showToast(`Entered ${definition.displayName}. The domain route is active.`);
      this.rewardAdventureXp(40);
      this.scheduleSave();
      return;
    }
    if (definition.kind === 'cookpot') { this.openRecipeMenu('cook'); return; }
    if (definition.kind === 'crafting') { this.openRecipeMenu('craft'); return; }
    if (definition.kind === 'shop') { this.openRecipeMenu('shop'); return; }
    if (definition.kind === 'collectible') {
      const itemId = definition.itemId ?? definition.propId.replace(/^collect_/, '');
      this.addItem(itemId, 1);
      this.dispatch('COLLECT_ITEM', itemId);
      this.showToast(`Collected ${this.prettyId(itemId)}.`);
      this.scheduleSave();
      return;
    }
    if (definition.kind === 'puzzle') {
      if (definition.propId === 'disappearing_stones') {
        const crossing = this.puzzleSystem.crossDisappearingStone(definition.propId, Boolean(this.keys.SHIFT?.isDown || this.isGliding));
        if (!crossing.crossed) { this.showToast('Run or glide across the stones to keep them solid.'); return; }
        prop.visual.setAlpha(crossing.finished ? 1 : 0.62);
        this.spawnPulse(prop.x, prop.y, 0x9ebdbd, 48);
        this.showToast(crossing.finished ? 'Four stones crossed · path stabilized.' : `Stone ${crossing.nextStone}/4 holds for a moment.`);
        if (crossing.finished) {
          const result = this.quest.progress({ type: 'PUZZLE_SEQUENCE', targetId: definition.propId });
          if (result) this.onQuestChange(result.message, result.rankUp ?? false);
        }
        return;
      }
      const rotation = this.puzzleSystem.rotateBridge(definition.propId);
      prop.visual.setAngle(rotation * 90);
      this.save.flags[`world.${this.save.zoneId}.${definition.propId}_rotation`] = rotation > 0;
      this.showToast(`Mechanism rotated ${rotation + 1}/4. Use an elemental skill to resonate with it.`);
      return;
    }
    if (definition.kind === 'lyre') {
      this.save.flags['quest.prologue_act_ii.lyre_touched'] = true;
      this.dispatch('INTERACT_PROP', definition.propId);
      this.showToast(`The Lyre answers with a faint ${this.activeElement} resonance.`);
      this.scheduleSave();
      return;
    }
    if (this.currentStep?.objectiveType === 'ESCAPE_TIMER' && this.currentStep.targetPropId === definition.propId) {
      if (this.quest.escapeSeconds > 0) {
        const change = this.quest.progress({ type: 'ESCAPE_TIMER', targetId: definition.propId });
        if (change) this.onQuestChange(change.message, change.rankUp ?? false);
      } else this.showToast('The escape timer must be running. Return to the starting route and try again.');
      return;
    }
    this.dispatch('INTERACT_PROP', definition.propId);
    this.showToast(`Interacted with ${definition.displayName}.`);
  }

  private fireGuizhongBallista(propId: string, x: number, y: number, visual: Phaser.GameObjects.Container): void {
    if (this.save.zoneId !== 'jade_chamber' || this.currentStep?.targetEnemyId !== 'osial') {
      this.showToast('The Guizhong Ballista is reserved for the Osial defense.');
      return;
    }
    const boss = this.enemyActors.find((enemy) => enemy.definition.enemyId === 'osial' && enemy.mode !== 'defeated');
    if (!boss) {
      this.showToast('Osial is not in range. Finish the defense setup first.');
      return;
    }
    if (this.ballistaShots.has(propId)) {
      this.showToast('This ballista has already fired its loaded bolt.');
      return;
    }
    if (Date.now() < this.ballistaCooldownUntil) {
      this.showToast('The ballista crew is reloading.');
      return;
    }

    const dx = boss.x - x;
    const dy = boss.y - y;
    const distance = Math.max(1, Math.hypot(dx, dy));
    const interrupted = boss.mode === 'telegraph';
    const result = damageEnemy(boss, interrupted ? 190 : 145, 'Geo', undefined, { x, y }, { x: dx / distance, y: dy / distance });
    this.ballistaShots.add(propId);
    this.ballistaCooldownUntil = Date.now() + 850;
    visual.setAlpha(0.43);
    this.audio.play('skill', 'Geo', 'sfx_ballista_fire');
    this.spawnPulse(boss.x, boss.y, 0xe6c878, 150);
    this.showDamage(boss.x, boss.y - 68, result.damage, '#ffe397');
    if (interrupted && !result.phaseChanged) {
      boss.mode = 'recover';
      boss.modeSeconds = 0.9;
      boss.attackCooldown = 2.4;
    }
    if (result.phaseChanged) {
      this.showToast(`Ballista broke Osial's head shield · Phase ${boss.phase}/${boss.phaseCount}.`);
      this.cameras.main.shake(300, 0.01);
    } else if (result.defeated) {
      this.onEnemyDefeated(boss);
    } else {
      this.showToast(`${this.prettyId(propId)} fired · ${this.ballistaShots.size}/3 used${interrupted ? ' · Osial’s attack interrupted' : ''}.`);
    }
    this.scheduleSave();
  }

  private talkToNpc(npcId: string, name: string, line: string): void {
    this.audio.play('interact', undefined, 'sfx_interact');
    const step = this.currentStep;
    const npc = this.content.npcs.find((item) => item.npcId === npcId);
    const portraitKey = npc?.portraitKey ?? `portrait_${npcId}`;
    const dialogue = this.content.dialogues.find((item) => item.npcId === npcId);
    const dialogueText = dialogue?.lines.map((entry) => typeof entry === 'string' ? entry : entry.text).filter(Boolean).join('\n') || line;
    if (step?.objectiveType === 'SUBMIT_ITEM' && step.targetNpcId === npcId && step.targetItemId) {
      const required = step.requiredCount ?? 1;
      if (!this.consumeItem(step.targetItemId, required)) {
        this.showToast(`Bring ${required} ${this.prettyId(step.targetItemId)} before reporting to ${name}.`);
        return;
      }
      this.dispatch('SUBMIT_ITEM', step.targetItemId, required);
      this.showToast(`Submitted ${this.prettyId(step.targetItemId)} to ${name}.`);
      this.scheduleSave();
      return;
    }
    if (step?.objectiveType === 'NEGOTIATE_CHOICE' && step.targetNpcId === npcId && step.choices?.length) {
      this.openModal('dialog', name, dialogueText, step.choices, (index) => {
        const cost = step.stepId === 'downtown' ? ([8000, 16000, 12000][index] ?? 0) : 0;
        if (this.save.mora < cost) {
          this.showToast(`You need ${cost.toLocaleString()} Mora for this offer.`);
          return;
        }
        this.save.mora -= cost;
        this.dispatch('NEGOTIATE_CHOICE', npcId, 1, step.choices?.[index]);
        this.showToast(`Agreement reached with ${name}.`);
        this.scheduleSave();
      }, portraitKey);
      return;
    }
    const choices = dialogue?.choices?.length ? dialogue.choices : ['Continue'];
    this.openModal('dialog', name, dialogueText, choices, (index) => {
      this.dispatch('TALK_NPC', npcId);
      this.showToast(dialogue?.choices?.length ? `${name}: ${choices[index]}` : `Spoke with ${name}.`);
    }, portraitKey);
  }

  private openRecipeMenu(kind: 'cook' | 'craft' | 'shop'): void {
    if (kind === 'cook') {
      const recipes = this.content.recipes.filter((recipe) => recipe.kind === 'cook');
      this.openModal('cook', 'Cooking', 'Use nearby ingredients to prepare a meal.', recipes.map((recipe) => this.recipeLabel(recipe)), (index) => this.cook(index));
    } else if (kind === 'craft') {
      const recipes = this.content.recipes.filter((recipe) => recipe.kind === 'craft');
      this.openModal('craft', 'Crafting Bench', 'Refine supplies for the Rite of Parting.', recipes.map((recipe) => this.recipeLabel(recipe)), (index) => this.craft(index));
    } else {
      this.openModal('shop', 'Local Shop', `Available Mora: ${this.save.mora.toLocaleString()}.`, [
        'Noctilucous Jade · 300 Mora', 'Silk Flower ×3 · 200 Mora', 'Sweet Flower ×2 · 40 Mora',
      ], (index) => this.buy(index));
    }
  }

  private cook(index: number): void {
    const recipe = this.content.recipes.filter((item) => item.kind === 'cook')[index];
    if (recipe) this.performRecipe(recipe);
  }

  private craft(index: number): void {
    const recipe = this.content.recipes.filter((item) => item.kind === 'craft')[index];
    if (recipe) this.performRecipe(recipe);
  }

  private performRecipe(recipe: ContentBundle['recipes'][number]): void {
    const missing = recipe.ingredients.find((ingredient) => (this.save.inventory[ingredient.itemId] ?? 0) < ingredient.count);
    if (missing) { this.showToast(`Need ${missing.count} ${this.prettyItem(missing.itemId)}.`); return; }
    const moraCost = recipe.moraCost ?? 0;
    if (this.save.mora < moraCost) { this.showToast(`Need ${moraCost.toLocaleString()} Mora.`); return; }
    recipe.ingredients.forEach((ingredient) => this.consumeItem(ingredient.itemId, ingredient.count));
    this.save.mora -= moraCost;
    this.addItem(recipe.outputItemId, recipe.outputCount ?? 1);
    if (recipe.kind === 'cook' && recipe.outputItemId === 'grilled_travelers_choice') this.save.hp = Math.min(this.save.maxHp, this.save.hp + 28);
    this.dispatch(recipe.kind === 'cook' ? 'COOK_ITEM' : 'CRAFT_ITEM', recipe.outputItemId, recipe.outputCount ?? 1);
    this.audio.play('reward');
    this.showToast(`${recipe.kind === 'cook' ? 'Cooked' : 'Crafted'} ${recipe.displayName}.`);
    this.scheduleSave();
  }

  private recipeLabel(recipe: ContentBundle['recipes'][number]): string {
    const ingredients = recipe.ingredients.map((item) => `${this.prettyItem(item.itemId)} ×${item.count}`).join(' + ');
    const mora = recipe.moraCost ? ` · ${recipe.moraCost} Mora` : '';
    return `${recipe.displayName} · ${ingredients}${mora}`;
  }

  private buy(index: number): void {
    const itemId = ['noctilucous_jade', 'silk_flower', 'sweet_flower'][index];
    if (!itemId) return;
    const item = this.content.items.find((candidate) => candidate.itemId === itemId);
    const cost = item?.shopPrice ?? [300, 200, 40][index] ?? 0;
    if (this.save.mora < cost) { this.showToast('Not enough Mora. Open chests or complete objectives.'); return; }
    this.save.mora -= cost;
    const count = index === 1 ? 3 : index === 2 ? 2 : 1;
    this.addItem(itemId, count);
    this.dispatch('COLLECT_ITEM', itemId, count);
    this.showToast(`Purchase complete · ${this.save.mora.toLocaleString()} Mora remaining.`);
    this.scheduleSave();
  }

  private activateWaypoint(propId: string): void {
    if (!this.save.activatedWaypoints.includes(propId)) {
      this.save.activatedWaypoints.push(propId);
      this.rewardAdventureXp(80);
      this.showToast('Waypoint activated · +80 Adventure EXP. Open M to fast travel.');
    } else this.showToast('Waypoint is ready for fast travel.');
    this.dispatch('INTERACT_PROP', propId);
    this.audio.play('interact', undefined, 'sfx_waypoint');
    this.save.hp = this.save.maxHp;
    this.scheduleSave();
  }

  private toggleElementalSight(): void {
    this.sightActive = !this.sightActive;
    this.sightTint?.setVisible(this.sightActive);
    if (this.sightActive && this.currentStep?.objectiveType === 'ELEMENTAL_SIGHT_TRACK' && (!this.currentStep.targetZoneId || this.currentStep.targetZoneId === this.save.zoneId)) {
      const target = this.currentStep.targetPropId ?? 'green_trace';
      const result = this.quest.progress({ type: 'ELEMENTAL_SIGHT_TRACK', targetId: target });
      if (result) this.onQuestChange(result.message, result.rankUp ?? false);
    }
    this.showToast(this.sightActive ? 'Elemental Sight · green traces and active mechanisms revealed.' : 'Elemental Sight closed.');
  }

  private sing(): void {
    const target = this.nearestProp(116);
    if (!target) { this.showToast('Move beside a flower or mechanism before singing.'); return; }
    if (target.definition.propId === 'wild_glaze_lily' || target.definition.kind === 'collectible') {
      this.playActorState('sing');
      this.save.flags[`world.${this.save.zoneId}.glaze_lily_bloomed`] = true;
      this.dispatch('SING_INTERACT', target.definition.propId);
      this.spawnPulse(target.x, target.y, 0xb6dc89, 105);
      this.showToast('The Glaze Lily opens in the melody.');
      this.scheduleSave();
    } else this.showToast(`${target.definition.displayName} does not respond to this song.`);
  }

  private useSkill(holdMs: number): void {
    if (this.modalKind) return;
    if (this.skillCooldown > 0) { this.showToast(`Elemental Skill ready in ${this.skillCooldown.toFixed(1)}s.`); return; }
    const target = this.nearestProp(115);
    const step = this.currentStep;
    const element = this.activeElement;
    if (step?.objectiveType === 'PUZZLE_SEQUENCE' && step.targetPropId && target?.definition.propId === step.targetPropId) {
      this.feedPuzzle(target.definition.propId, element);
      this.skillCooldown = holdMs >= 500 ? 1.8 : 1.2;
      return;
    }
    if (step?.objectiveType === 'INTERACT_PROP' && step.targetPropId && target?.definition.propId === step.targetPropId && (!step.requiredElement || step.requiredElement === element)) {
      const result = this.quest.progress({ type: 'INTERACT_PROP', targetId: step.targetPropId });
      if (result) this.onQuestChange(result.message, result.rankUp ?? false);
      this.spawnPulse(target.x, target.y, this.elementColor(element), 82);
      return;
    }
    const power = holdMs >= 500 ? 49 : 33;
    const radius = holdMs >= 500 ? 190 : 130;
    this.performAttack(power, radius, element, 'skill');
    this.skillCooldown = holdMs >= 500 ? 4.2 : 3.1;
    this.save.energy = Math.min(100, this.save.energy + 14);
    this.spawnPulse(this.save.x + this.facing.x * 40, this.save.y + this.facing.y * 40, this.elementColor(element), radius * 0.5);
  }

  private useBurst(): void {
    if (this.save.energy < 80) { this.showToast(`Elemental Burst needs ${Math.max(0, 80 - this.save.energy)} more energy.`); return; }
    if (this.burstCooldown > 0) return;
    this.save.energy -= 80;
    this.burstCooldown = 5;
    this.performAttack(78, 245, this.activeElement, 'burst');
    this.cameras.main.shake(220, 0.008);
    this.spawnPulse(this.save.x, this.save.y, this.elementColor(this.activeElement), 250);
    this.showToast(`${this.activeCharacter.toUpperCase()} · Elemental Burst`);
  }

  private performAttack(baseDamage: number, radius: number, element: Element, action: 'attack' | 'skill' | 'burst'): void {
    if (this.modalKind) return;
    if (action === 'attack') {
      this.attackCombo = Date.now() - this.lastAttackAt > 850 ? 0 : (this.attackCombo + 1) % 3;
      this.lastAttackAt = Date.now();
      baseDamage *= [1, 1.12, 1.38][this.attackCombo] ?? 1;
      if (this.activeCharacter === 'amber') radius = Math.max(radius, 300);
    }
    this.playActorState(action === 'attack' ? 'attack_combo' : action === 'skill' ? 'elemental_skill' : 'elemental_burst');
    this.facing.normalize();
    const elementSlug = element.toLowerCase();
    const slashEntity = elementSlug === 'anemo' || elementSlug === 'pyro' ? `vfx_slash_${elementSlug}` : 'vfx_slash_white';
    const effectEntity = action === 'attack' ? slashEntity : `vfx_${elementSlug}_burst`;
    this.spawnVfx(
      effectEntity,
      this.save.x + this.facing.x * (action === 'attack' ? 40 : 8),
      this.save.y + this.facing.y * (action === 'attack' ? 36 : 4),
      action === 'burst' ? 1.9 : action === 'skill' ? 1.35 : 1.15,
    );
    const targets = this.enemyActors.filter((enemy) => {
      const dx = enemy.x - this.save.x;
      const dy = enemy.y - this.save.y;
      const distance = Math.hypot(dx, dy);
      const forward = (dx * this.facing.x + dy * this.facing.y) / Math.max(1, distance);
      return distance <= radius && (action !== 'attack' || forward > 0.04);
    });
    if (!targets.length) {
      this.audio.play(action, element, action === 'attack' ? 'sfx_attack' : action === 'skill' ? 'sfx_elemental_skill' : 'sfx_elemental_burst');
      if (action === 'attack') this.spawnPulse(this.save.x + this.facing.x * 36, this.save.y + this.facing.y * 36, this.elementColor(element), 48);
      return;
    }
    this.audio.play(action, element, action === 'attack' ? 'sfx_attack' : action === 'skill' ? 'sfx_elemental_skill' : 'sfx_elemental_burst');
    for (const enemy of targets) {
      const reaction = this.elementSystem.react(element, enemy.aura);
      const result = damageEnemy(enemy, baseDamage, element, reaction, { x: this.save.x, y: this.save.y }, this.facing);
      this.showDamage(enemy.x, enemy.y - 38, result.damage, result.weakPoint ? '#ffe397' : '#fff1d1');
      this.spawnVfx('vfx_hit_spark', enemy.x, enemy.y - 12, 0.85);
      this.save.energy = Math.min(100, this.save.energy + (action === 'attack' ? 8 : 4));
      if (result.reaction) {
        this.showToast(`${result.reaction.name} · ${this.reactionHint(result.reaction.name)}`);
        this.spawnVfx(this.reactionVfxId(result.reaction.name), enemy.x, enemy.y, Math.max(0.9, result.reaction.radius / 90));
        this.audio.play('reaction', element, 'sfx_reaction');
        this.audio.play('reaction', element);
        this.spawnPulse(enemy.x, enemy.y, this.elementColor(element), result.reaction.radius);
        this.hitStopUntil = Date.now() + Math.min(100, result.reaction.durationMs > 500 ? 90 : 65);
        this.cameras.main.shake(120, 0.004);
        if (result.reaction.name === 'Crystallize') this.crystalShieldUntil = Date.now() + 5000;
        if (result.reaction.push) {
          enemy.x += this.facing.x * result.reaction.push;
          enemy.y += this.facing.y * result.reaction.push;
        }
        this.applyReactionArea(enemy, result.reaction.name, result.reaction.radius, element, baseDamage);
      } else if (action !== 'attack') {
        this.hitStopUntil = Date.now() + (action === 'burst' ? 65 : 40);
      }
      if (result.phaseChanged) {
        this.showToast(`${enemy.definition.displayName} · Phase ${enemy.phase}/${enemy.phaseCount}`);
        this.cameras.main.shake(280, 0.009);
      }
      if (result.defeated) this.onEnemyDefeated(enemy);
    }
  }

  private onEnemyDefeated(enemy: EnemyActor): void {
    const view = this.enemyViews.get(enemy.actorId);
    if (view) {
      view.sprite.setTint(0xffffff).setAlpha(0.4);
      this.tweens.add({ targets: [view.sprite, view.name, view.hpBar], alpha: 0, duration: 260, onComplete: () => {
        view.sprite.destroy(); view.name.destroy(); view.hpBar.destroy(); view.telegraph.destroy(); this.enemyViews.delete(enemy.actorId);
      } });
    }
    this.save.mora += enemy.definition.bossPhases ? 100 : 18;
    this.rewardAdventureXp(enemy.definition.bossPhases ? 100 : 22);
    if (this.currentStep?.objectiveType === 'BOSS_ENCOUNTER') {
      const result = this.quest.progress({ type: 'BOSS_ENCOUNTER', targetId: enemy.definition.enemyId });
      if (result) this.onQuestChange(result.message, result.rankUp ?? false);
    } else if (this.currentStep?.objectiveType === 'KILL_TARGET') {
      const result = this.quest.progress({ type: 'KILL_TARGET', targetId: enemy.definition.enemyId });
      if (result) this.onQuestChange(result.message, result.rankUp ?? false);
    }
    if (enemy.definition.enemyId === 'stolen_tear') this.addItem('stolen_tear', 1);
    this.showToast(`${enemy.definition.displayName} defeated · +${enemy.definition.bossPhases ? 100 : 22} Adventure EXP`);
    this.scheduleSave();
  }

  private takeDamage(damage: number, source: string): void {
    if (Date.now() < this.invulnerableUntil) return;
    const shielded = Date.now() < this.crystalShieldUntil;
    const applied = shielded ? Math.max(1, Math.ceil(damage * 0.55)) : damage;
    this.save.hp = Math.max(0, this.save.hp - applied);
    this.invulnerableUntil = Date.now() + 650;
    this.player.setTint(0xffc1a9);
    this.playActorState('hurt');
    this.time.delayedCall(120, () => this.player?.clearTint());
    this.showDamage(this.save.x, this.save.y - 40, applied, '#ff9d83');
    this.showToast(`${shielded ? 'Crystallize shield reduced damage · ' : ''}${source} hit for ${applied}.`);
    this.audio.play('hit', undefined, 'sfx_player_hurt');
    this.cameras.main.shake(120, 0.005);
    if (this.save.hp <= 0) {
      this.save.hp = 60;
      this.save.x = this.mapPixelWidth() / 2;
      this.save.y = this.worldMapTop() + this.mapPixelHeight() * 0.6;
      this.showToast('Traveler recovered at the last safe point · HP 60.');
    }
    this.scheduleSave();
  }

  private feedPuzzle(propId: string, element: Element): void {
    const result = this.puzzleSystem.feed(propId, element, this.currentStep);
    this.showToast(`${element} · ${result.message}`);
    this.spawnPulse(this.save.x + this.facing.x * 42, this.save.y + this.facing.y * 42, this.elementColor(element), 74);
    if (!result.complete) return;
    this.save.flags[`world.${this.save.zoneId}.${propId}_complete`] = true;
    if (this.currentStep?.objectiveType === 'PUZZLE_SEQUENCE' && this.currentStep.targetPropId === propId) {
      const change = this.quest.progress({ type: 'PUZZLE_SEQUENCE', targetId: propId });
      if (change) this.onQuestChange(change.message, change.rankUp ?? false);
    } else if (this.currentStep?.objectiveType === 'INTERACT_PROP' && this.currentStep.targetPropId === propId) {
      const change = this.quest.progress({ type: 'INTERACT_PROP', targetId: propId });
      if (change) this.onQuestChange(change.message, change.rankUp ?? false);
    }
    this.rewardAdventureXp(35);
    this.scheduleSave();
  }

  private updateStealth(deltaMs: number): void {
    const step = this.currentStep;
    if (step?.objectiveType !== 'STEALTH_ZONE' || this.save.zoneId !== step.targetZoneId) {
      this.guardGraphics?.clear();
      return;
    }
    const result = this.stealth.update({ x: this.save.x, y: this.save.y, crouching: this.isCrouching }, this.guardSensors, deltaMs / 1000);
    this.drawGuardVision();
    this.detected = this.stealth.detected;
    if (result === 'caught') {
      this.save.x = this.mapPixelWidth() * 0.33;
      this.save.y = this.worldMapTop() + this.mapPixelHeight() * 0.58;
      this.isCrouching = false;
      this.stealth.clear();
      this.showToast(`Guard spotted you · returned to checkpoint ${this.stealth.savedCheckpoint}. Crouch or throw a distraction.`);
      return;
    }
    const target = this.props.find((prop) => prop.definition.propId === step.targetPropId);
    if (this.isCrouching && !this.detected && target && Math.hypot(target.x - this.save.x, target.y - this.save.y) < 108) {
      this.stealthClearSeconds += deltaMs / 1000;
      if (this.stealthClearSeconds >= (step.durationSeconds ?? 6)) {
        this.save.flags['player.system.stealth_clear'] = true;
        this.stealthClearSeconds = 0;
        this.stealth.clear();
        this.showToast('Stealth route complete · the Holy Lyre is within reach.');
      }
    } else this.stealthClearSeconds = Math.max(0, this.stealthClearSeconds - deltaMs / 1000);
  }

  private drawGuardVision(): void {
    if (!this.guardGraphics) return;
    this.guardGraphics.clear();
    for (const guard of this.guardSensors) {
      const centerAngle = Math.atan2(guard.facingY, guard.facingX);
      const points = [new Phaser.Geom.Point(guard.x, guard.y)];
      const slices = 14;
      for (let index = 0; index <= slices; index += 1) {
        const angle = centerAngle - guard.halfAngleRadians + index / slices * guard.halfAngleRadians * 2;
        points.push(new Phaser.Geom.Point(guard.x + Math.cos(angle) * guard.range, guard.y + Math.sin(angle) * guard.range));
      }
      this.guardGraphics.fillStyle(0xe55250, this.isCrouching ? 0.08 : 0.16).fillPoints(points, true);
      this.guardGraphics.lineStyle(2, this.detected ? 0xff7771 : 0xe58b72, 0.46).strokePoints(points, true);
      this.guardGraphics.fillStyle(0xa64c46, 0.95).fillCircle(guard.x, guard.y, 12);
      this.guardGraphics.fillStyle(0xf5d0a0, 0.95).fillCircle(guard.x + guard.facingX * 7, guard.y + guard.facingY * 7, 3);
    }
  }

  private throwDistraction(): void {
    if (this.currentStep?.objectiveType !== 'STEALTH_ZONE') {
      this.showToast('Distractions are useful while guards are patrolling.');
      return;
    }
    this.stealth.throwDistraction(this.save.x, this.save.y);
    this.spawnPulse(this.save.x + this.facing.x * 52, this.save.y + this.facing.y * 52, 0xd9bd76, 35);
    this.showToast('Distraction thrown · guards turn away briefly.');
  }

  private dash(): void {
    if (this.modalKind || this.save.stamina < 22) return;
    this.save.stamina -= 22;
    const oldX = this.save.x;
    const oldY = this.save.y;
    const distance = this.isGliding ? 115 : 78;
    for (let index = 1; index <= 3; index += 1) {
      const afterimage = this.add.sprite(oldX + this.facing.x * distance * index / 4, oldY + this.facing.y * distance * index / 4, this.player.texture.key)
        .setDepth(oldY + 10 + index).setScale(1.45).setAlpha(0.33 - index * 0.06).setTint(this.elementColor(this.activeElement));
      this.tweens.add({ targets: afterimage, alpha: 0, duration: 230, onComplete: () => afterimage.destroy() });
    }
    this.playActorState('dash');
    this.save.x = this.clampWorldX(this.save.x + this.facing.x * distance);
    this.save.y = this.clampWorldY(this.save.y + this.facing.y * distance);
    this.invulnerableUntil = Date.now() + 420;
    this.spawnPulse(oldX, oldY, this.elementColor(this.activeElement), 36);
    this.player.setPosition(this.save.x, this.save.y);
    if (this.isGliding) this.save.stamina = Math.max(0, this.save.stamina - 3);
  }

  private toggleGlider(): void {
    if (!this.save.flags['player.traveler.wind_glider'] && !this.save.completedQuestIds.includes('prologue_act_i')) {
      this.showToast('Amber has not given the Wind Glider yet. Continue the Mondstadt story.');
      return;
    }
    this.isClimbing = false;
    this.isGliding = !this.isGliding;
    if (this.isGliding) this.playActorState('glide');
    this.showToast(this.isGliding ? 'Wind Glider open · stamina drains while gliding.' : 'Wind Glider closed.');
  }

  private toggleClimb(): void {
    if (this.isGliding) this.isGliding = false;
    const nearCliff = this.save.x < 112 || this.save.x > this.mapPixelWidth() - 112 || this.save.y < this.worldMapTop() + 60 || this.save.y > this.worldMapTop() + this.mapPixelHeight() - 60;
    if (!this.isClimbing && !nearCliff) { this.showToast('Move to a cliff edge before climbing.'); return; }
    this.isClimbing = !this.isClimbing;
    if (this.isClimbing) this.playActorState('climb');
    this.showToast(this.isClimbing ? 'Climbing · stamina drains while moving.' : 'Climb ended.');
  }

  private isInWater(): boolean {
    const tile = this.tileAtWorld(this.save.x, this.save.y);
    if (tile) return tile.terrainTag === 'water';
    if (this.save.zoneId !== 'starfell_lake') return false;
    const centerX = this.mapPixelWidth() / 2;
    const centerY = this.worldMapTop() + this.mapPixelHeight() / 2;
    const normalized = ((this.save.x - centerX) / 180) ** 2 + ((this.save.y - centerY) / 117) ** 2;
    const island = ((this.save.x - centerX) / 65) ** 2 + ((this.save.y - centerY) / 42) ** 2;
    return normalized < 1 && island > 1;
  }

  private switchParty(index: number): void {
    if (!this.save.party[index]) return;
    this.save.partyIndex = index;
    this.player?.setTexture(this.getPartyTextureKey(this.activeCharacter));
    this.showToast(`${this.activeCharacter.toUpperCase()} · ${this.activeElement}`);
  }

  private openPartyPicker(slot: number): void {
    const choices = [...this.save.roster];
    this.openModal('menu', `Party slot ${slot + 1}`, 'Tap or choose a member for this slot.', choices, (index) => {
      const character = choices[index];
      if (!character) return;
      this.save.party[slot] = character;
      this.save.partyIndex = slot;
      this.player.setTexture(this.getPartyTextureKey(character));
      this.showToast(`Party slot ${slot + 1} · ${character.toUpperCase()} · ${ELEMENT_BY_CHARACTER[character] ?? this.save.travelerElement}`);
      this.scheduleSave();
    });
  }

  private advanceTime(hours: number): void {
    this.clock.advance(hours);
    this.showToast(`Time advanced · ${this.clock.label}`);
    const result = this.quest.update(0);
    if (result) this.onQuestChange(result.message, result.rankUp ?? false);
  }

  private openMap(): void {
    const zones = this.content.zones;
    this.openModal('map', 'World Map · Mondstadt and Liyue', 'Choose an adjacent region or a discovered Waypoint.', zones.map((zone) => zone.displayName), (index) => {
      const zone = zones[index];
      if (!zone) return;
      const isNeighbor = this.currentZone.neighbors.includes(zone.zoneId);
      const isWaypoint = this.save.activatedWaypoints.some((waypoint) => this.content.props.some((prop) => prop.propId === waypoint && prop.zoneId === zone.zoneId));
      if (!isNeighbor && !isWaypoint && zone.zoneId !== this.save.zoneId) {
        this.showToast('Travel to an adjacent zone or activate its Waypoint first.');
        return;
      }
      if (zone.zoneId !== this.save.zoneId) this.travelTo(zone.zoneId, isWaypoint);
      else this.closeModal();
    });
  }

  private openInventory(): void {
    const items = Object.entries(this.save.inventory).filter(([, count]) => count > 0).map(([id, count]) => `${this.prettyId(id)} ×${count}`);
    this.openModal('inventory', `Inventory · ${this.save.mora.toLocaleString()} Mora`, items.length ? items.join('\n') : 'No items collected yet.', ['Close'], () => undefined);
  }

  private openQuestMenu(): void {
    const quest = this.quest.currentQuest;
    const body = quest?.steps.map((step, index) => `${index === this.quest.stepIndex ? '▶' : index < this.quest.stepIndex ? '✓' : '·'} ${step.description}`).join('\n') ?? 'All current story quests completed.';
    this.openModal('message', this.quest.toSummary(), body, ['Toggle Adventure Rank gate bypass', 'Close'], (index) => {
      if (index === 0) this.showToast(this.quest.bypassAdventureRankGate());
    });
  }

  private openGameMenu(): void {
    this.openModal('menu', 'Expedition Menu', 'Choose a screen or return to the world.', ['Resume', 'World Map', 'Inventory', 'Quest Journal', 'Toggle Audio'], (index) => {
      if (index === 1) this.openMap();
      else if (index === 2) this.openInventory();
      else if (index === 3) this.openQuestMenu();
      else if (index === 4) this.toggleAudio();
    });
  }

  private toggleAudio(): void {
    const muted = this.audio.toggleMute();
    this.showToast(muted ? 'Sound muted.' : 'Sound on.');
  }

  private openModal(kind: ModalKind, title: string, body: string, choices: string[], callback: (index: number) => void, portraitKey?: string): void {
    this.closeModal();
    const width = this.viewWidth();
    const height = this.viewHeight();
    const centerX = width / 2;
    const centerY = height / 2;
    const offsetX = centerX - 640;
    this.modalKind = kind;
    this.touch?.setModalOpen(true);
    this.modalChoices = choices;
    this.modalChoiceIndex = 0;
    this.modalCallback = callback;
    const background = this.add.rectangle(centerX, centerY, width, height, 0x09151a, 0.74).setDepth(1000).setScrollFactor(0).setInteractive();
    background.on('pointerdown', () => this.closeModal());
    const box = this.add.rectangle(centerX, centerY, 790, 510, 0x263d41, 0.98).setStrokeStyle(3, 0xc4d6b2).setDepth(1001).setScrollFactor(0);
    const candidatePortrait = this.resolvePortrait(portraitKey);
    const textX = (candidatePortrait ? 385 : 280) + offsetX;
    const heading = this.add.text(textX, 132, title, { fontFamily: 'monospace', fontSize: '21px', color: '#f5e9c8', fontStyle: 'bold' }).setDepth(1002).setScrollFactor(0);
    const bodyText = this.add.text(280 + offsetX, 183, body, {
      fontFamily: 'monospace', fontSize: kind === 'map' ? '11px' : '14px', color: '#d6e0c7',
      wordWrap: { width: 710 }, lineSpacing: 5,
    }).setDepth(1002).setScrollFactor(0);
    if (candidatePortrait) {
      bodyText.setPosition(textX, 183).setWordWrapWidth(610);
      const portrait = this.add.image(310 + offsetX, 340, candidatePortrait.textureKey, candidatePortrait.frameKey).setDisplaySize(105, 105).setDepth(1002).setScrollFactor(0);
      this.modalObjects = [background, box, heading, bodyText, portrait];
    } else this.modalObjects = [background, box, heading, bodyText];
    if (kind === 'inventory') {
      bodyText.setPosition(324 + offsetX, 183).setWordWrapWidth(650);
      const inventoryRows = Object.entries(this.save.inventory).filter(([, count]) => count > 0).slice(0, 17);
      inventoryRows.forEach(([itemId], index) => {
        const icon = this.findItemIcon(itemId);
        if (!icon) return;
        const itemImage = this.add.image(296 + offsetX, 190 + index * 22, icon.textureKey, icon.frameKey)
          .setDisplaySize(20, 20).setDepth(1003).setScrollFactor(0);
        this.modalObjects.push(itemImage);
      });
    }
    const choiceY = kind === 'map' ? 568 : Math.min(526, 208 + bodyText.height + 20);
    if (kind === 'map') {
      const zoneWidth = 122;
      choices.forEach((choice, index) => {
        const column = index % 6;
        const row = Math.floor(index / 6);
        const x = 300 + offsetX + column * 127;
        const y = 264 + row * 47;
        const zone = this.content.zones[index];
        const allowed = Boolean(zone && (zone.zoneId === this.save.zoneId || this.currentZone.neighbors.includes(zone.zoneId) || this.save.activatedWaypoints.some((waypoint) => this.content.props.some((prop) => prop.propId === waypoint && prop.zoneId === zone.zoneId))));
        const item = this.add.rectangle(x, y, zoneWidth, 35, allowed ? (zone?.regionId === 'liyue' ? 0x796648 : 0x476952) : 0x344145, 0.92)
          .setStrokeStyle(1, index === this.modalChoiceIndex ? 0xf5e9c8 : 0x879888, index === this.modalChoiceIndex ? 0.95 : 0.5)
          .setDepth(1002).setScrollFactor(0).setInteractive({ useHandCursor: true });
        const label = this.add.text(x, y, `${allowed ? '◆' : '·'} ${choice}`, { fontFamily: 'monospace', fontSize: '9px', color: '#f5e9c8' }).setOrigin(0.5).setDepth(1003).setScrollFactor(0);
        item.on('pointerdown', () => this.selectModalChoice(index, true));
        this.modalChoiceLabels.push(label);
        this.modalObjects.push(item, label);
      });
      const instruction = this.add.text(centerX, 600, 'Adjacent travel and activated Waypoints are available · M / Esc closes', {
        fontFamily: 'monospace', fontSize: '12px', color: '#e0d3aa',
      }).setOrigin(0.5).setDepth(1003).setScrollFactor(0);
      this.modalObjects.push(instruction);
      return;
    }
    if (choices.length) {
      choices.forEach((choice, index) => {
        const y = choiceY + index * 34;
        const item = this.add.text(300 + offsetX, y, `${index === this.modalChoiceIndex ? '▶' : ' '} ${index + 1}. ${choice}`, {
          fontFamily: 'monospace', fontSize: '13px', color: index === this.modalChoiceIndex ? '#ffe1a0' : '#d6e0c7',
        }).setDepth(1002).setScrollFactor(0).setInteractive({ useHandCursor: true });
        item.on('pointerdown', () => this.selectModalChoice(index, true));
        this.modalChoiceLabels.push(item);
        this.modalObjects.push(item);
      });
    }
    const instruction = this.add.text(centerX, 592, '↑ ↓ choose   1–4 select   E confirm   Esc close', {
      fontFamily: 'monospace', fontSize: '12px', color: '#e0d3aa',
    }).setOrigin(0.5).setDepth(1002).setScrollFactor(0);
    this.modalObjects.push(instruction);
  }

  private readModalInput(fromInteraction = false): void {
    if (!this.modalKind) return;
    if (Phaser.Input.Keyboard.JustDown(this.keys.ESC) || (this.modalKind === 'map' && Phaser.Input.Keyboard.JustDown(this.keys.M))) { this.closeModal(); return; }
    if (Phaser.Input.Keyboard.JustDown(this.keys.UP)) this.selectModalChoice(Math.max(0, this.modalChoiceIndex - 1));
    if (Phaser.Input.Keyboard.JustDown(this.keys.DOWN)) this.selectModalChoice(Math.min(this.modalChoices.length - 1, this.modalChoiceIndex + 1));
    if (Phaser.Input.Keyboard.JustDown(this.keys.ONE)) this.selectModalChoice(0);
    if (Phaser.Input.Keyboard.JustDown(this.keys.TWO)) this.selectModalChoice(1);
    if (Phaser.Input.Keyboard.JustDown(this.keys.THREE)) this.selectModalChoice(2);
    if (Phaser.Input.Keyboard.JustDown(this.keys.FOUR)) this.selectModalChoice(3);
    if (fromInteraction || Phaser.Input.Keyboard.JustDown(this.keys.E) || Phaser.Input.Keyboard.JustDown(this.keys.ENTER)) this.selectModalChoice(this.modalChoiceIndex, true);
  }

  private selectModalChoice(index: number, confirm = false): void {
    if (!this.modalKind || !this.modalChoices.length) { this.closeModal(); return; }
    this.modalChoiceIndex = Phaser.Math.Clamp(index, 0, this.modalChoices.length - 1);
    if (!confirm) {
      if (this.modalKind === 'map') this.openMap();
      else this.refreshModalSelection();
      return;
    }
    const callback = this.modalCallback;
    const selected = this.modalChoiceIndex;
    this.closeModal();
    callback?.(selected);
  }

  private refreshModalSelection(): void {
    this.modalChoiceLabels.forEach((label, index) => label.setColor(index === this.modalChoiceIndex ? '#ffe1a0' : '#d6e0c7'));
  }

  private closeModal(): void {
    for (const object of this.modalObjects) object.destroy();
    this.modalObjects = [];
    this.modalChoiceLabels = [];
    this.modalKind = undefined;
    this.touch?.setModalOpen(false);
    this.modalChoices = [];
    this.modalCallback = undefined;
  }

  private resolvePortrait(value?: string): { textureKey: string; frameKey: string } | undefined {
    if (!value) return undefined;
    const npcId = value.startsWith('portrait_') ? value.slice('portrait_'.length) : value;
    const textureKey = value.startsWith('portrait_') ? value : `portrait_${value}`;
    if (!this.textures.exists(textureKey)) return undefined;
    const texture = this.textures.get(textureKey);
    const preferredFrames = [`${npcId}_neutral`, `${npcId}_happy`, `${npcId}_talk`];
    const frameKey = preferredFrames.find((frame) => texture.has(frame));
    return frameKey ? { textureKey, frameKey } : undefined;
  }

  private findItemIcon(itemId: string): { textureKey: string; frameKey: string } | undefined {
    for (const textureKey of ['items_quest_core', 'items_ingredients_food']) {
      if (this.textures.exists(textureKey) && this.textures.get(textureKey).has(itemId)) return { textureKey, frameKey: itemId };
    }
    return undefined;
  }

  private travelTo(zoneId: string, fastTravel: boolean): void {
    const target = this.content.zones.find((zone) => zone.zoneId === zoneId);
    if (!target) { this.showToast(`Unknown zone: ${zoneId}`); return; }
    const source = this.currentZone;
    const exitIndex = source.neighbors.indexOf(zoneId);
    if (!fastTravel && exitIndex < 0) { this.showToast('Follow the road to an adjacent zone.'); return; }
    this.save.zoneId = zoneId;
    this.save.x = fastTravel ? this.mapPixelWidth() / 2 : (exitIndex === 0 ? this.mapPixelWidth() - 150 : 150);
    this.save.y = this.worldMapTop() + this.mapPixelHeight() / 2;
    this.renderZone();
    this.audio.startRegion(target.regionId);
    const result = this.quest.progress({ type: 'GO_TO_ZONE', targetId: zoneId });
    if (result) this.onQuestChange(result.message, result.rankUp ?? false);
    this.syncUnlockedPartyMembers();
    if (fastTravel) this.rewardAdventureXp(25);
    this.showToast(`${fastTravel ? 'Fast travel · ' : ''}${target.displayName}`);
    this.scheduleSave();
  }

  private dispatch(type: QuestStep['objectiveType'], targetId?: string, count?: number, value?: string): void {
    const result = this.quest.progress({ type, targetId, count, value });
    if (result) this.onQuestChange(result.message, result.rankUp ?? false);
  }

  private onQuestChange(message: string, rankUp: boolean): void {
    this.showToast(rankUp ? `${message} · Adventure Rank ${this.save.adventureRank}` : message);
    this.questTitle.setText(this.quest.toSummary());
    if (this.currentStep?.stepId === 'downtown' && !this.save.flags['quest.chapter_i_act_ii.worker_funds_received']) {
      this.save.mora += 36000;
      this.save.flags['quest.chapter_i_act_ii.worker_funds_received'] = true;
      this.showToast('Childe provided 36,000 Mora for the Rite preparations.');
    }
    this.scheduleSave();
    this.ensureCurrentObjectiveVisible();
    this.syncUnlockedPartyMembers();
    this.guardSensors = this.currentStep?.objectiveType === 'STEALTH_ZONE'
      ? [{ x: 600, y: 340, facingX: 1, facingY: 0, range: 240, halfAngleRadians: 0.42 }, { x: 830, y: 430, facingX: -1, facingY: 0, range: 210, halfAngleRadians: 0.48 }]
      : [];
    if (!this.guardSensors.length) this.guardGraphics?.clear();
    this.stealthClearSeconds = 0;
    if (this.currentStep?.targetEnemyId && (!this.currentStep.targetZoneId || this.currentStep.targetZoneId === this.save.zoneId) && this.enemyActors.every((enemy) => enemy.mode === 'defeated')) this.spawnEnemiesForZone();
    if (this.currentStep?.targetZoneId === this.save.zoneId && this.currentStep.objectiveType === 'GO_TO_ZONE') {
      const next = this.quest.progress({ type: 'GO_TO_ZONE', targetId: this.save.zoneId });
      if (next) this.onQuestChange(next.message, next.rankUp ?? false);
    }
  }

  private syncUnlockedPartyMembers(): void {
    if ((this.save.flags['quest.prologue_act_iii.dvalin_defeated'] || this.save.completedQuestIds.includes('prologue_act_iii')) && !this.save.roster.includes('barbara')) {
      this.save.roster.push('barbara');
      this.showToast('Barbara joined your roster. Hold a party slot to assign her.');
      this.scheduleSave();
    }
    if (this.currentStep?.stepId === 'chasing_shadows' && !this.save.roster.includes('diluc')) {
      this.save.roster.push('diluc');
      this.showToast('Trial character unlocked: Diluc. Hold a party slot to assign him.');
      this.scheduleSave();
    }
  }

  private ensureCurrentObjectiveVisible(): void {
    const step = this.currentStep;
    if (!step || (step.targetZoneId && step.targetZoneId !== this.save.zoneId)) return;
    if (step.targetPropId && !this.props.some((prop) => prop.definition.propId === step.targetPropId)) {
      const kind = step.objectiveType === 'ENTER_DOMAIN' ? 'domain' : step.objectiveType === 'SING_INTERACT' ? 'collectible' : step.objectiveType === 'ESCAPE_TIMER' ? 'generic' : 'puzzle';
      this.addProp({ propId: step.targetPropId, zoneId: this.save.zoneId, displayName: this.prettyId(step.targetPropId), kind }, 650, 380, 1);
    }
    if (step.objectiveType === 'COLLECT_ITEM' && step.targetItemId && !this.props.some((prop) => prop.definition.itemId === step.targetItemId)) {
      this.addProp({ propId: `collect_${step.targetItemId}`, zoneId: this.save.zoneId, displayName: this.prettyId(step.targetItemId), kind: 'collectible', itemId: step.targetItemId }, 650, 382, 1);
    }
    if (step.targetNpcId && !this.props.some((prop) => prop.definition.propId === `npc_${step.targetNpcId}`)) {
      const npc = this.content.npcs.find((item) => item.npcId === step.targetNpcId);
      if (npc) this.addProp({ propId: `npc_${npc.npcId}`, zoneId: this.save.zoneId, displayName: npc.displayName, kind: 'npc' }, 652, 382, 1);
    }
  }

  private rewardAdventureXp(amount: number): void {
    const oldRank = this.save.adventureRank;
    this.save.adventureXp += amount;
    while (this.save.adventureXp >= this.save.adventureRank * 100 && this.save.adventureRank < 60) {
      this.save.adventureXp -= this.save.adventureRank * 100;
      this.save.adventureRank += 1;
    }
    if (this.save.adventureRank > oldRank) this.showToast(`Adventure Rank ${this.save.adventureRank} · ${amount} EXP`);
  }

  private addItem(itemId: string, count: number): void {
    this.save.inventory[itemId] = (this.save.inventory[itemId] ?? 0) + count;
  }

  private consumeItem(itemId: string, count: number): boolean {
    if ((this.save.inventory[itemId] ?? 0) < count) return false;
    this.save.inventory[itemId] = (this.save.inventory[itemId] ?? 0) - count;
    return true;
  }

  private nearestProp(radius = 88): RuntimeProp | undefined {
    return this.props.filter((prop) => Math.hypot(prop.x - this.save.x, prop.y - this.save.y) <= radius)
      .sort((a, b) => Math.hypot(a.x - this.save.x, a.y - this.save.y) - Math.hypot(b.x - this.save.x, b.y - this.save.y))[0];
  }

  private get currentZone(): ContentBundle['zones'][number] {
    return this.content.zones.find((zone) => zone.zoneId === this.save.zoneId) ?? this.content.zones[0]!;
  }

  private get currentStep(): QuestStep | undefined { return this.quest.currentStep; }
  private get activeCharacter(): string { return this.save.party[this.save.partyIndex] ?? 'traveler'; }
  private get activeElement(): Element { return this.activeCharacter === 'traveler' ? this.save.travelerElement : ELEMENT_BY_CHARACTER[this.activeCharacter] ?? 'Anemo'; }

  private getPartyTextureKey(characterId: string): string {
    const asset = this.content.assets.find((entry) => entry.assetKey === characterId && this.textures.exists(entry.assetKey));
    if (asset) return asset.assetKey;
    const key = `actor_${characterId}`;
    if (!this.textures.exists(key)) this.createPixelTexture(key, CHARACTER_COLORS[characterId] ?? CHARACTER_COLORS.traveler, false);
    return key;
  }

  private getPartyAsset(characterId: string): string | undefined {
    const asset = this.content.assets.find((entry) => entry.assetKey === characterId && this.textures.exists(entry.assetKey));
    return asset?.assetKey;
  }

  private elementColor(element: Element): number {
    return ({ Pyro: 0xef7456, Hydro: 0x65b6d1, Cryo: 0x8bd9e7, Electro: 0xbb82de, Anemo: 0x8bc58e, Geo: 0xe1bd69 })[element];
  }

  private reactionHint(name: string): string {
    return ({
      Melt: 'amplified strike', Vaporize: 'amplified strike', Freeze: 'target frozen', Overload: 'blast and knockback',
      'Electro-Charged': 'lightning jumps', Superconduct: 'wide cryo shock', Swirl: 'element spreads', Crystallize: 'protective crystal shield',
    })[name] ?? 'elemental effect';
  }

  private applyReactionArea(primary: EnemyActor, reaction: string, radius: number, element: Element, baseDamage: number): void {
    const areaReactions = ['Overload', 'Electro-Charged', 'Superconduct', 'Swirl', 'Freeze'];
    if (!areaReactions.includes(reaction)) return;
    const nearby = this.enemyActors.filter((enemy) => enemy !== primary && enemy.mode !== 'defeated' && Math.hypot(enemy.x - primary.x, enemy.y - primary.y) <= radius);
    const chainTargets = reaction === 'Electro-Charged' ? nearby.slice(0, 2) : nearby;
    for (const enemy of chainTargets) {
      if (reaction === 'Swirl') {
        enemy.aura = element;
        this.showDamage(enemy.x, enemy.y - 32, 8, '#bfe0bf');
        continue;
      }
      if (reaction === 'Freeze') {
        enemy.frozenSeconds = 1.1;
        enemy.mode = 'frozen';
        continue;
      }
      const splash = damageEnemy(enemy, Math.max(5, Math.round(baseDamage * 0.38)), element, undefined, { x: primary.x, y: primary.y }, this.facing);
      this.showDamage(enemy.x, enemy.y - 32, splash.damage, '#e4d9ff');
      if (reaction === 'Overload') {
        const dx = enemy.x - primary.x;
        const dy = enemy.y - primary.y;
        const distance = Math.max(1, Math.hypot(dx, dy));
        enemy.x += (dx / distance) * 36;
        enemy.y += (dy / distance) * 36;
      }
      if (splash.defeated) this.onEnemyDefeated(enemy);
    }
  }

  private playActorState(state: string): void {
    if (!this.player?.active) return;
    const assetKey = this.getPartyAsset(this.activeCharacter);
    this.actionAnimationUntil = Date.now() + (state === 'elemental_burst' ? 800 : state === 'attack_combo' ? 360 : 440);
    const animation = assetKey ? `${assetKey}_${state}_${this.directionName(this.facing)}` : undefined;
    if (animation && this.anims.exists(animation)) {
      this.player.play(animation, true);
      return;
    }
    this.tweens.killTweensOf(this.player);
    this.player.setScale(1.6, 1.6);
    this.tweens.add({ targets: this.player, scaleX: 1.82, scaleY: 1.4, duration: state === 'attack_combo' ? 65 : 90, yoyo: true, repeat: state === 'attack_combo' ? 1 : 0 });
  }

  private showDamage(x: number, y: number, damage: number, color: string): void {
    const text = this.add.text(x, y, String(damage), { fontFamily: 'monospace', fontSize: damage > 70 ? '20px' : '15px', color, stroke: '#473b42', strokeThickness: 3 }).setOrigin(0.5).setDepth(850);
    this.tweens.add({ targets: text, y: y - 44, alpha: 0, duration: 650, ease: 'Cubic.Out', onComplete: () => text.destroy() });
  }

  private spawnPulse(x: number, y: number, color: number, radius: number): void {
    const pulse = this.add.circle(x, y, 5, color, 0.45).setStrokeStyle(4, color, 0.95).setDepth(y + 40);
    this.tweens.add({ targets: pulse, scale: radius / 5, alpha: 0, duration: 360, ease: 'Cubic.Out', onComplete: () => pulse.destroy() });
  }

  private showToast(message: string): void {
    if (!this.toast) return;
    this.toast.setText(message).setVisible(true);
    this.toastUntil = Date.now() + 2400;
    this.eventLog.unshift(message);
    this.eventLog = this.eventLog.slice(0, 3);
  }

  private updateHud(): void {
    if (!this.zoneTitle) return;
    this.questTitle.setText(this.quest.toSummary());
    this.questDescription.setText(`${this.currentStep?.description ?? 'Explore Mondstadt and Liyue'}${this.currentStep?.requiredCount ? `  ${this.save.stepProgress}/${this.currentStep.requiredCount}` : ''}`);
    const gate = this.quest.getGateText();
    const stealthStatus = this.currentStep?.objectiveType === 'STEALTH_ZONE' ? (this.detected ? ' · DETECTED' : ` · alert ${Math.round(this.stealth.progress * 100)}%`) : '';
    const compactStatus = `${this.activeCharacter.toUpperCase()} · ${this.activeElement}${this.isCrouching ? ' · sneak' : this.isGliding ? ' · glide' : this.isClimbing ? ' · climb' : this.isInWater() ? ' · swim' : ''}${stealthStatus}`;
    this.statusText.setText(gate ?? compactStatus);
    this.hpText.setText(`HP ${Math.ceil(this.save.hp)}/${this.save.maxHp} · Mora ${this.save.mora.toLocaleString()}`);
    this.staminaText.setText(`STA ${Math.round(this.save.stamina)}%${this.quest.escapeSeconds > 0 ? ` · ESC ${Math.ceil(this.quest.escapeSeconds)}s` : ''}`);
    this.energyText.setText(`BURST ${Math.round(this.save.energy)}%${Date.now() < this.crystalShieldUntil ? ' ◇' : ''}`);
    this.timeText.setText(`☼ ${this.clock.label}`);
    this.rankText.setText(`AR ${this.save.adventureRank} · ${this.save.adventureXp} EXP`);
    const boss = this.enemyActors.find((enemy) => enemy.phaseCount > 1);
    const mechanic = boss?.weakPointOpen ? '   · NECK EXPOSED' : boss?.definition.enemyId === 'osial' ? `   · Ballista ${this.ballistaShots.size}/3` : '';
    this.enemyHudText.setText(boss ? `${boss.definition.displayName}   Phase ${boss.phase}/${boss.phaseCount}   ${Math.ceil(boss.hp)}/${boss.maxHp}${mechanic}` : '');
    this.enemyHudText.setVisible(Boolean(boss));
    if (this.bossHudPanel) this.setVisible(this.bossHudPanel, Boolean(boss));
    if (this.bossHudGraphics) {
      this.bossHudGraphics.clear();
      if (boss) {
        const barWidth = this.viewWidth() <= 1280 ? 338 : 378;
        const left = (this.viewWidth() - barWidth) / 2;
        const y = (this.content.uiLayout?.hud?.bossBar?.offsetY ?? 16) + 30;
        this.bossHudGraphics.fillStyle(0x251d28, 0.96).fillRoundedRect(left, y, barWidth, 7, 3);
        this.bossHudGraphics.fillStyle(boss.phase > 1 ? 0xd08baf : 0xc46454, 0.98)
          .fillRoundedRect(left + 1, y + 1, (barWidth - 2) * Phaser.Math.Clamp(boss.hp / boss.maxHp, 0, 1), 5, 2);
        this.bossHudGraphics.setVisible(true);
      } else this.bossHudGraphics.setVisible(false);
    }
    const nearby = this.nearestProp(100);
    const hideKeyboardHintOnTouch = this.content.uiLayout?.hud?.contextPrompt?.hideDefaultKeyboardHintOnTouch ?? false;
    const touchPrompt = hideKeyboardHintOnTouch && this.sys.game.device.input.touch;
    const prompt = this.modalKind
      ? ''
      : nearby
        ? `${touchPrompt ? 'INTERACT' : 'E'}  ${nearby.definition.displayName}${nearby.definition.kind === 'exit' ? '  · travel' : ''}`
        : touchPrompt ? '' : 'WASD move  ·  Space attack  ·  Q skill (hold)  ·  E interact  ·  M map';
    this.promptText.setText(prompt);
    if (this.contextHudPanel) this.setVisible(this.contextHudPanel, !this.modalKind && (!touchPrompt || Boolean(nearby)));
    this.touch?.refreshParty();
    this.updateMinimap();
  }

  private updateMinimap(): void {
    const map = this.minimapGraphics;
    if (!map) return;
    const layout = this.content.uiLayout?.hud?.minimap;
    const x = layout?.offsetX ?? 20;
    const y = layout?.offsetY ?? 14;
    const innerX = x + (layout?.mapInnerInsetPx ?? 12);
    const innerY = y + (layout?.mapInnerInsetPx ?? 12);
    const innerWidth = (layout?.width ?? 112) - 2 * (layout?.mapInnerInsetPx ?? 12);
    const innerHeight = (layout?.height ?? 112) - 2 * (layout?.mapInnerInsetPx ?? 12);
    if (this.minimapZoneId !== this.save.zoneId) {
      map.clear();
      map.fillStyle(0x15262b, 0.82).fillRoundedRect(innerX, innerY, innerWidth, innerHeight, 3);
      const layers = this.getTileLayers();
      if (layers.length && this.worldWidthTiles > 0 && this.worldHeightTiles > 0) {
        const cellWidth = innerWidth / this.worldWidthTiles;
        const cellHeight = innerHeight / this.worldHeightTiles;
        const colors: Record<string, number> = {
          water: 0x3991a2, grass: 0x74965e, sand: 0xd5ba78, dirt: 0x9e7952, stone: 0x9ca098, cliff: 0x4b5753,
        };
        const layer = layers.find((item) => item.visible !== false);
        if (layer) {
          layer.tileIds.forEach((tileId, index) => {
            const tile = this.content.tiles.find((item) => item.tileId === tileId);
            if (!tile) return;
            const terrain = tile.terrainTag ?? 'grass';
            const color = colors[terrain] ?? colors.grass ?? 0x74965e;
            const column = index % this.worldWidthTiles;
            const row = Math.floor(index / this.worldWidthTiles);
            map.fillStyle(color, 0.95).fillRect(innerX + column * cellWidth, innerY + row * cellHeight, Math.ceil(cellWidth), Math.ceil(cellHeight));
          });
        }
      } else {
        map.lineStyle(2, 0x8f9d77, 0.5).strokeRoundedRect(innerX + 8, innerY + 18, innerWidth - 16, innerHeight - 34, 4);
      }
      this.minimapZoneId = this.save.zoneId;
    }
    const playerX = innerX + Phaser.Math.Clamp(this.save.x / this.mapPixelWidth(), 0, 1) * innerWidth;
    const playerY = innerY + Phaser.Math.Clamp((this.save.y - this.worldMapTop()) / this.mapPixelHeight(), 0, 1) * innerHeight;
    if (this.minimapMarker) this.minimapMarker.setPosition(playerX, playerY);
    else {
      const marker = this.children.getByName('minimap-player') as Phaser.GameObjects.Graphics | null;
      marker?.clear().fillStyle(0xf4d482, 1).fillCircle(playerX, playerY, 3);
    }
  }

  private get minimapGraphics(): Phaser.GameObjects.Graphics | undefined {
    return this.children.getByName('minimap') as Phaser.GameObjects.Graphics | undefined;
  }

  private scheduleSave(): void { this.pendingSave = true; }

  private async saveNow(): Promise<void> {
    try {
      this.save.x = this.player?.x ?? this.save.x;
      this.save.y = this.player?.y ?? this.save.y;
      await this.saveStore.save(this.save);
    } catch (error) {
      console.error('Could not persist expedition state', error);
    }
  }

  private prettyId(value: string): string {
    return value.split('_').map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join(' ');
  }

  private prettyItem(value: string): string {
    return this.content.items.find((item) => item.itemId === value)?.displayName ?? this.prettyId(value);
  }

  private zone(zoneId: string): ContentBundle['zones'][number] {
    return this.content.zones.find((zone) => zone.zoneId === zoneId) ?? this.currentZone;
  }

  private hash(value: string): number {
    let result = 0;
    for (let i = 0; i < value.length; i += 1) result = ((result << 5) - result + value.charCodeAt(i)) | 0;
    return Math.abs(result);
  }

  private positionObject(object: Phaser.GameObjects.GameObject | undefined, x: number, y: number): void {
    if (!object) return;
    const target = object as Phaser.GameObjects.GameObject & { setPosition: (x: number, y: number) => unknown };
    target.setPosition(x, y);
  }

  private setVisible(object: Phaser.GameObjects.GameObject, visible: boolean): void {
    const target = object as Phaser.GameObjects.GameObject & { setVisible: (value: boolean) => unknown };
    target.setVisible(visible);
  }
}

