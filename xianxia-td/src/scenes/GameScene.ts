import Phaser from 'phaser';
import { COLS, ENEMIES, LEVELS, ROWS, TILE, TOWERS, TOWER_ORDER, type TowerId, type DmgType } from '../core/data';
import { SPELLS, Sim, type SimEvent, type Tower } from '../core/sim';
import { drawEnemy, drawHpBar, drawMap, drawStar, drawTower } from '../art';
import { Save } from '../save';
import { Sfx } from '../sfx';
import { FONT, SERIF, makeButton, type Btn } from '../ui/widgets';

const W = 1152, H = 720, GRID_Y = 64, PANEL_Y = 640;
const ROLE: Record<TowerId, string> = { sword: 'Alvo único', thunder: 'Cadeia', lotus: 'Lentidão', cauldron: 'Área', array: 'Aura' };
const TARGET_LABEL = { first: 'Primeiro', strong: 'Mais forte', weak: 'Mais fraco' } as const;

type Fx =
  | { k: 'ring'; x: number; y: number; r: number; color: number; t: number; dur: number }
  | { k: 'bolt'; pts: [number, number][]; t: number; dur: number; color: number }
  | { k: 'wisp'; x: number; y: number; vx: number; vy: number; color: number; t: number; dur: number }
  | { k: 'spark'; x: number; y: number; color: number; t: number; dur: number }
  | { k: 'column'; x: number; y: number; r: number; t: number; dur: number }
  | { k: 'frost'; t: number; dur: number };

const DMG_COLOR: Record<DmgType, number> = { physical: 0xdff6ff, lightning: 0xfff176, fire: 0xff8a50, ice: 0xb388ff };

export class GameScene extends Phaser.Scene {
  sim!: Sim; levelIdx = 0; speed = 1; paused = false; modal = false; acc = 0;
  private world!: Phaser.GameObjects.Container;
  private gMap!: Phaser.GameObjects.Graphics; private gSel!: Phaser.GameObjects.Graphics; private gTowers!: Phaser.GameObjects.Graphics;
  private gEnemies!: Phaser.GameObjects.Graphics; private gProj!: Phaser.GameObjects.Graphics; private gFx!: Phaser.GameObjects.Graphics;
  private gHud!: Phaser.GameObjects.Graphics;
  private fx: Fx[] = [];
  private armed: TowerId | null = null; private selTile: { c: number; r: number } | null = null; private selTower: Tower | null = null;
  private hover: { c: number; r: number } | null = null; private castMode = false; private infoType: TowerId | null = null;
  private txtStones!: Phaser.GameObjects.Text; private txtLives!: Phaser.GameObjects.Text; private txtWave!: Phaser.GameObjects.Text;
  private txtInfo!: Phaser.GameObjects.Text; private txtTower!: Phaser.GameObjects.Text; private hint?: Phaser.GameObjects.Container;
  private cards: { id: TowerId; c: Phaser.GameObjects.Container; bg: Phaser.GameObjects.Graphics; cost: Phaser.GameObjects.Text }[] = [];
  private btnCall!: Btn; private btnLightning!: Btn; private btnFreeze!: Btn; private btnSpeed!: Btn; private btnPause!: Btn;
  private btnUp!: Btn; private btnSell!: Btn; private btnTarget!: Btn;
  private buildUi: Phaser.GameObjects.GameObject[] = []; private towerUi: Phaser.GameObjects.GameObject[] = [];
  private overlay: Phaser.GameObjects.GameObject[] = [];
  private vignette = 0; private lastPanel = '';

  constructor() { super('Game'); }
  init(d: { level?: number }) { this.levelIdx = d.level ?? 0; this.speed = 1; this.paused = false; this.modal = false; this.acc = 0; this.fx = []; this.armed = null; this.selTile = null; this.selTower = null; this.castMode = false; this.overlay = []; this.cards = []; this.vignette = 0; this.lastPanel = ''; }

