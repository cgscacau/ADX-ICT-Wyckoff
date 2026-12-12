// Visões 3D da simulação: torres, inimigos (com barra de vida) e projéteis.
using System.Collections.Generic;
using UnityEngine;
using Xianxia.Core;

namespace Xianxia.Game
{
    public sealed class TowerView
    {
        public Tower T; public Rig Rig; public int Level; public float Yaw; public float Pop; public bool Init;
        public GameObject Pedestal;
        public static GameObject MakePedestal(Transform parent, uint col, int level)
        {
            var g = Build.Node("pedestal", parent, Vector3.zero);
            Build.Cyl(g.transform, 0x6b7585, 0.5f, 0.2f, new Vector3(0, 0.1f, 0)); Build.Cyl(g.transform, 0x3a4350, 0.42f, 0.07f, new Vector3(0, 0.23f, 0));
            var rim = Build.Part(g.transform, MeshUtil.Torus(0.4f, 0.022f, 32, 6), Mats.GlowFlat(), new Vector3(0, 0.27f, 0), Vector3.one, default, false); Build.SetAlpha(rim, col, 0.9f);
            if (level >= 1) Build.Part(g.transform, MeshUtil.Torus(0.5f, 0.03f, 32, 6), Mats.Lit(0xffd54f, 0.9f, 0.6f, 0x6a5000, 0.5f), new Vector3(0, 0.12f, 0));
            if (level >= 2) for (int i = 0; i < 4; i++) { float a = i / 4f * Mathf.PI * 2f + Mathf.PI / 4f; Build.Cyl(g.transform, 0xffd54f, 0.04f, 0.34f, new Vector3(Mathf.Cos(a) * 0.46f, 0.3f, Mathf.Sin(a) * 0.46f), default, 0.85f); Build.GlowBall(g.transform, col, 0.06f, new Vector3(Mathf.Cos(a) * 0.46f, 0.5f, Mathf.Sin(a) * 0.46f)); }
            return g;
        }
    }

    public sealed class EnemyView
    {
        public Enemy E; public Rig Rig; public GameObject Bar, BarFill, Flash, Slow; public float BarW;
    }

    public sealed class Views
    {
        readonly Transform root; readonly Sim sim; public const float TowerScale = 1.4f, EnemyScale = 1.35f;
        public readonly Dictionary<int, TowerView> Towers = new Dictionary<int, TowerView>();
        readonly Dictionary<int, EnemyView> enemies = new Dictionary<int, EnemyView>(); readonly Dictionary<int, GameObject> projs = new Dictionary<int, GameObject>();
        public Views(Transform root, Sim sim) { this.root = root; this.sim = sim; }

        static float YawFromSim(double ang) => Mathf.Atan2((float)System.Math.Cos(ang), (float)-System.Math.Sin(ang)) * Mathf.Rad2Deg;

