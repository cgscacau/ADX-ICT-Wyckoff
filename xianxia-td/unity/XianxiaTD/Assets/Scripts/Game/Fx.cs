// Efeitos visuais: faíscas, anéis, raios, explosões com fumaça, coluna de relâmpago, tremor de câmera.
using System;
using System.Collections.Generic;
using UnityEngine;
using Xianxia.Core;

namespace Xianxia.Game
{
    public sealed class Fx : MonoBehaviour
    {
        sealed class Item { public GameObject Go; public float T, Dur; public Action<float, float> Upd; }
        readonly List<Item> items = new List<Item>();
        float shakeT, shakeAmp; public Vector3 ShakeOffset;
        Transform root;

        public static Fx Create(Transform parent) { var g = new GameObject("Fx"); g.transform.SetParent(parent); var f = g.AddComponent<Fx>(); f.root = g.transform; return f; }
        public int Count => items.Count;

        void Add(GameObject go, float dur, Action<float, float> upd) { go.transform.SetParent(root, true); items.Add(new Item { Go = go, Dur = dur, Upd = upd }); }

        public void Shake(float amp, float dur) { shakeAmp = Mathf.Max(shakeAmp, amp); shakeT = Mathf.Max(shakeT, dur); }

        void Update()
        {
            float dt = Time.deltaTime;
            for (int i = items.Count - 1; i >= 0; i--)
            {
                var it = items[i]; it.T += dt; float p = Mathf.Clamp01(it.T / it.Dur); it.Upd(p, dt);
                if (it.T >= it.Dur) { Destroy(it.Go); items.RemoveAt(i); }
            }
            if (shakeT > 0) { shakeT -= dt; float a = shakeAmp * Mathf.Min(1f, shakeT * 4f); ShakeOffset = new Vector3(UnityEngine.Random.value - 0.5f, UnityEngine.Random.value - 0.5f, 0) * a; if (shakeT <= 0) { shakeAmp = 0; ShakeOffset = Vector3.zero; } }
        }

        public void Spark(Vector3 pos, uint col, float size, float dur, Vector3 vel, float alpha = 0.9f)
        {
            if (items.Count > 220) return;
            var g = Build.GlowSprite(null, col, size, pos, alpha); var tr = g.transform; var rend = g.GetComponent<Renderer>(); var pb = new MaterialPropertyBlock();
            Add(g, dur, (p, dt) => { tr.position += vel * dt; tr.localScale = Vector3.one * size * (1 - p * 0.5f); Mats.Tint(pb, Mats.C(col, alpha * (1 - p))); rend.SetPropertyBlock(pb); });
        }

        public void Ring(Vector3 center, float radiusM, uint col, float dur, float y = 0.2f)
        {
            var g = Build.Part(null, MeshUtil.Ring(0.88f, 1f, 56), Mats.GlowFlat(), new Vector3(center.x, y, center.z), Vector3.zero, default, false); var rend = g.GetComponent<Renderer>(); var pb = new MaterialPropertyBlock();
            Add(g, dur, (p, dt) => { float e = 1 - (1 - p) * (1 - p); g.transform.localScale = new Vector3(Mathf.Max(0.01f, radiusM * e), 1, Mathf.Max(0.01f, radiusM * e)); Mats.Tint(pb, Mats.C(col, 0.9f * (1 - p))); rend.SetPropertyBlock(pb); });
        }

