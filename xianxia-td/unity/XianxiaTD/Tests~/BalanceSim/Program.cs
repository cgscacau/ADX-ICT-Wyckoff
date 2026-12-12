// Simulador de balanceamento em C# (paridade com scripts/balance-sim.ts). Uso: dotnet run -c Release -- 30
using System;
using System.Collections.Generic;
using System.Linq;
using Xianxia.Core;

static class Program
{
    static Func<double> Rng(long seed)
    {
        int a = unchecked((int)(uint)seed);
        return () =>
        {
            unchecked
            {
                a += 0x6d2b79f5; int t = (a ^ (int)((uint)a >> 15)) * (1 | a);
                t = (t + (t ^ (int)((uint)t >> 7)) * (61 | t)) ^ t;
                return (uint)(t ^ (int)((uint)t >> 14)) / 4294967296.0;
            }
        };
    }
    class Profile { public string Name; public double[] W; public bool Spells; public double Bias; }
    static readonly Profile[] Profiles =
    {
        new Profile { Name = "espadas+fogo", W = new double[] { 4, 1, 1, 3, 1 }, Spells = true, Bias = 0.5 },
        new Profile { Name = "trovão+gelo", W = new double[] { 1, 4, 3, 1, 1 }, Spells = true, Bias = 0.5 },
        new Profile { Name = "equilibrado", W = new double[] { 3, 2, 1, 2, 1 }, Spells = true, Bias = 0.6 },
        new Profile { Name = "só-espadas", W = new double[] { 1, 0, 0, 0, 0 }, Spells = false, Bias = 0.6 },
        new Profile { Name = "casual", W = new double[] { 3, 2, 1, 2, 1 }, Spells = false, Bias = 0.2 },
    };
    static List<(int c, int r, int s)> TileScores(Sim sim)
    {
        var pts = new List<(double x, double y)>();
        for (double d = 0; d < sim.TotalLen; d += 24) { var p = sim.PosAt(d); pts.Add((p.x, p.y)); }
        var res = new List<(int c, int r, int s)>();
        for (int r = 0; r < Data.ROWS; r++) for (int c = 0; c < Data.COLS; c++)
            {
                if (!sim.CanBuild(c, r)) continue;
                double x = (c + 0.5) * Data.TILE, y = (r + 0.5) * Data.TILE; int s = 0;
                foreach (var p in pts) if (Math.Sqrt((p.x - x) * (p.x - x) + (p.y - y) * (p.y - y)) <= 2.8 * Data.TILE) s++;
                res.Add((c, r, s));
            }
        return res.OrderByDescending(t => t.s).ToList();
    }
    static (bool won, int lives, double time, int stars, int wave) Play(int li, Profile prof, int seed)
    {
        var R = Rng((long)seed * 977 + li); var sim = new Sim(Data.Levels[li]); double dt = 1.0 / 20;
        Func<TowerId> pick = () => { double tot = prof.W.Sum(); double x = R() * tot; for (int i = 0; i < 5; i++) { x -= prof.W[i]; if (x <= 0) return (TowerId)i; } return TowerId.Sword; };
        var planned = pick(); int tick = 0;
        while (sim.State == SimState.Running && sim.Time < 2400)
        {
            sim.Step(dt); sim.Events.Clear(); tick++;
            if (sim.Enemies.Count == 0 && sim.Countdown > 4 && tick % 20 == 0 && R() < 0.12) sim.StartNextWave(true);
            if (tick % 10 != 0) continue;
            for (int guard = 0; guard < 4; guard++)
            {
                int cost = Data.Tower(planned).Levels[0].Cost;
                if (sim.Towers.Count >= 4 && R() < prof.Bias)
                {
                    var cand = sim.Towers.Where(t => sim.UpgradeCost(t) != null && t.Type != TowerId.Array).OrderBy(t => t.Level).ThenBy(t => sim.UpgradeCost(t).Value).FirstOrDefault();
                    if (cand != null) { if (sim.Money >= sim.UpgradeCost(cand).Value) { sim.Upgrade(cand); continue; } break; }
                }
                if (sim.Money >= cost)
                {
                    var tiles = TileScores(sim);
                    if (planned == TowerId.Array) tiles = tiles.Where(t => sim.Towers.Any(o => Math.Sqrt((double)((t.c - o.Col) * (t.c - o.Col) + (t.r - o.Row) * (t.r - o.Row))) <= 2.2)).ToList();
                    var top = tiles.Take(4).ToList();
                    if (top.Count > 0) { var t = top[(int)Math.Floor(R() * top.Count)]; if (sim.Build(planned, t.c, t.r) != null) { planned = pick(); continue; } }
                    else R(); // em JS, R() é chamado mesmo com lista vazia
                    planned = pick();
                }
                break;
            }
            if (prof.Spells)
            {
                if (sim.SpellCdLightning == 0 && sim.Enemies.Count >= 5)
                {
                    var lead = sim.Enemies.Aggregate((a, b) => b.D > a.D ? b : a);
                    int near = sim.Enemies.Count(e => Math.Sqrt((e.X - lead.X) * (e.X - lead.X) + (e.Y - lead.Y) * (e.Y - lead.Y)) < 1.7 * Data.TILE);
                    if (near >= 5 || sim.Enemies.Any(e => e.MaxHp > 1000 && e.D > sim.TotalLen * 0.5)) sim.CastLightning(lead.X, lead.Y);
                }
                if (sim.SpellCdFreeze == 0 && sim.Enemies.Any(e => e.D > sim.TotalLen * 0.8 && e.Hp > 150)) sim.CastFreeze();
            }
        }
        return (sim.State == SimState.Won, sim.Lives, sim.Time, sim.Stars, sim.WavesStarted);
    }
    static void Main(string[] args)
    {
        int runs = args.Length > 0 ? int.Parse(args[0]) : 30;
        Console.WriteLine($"Simulação: {runs} partidas por perfil/fase\n");
        for (int li = 0; li < Data.Levels.Length; li++)
        {
            Console.WriteLine($"== Fase {li + 1}: {Data.Levels[li].Name} ({Data.Levels[li].Waves.Length} ondas) ==");
            foreach (var prof in Profiles)
            {
                int wins = 0, lives = 0, stars = 0; double time = 0, wave = 0;
                for (int s = 1; s <= runs; s++) { var r = Play(li, prof, s); if (r.won) { wins++; lives += r.lives; stars += r.stars; } time += r.time; wave += r.wave; }
                Console.WriteLine($"  {prof.Name,-14} vitórias {Math.Round(wins * 100.0 / runs),3}%  vidas médias {(wins > 0 ? (double)lives / wins : 0):F1}  estrelas {(wins > 0 ? (double)stars / wins : 0):F2}  onda média {wave / runs:F1}");
            }
        }
    }
}