        public void Sync(float time, float dt)
        {
            // torres
            var alive = new HashSet<int>();
            foreach (var t in sim.Towers)
            {
                alive.Add(t.Uid);
                if (!Towers.TryGetValue(t.Uid, out var v) || v.Level != t.Level)
                {
                    bool had = v != null; float yaw = had ? v.Yaw : 0; bool init = had && v.Init; if (had) Object.Destroy(v.Rig.Root.transform.parent.gameObject);
                    var holder = new GameObject("tower"); holder.transform.SetParent(root); holder.transform.position = World.P(t.X, t.Y);
                    v = new TowerView { T = t, Level = t.Level, Yaw = yaw, Init = init, Pop = 0 }; v.Pedestal = TowerView.MakePedestal(holder.transform, Data.Tower(t.Type).Color, t.Level);
                    var fig = Models.Tower(t.Type, t.Level); v.Rig = fig; fig.Root.transform.SetParent(holder.transform, false); fig.Root.transform.localPosition = new Vector3(0, 0.27f, 0);
                    Towers[t.Uid] = v;
                }
                var h = v.Rig.Root.transform.parent; v.Pop = Mathf.Min(1f, v.Pop + dt * 4f); float k = 1f - Mathf.Pow(1f - v.Pop, 3f) * Mathf.Cos(v.Pop * 6f) * 0.5f; h.localScale = Vector3.one * TowerScale * Mathf.Max(0.01f, v.Pop < 1f ? k : 1f);
                float target = YawFromSim(t.Aim); if (!v.Init) { v.Yaw = target; v.Init = true; }
                v.Yaw = Mathf.MoveTowardsAngle(v.Yaw, target, 540f * dt * Mathf.Clamp01(Mathf.Abs(Mathf.DeltaAngle(v.Yaw, target)) / 20f + 0.15f)); v.Rig.Root.transform.localRotation = Quaternion.Euler(0, v.Yaw, 0);
                v.Rig.Tick(time, (float)t.Recoil);
            }
            foreach (var id in new List<int>(Towers.Keys)) if (!alive.Contains(id)) { Object.Destroy(Towers[id].Rig.Root.transform.parent.gameObject); Towers.Remove(id); }
            // inimigos
            var ea = new HashSet<int>();
            foreach (var e in sim.Enemies)
            {
                ea.Add(e.Uid);
                if (!enemies.TryGetValue(e.Uid, out var v))
                {
                    var holder = new GameObject("enemy"); holder.transform.SetParent(root); var rig = Models.Enemy(e.Type); rig.Root.transform.SetParent(holder.transform, false);
                    bool boss = e.Type == EnemyId.Boss; holder.transform.localScale = Vector3.one * (boss ? EnemyScale * 1.15f : EnemyScale);
                    float top = boss ? 1.9f : e.Type == EnemyId.Fox || e.Type == EnemyId.Wolf ? 0.85f : 1.35f; float w = boss ? 1.2f : 0.7f;
                    v = new EnemyView { E = e, Rig = rig, BarW = w };
                    v.Bar = Build.Part(holder.transform, MeshUtil.Quad(), Mats.Flat(), new Vector3(0, top, 0), new Vector3(w, 0.1f, 1) / (boss ? EnemyScale * 1.15f : EnemyScale), default, false); v.Bar.AddComponent<Billboard>(); Flat(v.Bar, new Color(0, 0, 0, 0.7f));
                    v.BarFill = Build.Part(v.Bar.transform, MeshUtil.Quad(), Mats.Flat(), new Vector3(0, 0, -0.01f), new Vector3(0.94f, 0.7f, 1), default, false); Flat(v.BarFill, new Color(0.4f, 0.9f, 0.45f, 1));
                    v.Flash = Build.GlowBall(holder.transform, 0xffffff, boss ? 0.8f : 0.4f, new Vector3(0, boss ? 0.9f : 0.5f, 0), 0.55f); v.Slow = Build.GlowBall(holder.transform, 0x80d8ff, boss ? 0.95f : 0.5f, new Vector3(0, boss ? 0.9f : 0.5f, 0), 0.3f);
                    enemies[e.Uid] = v;
                }
                var tr = v.Rig.Root.transform.parent; tr.position = World.P(e.X, e.Y, 0.13f); tr.rotation = Quaternion.Euler(0, YawFromSim(e.Ang), 0); v.Rig.Tick(time, e.Uid * 1.37f);
                float f = Mathf.Clamp01((float)(e.Hp / e.MaxHp)); v.BarFill.transform.localScale = new Vector3(0.94f * f, 0.7f, 1); v.BarFill.transform.localPosition = new Vector3(-(1 - f) * 0.47f, 0, -0.01f);
                Flat(v.BarFill, f > 0.5f ? new Color(0.4f, 0.9f, 0.45f, 1) : f > 0.25f ? new Color(1f, 0.82f, 0.3f, 1) : new Color(1f, 0.32f, 0.32f, 1));
                v.Flash.SetActive(e.Flash > 0); v.Slow.SetActive(sim.Time < e.SlowUntil && e.SlowFactor > 0.05);
            }
            foreach (var id in new List<int>(enemies.Keys)) if (!ea.Contains(id)) { Object.Destroy(enemies[id].Rig.Root.transform.parent.gameObject); enemies.Remove(id); }
            // projéteis
            var pa = new HashSet<int>();
            foreach (var p in sim.Projectiles)
            {
                pa.Add(p.Uid);
                if (!projs.TryGetValue(p.Uid, out var o))
                {
                    if (p.Kind == ProjKind.Sword) o = Characters.MakeSword(root, 0.55f);
                    else { o = new GameObject("fire"); o.transform.SetParent(root); Build.GlowBall(o.transform, 0xff9e40, 0.16f, Vector3.zero); Build.GlowBall(o.transform, 0xfff3b0, 0.09f, Vector3.zero); Build.GlowSprite(o.transform, 0xff7043, 1.1f, Vector3.zero, 0.8f); }
                    projs[p.Uid] = o;
                }
                o.transform.position = World.P(p.X, p.Y, p.Kind == ProjKind.Sword ? 0.85f : 0.9f);
                if (p.Kind == ProjKind.Sword) o.transform.rotation = Quaternion.Euler(0, YawFromSim(p.Ang), 0);
            }
            foreach (var id in new List<int>(projs.Keys)) if (!pa.Contains(id)) { Object.Destroy(projs[id]); projs.Remove(id); }
        }
        static void Flat(GameObject g, Color c) { var pb = new MaterialPropertyBlock(); pb.SetColor("_Color", c); pb.SetColor("_BaseColor", c); g.GetComponent<Renderer>().SetPropertyBlock(pb); }
        public void Clear() { foreach (var v in Towers.Values) Object.Destroy(v.Rig.Root.transform.parent.gameObject); foreach (var v in enemies.Values) Object.Destroy(v.Rig.Root.transform.parent.gameObject); foreach (var p in projs.Values) Object.Destroy(p); Towers.Clear(); enemies.Clear(); projs.Clear(); }
    }
}
