import type { SaveData } from '../core/model';

export class WorldClock {
  private elapsedMs = 0;

  public constructor(private readonly save: SaveData) {}

  public update(deltaMs: number): void {
    this.elapsedMs += deltaMs;
    const minutes = Math.floor(this.elapsedMs / 3200);
    if (minutes > 0) {
      this.save.timeMinutes = (this.save.timeMinutes + minutes) % 1440;
      this.elapsedMs -= minutes * 3200;
    }
  }

  public advance(hours: number): void {
    this.save.timeMinutes = (this.save.timeMinutes + Math.max(1, Math.floor(hours)) * 60) % 1440;
  }

  public get label(): string {
    const hour = Math.floor(this.save.timeMinutes / 60);
    const minute = this.save.timeMinutes % 60;
    return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  }

  public get isNight(): boolean {
    const hour = Math.floor(this.save.timeMinutes / 60);
    return hour >= 18 || hour < 6;
  }
}

