// Arte procedural: tudo desenhado por código (sem imagens), nítido em qualquer resolução.
import Phaser from 'phaser';
import { COLS, ENEMIES, ROWS, TILE, TOWERS } from './core/data';
import type { Enemy, Sim, Tower } from './core/sim';

type G = Phaser.GameObjects.Graphics;
const mix = (a: number, b: number, t: number) => Phaser.Display.Color.GetColor(
  Math.round(((a >> 16) & 255) * (1 - t) + ((b >> 16) & 255) * t),
  Math.round(((a >> 8) & 255) * (1 - t) + ((b >> 8) & 255) * t),
  Math.round((a & 255) * (1 - t) + (b & 255) * t));

export function drawMap(g: G, sim: Sim) {
  const th = sim.level.theme;
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const x = c * TILE, y = r * TILE, path = sim.pathTiles.has(`${c},${r}`);
    if (path) {
      g.fillStyle(th.path, 1); g.fillRect(x, y, TILE, TILE);
      g.fillStyle(mix(th.path, 0x000000, 0.18), 0.55);
      const h = (c * 73 + r * 151) % 7;
      g.fillRoundedRect(x + 6 + h, y + 8, 18, 14, 5); g.fillRoundedRect(x + 34, y + 30 + (h % 3) * 3, 20, 16, 5); g.fillRoundedRect(x + 8, y + 40, 14, 12, 4);
      g.fillStyle(0xffffff, 0.06); g.fillRect(x, y, TILE, 3);
    } else {
      g.fillStyle((c + r) % 2 ? th.ground : th.ground2, 1); g.fillRect(x, y, TILE, TILE);
      const h = (c * 31 + r * 17) % 5;
      g.fillStyle(0xffffff, 0.035); g.fillCircle(x + 14 + h * 8, y + 20 + (h % 2) * 16, 2 + (h % 3));
      g.fillCircle(x + 48 - h * 4, y + 48, 2);
    }
  }
  // bordas da trilha
  g.lineStyle(3, mix(th.path, 0x000000, 0.55), 0.9);
  for (const k of sim.pathTiles) {
    const [c, r] = k.split(',').map(Number); const x = c * TILE, y = r * TILE;
    const edge = (dc: number, dr: number) => !sim.pathTiles.has(`${c + dc},${r + dr}`);
    const inB = (cc: number, rr: number) => cc >= 0 && rr >= 0 && cc < COLS && rr < ROWS;
    if (inB(c, r - 1) && edge(0, -1)) { g.beginPath(); g.moveTo(x, y); g.lineTo(x + TILE, y); g.strokePath(); }
    if (inB(c, r + 1) && edge(0, 1)) { g.beginPath(); g.moveTo(x, y + TILE); g.lineTo(x + TILE, y + TILE); g.strokePath(); }
    if (inB(c - 1, r) && edge(-1, 0)) { g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + TILE); g.strokePath(); }
    if (inB(c + 1, r) && edge(1, 0)) { g.beginPath(); g.moveTo(x + TILE, y); g.lineTo(x + TILE, y + TILE); g.strokePath(); }
  }
  // decoração
  for (const [k, kind] of sim.decor) {
    const [c, r] = k.split(',').map(Number); const cx = c * TILE + TILE / 2, cy = r * TILE + TILE / 2;
    g.fillStyle(0x000000, 0.22); g.fillEllipse(cx, cy + 22, 44, 12);
    if (kind === 0) { // pinheiro
      g.fillStyle(0x4e342e, 1); g.fillRect(cx - 3, cy + 8, 6, 16);
      g.fillStyle(0x1b5e3b, 1); g.fillTriangle(cx - 22, cy + 14, cx + 22, cy + 14, cx, cy - 10);
      g.fillStyle(0x23744a, 1); g.fillTriangle(cx - 17, cy - 2, cx + 17, cy - 2, cx, cy - 26);
    } else if (kind === 1) { // rocha
      g.fillStyle(0x5f6b73, 1); g.fillRoundedRect(cx - 22, cy - 6, 44, 30, 10);
      g.fillStyle(0x7d8a93, 1); g.fillRoundedRect(cx - 14, cy - 16, 28, 22, 8);
      g.fillStyle(0xffffff, 0.12); g.fillRoundedRect(cx - 10, cy - 13, 12, 6, 3);
    } else { // bambu
      for (let i = -1; i <= 1; i++) {
        g.fillStyle(0x6bbf59, 1); g.fillRoundedRect(cx + i * 11 - 3, cy - 24 + Math.abs(i) * 6, 6, 46 - Math.abs(i) * 6, 3);
        g.fillStyle(0x3e8e41, 1); g.fillRect(cx + i * 11 - 3, cy - 6 + Math.abs(i) * 4, 6, 2); g.fillRect(cx + i * 11 - 3, cy + 10, 6, 2);
      }
    }
  }
  // portal de entrada e portão da veia espiritual
  const first = sim.pathPts[0], last = sim.pathPts[sim.pathPts.length - 1];
  const clampP = (p: { x: number; y: number }) => ({ x: Math.max(TILE / 2, Math.min(COLS * TILE - TILE / 2, p.x)), y: Math.max(TILE / 2, Math.min(ROWS * TILE - TILE / 2, p.y)) });
  const a = clampP(first), b = clampP(last);
  for (let i = 4; i >= 0; i--) { g.lineStyle(3, 0xb71c1c, 0.25 + i * 0.12); g.strokeCircle(a.x, a.y, 14 + i * 4); }
  g.fillStyle(0x1a0010, 0.9); g.fillCircle(a.x, a.y, 14);
  for (let i = 5; i >= 0; i--) { g.fillStyle(th.accent, 0.08 + (5 - i) * 0.02); g.fillCircle(b.x, b.y, 10 + i * 5); }
  g.fillStyle(0xffffff, 0.95); g.fillCircle(b.x, b.y, 9);
}