  create() {
    this.sim = new Sim(LEVELS[this.levelIdx]);
    (window as unknown as { __td: unknown }).__td = this; // gancho para testes automatizados
    this.add.rectangle(0, 0, W, H, 0x0c121c).setOrigin(0);
    this.world = this.add.container(0, GRID_Y);
    this.gMap = this.add.graphics(); this.gSel = this.add.graphics(); this.gTowers = this.add.graphics();
    this.gEnemies = this.add.graphics(); this.gProj = this.add.graphics(); this.gFx = this.add.graphics();
    this.world.add([this.gMap, this.gSel, this.gTowers, this.gEnemies, this.gProj, this.gFx]);
    drawMap(this.gMap, this.sim);
    const mask = this.make.graphics({}); mask.fillRect(0, GRID_Y, W, ROWS * TILE); this.world.setMask(mask.createGeometryMask());
    this.gHud = this.add.graphics().setDepth(20);
    this.buildHud(); this.buildPanel();
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => this.onPointer(p));
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => { this.hover = this.tileAt(p); });
    this.input.keyboard?.on('keydown', (e: KeyboardEvent) => this.onKey(e));
    if (this.levelIdx === 0) this.showHint('Toque num espaço livre e escolha uma torre.\nProteja a Veia Espiritual no portão — o primeiro portal abre em instantes.');
    this.cameras.main.fadeIn(350, 0, 0, 0);
  }

  // ---------- Interface ----------
  private buildHud() {
    const t = (x: number, y: number, s: string, size = 22, color = '#f4efe0') => this.add.text(x, y, s, { fontFamily: FONT, fontSize: `${size}px`, color, fontStyle: 'bold' }).setDepth(21);
    this.txtStones = t(44, 17, '0', 24, '#8ff0ff'); this.txtLives = t(214, 17, '0', 24, '#ff8a80'); this.txtWave = t(330, 8, '', 17, '#f4efe0');
    this.btnCall = makeButton(this, 520, 10, 172, 44, 'Chamar onda', () => this.callWave(), { color: 0x2f6f4f, font: 16 }); this.btnCall.c.setDepth(21);
    this.btnLightning = makeButton(this, 702, 10, 112, 44, 'Tribulação', () => this.toggleCast(), { color: 0x6b5a14, font: 16 }); this.btnLightning.c.setDepth(21);
    this.btnFreeze = makeButton(this, 822, 10, 112, 44, 'Selo Gélido', () => { if (this.sim.castFreeze()) this.onSpellFreeze(); }, { color: 0x1d5f7a, font: 16 }); this.btnFreeze.c.setDepth(21);
    this.btnSpeed = makeButton(this, 944, 10, 66, 44, '▶ 1x', () => { this.speed = this.speed === 1 ? 2 : this.speed === 2 ? 3 : 1; }, { font: 16 }); this.btnSpeed.c.setDepth(21);
    this.btnPause = makeButton(this, 1018, 10, 54, 44, 'II', () => this.togglePause(), { font: 18 }); this.btnPause.c.setDepth(21);
    const snd = makeButton(this, 1080, 10, 56, 44, Save.muted ? '♪̸' : '♪', () => { Save.muted = !Save.muted; snd.setText(Save.muted ? '♪̸' : '♪'); }, { font: 20 }); snd.c.setDepth(21);
    this.gHud.fillStyle(0x121a28, 1); this.gHud.fillRect(0, 0, W, GRID_Y); this.gHud.fillStyle(0x000000, 0.4); this.gHud.fillRect(0, GRID_Y - 3, W, 3);
    this.gHud.fillStyle(0x4fe3f7, 1); this.gHud.fillPoints([{ x: 24, y: 22 }, { x: 32, y: 32 }, { x: 24, y: 44 }, { x: 16, y: 32 }], true);
    this.gHud.fillStyle(0xff5252, 1); this.gHud.fillCircle(196, 29, 7); this.gHud.fillCircle(207, 29, 7); this.gHud.fillTriangle(189, 33, 214, 33, 201.5, 48);
  }

  private buildPanel() {
    const g = this.add.graphics().setDepth(20);
    g.fillStyle(0x121a28, 1); g.fillRect(0, PANEL_Y, W, H - PANEL_Y); g.fillStyle(0x000000, 0.4); g.fillRect(0, PANEL_Y, W, 3);
    TOWER_ORDER.forEach((id, i) => {
      const def = TOWERS[id], x = 12 + i * 158, y = PANEL_Y + 6;
      const c = this.add.container(x, y).setDepth(21); const bg = this.add.graphics();
      const glyph = this.add.text(30, 34, def.glyph, { fontFamily: SERIF, fontSize: '36px', color: '#' + def.color.toString(16).padStart(6, '0') }).setOrigin(0.5);
      const name = this.add.text(56, 8, def.name.split(' ')[0] + '\n' + def.name.split(' ').slice(1).join(' '), { fontFamily: FONT, fontSize: '13px', color: '#e8e4d6', fontStyle: 'bold', lineSpacing: 0 });
      const cost = this.add.text(56, 42, `◆ ${def.levels[0].cost}`, { fontFamily: FONT, fontSize: '17px', color: '#8ff0ff', fontStyle: 'bold' });
      const key = this.add.text(144, 54, String(i + 1), { fontFamily: FONT, fontSize: '11px', color: '#6d7b93' }).setOrigin(1, 0);
      c.add([bg, glyph, name, cost, key]); c.setSize(150, 68); c.setInteractive(new Phaser.Geom.Rectangle(0, 0, 150, 68), Phaser.Geom.Rectangle.Contains);
      c.on('pointerup', () => { Sfx.init(); this.onCard(id); });
      c.on('pointerover', () => { this.infoType = id; });
      this.cards.push({ id, c, bg, cost }); this.buildUi.push(c);
    });
    this.txtInfo = this.add.text(814, PANEL_Y + 5, '', { fontFamily: FONT, fontSize: '14px', color: '#b9c6dd', wordWrap: { width: 326 }, lineSpacing: 1 }).setDepth(21);
    this.buildUi.push(this.txtInfo);
    this.txtTower = this.add.text(18, PANEL_Y + 8, '', { fontFamily: FONT, fontSize: '17px', color: '#f4efe0', lineSpacing: 6, wordWrap: { width: 560 } }).setDepth(21);
    this.btnUp = makeButton(this, 620, PANEL_Y + 10, 200, 60, 'Melhorar', () => this.upgradeSel(), { color: 0x2f6f4f, font: 17 });
    this.btnSell = makeButton(this, 830, PANEL_Y + 10, 130, 60, 'Vender', () => this.sellSel(), { color: 0x7a2f2f, font: 17 });
    this.btnTarget = makeButton(this, 970, PANEL_Y + 10, 170, 60, 'Alvo', () => { if (this.selTower) { this.sim.cycleTargeting(this.selTower); Sfx.play('click'); } }, { font: 16 });
    this.towerUi.push(this.txtTower);
    [this.btnUp, this.btnSell, this.btnTarget].forEach((b) => b.c.setDepth(21)); this.txtTower.setDepth(21);
  }

  private showHint(msg: string) {
    const c = this.add.container(W / 2, GRID_Y + ROWS * TILE - 56).setDepth(18);
    const t = this.add.text(0, 0, msg, { fontFamily: FONT, fontSize: '18px', color: '#fff6d6', align: 'center', lineSpacing: 4 }).setOrigin(0.5);
    const bg = this.add.graphics(); bg.fillStyle(0x000000, 0.62); bg.fillRoundedRect(-t.width / 2 - 18, -t.height / 2 - 10, t.width + 36, t.height + 20, 12);
    c.add([bg, t]); this.hint = c;
  }
  private dismissHint() { if (this.hint) { const h = this.hint; this.hint = undefined; this.tweens.add({ targets: h, alpha: 0, duration: 400, onComplete: () => h.destroy() }); } }

  // ---------- Entrada ----------
  private tileAt(p: Phaser.Input.Pointer) {
    if (p.y < GRID_Y || p.y >= GRID_Y + ROWS * TILE) return null;
    const c = Math.floor(p.x / TILE), r = Math.floor((p.y - GRID_Y) / TILE);
    return c >= 0 && c < COLS && r >= 0 && r < ROWS ? { c, r } : null;
  }
  private onPointer(p: Phaser.Input.Pointer) {
    Sfx.init();
    if (this.modal || this.paused) return;
    const t = this.tileAt(p); this.hover = t;
    if (!t) return;
    if (this.castMode) {
      const x = (t.c + 0.5) * TILE, y = (t.r + 0.5) * TILE;
      if (this.sim.castLightning(x, y)) this.castMode = false; else Sfx.play('error');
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
    if (this.sim.money < cost) { Sfx.play('error'); this.pop(this.sim.money < cost ? (c + 0.5) * TILE : 0, r * TILE, 'Faltam pedras espirituais', 0xff8a80); return; }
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
    this.closeOverlay();
    const dim = this.add.rectangle(0, 0, W, H, 0x000000, 0.62).setOrigin(0).setDepth(40).setInteractive();
    const pw = 460, ph = 150 + (stars >= 0 ? 70 : 0) + lines.length * 28 + buttons.length * 58, px = (W - pw) / 2, py = (H - ph) / 2;
    const g = this.add.graphics().setDepth(41); g.fillStyle(0x182236, 0.98); g.fillRoundedRect(px, py, pw, ph, 18); g.lineStyle(3, 0xffd54f, 0.8); g.strokeRoundedRect(px, py, pw, ph, 18);
    const tt = this.add.text(W / 2, py + 48, title, { fontFamily: SERIF, fontSize: '42px', color: '#ffe9a8', fontStyle: 'bold' }).setOrigin(0.5).setDepth(42);
    this.overlay.push(dim, g, tt);
    let y = py + 96;
    if (stars >= 0) { const sg = this.add.graphics().setDepth(42); for (let s = 0; s < 3; s++) drawStar(sg, W / 2 - 62 + s * 62, y + 24, 25, s < stars); this.overlay.push(sg); y += 66; }
    for (const l of lines) { this.overlay.push(this.add.text(W / 2, y + 10, l, { fontFamily: FONT, fontSize: '19px', color: '#cdd7ea', align: 'center' }).setOrigin(0.5).setDepth(42)); y += 28; }
    y += 14;
    for (const [label, cb, col] of buttons) { const b = makeButton(this, W / 2 - 150, y, 300, 46, label, cb, { color: col, font: 20 }); b.c.setDepth(43); this.overlay.push(b.c); y += 58; }
  }
  private closeOverlay() { for (const o of this.overlay) o.destroy(); this.overlay = []; }

  private finish(won: boolean) {
    this.modal = true; this.castMode = false;
    this.time.delayedCall(900, () => {
      const lvl = this.sim.level;
      if (won) {
        Save.setStars(lvl.id, this.sim.stars); Sfx.play('win');
        const next = this.levelIdx + 1 < LEVELS.length;
        const btns: [string, () => void, number][] = [];
        if (next) btns.push(['Próxima fase', () => this.scene.restart({ level: this.levelIdx + 1 }), 0x2f6f4f]);
        btns.push(['Jogar de novo', () => this.scene.restart({ level: this.levelIdx }), 0x3b4a63], ['Menu', () => this.scene.start('Menu'), 0x3b4a63]);
        this.openOverlay('Vitória!', [`A Veia Espiritual está a salvo.`, `Vidas restantes: ${this.sim.lives}/${lvl.lives}`], btns, this.sim.stars);
      } else {
        Sfx.play('lose');
        this.openOverlay('A seita caiu…', ['Os demônios devoraram a Veia Espiritual.', 'Cultive novas estratégias e tente de novo.'], [['Tentar novamente', () => this.scene.restart({ level: this.levelIdx }), 0x2f6f4f], ['Menu', () => this.scene.start('Menu'), 0x3b4a63]], 0);
      }
    });
  }

  // ---------- Efeitos ----------
  private pop(x: number, y: number, s: string, color: number) {
    const txt = this.add.text(x, y + GRID_Y, s, { fontFamily: FONT, fontSize: '19px', color: '#' + color.toString(16).padStart(6, '0'), fontStyle: 'bold', stroke: '#000000', strokeThickness: 4 }).setOrigin(0.5).setDepth(30);
    this.tweens.add({ targets: txt, y: txt.y - 34, alpha: 0, duration: 900, ease: 'Cubic.easeOut', onComplete: () => txt.destroy() });
  }
  private banner(s: string, color = '#ffe9a8') {
    const txt = this.add.text(W / 2, GRID_Y + 150, s, { fontFamily: SERIF, fontSize: '52px', color, fontStyle: 'bold', stroke: '#0b1220', strokeThickness: 8 }).setOrigin(0.5).setDepth(35).setAlpha(0);
    this.tweens.add({ targets: txt, alpha: 1, y: txt.y - 12, duration: 350, yoyo: true, hold: 900, onComplete: () => txt.destroy() });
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
      case 'leak': Sfx.play('leak'); this.cameras.main.shake(180, 0.006); this.vignette = 1; this.pop(Math.min(ev.x, W - 40), Math.min(Math.max(ev.y, 40), ROWS * TILE - 20), `-${ev.dmg} vida`, 0xff5252); break;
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
          Sfx.play('thunder'); this.cameras.main.shake(300, 0.01); this.fx.push({ k: 'column', x: ev.x, y: ev.y, r: SPELLS.lightning.radius, t: 0, dur: 0.6 });
          this.fx.push(this.bolt([[ev.x + 20, -GRID_Y - 20], [ev.x, ev.y]], 0xffffff, 0.5, 26));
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
    // seleção e prévias de alcance
    const rangeCircle = (x: number, y: number, r: number, color: number, a = 1) => { this.gSel.fillStyle(color, 0.1 * a); this.gSel.fillCircle(x, y, r); this.gSel.lineStyle(2, color, 0.6 * a); this.gSel.strokeCircle(x, y, r); };
    const target = this.selTile ?? (this.armed ? this.hover : null);
    if (target && s.inBounds(target.c, target.r)) {
      const ok = s.canBuild(target.c, target.r), x = (target.c + 0.5) * TILE, y = (target.r + 0.5) * TILE;
      this.gSel.fillStyle(ok ? 0x69f0ae : 0xff5252, 0.28); this.gSel.fillRoundedRect(target.c * TILE + 3, target.r * TILE + 3, TILE - 6, TILE - 6, 8);
      const id = this.armed ?? this.infoType; if (id && ok) rangeCircle(x, y, TOWERS[id].levels[0].range * TILE, TOWERS[id].color);
    } else if (this.hover && !this.armed && !this.castMode && this.hover.c >= 0 && s.canBuild(this.hover.c, this.hover.r)) {
      this.gSel.lineStyle(2, 0xffffff, 0.25); this.gSel.strokeRoundedRect(this.hover.c * TILE + 4, this.hover.r * TILE + 4, TILE - 8, TILE - 8, 8);
    }
    if (this.selTower && s.towers.includes(this.selTower)) {
      const t = this.selTower, def = TOWERS[t.type]; rangeCircle(t.x, t.y, def.levels[t.level].range * TILE, def.color);
      if (t.level < 2) { this.gSel.lineStyle(1.5, 0xffd54f, 0.35); this.gSel.strokeCircle(t.x, t.y, def.levels[t.level + 1].range * TILE); }
    } else if (this.selTower) this.selTower = null;
    if (this.castMode && this.hover) {
      const x = (this.hover.c + 0.5) * TILE, y = (this.hover.r + 0.5) * TILE; rangeCircle(x, y, SPELLS.lightning.radius, 0xfff176);
    }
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
    // efeitos
    const g = this.gFx;
    for (const f of this.fx) {
      f.t += dt; const p = Math.min(1, f.t / f.dur), inv = 1 - p;
      switch (f.k) {
        case 'ring': g.lineStyle(4 * inv + 1, f.color, inv * 0.9); g.strokeCircle(f.x, f.y, f.r * (1 - inv * inv)); g.fillStyle(f.color, 0.12 * inv); g.fillCircle(f.x, f.y, f.r * (1 - inv * inv)); break;
        case 'bolt': g.lineStyle(9, f.color, 0.25 * inv); g.strokePoints(f.pts.map(([x, y]) => ({ x, y })), false); g.lineStyle(3, 0xffffff, inv); g.strokePoints(f.pts.map(([x, y]) => ({ x, y })), false); break;
        case 'wisp': f.x += f.vx * dt; f.y += f.vy * dt; g.fillStyle(f.color, 0.8 * inv); g.fillCircle(f.x, f.y, 4 * inv + 1); break;
        case 'spark': g.fillStyle(f.color, inv); g.fillCircle(f.x, f.y, 3 + p * 7); g.lineStyle(2, 0xffffff, inv * 0.8); g.strokeCircle(f.x, f.y, 2 + p * 9); break;
        case 'column': g.fillStyle(0xffffff, 0.8 * inv); g.fillRect(f.x - 26 * inv - 4, -GRID_Y, 52 * inv + 8, f.y + GRID_Y); g.fillStyle(0xfff176, 0.35 * inv); g.fillCircle(f.x, f.y, f.r * (0.6 + 0.4 * p)); g.lineStyle(4, 0xfff176, inv); g.strokeCircle(f.x, f.y, f.r); break;
        case 'frost': g.fillStyle(0x80d8ff, 0.3 * inv); g.fillRect(0, 0, COLS * TILE, ROWS * TILE); g.lineStyle(6, 0xe1f5fe, inv); g.strokeCircle(COLS * TILE / 2, ROWS * TILE / 2, p * 700); break;
      }
    }
    this.fx = this.fx.filter((f) => f.t < f.dur);
    if (this.vignette > 0) { this.vignette = Math.max(0, this.vignette - dt * 2.2 - 0.004); g.lineStyle(26, 0xff1744, this.vignette * 0.55); g.strokeRect(0, 0, COLS * TILE, ROWS * TILE); }
    // pré-visualização da magia
    if (this.castMode) { g.fillStyle(0x000000, 0.0); }
  }

  private refreshUi() {
    const s = this.sim;
    this.txtStones.setText(String(s.money)); this.txtLives.setText(String(s.lives));
    const shown = Math.min(s.wavesStarted, s.totalWaves);
    this.txtWave.setText(`Onda ${shown}/${s.totalWaves}\n${s.allWavesStarted ? 'Última onda!' : `próxima em ${Math.max(0, Math.ceil(s.countdown))}s`}`);
    this.btnCall.setText(s.allWavesStarted ? 'Última onda' : `${s.wavesStarted === 0 ? 'Iniciar' : 'Chamar'} onda  +${Math.floor(s.countdown * 1.5)}◆`);
    this.btnCall.setEnabled(!s.allWavesStarted && !this.modal);
    this.btnLightning.setEnabled(s.spellCd.lightning <= 0); this.btnLightning.setActive(this.castMode); this.btnLightning.setProgress(s.spellCd.lightning / SPELLS.lightning.cooldown);
    this.btnFreeze.setEnabled(s.spellCd.freeze <= 0); this.btnFreeze.setProgress(s.spellCd.freeze / SPELLS.freeze.cooldown);
    this.btnLightning.setText(s.spellCd.lightning > 0 ? `${Math.ceil(s.spellCd.lightning)}s` : 'Tribulação'); this.btnFreeze.setText(s.spellCd.freeze > 0 ? `${Math.ceil(s.spellCd.freeze)}s` : 'Selo Gélido');
    this.btnSpeed.setText(`▶ ${this.speed}x`);
    // painel inferior: construção x torre selecionada
    const showTower = !!this.selTower && !this.selTile;
    const sig = `${showTower}|${this.selTower?.uid}|${this.selTower?.level}|${this.selTower?.targeting}|${s.money >= (this.selTower ? s.upgradeCost(this.selTower) ?? 1e9 : 0)}|${this.armed}|${this.infoType}|${this.castMode}`;
    for (const o of this.buildUi) (o as unknown as Phaser.GameObjects.Components.Visible).setVisible(!showTower);
    for (const o of this.towerUi) (o as unknown as Phaser.GameObjects.Components.Visible).setVisible(showTower);
    const hasTarget = showTower && !!this.selTower && TOWERS[this.selTower.type].kind !== 'aura';
    this.btnUp.setVisible(showTower); this.btnSell.setVisible(showTower); this.btnTarget.setVisible(hasTarget);
    for (const cd of this.cards) {
      const def = TOWERS[cd.id], can = s.money >= def.levels[0].cost, armed = this.armed === cd.id;
      cd.cost.setColor(can ? '#8ff0ff' : '#ff8a80'); cd.c.setAlpha(can ? 1 : 0.62);
      cd.bg.clear(); cd.bg.fillStyle(0x000000, 0.35); cd.bg.fillRoundedRect(0, 3, 150, 68, 10); cd.bg.fillStyle(armed ? 0x4a4120 : 0x243047, 1); cd.bg.fillRoundedRect(0, 0, 150, 68, 10);
      cd.bg.lineStyle(armed ? 3 : 2, armed ? 0xffd54f : def.color, armed ? 1 : 0.5); cd.bg.strokeRoundedRect(0, 0, 150, 68, 10);
    }
    if (sig === this.lastPanel) return; this.lastPanel = sig;
    if (!showTower) {
      const id = this.armed ?? this.infoType;
      if (this.castMode) this.txtInfo.setText('Tribulação Celestial\nToque no campo para invocar um raio devastador em área.');
      else if (id) { const d = TOWERS[id], L = d.levels[0]; this.txtInfo.setText(`${d.name} — ${ROLE[id]}\n${d.kind === 'aura' ? `Bônus +${Math.round(L.extra * 100)}% dano` : `Dano ${L.dmg} · Alcance ${L.range} · ${(1 / L.cooldown).toFixed(1)}/s`}\n${d.desc}`); }
      else this.txtInfo.setText('Toque num espaço livre e escolha uma torre.\nToque numa torre para melhorá-la ou vendê-la.');
    } else if (this.selTower) {
      const t = this.selTower, def = TOWERS[t.type], L = def.levels[t.level], N = def.levels[t.level + 1];
      const stat = (cur: number, nxt: number | undefined, f = (v: number) => String(v)) => (nxt !== undefined && nxt !== cur ? `${f(cur)} → ${f(nxt)}` : f(cur));
      const lines = def.kind === 'aura'
        ? [`Bônus de dano  +${stat(Math.round(L.extra * 100), N && Math.round(N.extra * 100))}% · Alcance ${stat(L.range, N?.range, (v) => v.toFixed(1))}`]
        : [`Dano ${stat(L.dmg, N?.dmg)} · Alcance ${stat(L.range, N?.range, (v) => v.toFixed(1))} · Vel. ${stat(+(1 / L.cooldown).toFixed(1), N && +(1 / N.cooldown).toFixed(1))}/s${t.buff > 0 ? `   (+${Math.round(t.buff * 100)}% aura)` : ''}`];
      if (def.kind === 'chain') lines.push(`Saltos ${stat(L.extra, N?.extra)}`); else if (def.kind === 'slow') lines.push(`Lentidão ${stat(Math.round(L.extra * 100), N && Math.round(N.extra * 100))}%`); else if (def.kind === 'aoe') lines.push(`Raio ${stat(L.extra, N?.extra)} tiles`);
      this.txtTower.setText(`${def.glyph}  ${def.name} — Nível ${t.level + 1}/3\n${lines.join('\n')}`);
      const uc = s.upgradeCost(t);
      this.btnUp.setText(uc === null ? 'Nível máximo' : `Melhorar  ◆ ${uc}`); this.btnUp.setEnabled(uc !== null && s.money >= uc);
      this.btnSell.setText(`Vender  +${s.sellValue(t)}`);
      this.btnTarget.setText(`Alvo: ${TARGET_LABEL[t.targeting]}`);
    }
  }
}
