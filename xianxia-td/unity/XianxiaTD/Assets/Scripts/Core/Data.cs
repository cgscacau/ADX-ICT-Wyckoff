// Dados do jogo (torres, inimigos, fases). Tradução 1:1 de src/core/data.ts — sem dependência de UnityEngine.
using System;
using System.Collections.Generic;

namespace Xianxia.Core
{
    public enum DmgType { Physical, Lightning, Fire, Ice }
    public enum TowerId { Sword, Thunder, Lotus, Cauldron, Array }
    public enum EnemyId { Fox, Wolf, Jiangshi, Wraith, Boss }
    public enum Targeting { First, Strong, Weak }
    public enum TowerKind { Single, Chain, Aoe, Slow, Aura }

    public sealed class TowerLevel
    {
        public readonly int Cost; public readonly double Dmg, Range, Cooldown, Extra;
        public TowerLevel(int cost, double dmg, double range, double cooldown, double extra) { Cost = cost; Dmg = dmg; Range = range; Cooldown = cooldown; Extra = extra; }
    }

    public sealed class TowerDef
    {
        public TowerId Id; public string Name, Persona, Role, Glyph, Desc; public uint Color; public TowerKind Kind; public DmgType Dmg; public TowerLevel[] Levels;
    }

    public sealed class EnemyDef
    {
        public EnemyId Id; public string Name; public double Hp, Speed; public double Armor; public int Reward, Leak; public double Radius; public uint Color;
        public double[] Resist = { 1, 1, 1, 1 }; // multiplicador de dano recebido por DmgType
        public double SlowResist;
    }

    public struct WaveGroup
    {
        public EnemyId Enemy; public int Count; public double Gap, Delay;
        public WaveGroup(EnemyId e, int n, double gap, double delay = 0) { Enemy = e; Count = n; Gap = gap; Delay = delay; }
    }

    public sealed class Theme { public uint Ground, Ground2, Path, Accent; }

    public sealed class LevelDef
    {
        public int Id; public string Name, Subtitle; public int[][] Waypoints; public int StartMoney, Lives; public double HpScale;
        public WaveGroup[][] Waves; public int DecorSeed; public Theme Theme;
    }

    public static class Data
    {
        public const int TILE = 64, COLS = 18, ROWS = 9;

        static TowerLevel L(int cost, double dmg, double range, double cd, double extra) => new TowerLevel(cost, dmg, range, cd, extra);
        static WaveGroup G(EnemyId e, int n, double gap, double delay = 0) => new WaveGroup(e, n, gap, delay);
        static WaveGroup[] W(params WaveGroup[] g) => g;

