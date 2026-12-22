import Phaser from 'phaser';
import type { AudioRecord, ContentBundle, Element } from '../core/model';

const tones: Record<string, number[]> = {
  attack: [320, 220], hit: [150, 95], skill: [420, 560, 720], burst: [190, 320, 520],
  reaction: [260, 390, 620], reward: [523, 659, 784], interact: [440, 610],
};
const elementRoot: Record<Element, number> = { Pyro: 240, Hydro: 350, Cryo: 470, Electro: 290, Anemo: 570, Geo: 205 };

export class AudioSystem {
  private context?: AudioContext;
  private music?: Phaser.Sound.BaseSound;
  private currentRegion?: string;
  private muted = false;

  public constructor(private readonly scene: Phaser.Scene, private readonly content: ContentBundle) {}

  public play(effect: keyof typeof tones, element?: Element, assetId?: string): void {
    if (this.muted) return;
    if (assetId && this.playAsset(assetId)) return;
    const root = element ? elementRoot[element] : undefined;
    const sequence = root ? [root, root * 1.22] : tones[effect];
    this.playToneSequence(sequence, effect === 'burst' ? 0.11 : 0.065);
  }

  public startRegion(regionId: string): void {
    this.currentRegion = regionId;
    if (this.muted) return;
    const record = this.content.audio.find((audio) => audio.kind === 'music' && audio.assetId.includes(regionId));
    if (!record || !this.scene.cache.audio.exists(record.assetId)) return;
    this.music?.stop();
    this.music = this.scene.sound.add(record.assetId, { loop: record.loop, volume: Phaser.Math.Clamp(record.volume, 0, 1) });
    this.music.play();
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    this.scene.sound.mute = this.muted;
    if (this.muted) this.music?.stop();
    else if (this.currentRegion) this.startRegion(this.currentRegion);
    return this.muted;
  }

  public stop(): void {
    this.music?.stop();
    this.context?.close().catch(() => undefined);
  }

  private playAsset(assetId: string): boolean {
    if (this.muted) return false;
    const record: AudioRecord | undefined = this.content.audio.find((audio) => audio.assetId === assetId);
    if (!this.scene.cache.audio.exists(assetId)) return false;
    this.scene.sound.play(assetId, { volume: Phaser.Math.Clamp(record?.volume ?? 0.72, 0, 1), loop: false });
    return true;
  }

  private playToneSequence(sequence: number[], volume: number): void {
    const BrowserAudioContext = window.AudioContext;
    if (!BrowserAudioContext) return;
    try {
      this.context ??= new BrowserAudioContext();
      if (this.context.state === 'suspended') void this.context.resume();
      sequence.forEach((frequency, index) => {
        const startAt = this.context!.currentTime + index * 0.055;
        const oscillator = this.context!.createOscillator();
        const gain = this.context!.createGain();
        oscillator.type = 'triangle';
        oscillator.frequency.setValueAtTime(frequency, startAt);
        gain.gain.setValueAtTime(0.0001, startAt);
        gain.gain.exponentialRampToValueAtTime(volume, startAt + 0.008);
        gain.gain.exponentialRampToValueAtTime(0.0001, startAt + 0.075);
        oscillator.connect(gain);
        gain.connect(this.context!.destination);
        oscillator.start(startAt);
        oscillator.stop(startAt + 0.08);
      });
    } catch {
      // Audio is optional; combat and interaction continue when Web Audio is unavailable.
    }
  }
}

