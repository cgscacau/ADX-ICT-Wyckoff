// Núcleo da simulação (determinístico, sem UnityEngine). Tradução 1:1 de src/core/sim.ts.
// Coordenadas em "px de simulação" (TILE = 64); a camada Unity converte para metros (1 tile = 1 m).
using System;
using System.Collections.Generic;
using System.Linq;

namespace Xianxia.Core
{
    public sealed class Enemy
    {
        public int Uid; public EnemyId Type; public double Hp, MaxHp, D, X, Y, Ang, SlowUntil, SlowFactor, Flash; public bool Alive;
    }
    public sealed class Tower
    {
        public int Uid; public TowerId Type; public int Col, Row; public double X, Y; public int Level; // 0..2
        public double Cd, Spent, Buff, Aim, Recoil; public Targeting Targeting;
    }
    public enum ProjKind { Sword, Fire }
    public sealed class Projectile
    {
        public int Uid; public ProjKind Kind; public double X, Y, Tx, Ty; public int TargetUid; public double Dmg; public DmgType DmgType; public double Splash, Speed, Ang;
    }
    public enum EventKind { Fire, Hit, Death, Leak, Bolt, Splash, Pulse, Wave, Spell, End }
    public enum SpellKind { Lightning, Freeze }
    public sealed class SimEvent
    {
        public EventKind K; public Tower Tower; public double X, Y, R, Dmg; public DmgType DmgType; public EnemyId Type; public int Reward, N, Total; public uint Color;
        public List<(double x, double y)> Pts; public SpellKind Spell; public bool Won;
    }
    public enum SimState { Running, Won, Lost }

    public static class Spells
    {
        public const double LightningCooldown = 38, LightningDmg = 220, LightningRadius = 1.7 * Data.TILE;
        public const double FreezeCooldown = 48, FreezeDuration = 4.5, FreezeFactor = 0.7;
    }

    public sealed class Sim
    {
        public LevelDef Level; public double Money; public int Lives; public double Time; public SimState State = SimState.Running;
        public List<Enemy> Enemies = new List<Enemy>(); public List<Tower> Towers = new List<Tower>(); public List<Projectile> Projectiles = new List<Projectile>(); public List<SimEvent> Events = new List<SimEvent>();
        public int WavesStarted; public double Countdown = 18;
        public double SpellCdLightning, SpellCdFreeze;
        public List<(double x, double y)> PathPts = new List<(double, double)>(); public List<double> Cum = new List<double>(); public double TotalLen;
        public HashSet<(int, int)> PathTiles = new HashSet<(int, int)>(); public Dictionary<(int, int), int> Decor = new Dictionary<(int, int), int>();
        struct Spawn { public double T; public EnemyId Type; public double HpScale; }
        List<Spawn> spawnQ = new List<Spawn>(); int uid = 1;

        public Sim(LevelDef level) { Level = level; Money = level.StartMoney; Lives = level.Lives; BuildPath(); BuildDecor(); }

        static double Hyp(double dx, double dy) => Math.Sqrt(dx * dx + dy * dy);
        static Func<double> Mulberry32(int a)
        {
            return () =>
            {
                unchecked
                {
                    a += 0x6d2b79f5;
                    int t = (a ^ (int)((uint)a >> 15)) * (1 | a);
                    t = (t + (t ^ (int)((uint)t >> 7)) * (61 | t)) ^ t;
                    return (uint)(t ^ (int)((uint)t >> 14)) / 4294967296.0;
                }
            };
        }

        void BuildPath()
        {
            var wp = Level.Waypoints;
            foreach (var p in wp) PathPts.Add(((p[0] + 0.5) * Data.TILE, (p[1] + 0.5) * Data.TILE));
            Cum.Add(0);
            for (int i = 1; i < PathPts.Count; i++) { var a = PathPts[i - 1]; var b = PathPts[i]; Cum.Add(Cum[i - 1] + Hyp(b.x - a.x, b.y - a.y)); }
            TotalLen = Cum[Cum.Count - 1];
            for (int i = 1; i < wp.Length; i++)
            {
                int c0 = wp[i - 1][0], r0 = wp[i - 1][1], c1 = wp[i][0], r1 = wp[i][1];
                int dc = Math.Sign(c1 - c0), dr = Math.Sign(r1 - r0), c = c0, r = r0;
                for (; ; ) { PathTiles.Add((c, r)); if (c == c1 && r == r1) break; c += dc; r += dr; }
            }
        }