        public void Smoke(Vector3 pos, float size, float dur, float dark = 0.35f)
        {
            if (items.Count > 220) return;
            var g = Build.Part(null, MeshUtil.Quad(), Mats.Flat(), pos, Vector3.one * size, default, false); g.AddComponent<Billboard>(); var rend = g.GetComponent<Renderer>(); var pb = new MaterialPropertyBlock();
            var tex = Mats.GlowTexture(); rend.sharedMaterial = SmokeMat(); Vector3 v = new Vector3((UnityEngine.Random.value - 0.5f) * 0.5f, 0.7f, (UnityEngine.Random.value - 0.5f) * 0.5f);
            Add(g, dur, (p, dt) => { g.transform.position += v * dt; g.transform.localScale = Vector3.one * size * (0.5f + p); pb.SetColor("_Color", new Color(0.16f, 0.15f, 0.14f, dark * (1 - p))); pb.SetColor("_BaseColor", new Color(0.16f, 0.15f, 0.14f, dark * (1 - p))); rend.SetPropertyBlock(pb); });
        }
        static Material smokeMat;
        static Material SmokeMat() { if (smokeMat == null) { smokeMat = new Material(Mats.Flat()); if (smokeMat.HasProperty("_MainTex")) smokeMat.SetTexture("_MainTex", Mats.GlowTexture()); if (smokeMat.HasProperty("_BaseMap")) smokeMat.SetTexture("_BaseMap", Mats.GlowTexture()); } return smokeMat; }

        public void Explosion(Vector3 pos, float r)
        {
            Spark(pos + Vector3.up * 0.5f, 0xffffff, r * 1.3f, 0.16f, Vector3.zero, 1f); Spark(pos + Vector3.up * 0.5f, 0xffb74d, r * 2.8f, 0.45f, new Vector3(0, 0.3f, 0), 0.9f); Spark(pos + Vector3.up * 0.9f, 0xff6a2a, r * 2.0f, 0.65f, new Vector3(0, 0.9f, 0), 0.8f);
            for (int i = 0; i < 10; i++) Spark(pos + Vector3.up * 0.3f, i % 2 == 1 ? 0xffa040u : 0xffe082u, 0.2f + UnityEngine.Random.value * 0.15f, 0.6f + UnityEngine.Random.value * 0.5f, new Vector3((UnityEngine.Random.value - 0.5f) * 4, 1.5f + UnityEngine.Random.value * 2.5f, (UnityEngine.Random.value - 0.5f) * 4), 1f);
            for (int i = 0; i < 5; i++) Smoke(pos + new Vector3((UnityEngine.Random.value - 0.5f) * 0.4f, 0.3f, (UnityEngine.Random.value - 0.5f) * 0.4f), r * 2.2f, 1.4f + UnityEngine.Random.value * 0.8f);
            var sc = Build.Part(null, MeshUtil.Disc(1f, 24), Mats.Flat(), new Vector3(pos.x, 0.045f, pos.z), Vector3.one * r * 0.8f, default, false); var rend = sc.GetComponent<Renderer>(); var pb = new MaterialPropertyBlock(); // marca de queimado
            Add(sc, 3.5f, (p, dt) => { pb.SetColor("_Color", new Color(0.04f, 0.03f, 0.02f, 0.45f * (1 - p))); pb.SetColor("_BaseColor", new Color(0.04f, 0.03f, 0.02f, 0.45f * (1 - p))); rend.SetPropertyBlock(pb); });
        }

        public void Bolt(List<(double x, double y)> pts, uint col, float dur, float jag, float height, float width = 0.14f)
        {
            var v = new List<Vector3> { World.P(pts[0].x, pts[0].y, height) };
            for (int i = 1; i < pts.Count; i++) { var a = v[v.Count - 1]; var b = World.P(pts[i].x, pts[i].y, height); for (int j = 1; j <= 5; j++) { float f = j / 5f; v.Add(Vector3.Lerp(a, b, f) + (j < 5 ? new Vector3(UnityEngine.Random.value - 0.5f, (UnityEngine.Random.value - 0.5f) * 0.6f, UnityEngine.Random.value - 0.5f) * jag : Vector3.zero)); } }
            var g = new GameObject("bolt"); var lr = g.AddComponent<LineRenderer>(); lr.positionCount = v.Count; lr.SetPositions(v.ToArray()); lr.widthMultiplier = width; lr.sharedMaterial = Mats.GlowFlat(); lr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
            var pb = new MaterialPropertyBlock();
            Add(g, dur, (p, dt) => { Mats.Tint(pb, Mats.C(col, 1 - p)); lr.SetPropertyBlock(pb); });
        }

