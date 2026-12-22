import Phaser from 'phaser';
import { BootScene } from './scenes/BootScene';
import { GameScene } from './scenes/GameScene';
import './style.css';

const GAME_HEIGHT = 720;
const MIN_GAME_WIDTH = 1280;
const MAX_GAME_WIDTH = 1680;

function getViewportGameWidth(): number {
  const root = document.getElementById('game-root');
  const bounds = root?.getBoundingClientRect();
  const width = bounds?.width || window.innerWidth;
  const height = bounds?.height || window.innerHeight;
  const aspect = height > 0 ? width / height : 16 / 9;
  return Phaser.Math.Clamp(Math.round(GAME_HEIGHT * aspect), MIN_GAME_WIDTH, MAX_GAME_WIDTH);
}

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game-root',
  width: getViewportGameWidth(),
  height: GAME_HEIGHT,
  backgroundColor: '#172b32',
  pixelArt: true,
  antialias: false,
  roundPixels: true,
  // Capacitor WebViews can report touch support late or inconsistently during Phaser boot.
  input: { touch: { capture: true }, activePointers: 5 },
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  scene: [BootScene, GameScene],
});

let resizeFrame = 0;
const resizeGame = (): void => {
  if (resizeFrame) window.cancelAnimationFrame(resizeFrame);
  resizeFrame = window.requestAnimationFrame(() => {
    resizeFrame = 0;
    const width = getViewportGameWidth();
    if (Math.abs(game.scale.width - width) > 1 || game.scale.height !== GAME_HEIGHT) game.scale.setGameSize(width, GAME_HEIGHT);
  });
};

window.addEventListener('resize', resizeGame);
window.addEventListener('orientationchange', resizeGame);
window.visualViewport?.addEventListener('resize', resizeGame);
const root = document.getElementById('game-root');
const rootObserver = root && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resizeGame) : undefined;
if (root && rootObserver) rootObserver.observe(root);

window.addEventListener('pagehide', () => {
  rootObserver?.disconnect();
  window.removeEventListener('resize', resizeGame);
  window.removeEventListener('orientationchange', resizeGame);
  window.visualViewport?.removeEventListener('resize', resizeGame);
  game.destroy(true);
}, { once: true });
