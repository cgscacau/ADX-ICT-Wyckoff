// Utilitários de desenho 2D da interface (estrelas de pontuação). O campo de batalha é 3D (render3d.ts).
import type Phaser from 'phaser';

type G = Phaser.GameObjects.Graphics;

export function drawStar(g: G, cx: number, cy: number, r: number, filled: boolean) {
  const pts: { x: number; y: number }[] = [];
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? r * 0.45 : r; pts.push({ x: cx + Math.cos(a) * rr, y: cy + Math.sin(a) * rr }); }
  g.fillStyle(filled ? 0xffd54f : 0x37414f, 1); g.fillPoints(pts, true);
  g.lineStyle(2, filled ? 0xffb300 : 0x56637a, 1); g.strokePoints(pts, true);
}
