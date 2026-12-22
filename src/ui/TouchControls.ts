import Phaser from 'phaser';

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
  switchParty: (index: number) => void;
  choosePartySlot: (index: number) => void;
}

interface TouchButton {
  x: number;
  y: number;
  label: string;
  fill: number;
  icon: string;
  action: () => void;
}

export class TouchControls {
  private readonly joystickCenter = new Phaser.Math.Vector2(104, 602);
  private readonly joystickRadius = 58;
  private readonly base: Phaser.GameObjects.Arc;
  private readonly thumb: Phaser.GameObjects.Arc;
  private baseArt?: Phaser.GameObjects.Image;
  private thumbArt?: Phaser.GameObjects.Image;
  private joystickPointer = -1;
  private skillStartedAt = 0;
  private skillPointer = -1;
  private readonly controlObjects: Phaser.GameObjects.GameObject[] = [];

  public constructor(private readonly scene: Phaser.Scene, private readonly actions: TouchActions) {
    const safeBottom = 20;
    this.base = scene.add.circle(this.joystickCenter.x, this.joystickCenter.y, this.joystickRadius, 0x14232a, 0.55)
      .setStrokeStyle(3, 0xc4d6b2, 0.4).setDepth(900).setScrollFactor(0);
    this.controlObjects.push(this.base);
    this.base.setInteractive(
      new Phaser.Geom.Circle(this.base.displayOriginX, this.base.displayOriginY, this.joystickRadius + 28),
      Phaser.Geom.Circle.Contains,
    );
    this.thumb = scene.add.circle(this.joystickCenter.x, this.joystickCenter.y, 22, 0xc4d6b2, 0.68)
      .setStrokeStyle(2, 0x172b32, 0.85).setDepth(901).setScrollFactor(0);
    this.controlObjects.push(this.thumb);
    if (this.hasFrame('ui_touch_joystick', 'ui_joystick_base_normal')) {
      this.base.setAlpha(0);
      this.baseArt = scene.add.image(this.joystickCenter.x, this.joystickCenter.y, 'ui_touch_joystick', 'ui_joystick_base_normal')
        .setDisplaySize(112, 112).setDepth(902).setScrollFactor(0);
      this.controlObjects.push(this.baseArt);
      this.thumb.setAlpha(0);
      this.thumbArt = scene.add.image(this.joystickCenter.x, this.joystickCenter.y, 'ui_touch_joystick', 'ui_joystick_knob_normal')
        .setDisplaySize(54, 54).setDepth(903).setScrollFactor(0);
      this.controlObjects.push(this.thumbArt);
    }

    const buttons: TouchButton[] = [
      { x: 1100, y: 610 - safeBottom, label: 'ATK', icon: 'attack', fill: 0x8b5941, action: actions.attack },
      { x: 1028, y: 542 - safeBottom, label: 'SK', icon: 'skill_hold', fill: 0x39748a, action: () => undefined },
      { x: 1170, y: 536 - safeBottom, label: 'BUR', icon: 'burst', fill: 0x78508c, action: actions.burst },
      { x: 1172, y: 634 - safeBottom, label: 'DASH', icon: 'dash', fill: 0x5c7d57, action: actions.dash },
      { x: 957, y: 638 - safeBottom, label: 'USE', icon: 'interact', fill: 0x82744d, action: actions.interact },
      { x: 952, y: 554 - safeBottom, label: 'SIGHT', icon: 'elemental_sight', fill: 0x386c54, action: actions.sight },
      { x: 885, y: 624 - safeBottom, label: 'SING', icon: 'sing', fill: 0x796343, action: actions.sing },
      { x: 885, y: 548 - safeBottom, label: 'BAIT', icon: 'distract', fill: 0x65734c, action: actions.distract },
      { x: 952, y: 462 - safeBottom, label: 'CROUCH', icon: 'crouch', fill: 0x526c58, action: actions.sneak },
      { x: 1028, y: 462 - safeBottom, label: 'GLIDE', icon: 'glide', fill: 0x4a7185, action: actions.glide },
      { x: 1100, y: 462 - safeBottom, label: '+6H', icon: 'time', fill: 0x7c6944, action: actions.advanceTime },
      { x: 1168, y: 462 - safeBottom, label: 'CLIMB', icon: 'climb', fill: 0x556f66, action: actions.climb },
      { x: 780, y: 554 - safeBottom, label: 'MAP', icon: 'map', fill: 0x436c63, action: actions.map },
      { x: 780, y: 612 - safeBottom, label: 'BAG', icon: 'inventory', fill: 0x73614d, action: actions.inventory },
      { x: 780, y: 670 - safeBottom, label: 'QUEST', icon: 'quest', fill: 0x5b6777, action: actions.quest },
    ];
    for (const button of buttons) this.createButton(button);
    for (let i = 0; i < 4; i += 1) this.createPartyButton(1228, 398 + i * 58, i + 1, i);

    this.base.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      this.joystickPointer = pointer.id;
      this.baseArt?.setFrame('ui_joystick_base_active');
      this.thumbArt?.setFrame('ui_joystick_knob_pressed');
      this.updateJoystick(pointer.x, pointer.y);
    });
    scene.input.on('pointermove', this.onPointerMove, this);
    scene.input.on('pointerup', this.onPointerUp, this);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      scene.input.off('pointermove', this.onPointerMove, this);
      scene.input.off('pointerup', this.onPointerUp, this);
    });
  }

  public destroy(): void {
    this.scene.input.off('pointermove', this.onPointerMove, this);
    this.scene.input.off('pointerup', this.onPointerUp, this);
  }

  public setModalOpen(open: boolean): void {
    for (const object of this.controlObjects) {
      (object as Phaser.GameObjects.GameObject & { visible: boolean }).visible = !open;
      if (object.input) object.input.enabled = !open;
    }
    if (!open) return;
    this.joystickPointer = -1;
    this.skillPointer = -1;
    this.thumb.setPosition(this.joystickCenter.x, this.joystickCenter.y);
    this.thumbArt?.setPosition(this.joystickCenter.x, this.joystickCenter.y).setFrame('ui_joystick_knob_normal');
    this.baseArt?.setFrame('ui_joystick_base_normal');
    this.actions.move(0, 0);
  }

  private createButton(button: TouchButton): void {
    const buttonRadius = button.label === 'ATK' ? 34 : button.label.length > 4 ? 22 : 27;
    const circle = this.scene.add.circle(button.x, button.y, buttonRadius, button.fill, 0.76)
      .setStrokeStyle(2, 0xf5e9c8, 0.62).setDepth(910).setScrollFactor(0);
    this.controlObjects.push(circle);
    const frame = `ui_button_${button.icon}_normal`;
    const art = this.hasFrame('ui_buttons_mobile', frame)
      ? this.scene.add.image(button.x, button.y, 'ui_buttons_mobile', frame).setDisplaySize(62, 62).setDepth(911).setScrollFactor(0)
      : undefined;
    if (art) {
      this.controlObjects.push(art);
      circle.setAlpha(0);
    } else {
      this.controlObjects.push(this.scene.add.text(button.x, button.y, button.label, {
        fontFamily: 'monospace', fontSize: buttonRadius > 30 ? '11px' : '9px', color: '#f5e9c8', fontStyle: 'bold',
      }).setOrigin(0.5).setDepth(911).setScrollFactor(0));
    }
    circle.setInteractive(
      new Phaser.Geom.Circle(circle.displayOriginX, circle.displayOriginY, buttonRadius + 9),
      Phaser.Geom.Circle.Contains,
    );
    if (art) {
      circle.on('pointerdown', () => art.setFrame(`ui_button_${button.icon}_pressed`));
      const releaseVisual = (): void => { art.setFrame(`ui_button_${button.icon}_normal`); };
      circle.on('pointerup', releaseVisual);
      circle.on('pointerout', releaseVisual);
    }
    if (button.label === 'SK') {
      circle.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
        this.skillStartedAt = performance.now();
        this.skillPointer = pointer.id;
      });
    } else {
      circle.on('pointerdown', button.action);
    }
  }

  private createPartyButton(x: number, y: number, label: number, index: number): void {
    const circle = this.scene.add.circle(x, y, 22, 0x253d43, 0.78).setStrokeStyle(2, 0xd8c899, 0.62).setDepth(910).setScrollFactor(0);
    this.controlObjects.push(circle);
    this.controlObjects.push(this.scene.add.text(x, y, String(label), { fontFamily: 'monospace', fontSize: '13px', color: '#f5e9c8' })
      .setOrigin(0.5).setDepth(911).setScrollFactor(0));
    circle.setInteractive(
      new Phaser.Geom.Circle(circle.displayOriginX, circle.displayOriginY, 27),
      Phaser.Geom.Circle.Contains,
    );
    let holdTimer: ReturnType<typeof setTimeout> | undefined;
    let wasHeld = false;
    circle.on('pointerdown', () => {
      wasHeld = false;
      holdTimer = setTimeout(() => {
        wasHeld = true;
        this.actions.choosePartySlot(index);
      }, 500);
    });
    circle.on('pointerup', () => {
      if (holdTimer) clearTimeout(holdTimer);
      if (!wasHeld) this.actions.switchParty(index);
    });
    circle.on('pointerout', () => {
      if (holdTimer) clearTimeout(holdTimer);
    });
  }

  private onPointerMove(pointer: Phaser.Input.Pointer): void {
    if (pointer.id === this.joystickPointer) this.updateJoystick(pointer.x, pointer.y);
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
    const quantizedMagnitude = magnitude < 0.2 ? 0 : Math.max(0.35, magnitude);
    const angle = Math.atan2(y, x);
    const octant = Math.round(angle / (Math.PI / 4));
    const quantizedAngle = octant * (Math.PI / 4);
    this.actions.move(Math.cos(quantizedAngle) * quantizedMagnitude, Math.sin(quantizedAngle) * quantizedMagnitude);
  }

  private hasFrame(atlasKey: string, frameKey: string): boolean {
    if (!this.scene.textures.exists(atlasKey)) return false;
    return this.scene.textures.get(atlasKey).has(frameKey);
  }
}
