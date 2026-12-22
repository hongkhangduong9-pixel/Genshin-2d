export interface GuardSensor {
  x: number;
  y: number;
  facingX: number;
  facingY: number;
  range: number;
  halfAngleRadians: number;
}

export class StealthSystem {
  private detection = 0;
  private alarm = false;
  private checkpoint = 0;
  private distraction: { x: number; y: number; seconds: number } | undefined;

  public get detected(): boolean { return this.alarm; }
  public get progress(): number { return this.detection; }

  public throwDistraction(x: number, y: number): void {
    this.distraction = { x: x + 48, y: y - 32, seconds: 3.2 };
  }

  public setCheckpoint(index: number): void {
    this.checkpoint = index;
  }

  public update(player: { x: number; y: number; crouching: boolean }, guards: GuardSensor[], deltaSeconds: number): 'clear' | 'caught' | undefined {
    if (this.distraction) {
      this.distraction.seconds -= deltaSeconds;
      if (this.distraction.seconds <= 0) this.distraction = undefined;
    }
    if (!player.crouching && !this.distraction) {
      const seen = guards.some((guard) => {
        const dx = player.x - guard.x;
        const dy = player.y - guard.y;
        const distance = Math.hypot(dx, dy);
        const dot = (dx * guard.facingX + dy * guard.facingY) / Math.max(1, distance);
        return distance < guard.range && dot > Math.cos(guard.halfAngleRadians);
      });
      this.detection = seen ? Math.min(1, this.detection + deltaSeconds * 0.32) : Math.max(0, this.detection - deltaSeconds * 0.2);
      if (this.detection >= 1 && !this.alarm) {
        this.alarm = true;
        return 'caught';
      }
    } else {
      this.detection = Math.max(0, this.detection - deltaSeconds * 0.35);
    }
    return undefined;
  }

  public clear(): void {
    this.alarm = false;
    this.detection = 0;
    this.checkpoint += 1;
  }

  public get savedCheckpoint(): number { return this.checkpoint; }
}

