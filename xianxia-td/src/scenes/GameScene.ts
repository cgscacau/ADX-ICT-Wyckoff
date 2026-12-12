import Phaser from 'phaser';
import { COLS, ENEMIES, LEVELS, ROWS, TILE, TOWERS, TOWER_ORDER, type TowerId, type DmgType } from '../core/data';
import { SPELLS, Sim, type SimEvent, type Tower } from '../core/sim';
import { drawEnemy, drawHpBar, drawMap, drawStar, drawTower } from '../art';
import { Save } from '../save';
import { Sfx } from '../sfx';
import { FONT, SERIF, makeButton, type Btn } from '../ui/widgets';
import { clamp, setupView, viewSize } from '../view';

const WORLD_W = COLS * TILE, WORLD_H = ROWS * TILE;
const ROLE: Record<TowerId, string> = { sword: 'Alvo único', thunder: 'Cadeia', lotus: 'Lentidão', cauldron: 'Área', array: 'Aura' };
const TARGET_LABEL = { first: 'Primeiro', strong: 'Mais forte', weak: 'Mais fraco' } as const;
const hex = (c: number) => '#' + c.toString(16).padStart(6, '0');

type Fx =
  | { k: 'ring'; x: number; y: number; r: number; color: number; t: number; dur: number }
  | { k: 'bolt'; pts: [number, number][]; t: number; dur: number; color: number }
  | { k: 'wisp'; x: number; y: number; vx: number; vy: number; color: number; t: number; dur: number }
  | { k: 'spark'; x: number; y: number; color: number; t: number; dur: number }
  | { k: 'column'; x: number; y: number; r: number; top: number; t: number; dur: number }
  | { k: 'frost'; t: number; dur: number };

const DMG_COLOR: Record<DmgType, number> = { physical: 0xdff6ff, lightning: 0xfff176, fire: 0xff8a50, ice: 0xb388ff };

interface Layout {
  sw: number; sh: number; wide: boolean; u: number; hudH: number; bh: number;
  gx: number; gy: number; k: number; // posição e escala do campo
  px: number; py: number; pw: number; ph: number; // painel (lateral ou inferior)
}
interface Card { id: TowerId; c: Phaser.GameObjects.Container; bg: Phaser.GameObjects.Graphics; cost: Phaser.GameObjects.Text; cw: number; ch: number }

export class GameScene extends Phaser.Scene {
  sim!: Sim; levelIdx = 0; speed = 1; paused = false; modal = false; acc = 0;
  L!: Layout;
  private bgRect!: Phaser.GameObjects.Rectangle;
  private world!: Phaser.GameObjects.Container;
  private gMap!: Phaser.GameObjects.Graphics; private gSel!: Phaser.GameObjects.Graphics; private gTowers!: Phaser.GameObjects.Graphics;
  private gEnemies!: Phaser.GameObjects.Graphics; private gProj!: Phaser.GameObjects.Graphics; private gFx!: Phaser.GameObjects.Graphics;
  private fx: Fx[] = [];
  private armed: TowerId | null = null; private selTile: { c: number; r: number } | null = null; private selTower: Tower | null = null;
  private hover: { c: number; r: number } | null = null; private castMode = false; private infoType: TowerId | null = null;
  private txtStones!: Phaser.GameObjects.Text; private txtLives!: Phaser.GameObjects.Text; private txtWave!: Phaser.GameObjects.Text;
  private txtInfo!: Phaser.GameObjects.Text; private txtTower!: Phaser.GameObjects.Text; private hint?: Phaser.GameObjects.Container; private hintMsg = '';
  private cards: Card[] = [];
  private btnCall!: Btn; private btnLightning!: Btn; private btnFreeze!: Btn; private btnSpeed!: Btn; private btnPause!: Btn;
  private btnUp!: Btn; private btnSell!: Btn; private btnTarget!: Btn;
  private infoBanner = false;
  private ui: Phaser.GameObjects.GameObject[] = []; private buildUi: Phaser.GameObjects.GameObject[] = [];
  private overlay: Phaser.GameObjects.GameObject[] = []; private overlayArgs: Parameters<GameScene['openOverlay']> | null = null;
  private vignette = 0; private lastPanel = '';
  private onResize = () => this.relayout();

  constructor() { super('Game'); }
  init(d: { level?: number }) {
    this.levelIdx = d.level ?? 0; this.speed = 1; this.paused = false; this.modal = false; this.acc = 0; this.fx = []; this.armed = null; this.selTile = null;
    this.selTower = null; this.castMode = false; this.overlay = []; this.overlayArgs = null; this.cards = []; this.vignette = 0; this.lastPanel = ''; this.ui = []; this.buildUi = []; this.hint = undefined; this.hintMsg = '';
  }

