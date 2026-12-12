// Núcleo da simulação: sem dependência de Phaser/DOM. Usado pelo jogo e pelo simulador de balanceamento.
import { COLS, ROWS, TILE, ENEMIES, TOWERS, type DmgType, type EnemyId, type LevelDef, type TowerId, type Targeting } from './data';

export interface Enemy {
  uid: number; type: EnemyId; hp: number; maxHp: number; d: number; x: number; y: number; ang: number;
  slowUntil: number; slowFactor: number; alive: boolean; flash: number;
}
export interface Tower {
  uid: number; type: TowerId; col: number; row: number; x: number; y: number; level: number; // 0..2
  cd: number; spent: number; targeting: Targeting; buff: number; aim: number; recoil: number;
}
export interface Projectile {
  uid: number; kind: 'sword' | 'fire'; x: number; y: number; tx: number; ty: number; targetUid: number;
  dmg: number; dmgType: DmgType; splash: number; speed: number; ang: number;
}
export type SimEvent =
  | { k: 'fire'; tower: Tower }
  | { k: 'hit'; x: number; y: number; dmgType: DmgType }
  | { k: 'death'; x: number; y: number; type: EnemyId; reward: number }
  | { k: 'leak'; x: number; y: number; dmg: number }
  | { k: 'bolt'; pts: [number, number][] }
  | { k: 'splash'; x: number; y: number; r: number }
  | { k: 'pulse'; x: number; y: number; r: number; color: number }
  | { k: 'wave'; n: number; total: number }
  | { k: 'spell'; spell: 'lightning' | 'freeze'; x: number; y: number }
  | { k: 'end'; won: boolean };

export type SimState = 'running' | 'won' | 'lost';

export const SPELLS = {
  lightning: { cooldown: 38, dmg: 220, radius: 1.7 * TILE },
  freeze: { cooldown: 48, duration: 4.5, factor: 0.7 },
};