        public static readonly TowerDef[] Towers =
        {
            new TowerDef { Id = TowerId.Sword, Name = "Espada Voadora", Persona = "Imortal da Espada", Role = "Alvo único", Glyph = "劍", Color = 0x7fd6ff, Kind = TowerKind.Single, Dmg = DmgType.Physical,
                Desc = "Imortal da espada (剑仙): comanda espadas de qi que perseguem um alvo. Rápido e barato; fraco contra espectros.",
                Levels = new[] { L(60, 12, 2.8, 0.45, 0), L(70, 20, 3.0, 0.40, 0), L(110, 34, 3.3, 0.35, 0) } },
            new TowerDef { Id = TowerId.Thunder, Name = "Talismã do Trovão", Persona = "Duque do Trovão", Role = "Raio em cadeia", Glyph = "雷", Color = 0xffe066, Kind = TowerKind.Chain, Dmg = DmgType.Lightning,
                Desc = "Divindade do trovão (雷公): tambores e martelo lançam raios que saltam entre inimigos. Ótimo contra hordas e espectros.",
                Levels = new[] { L(100, 20, 2.6, 1.0, 3), L(120, 32, 2.8, 1.0, 4), L(180, 50, 3.0, 0.9, 5) } },
            new TowerDef { Id = TowerId.Lotus, Name = "Lótus de Gelo", Persona = "Fada do Lótus Gélido", Role = "Lentidão em área", Glyph = "蓮", Color = 0xb388ff, Kind = TowerKind.Slow, Dmg = DmgType.Ice,
                Desc = "Fada do gelo sobre um lótus: pulso gélido que reduz a velocidade de todos no alcance.",
                Levels = new[] { L(80, 4, 2.3, 1.2, 0.35), L(90, 8, 2.5, 1.1, 0.45), L(140, 14, 2.8, 1.0, 0.55) } },
            new TowerDef { Id = TowerId.Cauldron, Name = "Caldeirão Celestial", Persona = "Sábio da Fornalha", Role = "Fogo em área", Glyph = "爐", Color = 0xff7043, Kind = TowerKind.Aoe, Dmg = DmgType.Fire,
                Desc = "Alquimista imortal: seu caldeirão celeste lança fogo divino em área. Devastador contra jiangshi.",
                Levels = new[] { L(140, 38, 3.0, 1.7, 1.0), L(150, 62, 3.2, 1.6, 1.15), L(220, 100, 3.4, 1.5, 1.3) } },
            new TowerDef { Id = TowerId.Array, Name = "Formação de Qi", Persona = "Mestre das Formações", Role = "Aura de dano", Glyph = "陣", Color = 0x69f0ae, Kind = TowerKind.Aura, Dmg = DmgType.Physical,
                Desc = "Sábio em meditação: não ataca, mas sua formação de qi amplifica o dano das torres próximas.",
                Levels = new[] { L(120, 0, 2.0, 1, 0.2), L(100, 0, 2.3, 1, 0.3), L(160, 0, 2.6, 1, 0.45) } },
        };
        public static readonly TowerId[] TowerOrder = { TowerId.Sword, TowerId.Thunder, TowerId.Lotus, TowerId.Cauldron, TowerId.Array };
        public static TowerDef Tower(TowerId id) => Towers[(int)id];

        static EnemyDef E(EnemyId id, string name, double hp, double speed, double armor, int reward, int leak, double radius, uint color, double slowResist = 0, DmgType? rType = null, double rVal = 1)
        {
            var d = new EnemyDef { Id = id, Name = name, Hp = hp, Speed = speed, Armor = armor, Reward = reward, Leak = leak, Radius = radius, Color = color, SlowResist = slowResist };
            if (rType.HasValue) d.Resist[(int)rType.Value] = rVal; return d;
        }
        public static readonly EnemyDef[] Enemies =
        {
            E(EnemyId.Fox, "Raposa Espiritual", 38, 2.0, 0, 4, 1, 11, 0xffab40),
            E(EnemyId.Wolf, "Lobo Demoníaco", 85, 1.25, 0, 6, 1, 14, 0xb0bec5),
            E(EnemyId.Jiangshi, "Jiangshi", 210, 0.8, 3, 12, 2, 15, 0x66bb6a, 0, DmgType.Fire, 1.5),
            E(EnemyId.Wraith, "Espectro", 130, 1.4, 0, 10, 2, 13, 0x9575cd, 0, DmgType.Physical, 0.4),
            E(EnemyId.Boss, "Senhor Demônio", 1800, 0.6, 4, 120, 6, 24, 0xe53935, 0.5),
        };
        public static EnemyDef Enemy(EnemyId id) => Enemies[(int)id];

        static int[] P(int c, int r) => new[] { c, r };
        const EnemyId fox = EnemyId.Fox, wolf = EnemyId.Wolf, jiang = EnemyId.Jiangshi, wraith = EnemyId.Wraith, boss = EnemyId.Boss;

