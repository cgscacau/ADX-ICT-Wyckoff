// Simulador de balanceamento: bots jogam cada fase N vezes com estratégias aleatórias.
// Uso: npm run sim -- --runs 30
import { LEVELS, TOWERS, TILE, COLS, ROWS, type TowerId } from '../src/core/data';
import { Sim } from '../src/core/sim';

function rng(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

type Profile = { name: string; weights: Record<TowerId, number>; spells: boolean; upgradeBias: number };
const PROFILES: Profile[] = [
  { name: 'espadas+fogo', weights: { sword: 4, thunder: 1, lotus: 1, cauldron: 3, array: 1 }, spells: true, upgradeBias: 0.5 },
  { name: 'trovão+gelo', weights: { sword: 1, thunder: 4, lotus: 3, cauldron: 1, array: 1 }, spells: true, upgradeBias: 0.5 },
  { name: 'equilibrado', weights: { sword: 3, thunder: 2, lotus: 1, cauldron: 2, array: 1 }, spells: true, upgradeBias: 0.6 },
  { name: 'só-espadas', weights: { sword: 1, thunder: 0, lotus: 0, cauldron: 0, array: 0 }, spells: false, upgradeBias: 0.6 },
  { name: 'casual', weights: { sword: 3, thunder: 2, lotus: 1, cauldron: 2, array: 1 }, spells: false, upgradeBias: 0.2 },
];

function tileScores(sim: Sim) {
  const pts: { x: number; y: number }[] = [];
  for (let d = 0; d < sim.totalLen; d += 24) { const p = sim.posAt(d); pts.push({ x: p.x, y: p.y }); }
  const out: { c: number; r: number; s: number }[] = [];
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    if (!sim.canBuild(c, r)) continue;
    const x = (c + 0.5) * TILE, y = (r + 0.5) * TILE;
    let s = 0; for (const p of pts) if (Math.hypot(p.x - x, p.y - y) <= 2.8 * TILE) s++;
    out.push({ c, r, s });
  }
  return out.sort((a, b) => b.s - a.s);
}

function play(levelIdx: number, prof: Profile, seed: number) {
  const R = rng(seed * 977 + levelIdx);
  const sim = new Sim(LEVELS[levelIdx]);
  const dt = 1 / 20;
  const ids = Object.keys(prof.weights) as TowerId[];
  const pick = () => {
    const tot = ids.reduce((s, i) => s + prof.weights[i], 0); let x = R() * tot;
    for (const i of ids) { x -= prof.weights[i]; if (x <= 0) return i; }
    return ids[0];
  };
  let planned = pick(); let tick = 0;
  while (sim.state === 'running' && sim.time < 2400) {
    sim.step(dt); sim.events.length = 0; tick++;
    if (sim.enemies.length === 0 && sim.countdown > 4 && tick % 20 === 0 && R() < 0.12) sim.startNextWave(true);
    if (tick % 10 !== 0) continue;
    for (let guard = 0; guard < 4; guard++) {
      const cost = TOWERS[planned].levels[0].cost;
      if (sim.towers.length >= 4 && R() < prof.upgradeBias) {
        const cand = sim.towers.filter((t) => sim.upgradeCost(t) !== null && t.type !== 'array')
          .sort((a, b) => a.level - b.level || sim.upgradeCost(a)! - sim.upgradeCost(b)!)[0];
        if (cand) { if (sim.money >= sim.upgradeCost(cand)!) { sim.upgrade(cand); continue; } break; }
      }
      if (sim.money >= cost) {
        let tiles = tileScores(sim);
        if (planned === 'array') tiles = tiles.filter((t) => sim.towers.some((o) => Math.hypot(t.c - o.col, t.r - o.row) <= 2.2));
        const top = tiles.slice(0, 4); const t = top[Math.floor(R() * top.length)];
        if (t && sim.build(planned, t.c, t.r)) { planned = pick(); continue; }
        planned = pick();
      }
      break;
    }
    if (prof.spells) {
      if (sim.spellCd.lightning === 0 && sim.enemies.length >= 5) {
        const lead = sim.enemies.reduce((a, b) => (b.d > a.d ? b : a));
        const near = sim.enemies.filter((e) => Math.hypot(e.x - lead.x, e.y - lead.y) < 1.7 * TILE);
        if (near.length >= 5 || sim.enemies.some((e) => e.maxHp > 1000 && e.d > sim.totalLen * 0.5)) sim.castLightning(lead.x, lead.y);
      }
      if (sim.spellCd.freeze === 0 && sim.enemies.some((e) => e.d > sim.totalLen * 0.8 && e.hp > 150)) sim.castFreeze();
    }
  }
  return { won: sim.state === 'won', lives: sim.lives, time: sim.time, stars: sim.stars, wave: sim.wavesStarted };
}

const idx = process.argv.indexOf('--runs');
const runs = (idx > 0 && Number(process.argv[idx + 1])) || 30;
console.log(`Simulação: ${runs} partidas por perfil/fase\n`);
for (let li = 0; li < LEVELS.length; li++) {
  console.log(`== Fase ${li + 1}: ${LEVELS[li].name} (${LEVELS[li].waves.length} ondas) ==`);
  for (const prof of PROFILES) {
    let wins = 0, lives = 0, stars = 0, time = 0, wave = 0;
    for (let s = 1; s <= runs; s++) { const r = play(li, prof, s); if (r.won) { wins++; lives += r.lives; stars += r.stars; } time += r.time; wave += r.wave; }
    console.log(`  ${prof.name.padEnd(14)} vitórias ${String(Math.round((wins / runs) * 100)).padStart(3)}%  vidas médias ${(wins ? lives / wins : 0).toFixed(1).padStart(5)}  estrelas ${(wins ? stars / wins : 0).toFixed(2)}  onda média ${(wave / runs).toFixed(1)}  tempo ${(time / runs).toFixed(0)}s`);
  }
}
