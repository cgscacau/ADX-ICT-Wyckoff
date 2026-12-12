import Phaser from 'phaser';
import { COLS, LEVELS, ROWS, TILE, TOWERS, TOWER_ORDER, type TowerId } from '../core/data';
import { SPELLS, Sim, type SimEvent, type Tower } from '../core/sim';
import { drawStar } from '../art';
import { World3D, renderTowerIcons, type ViewState } from '../render3d';
import { Save } from '../save';
import { Sfx } from '../sfx';
import { FONT, SERIF, makeButton, type Btn } from '../ui/widgets';
import { DPR, clamp, setupView, viewSize } from '../view';

const WORLD_W = COLS * TILE, WORLD_H = ROWS * TILE;
void COLS; void ROWS;
const TARGET_LABEL = { first: 'Primeiro', strong: 'Mais forte', weak: 'Mais fraco' } as const;
const hex = (c: number) => '#' + c.toString(16).padStart(6, '0');

interface Layout {
  sw: number; sh: number; wide: boolean; u: number; hudH: number; bh: number;
  ax: number; ay: number; aw: number; ah: number; // área do campo 3D (px CSS)
  px: number; py: number; pw: number; ph: number; // painel (lateral ou inferior)
}
interface Card { id: TowerId; c: Phaser.GameObjects.Container; bg: Phaser.GameObjects.Graphics; cost: Phaser.GameObjects.Text; cw: number; ch: number }