function mulberry32(a: number) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Sim {
  level: LevelDef;
  money: number; lives: number; time = 0; state: SimState = 'running';
  enemies: Enemy[] = []; towers: Tower[] = []; projectiles: Projectile[] = []; events: SimEvent[] = [];
  wavesStarted = 0; countdown = 18; // segundos até a próxima onda
  spellCd = { lightning: 0, freeze: 0 };
  pathPts: { x: number; y: number }[] = []; cum: number[] = []; totalLen = 0;
  pathTiles = new Set<string>(); decor = new Map<string, number>();
  private spawnQ: { t: number; type: EnemyId; hpScale: number }[] = [];
  private uid = 1;

  constructor(level: LevelDef) {
    this.level = level; this.money = level.startMoney; this.lives = level.lives;
    this.buildPath(); this.buildDecor();
  }

  private buildPath() {
    const wp = this.level.waypoints;
    this.pathPts = wp.map(([c, r]) => ({ x: (c + 0.5) * TILE, y: (r + 0.5) * TILE }));
    this.cum = [0];
    for (let i = 1; i < this.pathPts.length; i++) {
      const a = this.pathPts[i - 1], b = this.pathPts[i];
      this.cum.push(this.cum[i - 1] + Math.hypot(b.x - a.x, b.y - a.y));
    }
    this.totalLen = this.cum[this.cum.length - 1];
    for (let i = 1; i < wp.length; i++) {
      const [c0, r0] = wp[i - 1], [c1, r1] = wp[i];
      const dc = Math.sign(c1 - c0), dr = Math.sign(r1 - r0);
      let c = c0, r = r0;
      for (;;) {
        this.pathTiles.add(`${c},${r}`);
        if (c === c1 && r === r1) break;
        c += dc; r += dr;
      }
    }
  }

  private buildDecor() {
    const rnd = mulberry32(this.level.decorSeed);
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const near = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].some(([dc, dr]) => this.pathTiles.has(`${c + dc},${r + dr}`));
      if (this.pathTiles.has(`${c},${r}`)) continue;
      const v = rnd();
      // decoração não bloqueia a vizinhança imediata da trilha (mantém espaço útil para torres)
      if (!near && v < 0.2) this.decor.set(`${c},${r}`, Math.floor(rnd() * 3));
      else if (near && v < 0.04) this.decor.set(`${c},${r}`, Math.floor(rnd() * 3));
    }
  }

  posAt(d: number): { x: number; y: number; ang: number } {
    d = Math.max(0, Math.min(d, this.totalLen));
    let i = 1;
    while (i < this.cum.length - 1 && this.cum[i] < d) i++;
    const a = this.pathPts[i - 1], b = this.pathPts[i];
    const seg = this.cum[i] - this.cum[i - 1] || 1;
    const t = (d - this.cum[i - 1]) / seg;
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, ang: Math.atan2(b.y - a.y, b.x - a.x) };
  }

  // ---------- Ondas ----------
  get totalWaves() { return this.level.waves.length; }
  get allWavesStarted() { return this.wavesStarted >= this.totalWaves; }

  startNextWave(early = false) {
    if (this.allWavesStarted || this.state !== 'running') return;
    if (early) this.money += Math.max(0, Math.floor(this.countdown * 1.5));
    const idx = this.wavesStarted++;
    const wave = this.level.waves[idx];
    const hpScale = this.level.hpScale * (1 + 0.1 * idx);
    let end = 0;
    for (const [type, n, gap, delay = 0] of wave) {
      for (let i = 0; i < n; i++) {
        const t = this.time + delay + i * gap;
        this.spawnQ.push({ t, type, hpScale });
        end = Math.max(end, delay + i * gap);
      }
    }
    this.spawnQ.sort((a, b) => a.t - b.t);
    this.countdown = Math.max(12, end + 8);
    this.events.push({ k: 'wave', n: this.wavesStarted, total: this.totalWaves });
  }

  // ---------- Construção ----------
  inBounds(c: number, r: number) { return c >= 0 && r >= 0 && c < COLS && r < ROWS; }
  towerAt(c: number, r: number) { return this.towers.find((t) => t.col === c && t.row === r); }
  canBuild(c: number, r: number) {
    return this.inBounds(c, r) && !this.pathTiles.has(`${c},${r}`) && !this.decor.has(`${c},${r}`) && !this.towerAt(c, r);
  }
  build(type: TowerId, c: number, r: number): Tower | null {
    const cost = TOWERS[type].levels[0].cost;
    if (!this.canBuild(c, r) || this.money < cost || this.state !== 'running') return null;
    this.money -= cost;
    const t: Tower = { uid: this.uid++, type, col: c, row: r, x: (c + 0.5) * TILE, y: (r + 0.5) * TILE, level: 0, cd: 0.2, spent: cost, targeting: 'first', buff: 0, aim: -Math.PI / 2, recoil: 0 };
    this.towers.push(t);
    return t;
  }
  upgradeCost(t: Tower) { return t.level >= 2 ? null : TOWERS[t.type].levels[t.level + 1].cost; }
  upgrade(t: Tower) {
    const c = this.upgradeCost(t);
    if (c === null || this.money < c || this.state !== 'running') return false;
    this.money -= c; t.spent += c; t.level++;
    return true;
  }
  sellValue(t: Tower) { return Math.floor(t.spent * 0.7); }
  sell(t: Tower) {
    this.money += this.sellValue(t);
    this.towers = this.towers.filter((x) => x !== t);
  }
  cycleTargeting(t: Tower) {
    t.targeting = t.targeting === 'first' ? 'strong' : t.targeting === 'strong' ? 'weak' : 'first';
  }

  // ---------- Magias ----------
  castLightning(x: number, y: number) {
    if (this.spellCd.lightning > 0 || this.state !== 'running') return false;
    this.spellCd.lightning = SPELLS.lightning.cooldown;
    for (const e of [...this.enemies]) {
      if (Math.hypot(e.x - x, e.y - y) <= SPELLS.lightning.radius) this.damage(e, SPELLS.lightning.dmg, 'lightning', true);
    }
    this.events.push({ k: 'spell', spell: 'lightning', x, y });
    return true;
  }
  castFreeze() {
    if (this.spellCd.freeze > 0 || this.state !== 'running') return false;
    this.spellCd.freeze = SPELLS.freeze.cooldown;
    for (const e of this.enemies) this.applySlow(e, SPELLS.freeze.factor, SPELLS.freeze.duration);
    this.events.push({ k: 'spell', spell: 'freeze', x: COLS * TILE / 2, y: ROWS * TILE / 2 });
    return true;
  }

  // ---------- Combate ----------
  private applySlow(e: Enemy, factor: number, dur: number) {
    const f = factor * (1 - ENEMIES[e.type].slowResist);
    const active = this.time < e.slowUntil;
    if (!active || f >= e.slowFactor) e.slowFactor = f;
    e.slowUntil = Math.max(active ? e.slowUntil : 0, this.time + dur);
  }
  damage(e: Enemy, raw: number, type: DmgType, ignoreArmor = false) {
    if (!e.alive) return;
    const def = ENEMIES[e.type];
    let d = raw * (def.resist[type] ?? 1);
    if (!ignoreArmor) d = Math.max(d - def.armor, d * 0.25);
    e.hp -= d; e.flash = 0.1;
    this.events.push({ k: 'hit', x: e.x, y: e.y, dmgType: type });
    if (e.hp <= 0) {
      e.alive = false; this.money += def.reward;
      this.events.push({ k: 'death', x: e.x, y: e.y, type: e.type, reward: def.reward });
    }
  }

  private pickTarget(t: Tower, range: number): Enemy | null {
    let best: Enemy | null = null;
    for (const e of this.enemies) {
      if (!e.alive || Math.hypot(e.x - t.x, e.y - t.y) > range) continue;
      if (!best) { best = e; continue; }
      if (t.targeting === 'first' ? e.d > best.d : t.targeting === 'strong' ? e.hp > best.hp : e.hp < best.hp) best = e;
    }
    return best;
  }

  step(dt: number) {
    if (this.state !== 'running') return;
    this.time += dt;
    this.spellCd.lightning = Math.max(0, this.spellCd.lightning - dt);
    this.spellCd.freeze = Math.max(0, this.spellCd.freeze - dt);

    // contagem regressiva para a próxima onda
    if (!this.allWavesStarted) {
      this.countdown -= dt;
      if (this.countdown <= 0) this.startNextWave(false);
    }
    // spawns
    while (this.spawnQ.length && this.spawnQ[0].t <= this.time) {
      const s = this.spawnQ.shift()!;
      const def = ENEMIES[s.type];
      const hp = def.hp * s.hpScale;
      const p = this.posAt(0);
      this.enemies.push({ uid: this.uid++, type: s.type, hp, maxHp: hp, d: 0, x: p.x, y: p.y, ang: p.ang, slowUntil: 0, slowFactor: 0, alive: true, flash: 0 });
    }
    // movimento
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const def = ENEMIES[e.type];
      const slow = this.time < e.slowUntil ? e.slowFactor : 0;
      e.d += def.speed * TILE * (1 - slow) * dt;
      e.flash = Math.max(0, e.flash - dt);
      const p = this.posAt(e.d); e.x = p.x; e.y = p.y; e.ang = p.ang;
      if (e.d >= this.totalLen) {
        e.alive = false; this.lives -= def.leak;
        this.events.push({ k: 'leak', x: e.x, y: e.y, dmg: def.leak });
      }
    }
    // auras
    for (const t of this.towers) t.buff = 0;
    for (const a of this.towers) {
      if (a.type !== 'array') continue;
      const L = TOWERS.array.levels[a.level];
      for (const t of this.towers) {
        if (t !== a && Math.hypot(t.x - a.x, t.y - a.y) <= L.range * TILE) t.buff = Math.max(t.buff, L.extra);
      }
    }
    // torres
    for (const t of this.towers) {
      const def = TOWERS[t.type]; const L = def.levels[t.level];
      t.recoil = Math.max(0, t.recoil - dt * 6);
      if (def.kind === 'aura') continue;
      t.cd -= dt;
      if (t.cd > 0) continue;
      const range = L.range * TILE;
      const dmg = L.dmg * (1 + t.buff);
      if (def.kind === 'slow') {
        const inR = this.enemies.filter((e) => e.alive && Math.hypot(e.x - t.x, e.y - t.y) <= range);
        if (!inR.length) continue;
        for (const e of inR) { this.applySlow(e, L.extra, 1.6); this.damage(e, dmg, 'ice'); }
        this.events.push({ k: 'pulse', x: t.x, y: t.y, r: range, color: def.color });
        t.cd = L.cooldown; t.recoil = 1;
        continue;
      }
      const target = this.pickTarget(t, range);
      if (!target) continue;
      t.aim = Math.atan2(target.y - t.y, target.x - t.x);
      t.cd = L.cooldown; t.recoil = 1;
      this.events.push({ k: 'fire', tower: t });
      if (def.kind === 'single') {
        this.projectiles.push({ uid: this.uid++, kind: 'sword', x: t.x, y: t.y, tx: target.x, ty: target.y, targetUid: target.uid, dmg, dmgType: def.dmgType, splash: 0, speed: 620, ang: t.aim });
      } else if (def.kind === 'aoe') {
        const dist = Math.hypot(target.x - t.x, target.y - t.y);
        const flight = dist / 420;
        const sp = ENEMIES[target.type].speed * TILE * (this.time < target.slowUntil ? 1 - target.slowFactor : 1);
        const lead = this.posAt(target.d + sp * flight);
        this.projectiles.push({ uid: this.uid++, kind: 'fire', x: t.x, y: t.y, tx: lead.x, ty: lead.y, targetUid: -1, dmg, dmgType: def.dmgType, splash: L.extra * TILE, speed: 420, ang: t.aim });
      } else if (def.kind === 'chain') {
        const hit = new Set<number>([target.uid]); const pts: [number, number][] = [[t.x, t.y], [target.x, target.y]];
        this.damage(target, dmg, 'lightning');
        let cur = target, mult = 1;
        for (let j = 0; j < L.extra; j++) {
          let next: Enemy | null = null, bd = 1.7 * TILE;
          for (const e of this.enemies) {
            if (!e.alive || hit.has(e.uid)) continue;
            const dd = Math.hypot(e.x - cur.x, e.y - cur.y);
            if (dd < bd) { bd = dd; next = e; }
          }
          if (!next) break;
          mult *= 0.8; hit.add(next.uid); pts.push([next.x, next.y]);
          this.damage(next, dmg * mult, 'lightning'); cur = next;
        }
        this.events.push({ k: 'bolt', pts });
      }
    }
    // projéteis
    for (const p of this.projectiles) {
      if (p.kind === 'sword') {
        const tgt = this.enemies.find((e) => e.uid === p.targetUid && e.alive);
        if (tgt) { p.tx = tgt.x; p.ty = tgt.y; }
      }
      const dx = p.tx - p.x, dy = p.ty - p.y, dist = Math.hypot(dx, dy);
      const mv = p.speed * dt;
      p.ang = Math.atan2(dy, dx);
      if (dist <= mv) {
        p.speed = -1; // marcado para remoção
        if (p.kind === 'sword') {
          const tgt = this.enemies.find((e) => e.uid === p.targetUid && e.alive);
          if (tgt) this.damage(tgt, p.dmg, p.dmgType);
        } else {
          for (const e of this.enemies) if (e.alive && Math.hypot(e.x - p.tx, e.y - p.ty) <= p.splash) this.damage(e, p.dmg, p.dmgType);
          this.events.push({ k: 'splash', x: p.tx, y: p.ty, r: p.splash });
        }
      } else { p.x += (dx / dist) * mv; p.y += (dy / dist) * mv; }
    }
    this.projectiles = this.projectiles.filter((p) => p.speed > 0);
    this.enemies = this.enemies.filter((e) => e.alive);

    if (this.lives <= 0) { this.lives = 0; this.state = 'lost'; this.events.push({ k: 'end', won: false }); }
    else if (this.allWavesStarted && this.spawnQ.length === 0 && this.enemies.length === 0) {
      this.state = 'won'; this.events.push({ k: 'end', won: true });
    }
  }

  get stars() {
    if (this.state !== 'won') return 0;
    const f = this.lives / this.level.lives;
    return f >= 0.9 ? 3 : f >= 0.5 ? 2 : 1;
  }
}
