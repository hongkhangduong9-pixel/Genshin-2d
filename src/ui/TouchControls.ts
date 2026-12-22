import Phaser from 'phaser';
import type { UiLayoutButtonDefinition, UiLayoutDefinition } from '../core/model';

export interface PartySlotState {
  characterId: string;
  element: string;
  active: boolean;
  hpRatio: number;
}

export interface TouchActions {
  move: (x: number, y: number) => void;
  attack: () => void;
  skill: (holdMs: number) => void;
  burst: () => void;
  dash: () => void;
  interact: () => void;
  sight: () => void;
  sing: () => void;
  distract: () => void;
  sneak: () => void;
  glide: () => void;
  climb: () => void;
  advanceTime: () => void;
  map: () => void;
  inventory: () => void;
  quest: () => void;
  menu: () => void;
  audio: () => void;
  switchParty: (index: number) => void;
  choosePartySlot: (index: number) => void;
  partyState: (index: number) => PartySlotState;
}

interface PositionedObject {
  setPosition: (x: number, y: number) => unknown;
}

interface PositionBinding {
  object: PositionedObject;
  position: (width: number, height: number) => Phaser.Math.Vector2;
}

interface PartyButtonState {
  panel: Phaser.GameObjects.GameObject;
  activePanel?: Phaser.GameObjects.GameObject;
  hitArea: Phaser.GameObjects.Rectangle;
  avatar: Phaser.GameObjects.Image;
  activeRing?: Phaser.GameObjects.Image;
  label: Phaser.GameObjects.Text;
  hpBar: Phaser.GameObjects.Graphics;
  index: number;
  lastHpRatio: number;
  lastActive?: boolean;
  lastCharacterId?: string;
  holdTimer?: ReturnType<typeof setTimeout>;
  wasHeld: boolean;
}

const defaultActionButtons: UiLayoutButtonDefinition[] = [
  { id: 'attack', icon: 'attack', offsetX: -102, offsetY: -106, displaySize: 80, hitRadius: 45 },
  { id: 'skill', icon: 'skill_hold', offsetX: -196, offsetY: -84, displaySize: 58, hitRadius: 34 },
  { id: 'burst', icon: 'burst', offsetX: -180, offsetY: -178, displaySize: 58, hitRadius: 34 },
  { id: 'dash', icon: 'dash', offsetX: -86, offsetY: -208, displaySize: 58, hitRadius: 34 },
  { id: 'interact', icon: 'interact', offsetX: -278, offsetY: -92, displaySize: 54, hitRadius: 32 },
  { id: 'more', icon: 'more', offsetX: -260, offsetY: -178, displaySize: 46, hitRadius: 28 },
];

const defaultUtilityButtons: UiLayoutButtonDefinition[] = [
  { id: 'menu', icon: 'menu', action: 'openMenu', offsetX: -41 },
  { id: 'quest', icon: 'quest', action: 'quest', offsetX: -93 },
  { id: 'inventory', icon: 'inventory', action: 'inventory', offsetX: -145 },
  { id: 'map', icon: 'map', action: 'map', offsetX: -197 },
  { id: 'time', icon: 'time', action: 'advanceTime', offsetX: -249 },
];

const defaultDrawerButtons: UiLayoutButtonDefinition[] = [
  { id: 'glide', icon: 'glide', label: 'GLIDE' },
  { id: 'climb', icon: 'climb', label: 'CLIMB' },
  { id: 'crouch', icon: 'crouch', label: 'SNEAK' },
  { id: 'sight', icon: 'elemental_sight', label: 'SIGHT' },
  { id: 'sing', icon: 'sing', label: 'SING' },
  { id: 'distract', icon: 'distract', label: 'BAIT' },
  { id: 'time', icon: 'time', label: '+6H' },
  { id: 'audio', icon: 'audio', label: 'SFX' },
];

