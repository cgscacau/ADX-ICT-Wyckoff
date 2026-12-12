import Phaser from 'phaser';
import { LEVELS } from '../core/data';
import { Save } from '../save';
import { Sfx } from '../sfx';
import { drawStar } from '../art';
import { FONT, SERIF, makeButton } from '../ui/widgets';

export class MenuScene extends Phaser.Scene {
  private motes: { x: number; y: number; v: number; s: number }[] = [];
  private gBg!: Phaser.GameObjects.Graphics;
  constructor() { super('Menu'); }

  create() {
    const W = 1152, H = 720;
    this.gBg = this.add.graphics();
    const g = this.add.graphics();
    // céu
    for (let i = 0; i < 24; i++) { g.fillStyle(Phaser.Display.Color.GetColor(14 + i * 2, 20 + i * 3, 38 + i * 4), 1); g.fillRect(0, (i * H) / 24, W, H / 24 + 1); }
    g.fillStyle(0xfff4d6, 0.95); g.fillCircle(1052, 120, 40); g.fillStyle(0xfff4d6, 0.12); g.fillCircle(1052, 120, 72);
    const ridge = (base: number, amp: number, col: number, a: number, seed: number) => {
      g.fillStyle(col, a); const pts: { x: number; y: number }[] = [{ x: 0, y: H }];
      for (let x = 0; x <= W; x += 24) pts.push({ x, y: base - Math.abs(Math.sin(x * 0.011 + seed)) * amp - Math.sin(x * 0.031 + seed * 2) * amp * 0.25 });
      pts.push({ x: W, y: H }); g.fillPoints(pts, true);
    };
    ridge(430, 210, 0x27374f, 0.9, 1); ridge(520, 170, 0x1d2a3d, 0.95, 2.3); ridge(610, 120, 0x131c2a, 1, 4.1);
    g.fillStyle(0xffffff, 0.06); g.fillRect(0, 380, W, 40); g.fillRect(0, 470, W, 30);
    for (let i = 0; i < 40; i++) this.motes.push({ x: Math.random() * W, y: Math.random() * H, v: 6 + Math.random() * 14, s: 1 + Math.random() * 2.2 });

    this.add.text(W / 2, 96, '守 脉 者', { fontFamily: SERIF, fontSize: '28px', color: '#ffd54f', letterSpacing: 18 } as Phaser.Types.GameObjects.Text.TextStyle).setOrigin(0.5);
    this.add.text(W / 2, 156, 'Guardiões da Veia Espiritual', { fontFamily: SERIF, fontSize: '62px', color: '#f4efe0', fontStyle: 'bold', stroke: '#0b1220', strokeThickness: 8 }).setOrigin(0.5);
    this.add.text(W / 2, 214, 'Defenda a seita. Cultive o Caminho. Desafie os Céus.', { fontFamily: FONT, fontSize: '20px', color: '#b9c6dd' }).setOrigin(0.5);

    const cw = 300, ch = 230, gap = 36, x0 = (W - (cw * 3 + gap * 2)) / 2, y0 = 290;
    LEVELS.forEach((lv, i) => {
      const x = x0 + i * (cw + gap), unlocked = Save.isUnlocked(lv.id), stars = Save.stars(lv.id);
      const cg = this.add.graphics();
      cg.fillStyle(0x000000, 0.4); cg.fillRoundedRect(x, y0 + 6, cw, ch, 16);
      cg.fillStyle(unlocked ? 0x1c2638 : 0x161b25, 0.96); cg.fillRoundedRect(x, y0, cw, ch, 16);
      cg.lineStyle(3, unlocked ? lv.theme.accent : 0x3a4150, unlocked ? 0.9 : 1); cg.strokeRoundedRect(x, y0, cw, ch, 16);
      cg.fillStyle(lv.theme.ground, 1); cg.fillRoundedRect(x + 14, y0 + 14, cw - 28, 84, 10);
      cg.lineStyle(10, lv.theme.path, 1);
      cg.beginPath(); lv.waypoints.forEach(([c, r], k) => { const px = x + 14 + ((c + 1) / 20) * (cw - 28), py = y0 + 14 + ((r + 1) / 11) * 84; if (k) cg.lineTo(px, py); else cg.moveTo(px, py); }); cg.strokePath();
      this.add.text(x + 18, y0 + 108, `${lv.id}. ${lv.name}`, { fontFamily: SERIF, fontSize: '23px', color: unlocked ? '#f4efe0' : '#7b8496', fontStyle: 'bold' });
      this.add.text(x + 18, y0 + 138, unlocked ? `${lv.subtitle} · ${lv.waves.length} ondas` : 'Conclua a fase anterior', { fontFamily: FONT, fontSize: '15px', color: '#9fb0cc' });
      const sg = this.add.graphics(); for (let s = 0; s < 3; s++) drawStar(sg, x + 34 + s * 38, y0 + 188, 15, s < stars);
      if (unlocked) {
        const b = makeButton(this, x + cw - 124, y0 + ch - 58, 108, 42, stars ? 'Jogar' : 'Entrar', () => this.scene.start('Game', { level: i }), { color: 0x2f6f4f });
        b.c.setDepth(5);
      } else this.add.text(x + cw - 62, y0 + ch - 37, '🔒', { fontSize: '28px' }).setOrigin(0.5);
    });

    const snd = makeButton(this, W - 76, 20, 56, 44, Save.muted ? '♪̸' : '♪', () => { Save.muted = !Save.muted; snd.setText(Save.muted ? '♪̸' : '♪'); }, { font: 22 });
    this.add.text(W / 2, H - 28, 'v0.1 · fatia vertical jogável', { fontFamily: FONT, fontSize: '14px', color: '#6b7a93' }).setOrigin(0.5);
    this.input.once('pointerdown', () => Sfx.init());
  }

  update(_t: number, dt: number) {
    this.gBg.clear();
    for (const m of this.motes) {
      m.y -= (m.v * dt) / 1000; m.x += Math.sin(m.y * 0.02) * 0.2; if (m.y < -4) { m.y = 724; m.x = Math.random() * 1152; }
      this.gBg.fillStyle(0xffe9a8, 0.5); this.gBg.fillCircle(m.x, m.y, m.s);
    }
  }
}