        public void Column(Vector3 pos, uint col, float dur)
        {
            var g = Build.Part(null, MeshUtil.Lathe("col", new[] { (0.6f, 0f), (0.6f, 16f) }, 16), Mats.GlowFlat(), pos, Vector3.one, default, false); var rend = g.GetComponent<Renderer>(); var pb = new MaterialPropertyBlock();
            Add(g, dur, (p, dt) => { g.transform.localScale = new Vector3(1 - p, 1, 1 - p); Mats.Tint(pb, Mats.C(col, 0.8f * (1 - p))); rend.SetPropertyBlock(pb); });
        }

        /// <summary>Converte um evento da simulação em efeitos.</summary>
        public void Handle(SimEvent ev)
        {
            switch (ev.K)
            {
                case EventKind.Hit: if (items.Count < 140) Spark(World.P(ev.X, ev.Y, 0.55f), Hud.DmgColor(ev.DmgType), 0.55f, 0.22f, new Vector3(0, 0.5f, 0), 0.95f); break;
                case EventKind.Death:
                    {
                        bool boss = ev.Type == EnemyId.Boss; int n = boss ? 18 : 4; uint c = Data.Enemy(ev.Type).Color;
                        for (int i = 0; i < n; i++) Spark(World.P(ev.X, ev.Y, 0.4f), c, 0.3f + UnityEngine.Random.value * 0.2f, 0.7f + UnityEngine.Random.value * 0.5f, new Vector3((UnityEngine.Random.value - 0.5f) * 1.2f, 0.8f + UnityEngine.Random.value * 1.2f, (UnityEngine.Random.value - 0.5f) * 1.2f), 0.9f);
                        if (boss) { Explosion(World.P(ev.X, ev.Y), 1.6f); Ring(World.P(ev.X, ev.Y), 2.3f, 0xff5252, 0.8f); Shake(0.22f, 0.4f); }
                        break;
                    }
                case EventKind.Leak: Shake(0.12f, 0.2f); break;
                case EventKind.Bolt: Bolt(ev.Pts, 0xfff176, 0.28f, 0.22f, 0.75f); break;
                case EventKind.Splash: Ring(World.P(ev.X, ev.Y), (float)(ev.R / Data.TILE), 0xff8a50, 0.4f); Explosion(World.P(ev.X, ev.Y), Mathf.Max(0.5f, (float)(ev.R / Data.TILE))); Shake(0.08f, 0.15f); break;
                case EventKind.Pulse: Ring(World.P(ev.X, ev.Y), (float)(ev.R / Data.TILE), ev.Color, 0.55f, 0.22f); Spark(World.P(ev.X, ev.Y, 0.6f), ev.Color, (float)(ev.R / Data.TILE) * 1.4f, 0.4f, Vector3.zero, 0.35f); break;
                case EventKind.Spell:
                    if (ev.Spell == SpellKind.Lightning)
                    {
                        Shake(0.3f, 0.45f); Bolt(new List<(double, double)> { (ev.X + 20, -Data.TILE * 9), (ev.X, ev.Y) }, 0xffffff, 0.55f, 0.5f, 0f, 0.3f);
                        Column(World.P(ev.X, ev.Y), 0xfff6b0, 0.6f); Ring(World.P(ev.X, ev.Y), 1.7f, 0xfff176, 0.6f); Spark(World.P(ev.X, ev.Y, 0.6f), 0xffffff, 5f, 0.4f, Vector3.zero, 0.9f);
                    }
                    else Ring(World.P(ev.X, ev.Y), 11f, 0x80d8ff, 0.9f, 0.3f);
                    break;
            }
        }
    }
}