        void BuildDecor()
        {
            var rnd = Mulberry32(Level.DecorSeed);
            int[][] offs = { new[] { 0, 0 }, new[] { 1, 0 }, new[] { -1, 0 }, new[] { 0, 1 }, new[] { 0, -1 } };
            for (int r = 0; r < Data.ROWS; r++) for (int c = 0; c < Data.COLS; c++)
                {
                    bool near = offs.Any(o => PathTiles.Contains((c + o[0], r + o[1])));
                    if (PathTiles.Contains((c, r))) continue;
                    double v = rnd();
                    if (!near && v < 0.2) Decor[(c, r)] = (int)Math.Floor(rnd() * 3);
                    else if (near && v < 0.04) Decor[(c, r)] = (int)Math.Floor(rnd() * 3);
                }
        }

        public (double x, double y, double ang) PosAt(double d)
        {
            d = Math.Max(0, Math.Min(d, TotalLen));
            int i = 1; while (i < Cum.Count - 1 && Cum[i] < d) i++;
            var a = PathPts[i - 1]; var b = PathPts[i];
            double seg = Cum[i] - Cum[i - 1]; if (seg == 0) seg = 1;
            double t = (d - Cum[i - 1]) / seg;
            return (a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, Math.Atan2(b.y - a.y, b.x - a.x));
        }

        // ---------- Ondas ----------
        public int TotalWaves => Level.Waves.Length;
        public bool AllWavesStarted => WavesStarted >= TotalWaves;

        public void StartNextWave(bool early = false)
        {
            if (AllWavesStarted || State != SimState.Running) return;
            if (early) Money += Math.Max(0, Math.Floor(Countdown * 1.5));
            int idx = WavesStarted++;
            var wave = Level.Waves[idx];
            double hpScale = Level.HpScale * (1 + 0.1 * idx), end = 0;
            foreach (var g in wave)
                for (int i = 0; i < g.Count; i++)
                {
                    double t = Time + g.Delay + i * g.Gap;
                    spawnQ.Add(new Spawn { T = t, Type = g.Enemy, HpScale = hpScale });
                    end = Math.Max(end, g.Delay + i * g.Gap);
                }
            spawnQ = spawnQ.OrderBy(s => s.T).ToList(); // estável, como Array.sort do JS
            Countdown = Math.Max(12, end + 8);
            Events.Add(new SimEvent { K = EventKind.Wave, N = WavesStarted, Total = TotalWaves });
        }

        // ---------- Construção ----------
        public bool InBounds(int c, int r) => c >= 0 && r >= 0 && c < Data.COLS && r < Data.ROWS;
        public Tower TowerAt(int c, int r) => Towers.FirstOrDefault(t => t.Col == c && t.Row == r);
        public bool CanBuild(int c, int r) => InBounds(c, r) && !PathTiles.Contains((c, r)) && !Decor.ContainsKey((c, r)) && TowerAt(c, r) == null;
        public Tower Build(TowerId type, int c, int r)
        {
            int cost = Data.Tower(type).Levels[0].Cost;
            if (!CanBuild(c, r) || Money < cost || State != SimState.Running) return null;
            Money -= cost;
            var t = new Tower { Uid = uid++, Type = type, Col = c, Row = r, X = (c + 0.5) * Data.TILE, Y = (r + 0.5) * Data.TILE, Level = 0, Cd = 0.2, Spent = cost, Targeting = Targeting.First, Buff = 0, Aim = -Math.PI / 2, Recoil = 0 };
            Towers.Add(t); return t;
        }
        public int? UpgradeCost(Tower t) => t.Level >= 2 ? (int?)null : Data.Tower(t.Type).Levels[t.Level + 1].Cost;
        public bool Upgrade(Tower t)
        {
            var c = UpgradeCost(t);
            if (c == null || Money < c.Value || State != SimState.Running) return false;
            Money -= c.Value; t.Spent += c.Value; t.Level++; return true;
        }
        public int SellValue(Tower t) => (int)Math.Floor(t.Spent * 0.7);
        public void Sell(Tower t) { Money += SellValue(t); Towers = Towers.Where(x => x != t).ToList(); }
        public void CycleTargeting(Tower t) { t.Targeting = t.Targeting == Targeting.First ? Targeting.Strong : t.Targeting == Targeting.Strong ? Targeting.Weak : Targeting.First; }

        // ---------- Magias ----------
        public bool CastLightning(double x, double y)
        {
            if (SpellCdLightning > 0 || State != SimState.Running) return false;
            SpellCdLightning = Spells.LightningCooldown;
            foreach (var e in Enemies.ToArray()) if (Hyp(e.X - x, e.Y - y) <= Spells.LightningRadius) Damage(e, Spells.LightningDmg, DmgType.Lightning, true);
            Events.Add(new SimEvent { K = EventKind.Spell, Spell = SpellKind.Lightning, X = x, Y = y });
            return true;
        }
        public bool CastFreeze()
        {
            if (SpellCdFreeze > 0 || State != SimState.Running) return false;
            SpellCdFreeze = Spells.FreezeCooldown;
            foreach (var e in Enemies) ApplySlow(e, Spells.FreezeFactor, Spells.FreezeDuration);
            Events.Add(new SimEvent { K = EventKind.Spell, Spell = SpellKind.Freeze, X = Data.COLS * Data.TILE / 2.0, Y = Data.ROWS * Data.TILE / 2.0 });
            return true;
        }

