import Phaser from 'phaser';
import { ContentLoader } from '../content/loader';
import { SaveStore } from '../systems/SaveStore';

export class BootScene extends Phaser.Scene {
  private status?: Phaser.GameObjects.Text;

  public constructor() {
    super('BootScene');
  }

  public create(): void {
    const { width, height } = this.scale;
    this.add.rectangle(width / 2, height / 2, width, height, 0x172b32);
    this.add.rectangle(width / 2, height / 2, 600, 220, 0x29464a).setStrokeStyle(2, 0xa7c585);
    this.add.text(width / 2, height / 2 - 58, 'GENSHIN 2D PIXEL', {
      fontFamily: 'monospace', fontSize: '30px', color: '#f5e9c8',
    }).setOrigin(0.5);
    this.status = this.add.text(width / 2, height / 2 + 8, 'Loading world contract…', {
      fontFamily: 'monospace', fontSize: '16px', color: '#c4d6b2', align: 'center',
    }).setOrigin(0.5);
    this.add.text(width / 2, height / 2 + 70, 'WASD / touch · Space attack · Q skill · E interact', {
      fontFamily: 'monospace', fontSize: '13px', color: '#d8c899',
    }).setOrigin(0.5);
    void this.loadGame();
  }

  private async loadGame(): Promise<void> {
    const loaded = await new ContentLoader().load();
    for (const issue of loaded.assetErrors) console.warn(issue);
    const assets = loaded.bundle.assets;
    if (assets.length) {
      this.status?.setText(`Loading ${assets.length} content assets…`);
      for (const asset of assets) {
        const path = `${import.meta.env.BASE_URL}${asset.path.replace(/^\/+/, '')}`;
        if (asset.kind === 'image') this.load.image(asset.assetKey, path);
        if (asset.kind === 'audio') this.load.audio(asset.assetKey, path);
        if (asset.kind === 'atlas' && asset.atlasPath) {
          const atlasPath = `${import.meta.env.BASE_URL}${asset.atlasPath.replace(/^\/+/, '')}`;
          this.load.atlas(asset.assetKey, path, atlasPath);
        }
      }
      await new Promise<void>((resolve) => {
        this.load.once(Phaser.Loader.Events.COMPLETE, () => resolve());
        this.load.start();
      });
    }
    this.status?.setText('Restoring expedition…');
    const save = await new SaveStore().load();
    this.scene.start('GameScene', { content: loaded.bundle, save, usingFallback: loaded.usedFallback });
  }
}

