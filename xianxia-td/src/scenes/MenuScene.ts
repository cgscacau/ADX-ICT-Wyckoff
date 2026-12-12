import Phaser from 'phaser';
import { LEVELS } from '../core/data';
import { Save } from '../save';
import { Sfx } from '../sfx';
import { drawStar } from '../art';
import { FONT, SERIF, makeButton } from '../ui/widgets';
import { clamp, setupView, viewSize } from '../view';

export class MenuScene extends Phaser.Scene {
  private motes: { x: number; y: number; v: number; s: number }[] = [];
  private gBg!: Phaser.GameObjects.Graphics;
  private onResize = () => this.scene.restart();
  constructor() { super('Menu'); }

  create() {
    setupView(this);
    const { w: W, h: H } = viewSize(this);
    const s = clamp(H / 640, 0.75, 1.15); // fator de escala da interface
    this.motes = [];
    this.gBg = this.add.graphics();
    const g = this.add.graphics();
    for (let i = 0; i < 24; i++) { g.fillStyle(Phaser.Display.Color.GetColor(14 + i * 2, 20 + i * 3, 38 + i * 4), 1); g.fillRect(0, (i * H) / 24, W, H / 24 + 1); }
    const mx = W - 110 * s, my = H * 0.27; g.fillStyle(0xfff4d6, 0.95); g.fillCircle(mx, my, 30 * s); g.fillStyle(0xfff4d6, 0.12); g.fillCircle(mx, my, 56 * s);
    const ridge = (base: number, amp: number, col: number, a: number, seed: number) => {
      g.fillStyle(col, a); const pts: { x: number; y: number }[] = [{ x: 0, y: H }];
      for (let x = 0; x <= W + 24; x += 24) pts.push({ x, y: base - Math.abs(Math.sin(x * 0.011 + seed)) * amp - Math.sin(x * 0.031 + seed * 2) * amp * 0.25 });
      pts.push({ x: W, y: H }); g.fillPoints(pts, true);
    };
    ridge(H * 0.6, H * 0.29, 0x27374f, 0.9, 1); ridge(H * 0.72, H * 0.24, 0x1d2a3d, 0.95, 2.3); ridge(H * 0.85, H * 0.17, 0x131c2a, 1, 4.1);
    g.fillStyle(0xffffff, 0.06); g.fillRect(0, H * 0.53, W, 36 * s); g.fillRect(0, H * 0.65, W, 26 * s);
    for (let i = 0; i < 40; i++) this.motes.push({ x: Math.random() * W, y: Math.random() * H, v: 6 + Math.random() * 14, s: 1 + Math.random() * 2.2 });

    const titleSize = Math.min(60 * s, W / 15);
    this.add.text(W / 2, 34 * s, '守 脉 者', { fontFamily: SERIF, fontSize: `${Math.round(24 * s)}px`, color: '#ffd54f', letterSpacing: 16 } as Phaser.Types.GameObjects.Text.TextStyle).setOrigin(0.5);
    this.add.text(W / 2, 34 * s + titleSize * 0.95, 'Guardiões da Veia Espiritual', { fontFamily: SERIF, fontSize: `${Math.round(titleSize)}px`, color: '#f4efe0', fontStyle: 'bold', stroke: '#0b1220', strokeThickness: Math.round(7 * s) }).setOrigin(0.5);
    this.add.text(W / 2, 34 * s + titleSize * 1.75, 'Defenda a seita. Cultive o Caminho. Desafie os Céus.', { fontFamily: FONT, fontSize: `${Math.round(Math.max(13, 18 * s))}px`, color: '#b9c6dd' }).setOrigin(0.5);

    const gap = 18 * s, margin = 20, cw = Math.min(300 * s, (W - margin * 2 - gap * 2) / 3), ch = 190 * s + 30;
    const x0 = (W - (cw * 3 + gap * 2)) / 2, y0 = Math.max(34 * s + titleSize * 2.3, (H - ch) / 2 + 40 * s);
    const f = (n: number) => Math.round(Math.max(12, n * s));
    LEVELS.forEach((lv, i) => {
      const x = x0 + i * (cw + gap), unlocked = Save.isUnlocked(lv.id), stars = Save.stars(lv.id), pv = 70 * s;
      const cg = this.add.graphics();
      cg.fillStyle(0x000000, 0.4); cg.fillRoundedRect(x, y0 + 6, cw, ch, 16);
      cg.fillStyle(unlocked ? 0x1c2638 : 0x161b25, 0.96); cg.fillRoundedRect(x, y0, cw, ch, 16);
      cg.lineStyle(3, unlocked ? lv.theme.accent : 0x3a4150, unlocked ? 0.9 : 1); cg.strokeRoundedRect(x, y0, cw, ch, 16);
      cg.fillStyle(lv.theme.ground, 1); cg.fillRoundedRect(x + 12, y0 + 12, cw - 24, pv, 10);
      cg.lineStyle(Math.max(6, 9 * s), lv.theme.path, 1);
      cg.beginPath(); lv.waypoints.forEach(([c, r], k) => { const px = x + 12 + clamp((c + 1) / 20, 0, 1) * (cw - 24), py = y0 + 12 + clamp((r + 1) / 11, 0, 1) * pv; if (k) cg.lineTo(px, py); else cg.moveTo(px, py); }); cg.strokePath();
      this.add.text(x + 14, y0 + pv + 20, `${lv.id}. ${lv.name}`, { fontFamily: SERIF, fontSize: `${f(21)}px`, color: unlocked ? '#f4efe0' : '#7b8496', fontStyle: 'bold' });
      this.add.text(x + 14, y0 + pv + 20 + f(21) + 6, unlocked ? `${lv.subtitle} · ${lv.waves.length} ondas` : 'Conclua a fase anterior', { fontFamily: FONT, fontSize: `${f(14)}px`, color: '#9fb0cc' });
      const sg = this.add.graphics(); for (let k = 0; k < 3; k++) drawStar(sg, x + 30 + k * 32 * s, y0 + ch - 30, 13 * s + 1, k < stars);
      if (unlocked) {
        const bw = Math.min(110, cw * 0.38), b = makeButton(this, x + cw - bw - 12, y0 + ch - 54, bw, 44, stars ? 'Jogar' : 'Entrar', () => this.scene.start('Game', { level: i }), { color: 0x2f6f4f });
        b.c.setDepth(5);
      } else this.add.text(x + cw - 34, y0 + ch - 32, '🔒', { fontSize: '26px' }).setOrigin(0.5);
    });

    const snd = makeButton(this, W - 64, 12, 52, 44, Save.muted ? '♪̸' : '♪', () => { Save.muted = !Save.muted; snd.setText(Save.muted ? '♪̸' : '♪'); }, { font: 22 });
    this.add.text(W / 2, H - 14, 'v0.2 · fatia vertical jogável', { fontFamily: FONT, fontSize: '12px', color: '#6b7a93' }).setOrigin(0.5);
    this.input.once('pointerdown', () => Sfx.init());
    this.scale.on('resize', this.onResize);
    this.events.once('shutdown', () => this.scale.off('resize', this.onResize));
  }

  update(_t: number, dt: number) {
    const { w: W, h: H } = viewSize(this);
    this.gBg.clear();
    for (const m of this.motes) {
      m.y -= (m.v * dt) / 1000; m.x += Math.sin(m.y * 0.02) * 0.2; if (m.y < -4) { m.y = H + 4; m.x = Math.random() * W; }
      this.gBg.fillStyle(0xffe9a8, 0.5); this.gBg.fillCircle(m.x, m.y, m.s);
    }
  }
}
