// Visualização nítida em telas de alta densidade (iPhone/retina).
// O canvas tem tamanho em pixels físicos; a câmera dá zoom = DPR, então todo o código de layout
// trabalha em "pontos CSS" (o mesmo espaço dos botões de 44 pt da Apple).
import Phaser from 'phaser';

export const DPR = Math.min(Math.max(window.devicePixelRatio || 1, 1), 3);

// O Phaser força resolução 1 em textos; injeta o DPR para o texto ficar nítido.
const proto = Phaser.GameObjects.GameObjectFactory.prototype as unknown as {
  text: (x: number, y: number, t: string | string[], s?: Phaser.Types.GameObjects.Text.TextStyle) => Phaser.GameObjects.Text;
};
const origText = proto.text;
proto.text = function (this: unknown, x, y, t, s) {
  return origText.call(this, x, y, t, { resolution: DPR, ...(s ?? {}) });
};

export function setupView(scene: Phaser.Scene) {
  const cam = scene.cameras.main;
  cam.setOrigin(0, 0); cam.setZoom(DPR); cam.setScroll(0, 0);
}
export function viewSize(scene: Phaser.Scene) { return { w: scene.scale.width / DPR, h: scene.scale.height / DPR }; }
export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