        public static readonly LevelDef[] Levels =
        {
            new LevelDef { Id = 1, Name = "Montanha Qingyun", Subtitle = "As portas da seita", DecorSeed = 11,
                Waypoints = new[] { P(-1, 2), P(3, 2), P(3, 6), P(8, 6), P(8, 2), P(13, 2), P(13, 6), P(18, 6) }, StartMoney = 230, Lives = 20, HpScale = 1.0,
                Theme = new Theme { Ground = 0x1d3a2f, Ground2 = 0x214536, Path = 0x8d7b5a, Accent = 0x7fd6ff },
                Waves = new[] {
                    W(G(fox, 6, 0.9)),
                    W(G(fox, 8, 0.7), G(wolf, 2, 1.2, 6)),
                    W(G(wolf, 6, 1.0)),
                    W(G(fox, 10, 0.5), G(wolf, 4, 1.0, 5)),
                    W(G(wolf, 8, 0.9), G(jiang, 1, 1, 8)),
                    W(G(jiang, 3, 1.8), G(fox, 10, 0.5, 4)),
                    W(G(wolf, 10, 0.7), G(jiang, 3, 1.5, 6)),
                    W(G(fox, 16, 0.35), G(jiang, 4, 1.4, 4)),
                    W(G(wolf, 12, 0.6), G(jiang, 5, 1.3, 5)),
                    W(G(boss, 1, 1), G(wolf, 10, 0.8, 6), G(fox, 12, 0.4, 14)),
                } },
            new LevelDef { Id = 2, Name = "Vale das Névoas", Subtitle = "Fantasmas na bruma", DecorSeed = 23,
                Waypoints = new[] { P(-1, 1), P(15, 1), P(15, 4), P(2, 4), P(2, 7), P(18, 7) }, StartMoney = 340, Lives = 20, HpScale = 1.05,
                Theme = new Theme { Ground = 0x26304a, Ground2 = 0x2b3654, Path = 0x6d7a8f, Accent = 0xb388ff },
                Waves = new[] {
                    W(G(wolf, 6, 1.0)),
                    W(G(wraith, 4, 1.2), G(fox, 8, 0.5, 5)),
                    W(G(wraith, 6, 1.0)),
                    W(G(jiang, 3, 1.8), G(wraith, 4, 1.0, 5)),
                    W(G(fox, 18, 0.3), G(wraith, 6, 0.9, 5)),
                    W(G(wraith, 10, 0.7), G(jiang, 3, 1.5, 7)),
                    W(G(wolf, 12, 0.6), G(wraith, 8, 0.8, 4), G(jiang, 3, 1.4, 10)),
                    W(G(jiang, 8, 1.2), G(wraith, 8, 0.7, 6)),
                    W(G(wraith, 14, 0.5), G(wolf, 10, 0.6, 5)),
                    W(G(boss, 1, 1), G(wraith, 8, 0.8, 5)),
                    W(G(wraith, 16, 0.45), G(jiang, 8, 1.0, 5)),
                    W(G(boss, 2, 6), G(wraith, 14, 0.5, 5), G(fox, 20, 0.3, 12)),
                } },
            new LevelDef { Id = 3, Name = "Pico do Trovão", Subtitle = "A tribulação final", DecorSeed = 37,
                Waypoints = new[] { P(3, -1), P(3, 7), P(7, 7), P(7, 1), P(11, 1), P(11, 7), P(15, 7), P(15, -1) }, StartMoney = 400, Lives = 20, HpScale = 1.2,
                Theme = new Theme { Ground = 0x3b2a2a, Ground2 = 0x463232, Path = 0x9a8566, Accent = 0xffe066 },
                Waves = new[] {
                    W(G(wolf, 8, 0.8), G(fox, 8, 0.5, 5)),
                    W(G(jiang, 4, 1.5), G(wolf, 6, 0.8, 4)),
                    W(G(wraith, 8, 0.8), G(fox, 12, 0.4, 6)),
                    W(G(jiang, 6, 1.3), G(wraith, 6, 0.9, 6)),
                    W(G(fox, 24, 0.25), G(wolf, 10, 0.6, 4)),
                    W(G(boss, 1, 1), G(jiang, 4, 1.4, 6)),
                    W(G(wraith, 14, 0.55), G(jiang, 6, 1.2, 5)),
                    W(G(wolf, 16, 0.5), G(wraith, 10, 0.6, 5), G(jiang, 6, 1.2, 10)),
                    W(G(jiang, 12, 0.9), G(fox, 20, 0.3, 6)),
                    W(G(boss, 2, 5), G(wraith, 12, 0.6, 6)),
                    W(G(wraith, 20, 0.4), G(wolf, 16, 0.5, 4), G(jiang, 8, 1.0, 9)),
                    W(G(jiang, 14, 0.8), G(wraith, 14, 0.5, 6)),
                    W(G(fox, 30, 0.2), G(wolf, 20, 0.4, 4), G(wraith, 12, 0.5, 9)),
                    W(G(boss, 3, 5), G(jiang, 10, 1.0, 5), G(wraith, 16, 0.45, 10)),
                } },
        };
    }
}