        // ---------- Combate ----------
        void ApplySlow(Enemy e, double factor, double dur)
        {
            double f = factor * (1 - Data.Enemy(e.Type).SlowResist);
            bool active = Time < e.SlowUntil;
            if (!active || f >= e.SlowFactor) e.SlowFactor = f;
            e.SlowUntil = Math.Max(active ? e.SlowUntil : 0, Time + dur);
        }
        public void Damage(Enemy e, double raw, DmgType type, bool ignoreArmor = false)
        {
            if (!e.Alive) return;
            var def = Data.Enemy(e.Type);
            double d = raw * def.Resist[(int)type];
            if (!ignoreArmor) d = Math.Max(d - def.Armor, d * 0.25);
            e.Hp -= d; e.Flash = 0.1;
            Events.Add(new SimEvent { K = EventKind.Hit, X = e.X, Y = e.Y, DmgType = type });
            if (e.Hp <= 0)
            {
                e.Alive = false; Money += def.Reward;
                Events.Add(new SimEvent { K = EventKind.Death, X = e.X, Y = e.Y, Type = e.Type, Reward = def.Reward });
            }
        }

        Enemy PickTarget(Tower t, double range)
        {
            Enemy best = null;
            foreach (var e in Enemies)
            {
                if (!e.Alive || Hyp(e.X - t.X, e.Y - t.Y) > range) continue;
                if (best == null) { best = e; continue; }
                if (t.Targeting == Targeting.First ? e.D > best.D : t.Targeting == Targeting.Strong ? e.Hp > best.Hp : e.Hp < best.Hp) best = e;
            }
            return best;
        }

