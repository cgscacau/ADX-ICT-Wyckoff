import Phaser from 'phaser';
import { Sfx } from '../sfx';

export const FONT = '"PingFang SC","Noto Sans CJK SC","Microsoft YaHei","WenQuanYi Zen Hei",system-ui,-apple-system,sans-serif';
export const SERIF = '"Songti SC","Noto Serif CJK SC","STKaiti","WenQuanYi Zen Hei",serif';

export interface Btn {
  c: Phaser.GameObjects.Container;
  setEnabled(v: boolean): void; setActive(v: boolean): void; setText(s: string): void; setProgress(p: number): void; setVisible(v: boolean): void;
}

export function makeButton(scene: Phaser.Scene, x: number, y: number, w: number, h: number, text: string, onClick: () => void, o: { color?: number; font?: number } = {}): Btn {
  const color = o.color ?? 0x3b4a63;
  const c = scene.add.container(x, y); const bg = scene.add.graphics();
  const label = scene.add.text(w / 2, h / 2, text, { fontFamily: FONT, fontSize: `${o.font ?? 18}px`, color: '#f4f1e8', fontStyle: 'bold', align: 'center', wordWrap: { width: w - 8 } }).setOrigin(0.5);
  c.add([bg, label]);
  let enabled = true, active = false, pressed = false, progress = 0, vis = true;
  // Container tem origem implícita 0.5: a área de toque precisa ser deslocada em (w/2, h/2) para cobrir 0..w, 0..h.
  const hit = new Phaser.Geom.Rectangle(w / 2, h / 2, w, h);
  const paint = () => {
    bg.clear();
    bg.fillStyle(0x000000, 0.35); bg.fillRoundedRect(0, 3, w, h, 10);
    bg.fillStyle(enabled ? (active ? 0x6a5a2a : color) : 0x2a303a, 1); bg.fillRoundedRect(0, pressed ? 2 : 0, w, h, 10);
    bg.lineStyle(2, active ? 0xffd54f : 0x8fa3c0, enabled ? (active ? 1 : 0.55) : 0.2); bg.strokeRoundedRect(0, pressed ? 2 : 0, w, h, 10);
    if (progress > 0) { bg.fillStyle(0x000000, 0.55); bg.fillRoundedRect(0, 0, w * progress, h, 10); }
    label.setAlpha(enabled ? 1 : 0.45); label.y = h / 2 + (pressed ? 2 : 0);
  };
  c.setSize(w, h); c.setInteractive(hit, Phaser.Geom.Rectangle.Contains);
  c.on('pointerdown', () => { pressed = true; paint(); });
  c.on('pointerup', () => { if (pressed) { pressed = false; paint(); Sfx.init(); if (enabled) { Sfx.play('click'); onClick(); } else Sfx.play('error'); } });
  c.on('pointerout', () => { if (pressed) { pressed = false; paint(); } });
  paint();
  return {
    c,
    setEnabled: (v) => { if (v !== enabled) { enabled = v; paint(); } },
    setActive: (v) => { if (v !== active) { active = v; paint(); } },
    setText: (s) => { if (label.text !== s) label.setText(s); },
    setProgress: (p) => { const q = Math.round(p * 100) / 100; if (q !== progress) { progress = q; paint(); } },
    setVisible: (v) => { if (v === vis) return; vis = v; c.setVisible(v); if (v) c.setInteractive(hit, Phaser.Geom.Rectangle.Contains); else c.disableInteractive(); },
  };
}