export class TouchControls {
  private readonly joystickCenter = new Phaser.Math.Vector2();
  private readonly joystickRadius: number;
  private readonly joystickCaptureRadius: number;
  private readonly deadzoneRatio: number;
  private readonly base: Phaser.GameObjects.Arc;
  private readonly thumb: Phaser.GameObjects.Arc;
  private baseArt?: Phaser.GameObjects.Image;
  private thumbArt?: Phaser.GameObjects.Image;
  private readonly controlObjects: Phaser.GameObjects.GameObject[] = [];
  private readonly drawerObjects: Phaser.GameObjects.GameObject[] = [];
  private readonly positionBindings: PositionBinding[] = [];
  private readonly partyButtons: PartyButtonState[] = [];
  private joystickPointer = -1;
  private skillStartedAt = 0;
  private skillPointer = -1;
  private skillRing?: Phaser.GameObjects.Image;
  private skillRingTimer?: Phaser.Time.TimerEvent;
  private drawerOpen = false;
  private modalOpen = false;

  public constructor(
    private readonly scene: Phaser.Scene,
    private readonly actions: TouchActions,
    private readonly layout?: UiLayoutDefinition,
  ) {
    const joystickLayout = layout?.joystick;
    this.joystickRadius = joystickLayout?.radius ?? 64;
    this.joystickCaptureRadius = joystickLayout?.captureHitRadius ?? 88;
    this.deadzoneRatio = joystickLayout?.deadzoneRatio ?? 0.2;
    this.drawerOpen = layout?.toolsDrawer?.defaultOpen ?? false;
    this.joystickCenter.set(joystickLayout?.offsetX ?? 114, scene.scale.height + (joystickLayout?.offsetY ?? -108));

    this.base = scene.add.circle(0, 0, this.joystickRadius, 0x14232a, 0.44)
      .setStrokeStyle(2, 0xd8c899, 0.4).setDepth(900).setScrollFactor(0);
    this.controlObjects.push(this.base);
    this.bindPosition(this.base, (_width, height) => new Phaser.Math.Vector2(
      joystickLayout?.offsetX ?? 114,
      height + (joystickLayout?.offsetY ?? -108),
    ));
    this.base.setInteractive(
      new Phaser.Geom.Circle(this.base.displayOriginX, this.base.displayOriginY, this.joystickCaptureRadius),
      Phaser.Geom.Circle.Contains,
    );

    this.thumb = scene.add.circle(0, 0, 22, 0xc4d6b2, 0.68)
      .setStrokeStyle(2, 0x172b32, 0.85).setDepth(901).setScrollFactor(0);
    this.controlObjects.push(this.thumb);
    this.bindPosition(this.thumb, () => this.joystickCenter.clone());
    if (this.hasFrame('ui_touch_joystick', joystickLayout?.baseNormalFrame ?? 'ui_joystick_base_normal')) {
      // Phaser excludes alpha-zero objects from hit testing via willRender().
      this.base.setAlpha(0.001);
      this.baseArt = scene.add.image(0, 0, 'ui_touch_joystick', joystickLayout?.baseNormalFrame ?? 'ui_joystick_base_normal')
        .setDisplaySize(joystickLayout?.baseSize ?? 128, joystickLayout?.baseSize ?? 128).setDepth(902).setScrollFactor(0);
      this.controlObjects.push(this.baseArt);
      this.bindPosition(this.baseArt, (_width, height) => new Phaser.Math.Vector2(
        joystickLayout?.offsetX ?? 114,
        height + (joystickLayout?.offsetY ?? -108),
      ));
      this.thumb.setAlpha(0);
      this.thumbArt = scene.add.image(0, 0, 'ui_touch_joystick', joystickLayout?.knobNormalFrame ?? 'ui_joystick_knob_normal')
        .setDisplaySize(joystickLayout?.knobSize ?? 54, joystickLayout?.knobSize ?? 54).setDepth(903).setScrollFactor(0);
      this.controlObjects.push(this.thumbArt);
      this.bindPosition(this.thumbArt, () => this.joystickCenter.clone());
    }

    this.createActionCluster();
    this.createUtilityStrip();
    this.createPartyButtons();
    this.createToolsDrawer();
    this.reflow();

    this.base.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (this.modalOpen) return;
      this.joystickPointer = pointer.id;
      this.baseArt?.setFrame(joystickLayout?.baseActiveFrame ?? 'ui_joystick_base_active');
      this.thumbArt?.setFrame(joystickLayout?.knobPressedFrame ?? 'ui_joystick_knob_pressed');
      this.updateJoystick(pointer.x, pointer.y);
    });
    scene.input.on('pointermove', this.onPointerMove, this);
    scene.input.on('pointerup', this.onPointerUp, this);
    scene.scale.on(Phaser.Scale.Events.RESIZE, this.reflow, this);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      scene.input.off('pointermove', this.onPointerMove, this);
      scene.input.off('pointerup', this.onPointerUp, this);
      scene.scale.off(Phaser.Scale.Events.RESIZE, this.reflow, this);
      this.clearPartyTimers();
    });
  }

  public destroy(): void {
    this.scene.input.off('pointermove', this.onPointerMove, this);
    this.scene.input.off('pointerup', this.onPointerUp, this);
    this.scene.scale.off(Phaser.Scale.Events.RESIZE, this.reflow, this);
    this.stopSkillRing();
    this.clearPartyTimers();
  }

  public setModalOpen(open: boolean): void {
    this.modalOpen = open;
    if (open) {
      this.setDrawerOpen(false);
      this.joystickPointer = -1;
      this.skillPointer = -1;
      this.stopSkillRing();
      this.clearPartyTimers();
      this.thumb.setPosition(this.joystickCenter.x, this.joystickCenter.y);
      this.thumbArt?.setPosition(this.joystickCenter.x, this.joystickCenter.y).setFrame('ui_joystick_knob_normal');
      this.baseArt?.setFrame('ui_joystick_base_normal');
      this.actions.move(0, 0);
    }
    this.controlObjects.forEach((object) => {
      const drawerObject = this.drawerObjects.includes(object);
      this.setVisible(object, !open && (!drawerObject || this.drawerOpen));
      if (object.input) object.input.enabled = !open && (!drawerObject || this.drawerOpen);
    });
  }

  public refreshParty(): void {
    for (const partyButton of this.partyButtons) {
      const state = this.actions.partyState(partyButton.index);
      if (partyButton.lastCharacterId !== state.characterId) {
        partyButton.label.setText(state.characterId.replaceAll('_', ' ').toUpperCase());
        partyButton.lastCharacterId = state.characterId;
      }
      if (partyButton.activePanel) this.setVisible(partyButton.activePanel, state.active);
      else this.setAlpha(partyButton.panel, state.active ? 1 : 0.8);
      partyButton.activeRing?.setVisible(state.active);
      const hpWidth = this.layout?.partyColumn?.miniHpBar?.width ?? 62;
      const hpHeight = this.layout?.partyColumn?.miniHpBar?.height ?? 6;
      if (partyButton.lastHpRatio !== state.hpRatio) {
        partyButton.hpBar.clear().fillStyle(0x202a2a, 0.95).fillRoundedRect(0, 0, hpWidth, hpHeight, 3)
          .fillStyle(state.hpRatio < 0.3 ? 0xe36a58 : 0x86c47b, 1)
          .fillRoundedRect(0, 0, hpWidth * Phaser.Math.Clamp(state.hpRatio, 0, 1), hpHeight, 3);
        partyButton.lastHpRatio = state.hpRatio;
      }
      if (partyButton.lastActive !== state.active) {
        partyButton.avatar.setTint(state.active ? 0xffffff : 0xc8d0c5);
        partyButton.lastActive = state.active;
      }
    }
  }

  private createActionCluster(): void {
    if (this.hasFrame('ui_panels_core', 'ui_panel_action_cluster_bg')) {
      const background = this.scene.add.nineslice(0, 0, 'ui_panels_core', 'ui_panel_action_cluster_bg', 320, 248, 10, 10, 10, 10)
        .setOrigin(0).setDepth(895).setScrollFactor(0);
      this.controlObjects.push(background);
      this.bindPosition(background, (viewWidth, viewHeight) => new Phaser.Math.Vector2(viewWidth - 334, viewHeight - 270));
    }

    const buttons = this.layout?.actionCluster?.buttons?.length ? this.layout.actionCluster.buttons : defaultActionButtons;
    for (const button of buttons) {
      const position = (viewWidth: number, viewHeight: number): Phaser.Math.Vector2 => new Phaser.Math.Vector2(
        viewWidth + (button.offsetX ?? 0),
        viewHeight + (button.offsetY ?? -90),
      );
      this.createButton(button, position, this.controlObjects, button.id === 'more' ? () => this.setDrawerOpen(!this.drawerOpen) : undefined);
    }
  }

  private createUtilityStrip(): void {
    const strip = this.layout?.topUtilityStrip;
    const margins = this.layout?.safeMargins;
    const buttons = strip?.buttons?.length ? strip.buttons : defaultUtilityButtons;
    for (const button of buttons) {
      const hitRadius = button.hitRadius ?? strip?.hitRadius ?? 25;
      const safeX = margins?.x ?? 20;
      const safeY = margins?.y ?? 14;
      const position = (width: number, height: number): Phaser.Math.Vector2 => new Phaser.Math.Vector2(
        Phaser.Math.Clamp(width + (button.offsetX ?? 0), safeX + hitRadius, width - safeX - hitRadius),
        Phaser.Math.Clamp(strip?.offsetY ?? 35, safeY + hitRadius, height - safeY - hitRadius),
      );
      this.createButton(button, position, this.controlObjects, undefined, strip?.buttonSize ?? 42, hitRadius);
    }
  }

  private createPartyButtons(): void {
    const partyLayout = this.layout?.partyColumn;
    const slots = partyLayout?.slots ?? 4;
    const width = partyLayout?.cardWidth ?? 118;
    const height = partyLayout?.cardHeight ?? 44;
    const gap = partyLayout?.gap ?? 8;
    const startY = partyLayout?.startOffsetY ?? 128;
    const offsetX = partyLayout?.offsetX ?? -20;
    for (let index = 0; index < slots; index += 1) {
      const y = startY + index * (height + gap);
      const cardFrame = partyLayout?.cardFrame ?? 'ui_panel_party_card';
      const activeCardFrame = partyLayout?.activeCardFrame ?? 'ui_panel_party_card_active';
      const canRenderPanel = this.hasFrame('ui_panels_core', cardFrame);
      let panel: Phaser.GameObjects.GameObject;
      let activePanel: Phaser.GameObjects.GameObject | undefined;
      if (canRenderPanel) {
        const inactive = this.scene.add.nineslice(0, 0, 'ui_panels_core', cardFrame, width, height, 7, 7, 7, 7)
          .setOrigin(0).setDepth(908).setScrollFactor(0);
        panel = inactive;
        if (this.hasFrame('ui_panels_core', activeCardFrame)) {
          activePanel = this.scene.add.nineslice(0, 0, 'ui_panels_core', activeCardFrame, width, height, 7, 7, 7, 7)
            .setOrigin(0).setDepth(908).setScrollFactor(0).setVisible(false);
        }
      } else {
        panel = this.scene.add.rectangle(0, 0, width, height, 0x253d43, 0.84)
          .setOrigin(0).setStrokeStyle(2, 0xd8c899, 0.62).setDepth(908).setScrollFactor(0);
      }
      this.controlObjects.push(panel);
      if (activePanel) this.controlObjects.push(activePanel);
      // Keep transparent hit targets render-eligible so Phaser's input manager can test them.
      const hitArea = this.scene.add.rectangle(0, 0, width, height, 0xffffff, 0.001).setOrigin(0).setDepth(914).setScrollFactor(0).setInteractive();
      const characterId = this.actions.partyState(index).characterId;
      const avatarKey = this.scene.textures.exists(characterId) ? characterId : `actor_${characterId}`;
      const avatar = this.scene.add.image(0, 0, this.scene.textures.exists(avatarKey) ? avatarKey : 'actor_traveler')
        .setDisplaySize(partyLayout?.avatarSize ?? 36, partyLayout?.avatarSize ?? 36).setDepth(910).setScrollFactor(0);
      avatar.setOrigin(0.5);
      const ringFrame = partyLayout?.activeRingFrame ?? 'ui_hud_party_ring_active';
      let activeRing: Phaser.GameObjects.Image | undefined;
      if (this.hasFrame('ui_touch_joystick', ringFrame)) {
        activeRing = this.scene.add.image(0, 0, 'ui_touch_joystick', ringFrame)
          .setDisplaySize(43, 43).setDepth(911).setScrollFactor(0).setVisible(false);
      }
      const label = this.scene.add.text(0, 0, String(index + 1), { fontFamily: 'monospace', fontSize: '9px', color: '#f5e9c8', fontStyle: 'bold' })
        .setOrigin(0, 0.5).setDepth(912).setScrollFactor(0);
      const hpBar = this.scene.add.graphics().setDepth(913).setScrollFactor(0);
      this.controlObjects.push(hitArea, avatar, label, hpBar);
      if (activeRing) this.controlObjects.push(activeRing);
      const cardPosition = (viewWidth: number): Phaser.Math.Vector2 => new Phaser.Math.Vector2(viewWidth + offsetX - width, y);
      const avatarPosition = (viewWidth: number): Phaser.Math.Vector2 => new Phaser.Math.Vector2(viewWidth + offsetX - width + 22, y + height / 2);
      const labelPosition = (viewWidth: number): Phaser.Math.Vector2 => new Phaser.Math.Vector2(viewWidth + offsetX - width + 46, y + 15);
      const hpPosition = (viewWidth: number): Phaser.Math.Vector2 => new Phaser.Math.Vector2(viewWidth + offsetX - width + 46, y + 29);
      this.bindPosition(panel, (viewWidth) => cardPosition(viewWidth));
      if (activePanel) this.bindPosition(activePanel, (viewWidth) => cardPosition(viewWidth));
      this.bindPosition(hitArea, (viewWidth) => cardPosition(viewWidth));
      this.bindPosition(avatar, (viewWidth) => avatarPosition(viewWidth));
      if (activeRing) this.bindPosition(activeRing, (viewWidth) => avatarPosition(viewWidth));
      this.bindPosition(label, (viewWidth) => labelPosition(viewWidth));
      this.bindPosition(hpBar, (viewWidth) => hpPosition(viewWidth));

      const state: PartyButtonState = { panel, activePanel, hitArea, avatar, activeRing, label, hpBar, index, lastHpRatio: -1, wasHeld: false };
      this.partyButtons.push(state);
      hitArea.on('pointerdown', () => {
        state.wasHeld = false;
        if (state.holdTimer) clearTimeout(state.holdTimer);
        state.holdTimer = setTimeout(() => {
          state.wasHeld = true;
          this.actions.choosePartySlot(index);
        }, partyLayout?.holdToPickMs ?? 500);
      });
      hitArea.on('pointerup', () => {
        if (state.holdTimer) clearTimeout(state.holdTimer);
        if (!state.wasHeld) this.actions.switchParty(index);
      });
      hitArea.on('pointerout', () => {
        if (state.holdTimer) clearTimeout(state.holdTimer);
      });
    }
    this.refreshParty();
  }

  private createToolsDrawer(): void {
    const drawer = this.layout?.toolsDrawer;
    const panelWidth = drawer?.panelWidth ?? 230;
    const panelHeight = drawer?.panelHeight ?? 122;
    const panelOffsetX = drawer?.panelOffsetX ?? -480;
    const panelOffsetY = drawer?.panelOffsetY ?? -336;
    let panel: Phaser.GameObjects.GameObject & PositionedObject;
    if (this.hasFrame('ui_panels_core', drawer?.panelFrameKey ?? 'ui_panel_drawer_bg')) {
      panel = this.scene.add.nineslice(0, 0, 'ui_panels_core', drawer?.panelFrameKey ?? 'ui_panel_drawer_bg', panelWidth, panelHeight, 8, 8, 8, 8)
        .setOrigin(0).setDepth(920).setScrollFactor(0);
    } else {
      panel = this.scene.add.rectangle(0, 0, panelWidth, panelHeight, 0x172b32, 0.9)
        .setOrigin(0).setStrokeStyle(2, 0xd8c899).setDepth(920).setScrollFactor(0);
    }
    this.controlObjects.push(panel);
    this.drawerObjects.push(panel);
    this.bindPosition(panel, (width, height) => new Phaser.Math.Vector2(width + panelOffsetX, height + panelOffsetY));

    const buttons = drawer?.buttons?.length ? drawer.buttons : defaultDrawerButtons;
    const columns = Math.max(1, drawer?.columns ?? 4);
    const buttonSize = drawer?.buttonSize ?? 44;
    const gap = drawer?.gap ?? 10;
    const padding = drawer?.padding ?? 12;
    buttons.forEach((button, index) => {
      const column = index % columns;
      const row = Math.floor(index / columns);
      const position = (width: number, height: number): Phaser.Math.Vector2 => new Phaser.Math.Vector2(
        width + panelOffsetX + padding + buttonSize / 2 + column * (buttonSize + gap),
        height + panelOffsetY + padding + buttonSize / 2 + row * (buttonSize + gap),
      );
      this.createButton(button, position, this.drawerObjects, undefined, buttonSize, drawer?.hitRadius ?? 26);
    });
    this.setDrawerOpen(this.drawerOpen);
  }

  private createButton(
    button: UiLayoutButtonDefinition,
    getPosition: (width: number, height: number) => Phaser.Math.Vector2,
    group: Phaser.GameObjects.GameObject[],
    overrideAction?: () => void,
    defaultDisplaySize = 62,
    defaultHitRadius = 30,
  ): void {
    const hitRadius = button.hitRadius ?? defaultHitRadius;
    const displaySize = button.displaySize ?? defaultDisplaySize;
    const circle = this.scene.add.circle(0, 0, hitRadius, 0x23373c, 0.64)
      .setStrokeStyle(1.5, 0xd8c899, 0.72).setDepth(910).setScrollFactor(0);
    group.push(circle);
    if (group !== this.controlObjects && !this.controlObjects.includes(circle)) this.controlObjects.push(circle);
    const frameKey = `ui_button_${button.icon}_normal`;
    let art: Phaser.GameObjects.Image | undefined;
    if (this.hasFrame('ui_buttons_mobile', frameKey)) {
      art = this.scene.add.image(0, 0, 'ui_buttons_mobile', frameKey)
        .setDisplaySize(displaySize, displaySize).setDepth(911).setScrollFactor(0);
      // Phaser ignores alpha-zero objects when it builds the input hit-test candidates.
      circle.setAlpha(0.001);
      group.push(art);
      if (group !== this.controlObjects) this.controlObjects.push(art);
    } else {
      const label = this.scene.add.text(0, 0, button.label ?? button.id.toUpperCase(), {
        fontFamily: 'monospace', fontSize: displaySize > 66 ? '11px' : '9px', color: '#f5e9c8', fontStyle: 'bold',
      }).setOrigin(0.5).setDepth(911).setScrollFactor(0);
      group.push(label);
      if (group !== this.controlObjects && !this.controlObjects.includes(label)) this.controlObjects.push(label);
      this.bindPosition(label, getPosition);
    }
    this.bindPosition(circle, getPosition);
    if (art) this.bindPosition(art, getPosition);
    circle.setInteractive(new Phaser.Geom.Circle(circle.displayOriginX, circle.displayOriginY, hitRadius), Phaser.Geom.Circle.Contains);

    const normalFrame = frameKey;
    const pressedFrame = `ui_button_${button.icon}_pressed`;
    const releaseFrame = (): void => {
      if (art && this.hasFrame('ui_buttons_mobile', normalFrame)) art.setFrame(normalFrame);
    };
    circle.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (this.modalOpen) return;
      if (art && this.hasFrame('ui_buttons_mobile', pressedFrame)) art.setFrame(pressedFrame);
      const action = button.action ?? button.id;
      if (action === 'skill') {
        this.skillStartedAt = performance.now();
        this.skillPointer = pointer.id;
        this.startSkillRing(button);
      } else if (overrideAction) overrideAction();
      else this.dispatch(action);
    });
    circle.on('pointerup', releaseFrame);
    circle.on('pointerout', releaseFrame);
  }

  private dispatch(action: string): void {
    switch (action) {
      case 'attack': this.actions.attack(); break;
      case 'burst': this.actions.burst(); break;
      case 'dash': this.actions.dash(); break;
      case 'interact': this.actions.interact(); break;
      case 'elemental_sight':
      case 'sight': this.actions.sight(); break;
      case 'sing': this.actions.sing(); break;
      case 'distract': this.actions.distract(); break;
      case 'crouch':
      case 'sneak': this.actions.sneak(); break;
      case 'glide': this.actions.glide(); break;
      case 'climb': this.actions.climb(); break;
      case 'time':
      case 'advanceTime': this.actions.advanceTime(); break;
      case 'map': this.actions.map(); break;
      case 'inventory': this.actions.inventory(); break;
      case 'quest': this.actions.quest(); break;
      case 'openMenu':
      case 'menu': this.actions.menu(); break;
      case 'audio': this.actions.audio(); break;
      default: break;
    }
  }

  private startSkillRing(button: UiLayoutButtonDefinition): void {
    const atlasKey = button.holdRingAtlas;
    const prefix = button.holdRingPrefix;
    if (!atlasKey || !prefix || !this.hasFrame(atlasKey, `${prefix}00`)) return;
    if (!this.skillRing) {
      const image = this.scene.add.image(0, 0, atlasKey, `${prefix}00`)
        .setDisplaySize((button.displaySize ?? 58) + 14, (button.displaySize ?? 58) + 14).setDepth(912).setScrollFactor(0);
      this.skillRing = image;
      this.controlObjects.push(image);
      this.bindPosition(image, (width, height) => new Phaser.Math.Vector2(width + (button.offsetX ?? 0), height + (button.offsetY ?? -84)));
    }
    this.skillRing.setVisible(true);
    let frame = 0;
    this.skillRingTimer = this.scene.time.addEvent({
      delay: 90,
      loop: true,
      callback: () => {
        frame = (frame + 1) % 4;
        const frameKey = `${prefix}${String(frame).padStart(2, '0')}`;
        if (this.skillRing && this.hasFrame(atlasKey, frameKey)) this.skillRing.setFrame(frameKey);
      },
    });
  }

  private stopSkillRing(): void {
    this.skillRingTimer?.remove(false);
    this.skillRingTimer = undefined;
    this.skillRing?.setVisible(false);
  }

  private setDrawerOpen(open: boolean): void {
    this.drawerOpen = open;
    this.drawerObjects.forEach((object) => {
      this.setVisible(object, open && !this.modalOpen);
      if (object.input) object.input.enabled = open && !this.modalOpen;
    });
  }

  private onPointerMove(pointer: Phaser.Input.Pointer): void {
    if (!this.modalOpen && pointer.id === this.joystickPointer) this.updateJoystick(pointer.x, pointer.y);
  }

  private onPointerUp(pointer: Phaser.Input.Pointer): void {
    if (pointer.id === this.joystickPointer) {
      this.joystickPointer = -1;
      this.thumb.setPosition(this.joystickCenter.x, this.joystickCenter.y);
      this.thumbArt?.setPosition(this.joystickCenter.x, this.joystickCenter.y).setFrame('ui_joystick_knob_normal');
      this.baseArt?.setFrame('ui_joystick_base_normal');
      this.actions.move(0, 0);
    }
    if (pointer.id === this.skillPointer) {
      this.skillPointer = -1;
      this.stopSkillRing();
      this.actions.skill(Math.min(2000, performance.now() - this.skillStartedAt));
    }
  }

  private updateJoystick(pointerX: number, pointerY: number): void {
    const dx = pointerX - this.joystickCenter.x;
    const dy = pointerY - this.joystickCenter.y;
    const distance = Math.hypot(dx, dy);
    const scale = distance > this.joystickRadius ? this.joystickRadius / distance : 1;
    const x = dx * scale;
    const y = dy * scale;
    this.thumb.setPosition(this.joystickCenter.x + x, this.joystickCenter.y + y);
    this.thumbArt?.setPosition(this.joystickCenter.x + x, this.joystickCenter.y + y);
    const magnitude = Math.min(1, Math.hypot(x, y) / this.joystickRadius);
    const quantizedMagnitude = magnitude < this.deadzoneRatio ? 0 : Math.max(0.35, magnitude);
    const angle = Math.atan2(y, x);
    const octant = Math.round(angle / (Math.PI / 4));
    const quantizedAngle = octant * (Math.PI / 4);
    this.actions.move(Math.cos(quantizedAngle) * quantizedMagnitude, Math.sin(quantizedAngle) * quantizedMagnitude);
  }

  private reflow(): void {
    this.positionBindings.forEach(({ object, position }) => {
      const point = position(this.viewWidth(), this.viewHeight());
      object.setPosition(point.x, point.y);
    });
    const joystickLayout = this.layout?.joystick;
    this.joystickCenter.set(joystickLayout?.offsetX ?? 114, this.viewHeight() + (joystickLayout?.offsetY ?? -108));
    this.thumb.setPosition(this.joystickCenter.x, this.joystickCenter.y);
    this.thumbArt?.setPosition(this.joystickCenter.x, this.joystickCenter.y);
    this.actions.move(0, 0);
    this.joystickPointer = -1;
  }

  private bindPosition(object: Phaser.GameObjects.GameObject, position: PositionBinding['position']): void {
    const positioned = object as Phaser.GameObjects.GameObject & PositionedObject;
    this.positionBindings.push({ object: positioned, position });
    const point = position(this.viewWidth(), this.viewHeight());
    positioned.setPosition(point.x, point.y);
  }

  private clearPartyTimers(): void {
    this.partyButtons.forEach((button) => {
      if (button.holdTimer) clearTimeout(button.holdTimer);
      button.holdTimer = undefined;
    });
  }

  private viewWidth(): number {
    return Phaser.Math.Clamp(this.scene.scale.width, 1280, 1680);
  }

  private viewHeight(): number {
    return this.scene.scale.height || 720;
  }

  private hasFrame(atlasKey: string, frameKey: string): boolean {
    if (!this.scene.textures.exists(atlasKey)) return false;
    return this.scene.textures.get(atlasKey).has(frameKey);
  }

  private setVisible(object: Phaser.GameObjects.GameObject, visible: boolean): void {
    const target = object as Phaser.GameObjects.GameObject & { setVisible: (value: boolean) => unknown };
    target.setVisible(visible);
  }

  private setAlpha(object: Phaser.GameObjects.GameObject, alpha: number): void {
    const target = object as Phaser.GameObjects.GameObject & { setAlpha: (value: number) => unknown };
    target.setAlpha(alpha);
  }
}