export function drawTower(g: G, t: Tower, time: number, selected: boolean) {
  const def = TOWERS[t.type]; const x = t.x, y = t.y; const col = def.color;
  g.fillStyle(0x000000, 0.28); g.fillEllipse(x, y + 24, 50, 14);
  g.fillStyle(0x2b3340, 1); g.fillRoundedRect(x - 25, y - 22, 50, 46, 10);
  g.lineStyle(3, col, selected ? 1 : 0.75); g.strokeRoundedRect(x - 25, y - 22, 50, 46, 10);
  g.fillStyle(mix(0x2b3340, col, 0.2), 1); g.fillRoundedRect(x - 20, y - 17, 40, 36, 7);
  if (t.buff > 0) { g.lineStyle(2, 0x69f0ae, 0.55 + 0.25 * Math.sin(time * 4)); g.strokeCircle(x, y - 2, 29); }
  const rc = t.recoil;
  switch (t.type) {
    case 'sword': {
      const a = t.aim, len = 20 - rc * 5, cx = x + Math.cos(a) * rc * -3, cy = y - 2 + Math.sin(a) * rc * -3;
      const px = Math.cos(a), py = Math.sin(a), nx = -py, ny = px;
      g.fillStyle(0xdff6ff, 1);
      g.fillPoints([{ x: cx + px * len, y: cy + py * len }, { x: cx + nx * 3.5 - px * 6, y: cy + ny * 3.5 - py * 6 }, { x: cx - nx * 3.5 - px * 6, y: cy - ny * 3.5 - py * 6 }], true);
      g.fillStyle(col, 1); g.fillRect(cx - px * 8 - nx * 7, cy - py * 8 - ny * 7, 2, 2);
      g.lineStyle(3, 0xffd54f, 1); g.beginPath(); g.moveTo(cx - px * 6 + nx * 7, cy - py * 6 + ny * 7); g.lineTo(cx - px * 6 - nx * 7, cy - py * 6 - ny * 7); g.strokePath();
      break;
    }
    case 'thunder': {
      g.fillStyle(0xfff3b0, 1); g.fillPoints([{ x: x + 3, y: y - 17 }, { x: x - 9, y: y + 2 }, { x: x - 1, y: y + 2 }, { x: x - 5, y: y + 17 }, { x: x + 10, y: y - 6 }, { x: x + 2, y: y - 6 }], true);
      g.lineStyle(1.5, col, 0.5 + rc * 0.5); g.strokeCircle(x, y, 18 + rc * 4);
      break;
    }
    case 'lotus': {
      const pulse = 1 + 0.06 * Math.sin(time * 3) + rc * 0.2;
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + time * 0.3;
        g.fillStyle(i % 2 ? 0xd1b3ff : 0xb388ff, 0.95); g.fillEllipse(x + Math.cos(a) * 9 * pulse, y - 1 + Math.sin(a) * 9 * pulse, 12, 8);
      }
      g.fillStyle(0xfff59d, 1); g.fillCircle(x, y - 1, 5);
      break;
    }
    case 'cauldron': {
      g.fillStyle(0x37474f, 1); g.fillEllipse(x, y + 3, 32, 24); g.fillStyle(0x263238, 1); g.fillEllipse(x, y - 6, 28, 9);
      g.fillStyle(0x37474f, 1); g.fillRect(x - 13, y + 11, 4, 7); g.fillRect(x + 9, y + 11, 4, 7);
      const f = 6 + Math.sin(time * 9) * 2 + rc * 6;
      g.fillStyle(0xff7043, 0.95); g.fillTriangle(x - 8, y - 6, x + 8, y - 6, x, y - 6 - f - 8);
      g.fillStyle(0xffd54f, 0.95); g.fillTriangle(x - 4, y - 6, x + 4, y - 6, x, y - 6 - f);
      break;
    }
    case 'array': {
      g.lineStyle(2, col, 0.9);
      for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2 + time * 0.6; g.beginPath(); g.moveTo(x + Math.cos(a) * 9, y - 1 + Math.sin(a) * 9); g.lineTo(x + Math.cos(a) * 17, y - 1 + Math.sin(a) * 17); g.strokePath(); }
      g.strokeCircle(x, y - 1, 9);
      g.fillStyle(0xffffff, 1); g.fillCircle(x, y - 1, 3.5); g.fillStyle(0x212121, 1); g.fillCircle(x + 1.5, y - 1, 1.6);
      break;
    }
  }
  for (let i = 0; i <= t.level; i++) { g.fillStyle(0xffd54f, 1); g.fillCircle(x - 7 + i * 7 - t.level * 3.5, y + 21, 2.6); }
}