        public void Step(double dt)
        {
            if (State != SimState.Running) return;
            Time += dt;
            SpellCdLightning = Math.Max(0, SpellCdLightning - dt); SpellCdFreeze = Math.Max(0, SpellCdFreeze - dt);

            if (!AllWavesStarted) { Countdown -= dt; if (Countdown <= 0) StartNextWave(false); }
            while (spawnQ.Count > 0 && spawnQ[0].T <= Time)
            {
                var s = spawnQ[0]; spawnQ.RemoveAt(0);
                var def = Data.Enemy(s.Type); double hp = def.Hp * s.HpScale; var p = PosAt(0);
                Enemies.Add(new Enemy { Uid = uid++, Type = s.Type, Hp = hp, MaxHp = hp, D = 0, X = p.x, Y = p.y, Ang = p.ang, SlowUntil = 0, SlowFactor = 0, Alive = true, Flash = 0 });
            }
            foreach (var e in Enemies)
            {
                if (!e.Alive) continue;
                var def = Data.Enemy(e.Type); double slow = Time < e.SlowUntil ? e.SlowFactor : 0;
                e.D += def.Speed * Data.TILE * (1 - slow) * dt; e.Flash = Math.Max(0, e.Flash - dt);
                var p = PosAt(e.D); e.X = p.x; e.Y = p.y; e.Ang = p.ang;
                if (e.D >= TotalLen) { e.Alive = false; Lives -= def.Leak; Events.Add(new SimEvent { K = EventKind.Leak, X = e.X, Y = e.Y, Dmg = def.Leak }); }
            }
            foreach (var t in Towers) t.Buff = 0;
            foreach (var a in Towers)
            {
                if (a.Type != TowerId.Array) continue;
                var L = Data.Tower(TowerId.Array).Levels[a.Level];
                foreach (var t in Towers) if (t != a && Hyp(t.X - a.X, t.Y - a.Y) <= L.Range * Data.TILE) t.Buff = Math.Max(t.Buff, L.Extra);
            }
            foreach (var t in Towers)
            {
                var def = Data.Tower(t.Type); var L = def.Levels[t.Level];
                t.Recoil = Math.Max(0, t.Recoil - dt * 6);
                if (def.Kind == TowerKind.Aura) continue;
                t.Cd -= dt; if (t.Cd > 0) continue;
                double range = L.Range * Data.TILE, dmg = L.Dmg * (1 + t.Buff);
                if (def.Kind == TowerKind.Slow)
                {
                    var inR = Enemies.Where(e => e.Alive && Hyp(e.X - t.X, e.Y - t.Y) <= range).ToList();
                    if (inR.Count == 0) continue;
                    foreach (var e in inR) { ApplySlow(e, L.Extra, 1.6); Damage(e, dmg, DmgType.Ice); }
                    Events.Add(new SimEvent { K = EventKind.Pulse, X = t.X, Y = t.Y, R = range, Color = def.Color });
                    t.Cd = L.Cooldown; t.Recoil = 1; continue;
                }
                var target = PickTarget(t, range);
                if (target == null) continue;
                t.Aim = Math.Atan2(target.Y - t.Y, target.X - t.X); t.Cd = L.Cooldown; t.Recoil = 1;
                Events.Add(new SimEvent { K = EventKind.Fire, Tower = t });
                if (def.Kind == TowerKind.Single)
                    Projectiles.Add(new Projectile { Uid = uid++, Kind = ProjKind.Sword, X = t.X, Y = t.Y, Tx = target.X, Ty = target.Y, TargetUid = target.Uid, Dmg = dmg, DmgType = def.Dmg, Splash = 0, Speed = 620, Ang = t.Aim });
                else if (def.Kind == TowerKind.Aoe)
                {
                    double dist = Hyp(target.X - t.X, target.Y - t.Y), flight = dist / 420;
                    double sp = Data.Enemy(target.Type).Speed * Data.TILE * (Time < target.SlowUntil ? 1 - target.SlowFactor : 1);
                    var lead = PosAt(target.D + sp * flight);
                    Projectiles.Add(new Projectile { Uid = uid++, Kind = ProjKind.Fire, X = t.X, Y = t.Y, Tx = lead.x, Ty = lead.y, TargetUid = -1, Dmg = dmg, DmgType = def.Dmg, Splash = L.Extra * Data.TILE, Speed = 420, Ang = t.Aim });
                }
                else if (def.Kind == TowerKind.Chain)
                {
                    var hit = new HashSet<int> { target.Uid }; var pts = new List<(double, double)> { (t.X, t.Y), (target.X, target.Y) };
                    Damage(target, dmg, DmgType.Lightning);
                    var cur = target; double mult = 1;
                    for (int j = 0; j < (int)L.Extra; j++)
                    {
                        Enemy next = null; double bd = 1.7 * Data.TILE;
                        foreach (var e in Enemies)
                        {
                            if (!e.Alive || hit.Contains(e.Uid)) continue;
                            double dd = Hyp(e.X - cur.X, e.Y - cur.Y);
                            if (dd < bd) { bd = dd; next = e; }
                        }
                        if (next == null) break;
                        mult *= 0.8; hit.Add(next.Uid); pts.Add((next.X, next.Y)); Damage(next, dmg * mult, DmgType.Lightning); cur = next;
                    }
                    Events.Add(new SimEvent { K = EventKind.Bolt, Pts = pts });
                }
            }
            foreach (var p in Projectiles)
            {
                if (p.Kind == ProjKind.Sword) { var tg = Enemies.FirstOrDefault(e => e.Uid == p.TargetUid && e.Alive); if (tg != null) { p.Tx = tg.X; p.Ty = tg.Y; } }
                double dx = p.Tx - p.X, dy = p.Ty - p.Y, dist = Hyp(dx, dy), mv = p.Speed * dt;
                p.Ang = Math.Atan2(dy, dx);
                if (dist <= mv)
                {
                    p.Speed = -1;
                    if (p.Kind == ProjKind.Sword) { var tg = Enemies.FirstOrDefault(e => e.Uid == p.TargetUid && e.Alive); if (tg != null) Damage(tg, p.Dmg, p.DmgType); }
                    else
                    {
                        foreach (var e in Enemies) if (e.Alive && Hyp(e.X - p.Tx, e.Y - p.Ty) <= p.Splash) Damage(e, p.Dmg, p.DmgType);
                        Events.Add(new SimEvent { K = EventKind.Splash, X = p.Tx, Y = p.Ty, R = p.Splash });
                    }
                }
                else { p.X += dx / dist * mv; p.Y += dy / dist * mv; }
            }
            Projectiles = Projectiles.Where(p => p.Speed > 0).ToList();
            Enemies = Enemies.Where(e => e.Alive).ToList();

            if (Lives <= 0) { Lives = 0; State = SimState.Lost; Events.Add(new SimEvent { K = EventKind.End, Won = false }); }
            else if (AllWavesStarted && spawnQ.Count == 0 && Enemies.Count == 0) { State = SimState.Won; Events.Add(new SimEvent { K = EventKind.End, Won = true }); }
        }

        public int Stars { get { if (State != SimState.Won) return 0; double f = (double)Lives / Level.Lives; return f >= 0.9 ? 3 : f >= 0.5 ? 2 : 1; } }
    }
}