export class GameScene extends Phaser.Scene {
  sim!: Sim; levelIdx = 0; speed = 1; paused = false; modal = false; acc = 0;
  L!: Layout;
  private w3!: World3D;
  private gHp!: Phaser.GameObjects.Graphics; private gOver!: Phaser.GameObjects.Graphics; private frostT = 0;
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
    this.levelIdx = d.level ?? 0; this.speed = 1; this.paused = false; this.modal = false; this.acc = 0; this.frostT = 0; this.armed = null; this.selTile = null;
    this.selTower = null; this.castMode = false; this.overlay = []; this.overlayArgs = null; this.cards = []; this.vignette = 0; this.lastPanel = ''; this.ui = []; this.buildUi = []; this.hint = undefined; this.hintMsg = '';
  }

  create() {
    setupView(this);
    this.sim = new Sim(LEVELS[this.levelIdx]);
    (window as unknown as { __td: unknown }).__td = this; // gancho para testes automatizados
    if (!this.textures.exists('icon-sword')) { const ic = renderTowerIcons(Math.round(128 * Math.min(2, DPR))); for (const id of TOWER_ORDER) this.textures.addCanvas('icon-' + id, ic[id]); }
    this.w3 = new World3D(this.game.canvas.parentElement as HTMLElement, this.sim, DPR);
    this.gHp = this.add.graphics().setDepth(15); this.gOver = this.add.graphics().setDepth(16);
    this.build();
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => this.onPointer(p));
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => { this.hover = this.tileAt(p); });
    this.input.keyboard?.on('keydown', (e: KeyboardEvent) => this.onKey(e));
    this.scale.on('resize', this.onResize);
    this.events.once('shutdown', () => { this.scale.off('resize', this.onResize); this.w3.dispose(); });
    if (this.levelIdx === 0) this.showHint('Toque num espaço livre e escolha uma torre.\nProteja a Veia Espiritual no portão.');
    this.cameras.main.fadeIn(350, 0, 0, 0);
  }

  // ---------- Layout ----------
  private computeLayout(): Layout {
    const { w: sw, h: sh } = viewSize(this);
    const u = clamp(sh / 600, 1, 1.3), wide = sw / sh > 1.7;
    const hudH = Math.round(52 * u), bh = Math.round(44 * u);
    let ax = 0, ay = hudH, aw = sw, ah = sh - hudH, px: number, py: number, pw: number, ph: number;
    if (wide) { pw = Math.round(172 * u); ph = sh - hudH; px = sw - pw; py = hudH; aw = sw - pw; }
    else { ph = Math.round(86 * u); pw = sw; px = 0; py = sh - ph; ah = sh - hudH - ph; }
    return { sw, sh, wide, u, hudH, bh, ax, ay, aw, ah, px, py, pw, ph };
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
    this.w3.setSize(L.sw, L.sh); this.w3.setArea(L.ax, L.ay, L.aw, L.ah);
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
      const fitText = (t: Phaser.GameObjects.Text, maxW: number) => { let sz = parseInt(String(t.style.fontSize), 10); while (t.width > maxW && sz > 8) { sz--; t.setFontSize(sz); } return t; };
      const isz = L.wide ? Math.min(ch - 6, 64) : Math.max(36, ch - 30), ix = L.wide ? 4 : (cw - isz) / 2, iy = L.wide ? (ch - isz) / 2 : 3;
      const ib = this.add.graphics(); ib.fillStyle(def.color, 0.16); ib.fillRoundedRect(ix, iy, isz, isz, 8); ib.lineStyle(1, def.color, 0.45); ib.strokeRoundedRect(ix, iy, isz, isz, 8);
      const img = this.add.image(ix + isz / 2, iy + isz / 2, 'icon-' + id).setDisplaySize(isz * 1.12, isz * 1.12);
      const cf = Math.round(clamp(isz * 0.24, 11, 15));
      const cost = this.add.text(ix + 4, iy + isz - 3, `◆${def.levels[0].cost}`, { fontFamily: FONT, fontSize: `${cf}px`, color: '#8ff0ff', fontStyle: 'bold', stroke: '#0a0f1a', strokeThickness: 3 }).setOrigin(0, 1);
      c.add([bg, ib, img, cost]);
      if (L.wide) {
        const tx = ix + isz + 8, tw = cw - tx - 4;
        const nm = this.add.text(tx, 5, def.persona, { fontFamily: FONT, fontSize: '12.5px', color: '#f1ead6', fontStyle: 'bold', wordWrap: { width: tw }, lineSpacing: 0 });
        const ro = fitText(this.add.text(tx, ch - 5, def.role, { fontFamily: FONT, fontSize: '11px', color: hex(def.color), fontStyle: 'bold' }).setOrigin(0, 1), tw);
        c.add([nm, ro]);
      } else {
        const nm = fitText(this.add.text(cw / 2, iy + isz + 4, def.persona, { fontFamily: FONT, fontSize: '12px', color: '#f1ead6', fontStyle: 'bold' }).setOrigin(0.5, 0), cw - 8);
        const ro = fitText(this.add.text(cw / 2, ch - 3, def.role, { fontFamily: FONT, fontSize: '10px', color: hex(def.color) }).setOrigin(0.5, 1), cw - 8);
        c.add([nm, ro]); c.add(this.add.text(cw - 5, 3, String(i + 1), { fontFamily: FONT, fontSize: '10px', color: '#6d7b93' }).setOrigin(1, 0));
      }
      c.setSize(cw, ch); c.setInteractive(new Phaser.Geom.Rectangle(cw / 2, ch / 2, cw, ch), Phaser.Geom.Rectangle.Contains); // área deslocada: origem implícita 0.5 do Container
      c.on('pointerup', () => { Sfx.init(); this.onCard(id); });
      c.on('pointerover', () => { this.infoType = id; });
      this.cards.push({ id, c, bg, cost, cw, ch }); this.buildUi.push(c);
    });
    // texto informativo: ao lado dos cartões (se couber) ou faixa sobre o campo
    const room = L.sw - (cardsEnd + 20);
    this.infoBanner = L.wide || room < 220;
    if (this.infoBanner) {
      this.txtInfo = reg(this.add.text(L.ax + 8, L.ay + L.ah - 8, '', { fontFamily: FONT, fontSize: '14px', color: '#e6eefc', wordWrap: { width: Math.min(420, L.aw - 20) }, lineSpacing: 2, backgroundColor: 'rgba(8,12,20,0.82)', padding: { x: 9, y: 6 } }).setOrigin(0, 1).setDepth(19));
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
    const L = this.L, c = this.add.container(L.ax + L.aw / 2, L.ay + L.ah - 48).setDepth(18);
    const t = this.add.text(0, 0, msg, { fontFamily: FONT, fontSize: '16px', color: '#fff6d6', align: 'center', lineSpacing: 3 }).setOrigin(0.5);
    const bg = this.add.graphics(); bg.fillStyle(0x000000, 0.65); bg.fillRoundedRect(-t.width / 2 - 14, -t.height / 2 - 8, t.width + 28, t.height + 16, 12);
    c.add([bg, t]); this.hint = c;
  }
  private dismissHint() { if (this.hint) { const h = this.hint; this.hint = undefined; this.hintMsg = ''; this.tweens.add({ targets: h, alpha: 0, duration: 400, onComplete: () => h.destroy() }); } }

  // ---------- Entrada ----------
  private tileAt(p: Phaser.Input.Pointer) {
    const wp = this.cameras.main.getWorldPoint(p.x, p.y);
    return this.w3.pick(wp.x, wp.y);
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
    this.w3.ring(tw.x, tw.y, 46, TOWERS[id].color, 0.5);
    if (clearTile) { this.selTile = null; this.selTower = tw; }
  }
  private upgradeSel() {
    const t = this.selTower; if (!t || this.modal) return;
    if (this.sim.upgrade(t)) { Sfx.play('upgrade'); this.w3.ring(t.x, t.y, 60, 0xffd54f, 0.6); } else Sfx.play('error');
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
  private pop(x: number, y: number, str: string, color: number) {
    const p = this.w3.simToScreen(x, y, 0.9), L = this.L;
    const txt = this.add.text(clamp(p.x, L.ax + 60, L.ax + L.aw - 60), clamp(p.y, L.ay + 20, L.ay + L.ah - 20), str, { fontFamily: FONT, fontSize: '17px', color: hex(color), fontStyle: 'bold', stroke: '#000000', strokeThickness: 4 }).setOrigin(0.5).setDepth(30);
    this.tweens.add({ targets: txt, y: txt.y - 30, alpha: 0, duration: 900, ease: 'Cubic.easeOut', onComplete: () => txt.destroy() });
  }
  private banner(str: string, color = '#ffe9a8') {
    const L = this.L, fs = Math.round(clamp(L.aw / 20, 26, 52));
    const txt = this.add.text(L.ax + L.aw / 2, L.ay + L.ah * 0.24, str, { fontFamily: SERIF, fontSize: `${fs}px`, color, fontStyle: 'bold', stroke: '#0b1220', strokeThickness: 7 }).setOrigin(0.5).setDepth(35).setAlpha(0);
    this.tweens.add({ targets: txt, alpha: 1, y: txt.y - 10, duration: 350, yoyo: true, hold: 900, onComplete: () => txt.destroy() });
  }
  private onSpellFreeze() { Sfx.play('freeze'); this.frostT = 0.9; }

  private handle(ev: SimEvent) {
    this.w3.fxEvent(ev);
    switch (ev.k) {
      case 'fire': Sfx.play('shoot'); break;
      case 'hit': Sfx.play('hit'); break;
      case 'death': Sfx.play('death'); this.pop(ev.x, ev.y - 16, `+${ev.reward}`, 0x8ff0ff); if (ev.type === 'boss') Sfx.play('boom'); break;
      case 'leak': Sfx.play('leak'); this.vignette = 1; this.pop(clamp(ev.x, 40, WORLD_W - 40), clamp(ev.y, 40, WORLD_H - 20), `-${ev.dmg} vida`, 0xff5252); break;
      case 'bolt': Sfx.play('bolt'); break;
      case 'splash': Sfx.play('boom'); break;
      case 'wave': {
        Sfx.play('wave'); this.banner(`Onda ${ev.n}`); this.dismissHint();
        if (this.sim.level.waves[ev.n - 1].some(([e]) => e === 'boss')) this.time.delayedCall(700, () => this.banner('O Senhor Demônio se aproxima!', '#ff8a80'));
        break;
      }
      case 'spell': if (ev.spell === 'lightning') Sfx.play('thunder'); break;
      case 'end': this.finish(ev.won); break;
      default: break;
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
    const sim = this.sim, L = this.L;
    if (this.selTower && !sim.towers.includes(this.selTower)) this.selTower = null;
    const view: ViewState = { selTile: this.selTile, hoverTile: this.hover, armed: this.armed, infoType: this.infoType, selTower: this.selTower, castMode: this.castMode, castRadius: SPELLS.lightning.radius, canBuild: (c, r) => sim.canBuild(c, r) };
    this.w3.render(dt, view);
    // barras de vida (2D sobre o 3D)
    const g = this.gHp; g.clear();
    for (const e of sim.enemies) {
      const boss = e.type === 'boss'; if (e.hp >= e.maxHp && !boss) continue;
      const p = this.w3.simToScreen(e.x, e.y, boss ? 2.5 : e.type === 'jiangshi' ? 1.45 : 0.95), w = boss ? 54 : 28, f = Math.max(0, e.hp / e.maxHp);
      g.fillStyle(0x000000, 0.7); g.fillRoundedRect(p.x - w / 2 - 1, p.y - 1, w + 2, 7, 3);
      g.fillStyle(f > 0.5 ? 0x66bb6a : f > 0.25 ? 0xffca28 : 0xef5350, 1); g.fillRoundedRect(p.x - w / 2, p.y, w * f, 5, 2);
    }
    // sobreposições de tela: gelo e dano na veia
    const o = this.gOver; o.clear();
    if (this.frostT > 0) { this.frostT = Math.max(0, this.frostT - dt); const a = this.frostT / 0.9; o.fillStyle(0x80d8ff, 0.28 * a); o.fillRect(L.ax, L.ay, L.aw, L.ah); }
    if (this.vignette > 0) { this.vignette = Math.max(0, this.vignette - dt * 2.2 - 0.004); o.lineStyle(22, 0xff1744, this.vignette * 0.5); o.strokeRect(L.ax + 11, L.ay + 11, L.aw - 22, L.ah - 22); }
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
      else if (this.armed || (id && !this.infoBanner)) { const d = TOWERS[id!], Lv = d.levels[0]; info = `${d.persona} · ${d.name}\n${d.role}\n${d.kind === 'aura' ? `Bônus +${Math.round(Lv.extra * 100)}% dano` : `Dano ${Lv.dmg} · Alcance ${Lv.range} · ${(1 / Lv.cooldown).toFixed(1)}/s`}\n${d.desc}`; }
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
      this.txtTower.setText(L.wide ? `${def.persona}\n${def.name} · Nv ${t.level + 1}/3\n${parts.join('\n')}` : `${def.persona} — ${def.name} · Nível ${t.level + 1}/3\n${parts.join(' · ')}`);
      const uc = s.upgradeCost(t);
      this.btnUp.setText(uc === null ? 'Nível máximo' : `Melhorar  ◆ ${uc}`); this.btnUp.setEnabled(uc !== null && s.money >= uc);
      this.btnSell.setText(`Vender  +${s.sellValue(t)}`); this.btnTarget.setText(`Alvo: ${TARGET_LABEL[t.targeting]}`);
    }
  }
}