export function drawEnemy(g: G, e: Enemy, time: number, slowed: boolean) {
  const def = ENEMIES[e.type]; const r = def.radius; const dir = Math.cos(e.ang) >= -0.01 ? 1 : -1;
  const ph = time * 6 + e.uid; let x = e.x, y = e.y;
  g.fillStyle(0x000000, 0.25); g.fillEllipse(x, y + r * 0.9, r * 2, r * 0.7);
  switch (e.type) {
    case 'fox': {
      y += -Math.abs(Math.sin(ph * 1.4)) * 3;
      g.fillStyle(0xfff3e0, 1); g.fillEllipse(x - dir * r * 1.1, y - 2 + Math.sin(ph) * 2, r * 1.3, r * 0.7);
      g.fillStyle(def.color, 1); g.fillEllipse(x, y, r * 2, r * 1.3); g.fillCircle(x + dir * r * 0.8, y - 3, r * 0.6);
      g.fillTriangle(x + dir * r * 0.55, y - 7, x + dir * r * 0.75, y - r - 5, x + dir * r * 1.0, y - 7);
      g.fillTriangle(x + dir * r * 1.0, y - 6, x + dir * r * 1.2, y - r - 4, x + dir * r * 1.35, y - 3);
      g.fillStyle(0x1b1b1b, 1); g.fillCircle(x + dir * r * 1.0, y - 4, 1.6);
      break;
    }
    case 'wolf': {
      y += -Math.abs(Math.sin(ph)) * 2;
      g.fillStyle(0x78909c, 1); g.fillEllipse(x - dir * r * 0.9, y - 1, r * 1.2, r * 0.6);
      g.fillStyle(def.color, 1); g.fillEllipse(x, y, r * 2.2, r * 1.4); g.fillCircle(x + dir * r * 0.9, y - 4, r * 0.65);
      g.fillStyle(0x90a4ae, 1); g.fillEllipse(x + dir * r * 1.45, y - 2, r * 0.8, r * 0.45);
      g.fillStyle(0x546e7a, 1); g.fillTriangle(x + dir * r * 0.6, y - 9, x + dir * r * 0.8, y - r - 6, x + dir * r * 1.05, y - 8);
      g.fillStyle(0xff1744, 1); g.fillCircle(x + dir * r * 1.0, y - 5, 1.9);
      break;
    }
    case 'jiangshi': {
      y += -Math.abs(Math.sin(ph * 0.55)) * 9;
      g.fillStyle(0x1f3b4d, 1); g.fillRoundedRect(x - r * 0.7, y - r * 0.5, r * 1.4, r * 1.7, 4);
      g.fillStyle(0x1f3b4d, 1); g.fillRect(x + dir * r * 0.4, y - r * 0.25, dir * r * 1.1, 5);
      g.fillStyle(0xcfe8d0, 1); g.fillCircle(x, y - r * 0.8, r * 0.55);
      g.fillStyle(0x111111, 1); g.fillRect(x - r * 0.62, y - r * 1.45, r * 1.24, r * 0.42);
      g.fillStyle(0xfff176, 1); g.fillRect(x - 4, y - r * 1.05, 8, 14); g.fillStyle(0xd32f2f, 1); g.fillRect(x - 1, y - r * 1.0, 2, 10);
      break;
    }
    case 'wraith': {
      y += Math.sin(ph * 0.7) * 4;
      for (let i = 3; i >= 1; i--) { g.fillStyle(def.color, 0.14 * (4 - i)); g.fillCircle(x - dir * i * 7, y + Math.sin(ph + i) * 3, r * (1 - i * 0.18)); }
      g.fillStyle(def.color, 0.85); g.fillCircle(x, y - 2, r * 0.9);
      g.fillTriangle(x - r * 0.9, y, x + r * 0.9, y, x - dir * r * 0.2, y + r * 1.5 + Math.sin(ph) * 3);
      g.fillStyle(0xffffff, 1); g.fillCircle(x - 4, y - 4, 2.4); g.fillCircle(x + 4, y - 4, 2.4);
      g.fillStyle(0x311b92, 1); g.fillCircle(x - 4, y - 4, 1); g.fillCircle(x + 4, y - 4, 1);
      break;
    }
    case 'boss': {
      const pu = 1 + Math.sin(time * 3) * 0.06;
      for (let i = 3; i >= 1; i--) { g.fillStyle(0xe53935, 0.07 * i); g.fillCircle(x, y, r * (1.2 + i * 0.25) * pu); }
      g.fillStyle(0x4a0d12, 1); g.fillCircle(x, y, r);
      g.fillStyle(0x7f1d1d, 1); g.fillCircle(x, y - 2, r * 0.85);
      g.fillStyle(0xeceff1, 1); g.fillTriangle(x - r * 0.75, y - r * 0.5, x - r * 0.35, y - r * 0.9, x - r * 1.15, y - r * 1.5);
      g.fillTriangle(x + r * 0.75, y - r * 0.5, x + r * 0.35, y - r * 0.9, x + r * 1.15, y - r * 1.5);
      g.fillStyle(0xffeb3b, 1); g.fillTriangle(x - r * 0.55, y - r * 0.2, x - r * 0.15, y - r * 0.2, x - r * 0.3, y + r * 0.05);
      g.fillTriangle(x + r * 0.55, y - r * 0.2, x + r * 0.15, y - r * 0.2, x + r * 0.3, y + r * 0.05);
      g.fillStyle(0x111111, 1); g.fillRect(x - r * 0.45, y + r * 0.35, r * 0.9, 4);
      break;
    }
  }
  if (e.flash > 0) { g.fillStyle(0xffffff, 0.55); g.fillCircle(x, y, r * 0.95); }
  if (slowed) { g.lineStyle(2, 0x80d8ff, 0.9); g.strokeCircle(x, y + 2, r * 1.15); g.fillStyle(0x80d8ff, 0.18); g.fillCircle(x, y + 2, r * 1.15); }
}

export function drawHpBar(g: G, e: Enemy) {
  const def = ENEMIES[e.type]; if (e.hp >= e.maxHp && e.type !== 'boss') return;
  const w = e.type === 'boss' ? 56 : 28, x = e.x - w / 2, y = e.y - def.radius - (e.type === 'boss' ? 22 : 14), f = Math.max(0, e.hp / e.maxHp);
  g.fillStyle(0x000000, 0.65); g.fillRect(x - 1, y - 1, w + 2, 6);
  g.fillStyle(f > 0.5 ? 0x66bb6a : f > 0.25 ? 0xffca28 : 0xef5350, 1); g.fillRect(x, y, w * f, 4);
}

export function drawStar(g: G, cx: number, cy: number, r: number, filled: boolean) {
  const pts: { x: number; y: number }[] = [];
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? r * 0.45 : r; pts.push({ x: cx + Math.cos(a) * rr, y: cy + Math.sin(a) * rr }); }
  g.fillStyle(filled ? 0xffd54f : 0x37414f, 1); g.fillPoints(pts, true);
  g.lineStyle(2, filled ? 0xffb300 : 0x56637a, 1); g.strokePoints(pts, true);
}
