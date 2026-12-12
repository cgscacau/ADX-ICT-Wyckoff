import Phaser from 'phaser';
import { DPR } from './view';
import { MenuScene } from './scenes/MenuScene';
import { GameScene } from './scenes/GameScene';
import { loadModelPack } from './models';

const host = document.getElementById('game') as HTMLElement;
const cssSize = () => ({ w: Math.max(320, host.clientWidth), h: Math.max(240, host.clientHeight) });

async function boot() {
  await loadModelPack(); // modelos .glb opcionais (falta de pacote = personagens procedurais)
  const { w, h } = cssSize();
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: host,
    width: Math.round(w * DPR),
    height: Math.round(h * DPR),
    transparent: true,
    scale: { mode: Phaser.Scale.NONE, zoom: 1 / DPR },
    render: { antialias: true, roundPixels: false },
    input: { activePointers: 2 },
    scene: [MenuScene, GameScene],
  });

  const onResize = () => { const s = cssSize(); game.scale.resize(Math.round(s.w * DPR), Math.round(s.h * DPR)); };
  window.addEventListener('resize', onResize);
  window.addEventListener('orientationchange', () => setTimeout(onResize, 120));
  (window as unknown as { __game: Phaser.Game }).__game = game; // gancho para testes automatizados
}
boot();