  create() {
    setupView(this);
    this.sim = new Sim(LEVELS[this.levelIdx]);
    (window as unknown as { __td: unknown }).__td = this; // gancho para testes automatizados
    const { w, h } = viewSize(this);
    this.bgRect = this.add.rectangle(0, 0, w, h, 0x0c121c).setOrigin(0);
    this.world = this.add.container(0, 0);
    this.gMap = this.add.graphics(); this.gSel = this.add.graphics(); this.gTowers = this.add.graphics();
    this.gEnemies = this.add.graphics(); this.gProj = this.add.graphics(); this.gFx = this.add.graphics();
    this.world.add([this.gMap, this.gSel, this.gTowers, this.gEnemies, this.gProj, this.gFx]);
    drawMap(this.gMap, this.sim);
    this.build();
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => this.onPointer(p));
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => { this.hover = this.tileAt(p); });
    this.input.keyboard?.on('keydown', (e: KeyboardEvent) => this.onKey(e));
    this.scale.on('resize', this.onResize);
    this.events.once('shutdown', () => this.scale.off('resize', this.onResize));
    if (this.levelIdx === 0) this.showHint('Toque num espaço livre e escolha uma torre.\nProteja a Veia Espiritual no portão.');
    this.cameras.main.fadeIn(350, 0, 0, 0);
  }

  // ---------- Layout ----------
  private computeLayout(): Layout {
    const { w: sw, h: sh } = viewSize(this);
    const u = clamp(sh / 600, 1, 1.3), wide = sw / sh > 1.7;
    const hudH = Math.round(52 * u), bh = Math.round(44 * u);
    let ax = 0, ay = hudH, aw = sw, ah = sh - hudH, px: number, py: number, pw: number, ph: number;
    if (wide) { pw = Math.round(152 * u); ph = sh - hudH; px = sw - pw; py = hudH; aw = sw - pw; }
    else { ph = Math.round(86 * u); pw = sw; px = 0; py = sh - ph; ah = sh - hudH - ph; }
    const k = Math.min(aw / WORLD_W, ah / WORLD_H);
    return { sw, sh, wide, u, hudH, bh, gx: ax + (aw - WORLD_W * k) / 2, gy: ay + (ah - WORLD_H * k) / 2, k, px, py, pw, ph };
  }

  private relayout() {
    this.build();
    if (this.hintMsg && this.hint) { this.hint.destroy(); this.showHint(this.hintMsg); }
    if (this.overlayArgs) { const a = this.overlayArgs; this.openOverlay(...a); }
  }

  private build() {
    for (const o of this.ui) o.destroy();
    this.ui = []; this.buildUi = []; this.cards = [];
    const L = this.L = this.computeLayout();
    const reg = <T extends Phaser.GameObjects.GameObject>(o: T): T => { this.ui.push(o); return o; };
    this.bgRect.setSize(L.sw, L.sh);
    this.world.setPosition(L.gx, L.gy).setScale(L.k);
    const u = L.u, bh = L.bh, my = (L.hudH - bh) / 2;

    // ----- barra superior -----
    const hg = reg(this.add.graphics().setDepth(20));
    hg.fillStyle(0x121a28, 1); hg.fillRect(0, 0, L.sw, L.hudH); hg.fillStyle(0x000000, 0.4); hg.fillRect(0, L.hudH - 3, L.sw, 3);
    const cy = L.hudH / 2;
    hg.fillStyle(0x4fe3f7, 1); hg.fillPoints([{ x: 18, y: cy - 10 }, { x: 26, y: cy }, { x: 18, y: cy + 12 }, { x: 10, y: cy }], true);
    const t = (x: number, y: number, s: string, size: number, color: string) => reg(this.add.text(x, y, s, { fontFamily: FONT, fontSize: `${size}px`, color, fontStyle: 'bold' }).setDepth(21));
    const fs = Math.round(21 * u);
    this.txtStones = t(34, cy - fs * 0.62, '0', fs, '#8ff0ff');
    const lx = 34 + Math.round(fs * 3.4);
    hg.fillStyle(0xff5252, 1); hg.fillCircle(lx + 6, cy - 3, 6); hg.fillCircle(lx + 16, cy - 3, 6); hg.fillTriangle(lx, cy, lx + 22, cy, lx + 11, cy + 12);
    this.txtLives = t(lx + 28, cy - fs * 0.62, '0', fs, '#ff8a80');
    const wx = lx + 28 + Math.round(fs * 2.2);
    this.txtWave = t(wx, cy - 17, '', Math.round(14 * u), '#f4efe0'); this.txtWave.setLineSpacing(2);
    // grupo de botões à direita
    const gapB = 6, items: [number, string, () => void, number][] = [
      [Math.round(146 * u), 'Chamar onda', () => this.callWave(), 0x2f6f4f], [Math.round(104 * u), 'Tribulação', () => this.toggleCast(), 0x6b5a14],
      [Math.round(104 * u), 'Selo Gélido', () => { if (this.sim.castFreeze()) this.onSpellFreeze(); }, 0x1d5f7a],
      [Math.round(62 * u), '▶ 1x', () => { this.speed = this.speed === 1 ? 2 : this.speed === 2 ? 3 : 1; }, 0x3b4a63],
      [Math.round(48 * u), 'II', () => this.togglePause(), 0x3b4a63], [Math.round(48 * u), Save.muted ? '♪̸' : '♪', () => {}, 0x3b4a63],
    ];
    let x = L.sw - 8 - items.reduce((a, i) => a + i[0] + gapB, -gapB);
    const bs: Btn[] = items.map(([bw, label, cb, col], i) => {
      const b = makeButton(this, x, my, bw, bh, label, i === 5 ? () => { Save.muted = !Save.muted; b.setText(Save.muted ? '♪̸' : '♪'); } : cb, { color: col, font: Math.round(14 * u) + (i >= 4 ? 4 : 0) });
      b.c.setDepth(21); reg(b.c); x += bw + gapB; return b;
    });
    [this.btnCall, this.btnLightning, this.btnFreeze, this.btnSpeed, this.btnPause] = bs;
    this.btnPause.setActive(this.paused);

    // ----- painel de construção / torre -----
    const pg = reg(this.add.graphics().setDepth(20));
    pg.fillStyle(0x121a28, 1); pg.fillRect(L.px, L.py, L.pw, L.ph); pg.fillStyle(0x000000, 0.4);
    if (L.wide) pg.fillRect(L.px, L.py, 3, L.ph); else pg.fillRect(L.px, L.py, L.pw, 3);
    let cardsEnd = 0;
    TOWER_ORDER.forEach((id, i) => {
      const def = TOWERS[id]; let cx: number, cyy: number, cw: number, ch: number;
      if (L.wide) { const gap = 5; ch = Math.floor((L.ph - 12 - gap * 4) / 5); cw = L.pw - 14; cx = L.px + 7; cyy = L.py + 6 + i * (ch + gap); }
      else { ch = L.ph - 14; cw = clamp(Math.floor((L.sw * 0.64 - 6 * 8) / 5), 104, Math.round(150 * u)); cx = 10 + i * (cw + 8); cyy = L.py + 7; cardsEnd = cx + cw; }
      const c = reg(this.add.container(cx, cyy).setDepth(21)); const bg = this.add.graphics();
      const gs = Math.round(Math.min(ch * 0.62, 36)), nf = Math.round(clamp(cw / 11, 11, 14) * (L.wide ? 1 : u * 0.95)), cf = Math.round(clamp(ch * 0.27, 14, 18));
      const glyph = this.add.text(gs * 0.55 + 4, ch / 2, def.glyph, { fontFamily: SERIF, fontSize: `${gs}px`, color: hex(def.color) }).setOrigin(0.5);
      const tx = gs + 14, nm = def.name.split(' ');
      const name = this.add.text(tx, 5, nm[0] + '\n' + nm.slice(1).join(' '), { fontFamily: FONT, fontSize: `${nf}px`, color: '#e8e4d6', fontStyle: 'bold', lineSpacing: 0 });
      const cost = this.add.text(tx, ch - cf - 6, `◆ ${def.levels[0].cost}`, { fontFamily: FONT, fontSize: `${cf}px`, color: '#8ff0ff', fontStyle: 'bold' });
      c.add([bg, glyph, name, cost]);
      if (!L.wide) c.add(this.add.text(cw - 6, ch - 15, String(i + 1), { fontFamily: FONT, fontSize: '10px', color: '#6d7b93' }).setOrigin(1, 0));
      c.setSize(cw, ch); c.setInteractive(new Phaser.Geom.Rectangle(cw / 2, ch / 2, cw, ch), Phaser.Geom.Rectangle.Contains); // área deslocada: origem implícita 0.5 do Container
      c.on('pointerup', () => { Sfx.init(); this.onCard(id); });
      c.on('pointerover', () => { this.infoType = id; });
      this.cards.push({ id, c, bg, cost, cw, ch }); this.buildUi.push(c);
    });
    // texto informativo: ao lado dos cartões (se couber) ou faixa sobre o campo
    const room = L.sw - (cardsEnd + 20);
    this.infoBanner = L.wide || room < 220;
    if (this.infoBanner) {
      this.txtInfo = reg(this.add.text(L.gx + 8, L.gy + WORLD_H * L.k - 8, '', { fontFamily: FONT, fontSize: '14px', color: '#e6eefc', wordWrap: { width: Math.min(420, WORLD_W * L.k - 20) }, lineSpacing: 2, backgroundColor: 'rgba(8,12,20,0.82)', padding: { x: 9, y: 6 } }).setOrigin(0, 1).setDepth(19));
    } else {
      this.txtInfo = reg(this.add.text(cardsEnd + 16, L.py + 6, '', { fontFamily: FONT, fontSize: '14px', color: '#b9c6dd', wordWrap: { width: room - 10 }, lineSpacing: 1 }).setDepth(21));
      this.buildUi.push(this.txtInfo);
    }
    // painel da torre selecionada
    if (L.wide) {
      const bw = L.pw - 14, bx = L.px + 7, yT = L.sh - 7 - bh, yS = yT - 6 - bh, yU = yS - 6 - bh;
      this.txtTower = reg(this.add.text(L.px + 9, L.py + 8, '', { fontFamily: FONT, fontSize: '13px', color: '#f4efe0', lineSpacing: 4, wordWrap: { width: L.pw - 18 } }).setDepth(21));
      this.btnUp = makeButton(this, bx, yU, bw, bh, 'Melhorar', () => this.upgradeSel(), { color: 0x2f6f4f, font: 15 });
      this.btnSell = makeButton(this, bx, yS, bw, bh, 'Vender', () => this.sellSel(), { color: 0x7a2f2f, font: 15 });
      this.btnTarget = makeButton(this, bx, yT, bw, bh, 'Alvo', () => this.cycleTarget(), { font: 14 });
    } else {
      const pbh = Math.min(bh + 8, L.ph - 14), by = L.py + (L.ph - pbh) / 2, ws = [Math.round(190 * u), Math.round(118 * u), Math.round(160 * u)];
      let bx = L.sw - 10 - (ws[0] + ws[1] + ws[2] + 16);
      this.txtTower = reg(this.add.text(16, L.py + 9, '', { fontFamily: FONT, fontSize: `${Math.round(16 * u)}px`, color: '#f4efe0', lineSpacing: 5, wordWrap: { width: bx - 28 } }).setDepth(21));
      this.btnUp = makeButton(this, bx, by, ws[0], pbh, 'Melhorar', () => this.upgradeSel(), { color: 0x2f6f4f, font: 16 }); bx += ws[0] + 8;
      this.btnSell = makeButton(this, bx, by, ws[1], pbh, 'Vender', () => this.sellSel(), { color: 0x7a2f2f, font: 16 }); bx += ws[1] + 8;
      this.btnTarget = makeButton(this, bx, by, ws[2], pbh, 'Alvo', () => this.cycleTarget(), { font: 15 });
    }
    [this.btnUp, this.btnSell, this.btnTarget].forEach((b) => { b.c.setDepth(21); reg(b.c); });
    this.lastPanel = '';
  }

  private cycleTarget() { if (this.selTower) { this.sim.cycleTargeting(this.selTower); Sfx.play('click'); } }

  private showHint(msg: string) {
    this.hintMsg = msg;
    const L = this.L, c = this.add.container(L.gx + (WORLD_W * L.k) / 2, L.gy + WORLD_H * L.k - 46 * L.k - 14).setDepth(18);
    const t = this.add.text(0, 0, msg, { fontFamily: FONT, fontSize: '16px', color: '#fff6d6', align: 'center', lineSpacing: 3 }).setOrigin(0.5);
    const bg = this.add.graphics(); bg.fillStyle(0x000000, 0.65); bg.fillRoundedRect(-t.width / 2 - 14, -t.height / 2 - 8, t.width + 28, t.height + 16, 12);
    c.add([bg, t]); this.hint = c;
  }
  private dismissHint() { if (this.hint) { const h = this.hint; this.hint = undefined; this.hintMsg = ''; this.tweens.add({ targets: h, alpha: 0, duration: 400, onComplete: () => h.destroy() }); } }

  // ---------- Entrada ----------
  private tileAt(p: Phaser.Input.Pointer) {
    const wp = this.cameras.main.getWorldPoint(p.x, p.y), L = this.L;
    const lx = (wp.x - L.gx) / L.k, ly = (wp.y - L.gy) / L.k;
    if (lx < 0 || ly < 0 || lx >= WORLD_W || ly >= WORLD_H) return null;
    return { c: Math.floor(lx / TILE), r: Math.floor(ly / TILE) };
  }
  private onPointer(p: Phaser.Input.Pointer) {
    Sfx.init();
    if (this.modal || this.paused) return;
    const t = this.tileAt(p); this.hover = t;
    if (!t) return;
    if (this.castMode) {
      if (this.sim.castLightning((t.c + 0.5) * TILE, (t.r + 0.5) * TILE)) this.castMode = false; else Sfx.play('error');
      return;
    }
    const tw = this.sim.towerAt(t.c, t.r);
    if (tw) { this.selTower = tw; this.selTile = null; this.armed = null; Sfx.play('click'); return; }
    if (this.armed) {
      if (this.sim.canBuild(t.c, t.r)) this.tryBuild(this.armed, t.c, t.r, false); else { this.armed = null; Sfx.play('click'); }
      return;
    }
    if (this.sim.canBuild(t.c, t.r)) { this.selTile = t; this.selTower = null; Sfx.play('click'); }
    else { this.selTile = null; this.selTower = null; }
  }
  private onCard(id: TowerId) {
    if (this.modal || this.paused) return;
    this.infoType = id; this.castMode = false;
    if (this.selTile) { this.tryBuild(id, this.selTile.c, this.selTile.r, true); return; }
    this.selTower = null; this.armed = this.armed === id ? null : id;
    Sfx.play('click');
  }
  private onKey(e: KeyboardEvent) {
    if (e.code === 'Space') { e.preventDefault(); this.togglePause(); }
    else if (e.key >= '1' && e.key <= '5') this.onCard(TOWER_ORDER[Number(e.key) - 1]);
    else if (e.key === 'n' || e.key === 'N') this.callWave();
    else if (e.key === 'f' || e.key === 'F') this.speed = this.speed === 1 ? 2 : this.speed === 2 ? 3 : 1;
    else if (e.key === 'q' || e.key === 'Q') this.toggleCast();
    else if (e.key === 'w' || e.key === 'W') { if (this.sim.castFreeze()) this.onSpellFreeze(); }
    else if (e.key === 'u' || e.key === 'U') this.upgradeSel();
    else if (e.key === 'Escape') { this.armed = null; this.selTile = null; this.selTower = null; this.castMode = false; }
  }

  private tryBuild(id: TowerId, c: number, r: number, clearTile: boolean) {
    const cost = TOWERS[id].levels[0].cost;
    if (this.sim.money < cost) { Sfx.play('error'); this.pop((c + 0.5) * TILE, r * TILE, 'Faltam pedras espirituais', 0xff8a80); return; }
    const tw = this.sim.build(id, c, r);
    if (!tw) { Sfx.play('error'); return; }
    Sfx.play('build'); this.dismissHint();
    this.fx.push({ k: 'ring', x: tw.x, y: tw.y, r: 40, color: TOWERS[id].color, t: 0, dur: 0.45 });
    if (clearTile) { this.selTile = null; this.selTower = tw; }
  }
  private upgradeSel() {
    const t = this.selTower; if (!t || this.modal) return;
    if (this.sim.upgrade(t)) { Sfx.play('upgrade'); this.fx.push({ k: 'ring', x: t.x, y: t.y, r: 52, color: 0xffd54f, t: 0, dur: 0.6 }); } else Sfx.play('error');
  }
  private sellSel() {
    const t = this.selTower; if (!t || this.modal) return;
    const v = this.sim.sellValue(t); this.sim.sell(t); this.selTower = null; Sfx.play('sell'); this.pop(t.x, t.y - 24, `+${v}`, 0x8ff0ff);
  }
  private callWave() { if (!this.modal && !this.sim.allWavesStarted) { this.sim.startNextWave(true); Sfx.play('click'); this.dismissHint(); } }
  private toggleCast() { if (this.modal) return; if (this.sim.spellCd.lightning > 0) { Sfx.play('error'); return; } this.castMode = !this.castMode; this.armed = null; this.selTile = null; }
  private togglePause() {
    if (this.modal && !this.paused) return;
    this.paused = !this.paused; this.btnPause.setActive(this.paused);
    if (this.paused) this.openOverlay('Pausa', [], [['Continuar', () => this.togglePause(), 0x2f6f4f], ['Reiniciar', () => this.scene.restart({ level: this.levelIdx }), 0x3b4a63], ['Menu', () => this.scene.start('Menu'), 0x3b4a63]]);
    else this.closeOverlay();
  }

  // ---------- Overlay (pausa / fim de fase) ----------
  private openOverlay(title: string, lines: string[], buttons: [string, () => void, number][], stars = -1) {
    this.closeOverlay(); this.overlayArgs = [title, lines, buttons, stars];
    const { w: sw, h: sh } = viewSize(this);
    const dim = this.add.rectangle(0, 0, sw, sh, 0x000000, 0.62).setOrigin(0).setDepth(40).setInteractive();
    const pw = 460, bh = 46, bg = 12, H0 = 84 + (stars >= 0 ? 66 : 0) + lines.length * 28 + 14 + buttons.length * (bh + bg) + 14;
    const f = Math.min(1, (sh - 14) / H0, (sw - 20) / pw), cont = this.add.container(sw / 2, sh / 2).setDepth(41).setScale(f), top = -H0 / 2;
    const g = this.add.graphics(); g.fillStyle(0x182236, 0.98); g.fillRoundedRect(-pw / 2, top, pw, H0, 18); g.lineStyle(3, 0xffd54f, 0.8); g.strokeRoundedRect(-pw / 2, top, pw, H0, 18);
    cont.add([g, this.add.text(0, top + 46, title, { fontFamily: SERIF, fontSize: '40px', color: '#ffe9a8', fontStyle: 'bold' }).setOrigin(0.5)]);
    let y = top + 90;
    if (stars >= 0) { const sg = this.add.graphics(); for (let s = 0; s < 3; s++) drawStar(sg, -62 + s * 62, y + 22, 25, s < stars); cont.add(sg); y += 66; }
    for (const l of lines) { cont.add(this.add.text(0, y + 8, l, { fontFamily: FONT, fontSize: '18px', color: '#cdd7ea', align: 'center' }).setOrigin(0.5)); y += 28; }
    y += 14;
    for (const [label, cb, col] of buttons) { const b = makeButton(this, -150, y, 300, bh, label, cb, { color: col, font: 20 }); cont.add(b.c); y += bh + bg; }
    this.overlay.push(dim, cont);
  }
  private closeOverlay() { for (const o of this.overlay) o.destroy(); this.overlay = []; this.overlayArgs = null; }

  private finish(won: boolean) {
    this.modal = true; this.castMode = false;
    this.time.delayedCall(900, () => {
      const lvl = this.sim.level;
      if (won) {
        Save.setStars(lvl.id, this.sim.stars); Sfx.play('win');
        const btns: [string, () => void, number][] = [];
        if (this.levelIdx + 1 < LEVELS.length) btns.push(['Próxima fase', () => this.scene.restart({ level: this.levelIdx + 1 }), 0x2f6f4f]);
        btns.push(['Jogar de novo', () => this.scene.restart({ level: this.levelIdx }), 0x3b4a63], ['Menu', () => this.scene.start('Menu'), 0x3b4a63]);
        this.openOverlay('Vitória!', ['A Veia Espiritual está a salvo.', `Vidas restantes: ${this.sim.lives}/${lvl.lives}`], btns, this.sim.stars);
      } else {
        Sfx.play('lose');
        this.openOverlay('A seita caiu…', ['Os demônios devoraram a Veia Espiritual.', 'Cultive novas estratégias e tente de novo.'], [['Tentar novamente', () => this.scene.restart({ level: this.levelIdx }), 0x2f6f4f], ['Menu', () => this.scene.start('Menu'), 0x3b4a63]], 0);
      }
    });
  }

  // ---------- Efeitos ----------
  private toScreen(x: number, y: number) { return { x: this.L.gx + x * this.L.k, y: this.L.gy + y * this.L.k }; }
  private pop(x: number, y: number, s: string, color: number) {
    const p = this.toScreen(x, y);
    const txt = this.add.text(clamp(p.x, 70, this.L.sw - 70), p.y, s, { fontFamily: FONT, fontSize: '17px', color: hex(color), fontStyle: 'bold', stroke: '#000000', strokeThickness: 4 }).setOrigin(0.5).setDepth(30);
    this.tweens.add({ targets: txt, y: txt.y - 30, alpha: 0, duration: 900, ease: 'Cubic.easeOut', onComplete: () => txt.destroy() });
  }
  private banner(s: string, color = '#ffe9a8') {
    const L = this.L, fs = Math.round(clamp(52 * L.k * 1.1, 26, 52));
    const txt = this.add.text(L.gx + (WORLD_W * L.k) / 2, L.gy + 140 * L.k, s, { fontFamily: SERIF, fontSize: `${fs}px`, color, fontStyle: 'bold', stroke: '#0b1220', strokeThickness: 7 }).setOrigin(0.5).setDepth(35).setAlpha(0);
    this.tweens.add({ targets: txt, alpha: 1, y: txt.y - 10, duration: 350, yoyo: true, hold: 900, onComplete: () => txt.destroy() });
  }
  private onSpellFreeze() { Sfx.play('freeze'); this.fx.push({ k: 'frost', t: 0, dur: 0.9 }); }
  private bolt(pts: [number, number][], color: number, dur = 0.26, jag = 9): Fx {
    const out: [number, number][] = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
      const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], n = 5, nx = -(y1 - y0), ny = x1 - x0, l = Math.hypot(nx, ny) || 1;
      for (let j = 1; j <= n; j++) { const f = j / n, o = j === n ? 0 : (Math.random() - 0.5) * 2 * jag; out.push([x0 + (x1 - x0) * f + (nx / l) * o, y0 + (y1 - y0) * f + (ny / l) * o]); }
    }
    return { k: 'bolt', pts: out, t: 0, dur, color };
  }

  private handle(ev: SimEvent) {
    switch (ev.k) {
      case 'fire': Sfx.play('shoot'); break;
      case 'hit': if (this.fx.length < 160) this.fx.push({ k: 'spark', x: ev.x, y: ev.y, color: DMG_COLOR[ev.dmgType], t: 0, dur: 0.22 }); Sfx.play('hit'); break;
      case 'death': {
        Sfx.play('death'); this.pop(ev.x, ev.y - 16, `+${ev.reward}`, 0x8ff0ff);
        const n = ev.type === 'boss' ? 16 : 4;
        for (let i = 0; i < n; i++) this.fx.push({ k: 'wisp', x: ev.x, y: ev.y, vx: (Math.random() - 0.5) * 60, vy: -30 - Math.random() * 50, color: ENEMIES[ev.type].color, t: 0, dur: 0.7 + Math.random() * 0.4 });
        if (ev.type === 'boss') { this.cameras.main.shake(350, 0.008); Sfx.play('boom'); this.fx.push({ k: 'ring', x: ev.x, y: ev.y, r: 150, color: 0xff5252, t: 0, dur: 0.8 }); }
        break;
      }
      case 'leak': Sfx.play('leak'); this.cameras.main.shake(180, 0.006); this.vignette = 1; this.pop(clamp(ev.x, 40, WORLD_W - 40), clamp(ev.y, 40, WORLD_H - 20), `-${ev.dmg} vida`, 0xff5252); break;
      case 'bolt': Sfx.play('bolt'); this.fx.push(this.bolt(ev.pts, 0xfff59d)); break;
      case 'splash': Sfx.play('boom'); this.fx.push({ k: 'ring', x: ev.x, y: ev.y, r: ev.r, color: 0xff8a50, t: 0, dur: 0.35 }); for (let i = 0; i < 5; i++) this.fx.push({ k: 'wisp', x: ev.x, y: ev.y, vx: (Math.random() - 0.5) * 90, vy: -20 - Math.random() * 40, color: 0xffa040, t: 0, dur: 0.5 }); break;
      case 'pulse': this.fx.push({ k: 'ring', x: ev.x, y: ev.y, r: ev.r, color: ev.color, t: 0, dur: 0.5 }); break;
      case 'wave': {
        Sfx.play('wave'); this.banner(`Onda ${ev.n}`); this.dismissHint();
        if (this.sim.level.waves[ev.n - 1].some(([e]) => e === 'boss')) this.time.delayedCall(700, () => this.banner('O Senhor Demônio se aproxima!', '#ff8a80'));
        break;
      }
      case 'spell':
        if (ev.spell === 'lightning') {
          const top = -this.L.gy / this.L.k - 20;
          Sfx.play('thunder'); this.cameras.main.shake(300, 0.01); this.fx.push({ k: 'column', x: ev.x, y: ev.y, r: SPELLS.lightning.radius, top, t: 0, dur: 0.6 });
          this.fx.push(this.bolt([[ev.x + 20, top], [ev.x, ev.y]], 0xffffff, 0.5, 26));
        }
        break;
      case 'end': this.finish(ev.won); break;
    }
  }

  // ---------- Laço principal ----------
  update(_t: number, delta: number) {
    const dtReal = Math.min(delta, 100) / 1000;
    if (!this.paused && !this.modal) {
      this.acc += dtReal * this.speed;
      let guard = 0;
      while (this.acc >= 1 / 60 && guard++ < 12) { this.sim.step(1 / 60); this.acc -= 1 / 60; }
      for (const ev of this.sim.events.splice(0)) this.handle(ev);
    } else if (this.sim.state !== 'running') { for (const ev of this.sim.events.splice(0)) this.handle(ev); }
    this.draw(dtReal * (this.paused ? 0 : this.speed));
    this.refreshUi();
  }

  private draw(dt: number) {
    const now = this.time.now / 1000, s = this.sim;
    this.gSel.clear(); this.gTowers.clear(); this.gEnemies.clear(); this.gProj.clear(); this.gFx.clear();
    const rangeCircle = (x: number, y: number, r: number, color: number, a = 1) => { this.gSel.fillStyle(color, 0.1 * a); this.gSel.fillCircle(x, y, r); this.gSel.lineStyle(2 / this.L.k, color, 0.6 * a); this.gSel.strokeCircle(x, y, r); };
    const target = this.selTile ?? (this.armed ? this.hover : null);
    if (target && s.inBounds(target.c, target.r)) {
      const ok = s.canBuild(target.c, target.r), x = (target.c + 0.5) * TILE, y = (target.r + 0.5) * TILE;
      this.gSel.fillStyle(ok ? 0x69f0ae : 0xff5252, 0.28); this.gSel.fillRoundedRect(target.c * TILE + 3, target.r * TILE + 3, TILE - 6, TILE - 6, 8);
      const id = this.armed ?? this.infoType; if (id && ok) rangeCircle(x, y, TOWERS[id].levels[0].range * TILE, TOWERS[id].color);
    } else if (this.hover && !this.armed && !this.castMode && s.canBuild(this.hover.c, this.hover.r)) {
      this.gSel.lineStyle(2, 0xffffff, 0.25); this.gSel.strokeRoundedRect(this.hover.c * TILE + 4, this.hover.r * TILE + 4, TILE - 8, TILE - 8, 8);
    }
    if (this.selTower && s.towers.includes(this.selTower)) {
      const t = this.selTower, def = TOWERS[t.type]; rangeCircle(t.x, t.y, def.levels[t.level].range * TILE, def.color);
      if (t.level < 2) { this.gSel.lineStyle(1.5, 0xffd54f, 0.35); this.gSel.strokeCircle(t.x, t.y, def.levels[t.level + 1].range * TILE); }
    } else if (this.selTower) this.selTower = null;
    if (this.castMode && this.hover) rangeCircle((this.hover.c + 0.5) * TILE, (this.hover.r + 0.5) * TILE, SPELLS.lightning.radius, 0xfff176);
    for (const t of s.towers) drawTower(this.gTowers, t, now, t === this.selTower);
    for (const e of [...s.enemies].sort((a, b) => a.y - b.y)) drawEnemy(this.gEnemies, e, now, s.time < e.slowUntil && e.slowFactor > 0.05);
    for (const e of s.enemies) drawHpBar(this.gEnemies, e);
    for (const p of s.projectiles) {
      if (p.kind === 'sword') {
        const cx = Math.cos(p.ang), cy = Math.sin(p.ang);
        this.gProj.fillStyle(0x7fd6ff, 0.35); this.gProj.fillCircle(p.x, p.y, 9);
        this.gProj.fillStyle(0xe8fbff, 1); this.gProj.fillPoints([{ x: p.x + cx * 12, y: p.y + cy * 12 }, { x: p.x - cx * 8 - cy * 3, y: p.y - cy * 8 + cx * 3 }, { x: p.x - cx * 8 + cy * 3, y: p.y - cy * 8 - cx * 3 }], true);
      } else {
        this.gProj.fillStyle(0xff7043, 0.3); this.gProj.fillCircle(p.x, p.y, 15); this.gProj.fillStyle(0xff9e40, 1); this.gProj.fillCircle(p.x, p.y, 8); this.gProj.fillStyle(0xfff3b0, 1); this.gProj.fillCircle(p.x, p.y, 4);
      }
    }
    const g = this.gFx;
    for (const f of this.fx) {
      f.t += dt; const p = Math.min(1, f.t / f.dur), inv = 1 - p;
      switch (f.k) {
        case 'ring': g.lineStyle(4 * inv + 1, f.color, inv * 0.9); g.strokeCircle(f.x, f.y, f.r * (1 - inv * inv)); g.fillStyle(f.color, 0.12 * inv); g.fillCircle(f.x, f.y, f.r * (1 - inv * inv)); break;
        case 'bolt': g.lineStyle(9, f.color, 0.25 * inv); g.strokePoints(f.pts.map(([x, y]) => ({ x, y })), false); g.lineStyle(3, 0xffffff, inv); g.strokePoints(f.pts.map(([x, y]) => ({ x, y })), false); break;
        case 'wisp': f.x += f.vx * dt; f.y += f.vy * dt; g.fillStyle(f.color, 0.8 * inv); g.fillCircle(f.x, f.y, 4 * inv + 1); break;
        case 'spark': g.fillStyle(f.color, inv); g.fillCircle(f.x, f.y, 3 + p * 7); g.lineStyle(2, 0xffffff, inv * 0.8); g.strokeCircle(f.x, f.y, 2 + p * 9); break;
        case 'column': g.fillStyle(0xffffff, 0.8 * inv); g.fillRect(f.x - 26 * inv - 4, f.top, 52 * inv + 8, f.y - f.top); g.fillStyle(0xfff176, 0.35 * inv); g.fillCircle(f.x, f.y, f.r * (0.6 + 0.4 * p)); g.lineStyle(4, 0xfff176, inv); g.strokeCircle(f.x, f.y, f.r); break;
        case 'frost': g.fillStyle(0x80d8ff, 0.3 * inv); g.fillRect(0, 0, WORLD_W, WORLD_H); g.lineStyle(6, 0xe1f5fe, inv); g.strokeCircle(WORLD_W / 2, WORLD_H / 2, p * 700); break;
      }
    }
    this.fx = this.fx.filter((f) => f.t < f.dur);
    if (this.vignette > 0) { this.vignette = Math.max(0, this.vignette - dt * 2.2 - 0.004); g.lineStyle(26, 0xff1744, this.vignette * 0.55); g.strokeRect(0, 0, WORLD_W, WORLD_H); }
  }

  private refreshUi() {
    const s = this.sim, L = this.L;
    this.txtStones.setText(String(s.money)); this.txtLives.setText(String(s.lives));
    const shown = Math.min(s.wavesStarted, s.totalWaves);
    this.txtWave.setText(`Onda ${shown}/${s.totalWaves}\n${s.allWavesStarted ? 'Última!' : `próx. ${Math.max(0, Math.ceil(s.countdown))}s`}`);
    this.btnCall.setText(s.allWavesStarted ? 'Última onda' : `${s.wavesStarted === 0 ? 'Iniciar' : 'Chamar'} +${Math.floor(s.countdown * 1.5)}◆`);
    this.btnCall.setEnabled(!s.allWavesStarted && !this.modal);
    this.btnLightning.setEnabled(s.spellCd.lightning <= 0); this.btnLightning.setActive(this.castMode); this.btnLightning.setProgress(s.spellCd.lightning / SPELLS.lightning.cooldown);
    this.btnFreeze.setEnabled(s.spellCd.freeze <= 0); this.btnFreeze.setProgress(s.spellCd.freeze / SPELLS.freeze.cooldown);
    this.btnLightning.setText(s.spellCd.lightning > 0 ? `${Math.ceil(s.spellCd.lightning)}s` : 'Tribulação'); this.btnFreeze.setText(s.spellCd.freeze > 0 ? `${Math.ceil(s.spellCd.freeze)}s` : 'Selo Gélido');
    this.btnSpeed.setText(`▶ ${this.speed}x`);
    const showTower = !!this.selTower && !this.selTile;
    const sig = `${showTower}|${this.selTower?.uid}|${this.selTower?.level}|${this.selTower?.targeting}|${s.money >= (this.selTower ? s.upgradeCost(this.selTower) ?? 1e9 : 0)}|${this.armed}|${this.infoType}|${this.castMode}|${L.sw}`;
    for (const o of this.buildUi) (o as unknown as Phaser.GameObjects.Components.Visible).setVisible(!showTower);
    this.txtTower.setVisible(showTower);
    const hasTarget = showTower && !!this.selTower && TOWERS[this.selTower.type].kind !== 'aura';
    this.btnUp.setVisible(showTower); this.btnSell.setVisible(showTower); this.btnTarget.setVisible(hasTarget);
    for (const cd of this.cards) {
      const def = TOWERS[cd.id], can = s.money >= def.levels[0].cost, armed = this.armed === cd.id;
      cd.cost.setColor(can ? '#8ff0ff' : '#ff8a80'); cd.c.setAlpha(can ? 1 : 0.62);
      cd.bg.clear(); cd.bg.fillStyle(0x000000, 0.35); cd.bg.fillRoundedRect(0, 3, cd.cw, cd.ch, 10); cd.bg.fillStyle(armed ? 0x4a4120 : 0x243047, 1); cd.bg.fillRoundedRect(0, 0, cd.cw, cd.ch, 10);
      cd.bg.lineStyle(armed ? 3 : 2, armed ? 0xffd54f : def.color, armed ? 1 : 0.5); cd.bg.strokeRoundedRect(0, 0, cd.cw, cd.ch, 10);
    }
    if (sig === this.lastPanel) { if (this.infoBanner) this.txtInfo.setVisible(!showTower && this.txtInfo.text !== ''); return; }
    this.lastPanel = sig;
    if (!showTower) {
      const id = this.armed ?? this.infoType; let info = '';
      if (this.castMode) info = 'Tribulação Celestial — toque no campo para invocar um raio devastador em área.';
      else if (this.armed || (id && !this.infoBanner)) { const d = TOWERS[id!], Lv = d.levels[0]; info = `${d.name} — ${ROLE[id!]}\n${d.kind === 'aura' ? `Bônus +${Math.round(Lv.extra * 100)}% dano` : `Dano ${Lv.dmg} · Alcance ${Lv.range} · ${(1 / Lv.cooldown).toFixed(1)}/s`}\n${d.desc}`; }
      else if (!this.infoBanner) info = 'Toque num espaço livre e escolha uma torre.\nToque numa torre para melhorá-la ou vendê-la.';
      this.txtInfo.setText(info); this.txtInfo.setVisible(info !== '');
    } else if (this.selTower) {
      this.txtInfo.setVisible(false);
      const t = this.selTower, def = TOWERS[t.type], Lv = def.levels[t.level], N = def.levels[t.level + 1];
      const stat = (cur: number, nxt: number | undefined, f = (v: number) => String(v)) => (nxt !== undefined && nxt !== cur ? `${f(cur)} → ${f(nxt)}` : f(cur));
      const f1 = (v: number) => v.toFixed(1), rate = (l?: typeof Lv) => (l ? +(1 / l.cooldown).toFixed(1) : undefined);
      const parts: string[] = [];
      if (def.kind === 'aura') parts.push(`Bônus +${stat(Math.round(Lv.extra * 100), N && Math.round(N.extra * 100))}%`, `Alcance ${stat(Lv.range, N?.range, f1)}`);
      else {
        parts.push(`Dano ${stat(Lv.dmg, N?.dmg)}${t.buff > 0 ? ` (+${Math.round(t.buff * 100)}%)` : ''}`, `Alcance ${stat(Lv.range, N?.range, f1)}`, `Vel. ${stat(rate(Lv)!, rate(N), f1)}/s`);
        if (def.kind === 'chain') parts.push(`Saltos ${stat(Lv.extra, N?.extra)}`); else if (def.kind === 'slow') parts.push(`Lentidão ${stat(Math.round(Lv.extra * 100), N && Math.round(N.extra * 100))}%`); else if (def.kind === 'aoe') parts.push(`Raio ${stat(Lv.extra, N?.extra, f1)} tiles`);
      }
      this.txtTower.setText(L.wide ? `${def.glyph}  ${def.name}\nNível ${t.level + 1}/3\n${parts.join('\n')}` : `${def.glyph}  ${def.name} — Nível ${t.level + 1}/3\n${parts.join(' · ')}`);
      const uc = s.upgradeCost(t);
      this.btnUp.setText(uc === null ? 'Nível máximo' : `Melhorar  ◆ ${uc}`); this.btnUp.setEnabled(uc !== null && s.money >= uc);
      this.btnSell.setText(`Vender  +${s.sellValue(t)}`); this.btnTarget.setText(`Alvo: ${TARGET_LABEL[t.targeting]}`);
    }
  }
}
