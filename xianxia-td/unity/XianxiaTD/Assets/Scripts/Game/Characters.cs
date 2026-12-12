// Personagens procedurais (imortais/divindades das torres e inimigos). Servem de "substitutos" até haver arte 3D:
// se existir um prefab em Resources/Models/<id> (ex.: tower_sword, enemy_boss), ele é usado no lugar (ver Models.cs).
// Convenção: frente do personagem = +Z, lados = ±X, base em y=0.
using System;
using System.Collections.Generic;
using UnityEngine;
using Xianxia.Core;

namespace Xianxia.Game
{
    public sealed class Rig
    {
        public GameObject Root;
        public Action<float, float> Tick = (t, k) => { }; // (tempo, recuo 0..1 | semente)
    }

    public static class Build
    {
        static readonly Dictionary<PrimitiveType, Mesh> prim = new Dictionary<PrimitiveType, Mesh>();
        public static Mesh PrimMesh(PrimitiveType t)
        {
            if (prim.TryGetValue(t, out var m)) return m;
            var g = GameObject.CreatePrimitive(t); m = g.GetComponent<MeshFilter>().sharedMesh; UnityEngine.Object.Destroy(g); prim[t] = m; return m;
        }
        public static Mesh Sphere => PrimMesh(PrimitiveType.Sphere);
        public static Mesh Cube => PrimMesh(PrimitiveType.Cube);
        public static Mesh Cylinder => PrimMesh(PrimitiveType.Cylinder); // altura 2, raio 0.5

        public static GameObject Node(string name, Transform parent, Vector3 pos)
        {
            var g = new GameObject(name); g.transform.SetParent(parent, false); g.transform.localPosition = pos; return g;
        }
        public static GameObject Part(Transform parent, Mesh mesh, Material mat, Vector3 pos, Vector3? scale = null, Vector3 euler = default, bool shadow = true)
        {
            var g = new GameObject("p"); g.transform.SetParent(parent, false); g.transform.localPosition = pos; g.transform.localScale = scale ?? Vector3.one; g.transform.localEulerAngles = euler;
            g.AddComponent<MeshFilter>().sharedMesh = mesh; var r = g.AddComponent<MeshRenderer>(); r.sharedMaterial = mat;
            r.shadowCastingMode = shadow ? UnityEngine.Rendering.ShadowCastingMode.On : UnityEngine.Rendering.ShadowCastingMode.Off; r.receiveShadows = shadow; return g;
        }
        public static GameObject Ball(Transform p, uint col, float r, Vector3 pos, Vector3? stretch = null, float smooth = 0.4f) =>
            Part(p, Sphere, Mats.Lit(col, 0, smooth), pos, (stretch ?? Vector3.one) * r * 2f);
        public static GameObject Cyl(Transform p, uint col, float r, float h, Vector3 pos, Vector3 euler = default, float metal = 0f) =>
            Part(p, Cylinder, Mats.Lit(col, metal, 0.4f), pos, new Vector3(r * 2f, h / 2f, r * 2f), euler);
        public static GameObject Box(Transform p, uint col, Vector3 size, Vector3 pos, Vector3 euler = default, float metal = 0f) =>
            Part(p, Cube, Mats.Lit(col, metal, 0.4f), pos, size, euler);
        public static GameObject ConeP(Transform p, uint col, float r, float h, Vector3 pos, Vector3 euler = default, float smooth = 0.35f) =>
            Part(p, MeshUtil.Cone(r, h, 14), Mats.Lit(col, 0, smooth), pos, Vector3.one, euler);
        public static GameObject Tor(Transform p, uint col, float R, float r, Vector3 pos, Vector3 euler = default, float metal = 0.6f) =>
            Part(p, MeshUtil.Torus(R, r, 28, 8), Mats.Lit(col, metal, 0.5f), pos, Vector3.one, euler);
        public static GameObject Gold(Transform p, Mesh m, Vector3 pos, Vector3 scale, Vector3 euler = default) =>
            Part(p, m, Mats.Lit(0xffd54f, 0.85f, 0.55f, 0x6a5000, 0.35f), pos, scale, euler);
        public static GameObject GlowBall(Transform p, uint col, float r, Vector3 pos, float alpha = 1f)
        {
            var g = Part(p, Sphere, Mats.GlowFlat(), pos, Vector3.one * r * 2f, default, false);
            var pb = new MaterialPropertyBlock(); Mats.Tint(pb, Mats.C(col, alpha)); g.GetComponent<Renderer>().SetPropertyBlock(pb); return g;
        }
        /// <summary>Brilho "billboard" (sprite aditivo). Orientado para a câmera por Billboards.</summary>
        public static GameObject GlowSprite(Transform p, uint col, float size, Vector3 pos, float alpha = 0.6f)
        {
            var g = Part(p, MeshUtil.Quad(), Mats.Glow(), pos, Vector3.one * size, default, false);
            var pb = new MaterialPropertyBlock(); Mats.Tint(pb, Mats.C(col, alpha)); g.GetComponent<Renderer>().SetPropertyBlock(pb); g.AddComponent<Billboard>(); return g;
        }
        public static void SetAlpha(GameObject g, uint col, float a) { var pb = new MaterialPropertyBlock(); Mats.Tint(pb, Mats.C(col, a)); g.GetComponent<Renderer>().SetPropertyBlock(pb); }
    }

    public sealed class Billboard : MonoBehaviour
    {
        void LateUpdate() { var c = Camera.main; if (c != null) transform.rotation = c.transform.rotation; }
    }

    // ---------- humanoide ----------
    public enum Hair { Topknot, Twinbun, Crown, Wild, Official, Horned, Bald }
    public sealed class HumanOpts
    {
        public uint Robe, Trim, HairCol, Skin = 0xf3d9c0, Sleeve, Eye = 0x1a1a1a; public uint? Beard; public Hair Style; public bool LongHair = true, Seated; public uint Emissive; public float Emi;
    }
    public sealed class Human
    {
        public GameObject Root, Body, Head; public Transform ArmL, ArmR, HandL, HandR;
        public void Pose(int side, float fwd, float outward)
        {
            var a = side > 0 ? ArmR : ArmL; a.localRotation = Quaternion.Euler(-fwd * Mathf.Rad2Deg, 0, side * outward * Mathf.Rad2Deg);
        }
    }

    public static class Characters
    {
        public static Human MakeHuman(Transform parent, HumanOpts o)
        {
            var h = new Human(); h.Root = Build.Node("human", parent, Vector3.zero); h.Body = Build.Node("body", h.Root.transform, Vector3.zero); var body = h.Body.transform;
            uint sleeve = o.Sleeve != 0 ? o.Sleeve : o.Robe;
            var robeM = Mats.Lit(o.Robe, 0, 0.45f, o.Emissive, o.Emi); var trimM = Mats.Lit(o.Trim, 0.3f, 0.5f); var skin = Mats.Lit(o.Skin, 0, 0.5f); var hair = Mats.Lit(o.HairCol, 0, 0.45f);
            var robe = Build.Part(body, MeshUtil.Lathe("robe", new[] { (0f, 0f), (0.27f, 0f), (0.3f, 0.03f), (0.26f, 0.3f), (0.19f, 0.58f), (0.165f, 0.74f), (0.2f, 0.84f), (0.13f, 0.9f), (0.07f, 0.93f), (0f, 0.93f) }, 24), robeM, Vector3.zero, o.Seated ? new Vector3(1.3f, 0.6f, 1.3f) : Vector3.one);
            float yb = o.Seated ? 0.57f : 0.93f;
            Build.Part(body, MeshUtil.Torus(o.Seated ? 0.36f : 0.285f, 0.018f, 28, 6), trimM, new Vector3(0, 0.03f, 0), new Vector3(1, 1, o.Seated ? 0.6f : 1f));
            Build.Part(body, MeshUtil.Torus(0.172f, 0.028f, 24, 6), trimM, new Vector3(0, o.Seated ? 0.36f : 0.56f, 0));
            Build.Part(body, MeshUtil.Cone(0.27f, 0.16f, 20), trimM, new Vector3(0, (o.Seated ? 0.55f : 0.88f) - 0.03f, 0), new Vector3(1, 1, 1.05f));
            Build.Part(body, MeshUtil.Torus(0.11f, 0.03f, 20, 6), trimM, new Vector3(0, yb - 0.04f, 0), new Vector3(1, 1.2f, 1));
            if (!o.Seated) { Build.Box(body, o.Trim, new Vector3(0.1f, 0.5f, 0.025f), new Vector3(0, 0.36f, 0.26f), new Vector3(-7, 0, 0)); }
            Build.Cyl(body, o.Skin, 0.045f, 0.08f, new Vector3(0, yb + 0.02f, 0));
            // cabeça
            h.Head = Build.Node("head", body, new Vector3(0, yb + 0.15f, 0)); h.Head.transform.localScale = Vector3.one * 1.28f; var head = h.Head.transform;
            Build.Part(head, Build.Sphere, skin, Vector3.zero, new Vector3(0.225f, 0.26f, 0.22f));
            Build.Part(head, Build.Sphere, skin, new Vector3(0, -0.01f, 0.112f), Vector3.one * 0.08f);
            for (int s = -1; s <= 1; s += 2)
            {
                var e = Build.GlowBall(head, o.Eye, 0.017f, new Vector3(s * 0.045f, 0.015f, 0.105f)); if (o.Eye == 0x1a1a1a) { e.GetComponent<Renderer>().sharedMaterial = Mats.Lit(0x111111); e.GetComponent<Renderer>().SetPropertyBlock(null); }
                Build.Part(head, Build.Cube, hair, new Vector3(s * 0.05f, 0.05f, 0.1f), new Vector3(0.05f, 0.012f, 0.02f), new Vector3(0, 0, -s * 14));
            }
            var cap = Build.Part(head, Build.Sphere, hair, new Vector3(0, 0.025f, -0.02f), new Vector3(0.25f, 0.225f, 0.25f));
            switch (o.Style)
            {
                case Hair.Topknot: Build.Ball(head, o.HairCol, 0.055f, new Vector3(0, 0.17f, -0.03f)); Build.Cyl(head, 0xffd54f, 0.01f, 0.22f, new Vector3(0, 0.18f, -0.03f), new Vector3(0, 0, 90), 0.8f); break;
                case Hair.Twinbun: for (int s = -1; s <= 1; s += 2) { Build.Ball(head, o.HairCol, 0.06f, new Vector3(s * 0.1f, 0.13f, -0.02f)); Build.GlowBall(head, 0xfff59d, 0.02f, new Vector3(s * 0.14f, 0.13f, 0.02f)); } break;
                case Hair.Crown: Build.Cyl(head, 0xffd54f, 0.055f, 0.1f, new Vector3(0, 0.15f, -0.02f), default, 0.8f); Build.Cyl(head, 0xffd54f, 0.012f, 0.3f, new Vector3(0, 0.19f, -0.02f), new Vector3(0, 0, 90), 0.8f); Build.GlowBall(head, 0xff5252, 0.02f, new Vector3(0, 0.15f, 0.04f)); break;
                case Hair.Wild: for (int i = 0; i < 9; i++) { float a = i / 9f * Mathf.PI * 2f; Build.ConeP(head, o.HairCol, 0.04f, 0.2f, new Vector3(Mathf.Sin(a) * 0.09f, 0.12f, Mathf.Cos(a) * 0.09f - 0.04f), new Vector3(Mathf.Cos(a) * 40, 0, -Mathf.Sin(a) * 40)); } break;
                case Hair.Official: cap.SetActive(false); Build.Cyl(head, 0x15181d, 0.127f, 0.1f, new Vector3(0, 0.1f, -0.01f)); Build.Box(head, 0x15181d, new Vector3(0.2f, 0.05f, 0.26f), new Vector3(0, 0.17f, -0.01f)); for (int s = -1; s <= 1; s += 2) Build.Box(head, 0x15181d, new Vector3(0.03f, 0.012f, 0.12f), new Vector3(s * 0.2f, 0.12f, -0.12f)); break;
                case Hair.Horned: for (int s = -1; s <= 1; s += 2) Build.ConeP(head, 0xeceff1, 0.045f, 0.3f, new Vector3(s * 0.09f, 0.17f, 0), new Vector3(0, 0, -s * 32)); break;
                case Hair.Bald: cap.SetActive(false); break;
            }
            if (o.LongHair && o.Style != Hair.Official && o.Style != Hair.Bald) { var lh = Build.ConeP(head, o.HairCol, 0.15f, o.Seated ? 0.5f : 0.75f, new Vector3(0, -0.24f, -0.12f), new Vector3(180, 0, 0)); lh.transform.localScale = new Vector3(1.05f, 1, 0.7f); }
            if (o.Beard.HasValue) { var b = Build.ConeP(head, o.Beard.Value, 0.075f, 0.34f, new Vector3(0, -0.2f, 0.085f), new Vector3(180, 0, 0)); b.transform.localScale = new Vector3(1.3f, 1, 0.8f); }
            // braços com mangas largas
            Transform MkArm(int s, out Transform hand)
            {
                var arm = Build.Node(s > 0 ? "armR" : "armL", body, new Vector3(s * 0.2f, o.Seated ? 0.52f : 0.82f, 0));
                Build.Part(arm.transform, MeshUtil.Lathe("sleeve", new[] { (0.0005f, 0f), (0.083f, -0.34f), (0.0005f, -0.34f) }, 14), Mats.Lit(sleeve, 0, 0.45f, o.Emissive, o.Emi), Vector3.zero, Vector3.one);
                Build.Part(arm.transform, MeshUtil.Torus(0.082f, 0.014f, 16, 6), trimM, new Vector3(0, -0.33f, 0));
                hand = Build.Node("hand", arm.transform, new Vector3(0, -0.34f, 0)).transform; Build.Part(hand, Build.Sphere, skin, Vector3.zero, Vector3.one * 0.084f);
                return arm.transform;
            }
            h.ArmL = MkArm(-1, out h.HandL); h.ArmR = MkArm(1, out h.HandR); h.Pose(1, 0.1f, 0.12f); h.Pose(-1, 0.1f, 0.12f);
            return h;
        }

        static GameObject Sword(Transform p, float scale, Vector3 pos, Quaternion rot)
        {
            var s = Build.Node("sword", p, pos); s.transform.localRotation = rot; s.transform.localScale = Vector3.one * scale;
            var bm = Mats.Lit(0xe3f6ff, 0.9f, 0.8f, 0x4aa8d8, 0.5f);
            Build.Part(s.transform, Build.Cube, bm, new Vector3(0, 0, 0), new Vector3(0.08f, 0.026f, 0.56f));
            Build.Part(s.transform, MeshUtil.Cone(0.045f, 0.16f, 4), bm, new Vector3(0, 0, 0.28f), Vector3.one, new Vector3(90, 0, 0));
            Build.Box(s.transform, 0xffd54f, new Vector3(0.2f, 0.04f, 0.03f), new Vector3(0, 0, -0.28f), default, 0.8f);
            Build.Cyl(s.transform, 0x4a2f2a, 0.018f, 0.2f, new Vector3(0, 0, -0.4f), new Vector3(90, 0, 0));
            Build.GlowSprite(s.transform, 0x7fd6ff, 0.8f, Vector3.zero, 0.5f); return s;
        }
        public static GameObject MakeSword(Transform p, float scale) => Sword(p, scale, Vector3.zero, Quaternion.identity);

        // ---------- as cinco divindades ----------
        public static Rig MakeTower(TowerId id, int level)
        {
            var rig = new Rig(); var def = Data.Tower(id); var root = Build.Node("figure", null, Vector3.zero); rig.Root = root; root.transform.localScale = Vector3.one * 0.92f;
            Human h; var T = root.transform;
            switch (id)
            {
                case TowerId.Sword:
                    {
                        h = MakeHuman(T, new HumanOpts { Robe = 0xeaf6ff, Trim = 0x4fb8e8, HairCol = 0x14181f, Style = Hair.Topknot, Sleeve = 0xf6fbff });
                        Build.GlowSprite(T, 0x7fd6ff, 1.5f, new Vector3(0, 0.8f, 0), 0.2f);
                        int n = level + 3; var fan = Build.Node("fan", T, new Vector3(0, 1.0f, -0.3f)); var bl = new List<Transform>();
                        for (int i = 0; i < n; i++) bl.Add(Sword(fan.transform, i % 2 == 1 ? 0.8f : 0.95f, Vector3.zero, Quaternion.identity).transform);
                        rig.Tick = (t, k) =>
                        {
                            h.Pose(1, 0.2f + k * 0.5f, 2.2f - k * 0.3f); h.Pose(-1, 0.15f, 0.25f); fan.transform.localPosition = new Vector3(0, 1.0f, -0.3f + k * 0.28f);
                            for (int i = 0; i < n; i++) { float a = (i - (n - 1) / 2f) * 0.34f; var dir = new Vector3(Mathf.Sin(a), Mathf.Cos(a), 0); bl[i].localPosition = dir * (0.28f + k * 0.1f) + new Vector3(0, Mathf.Sin(t * 2.5f + i) * 0.03f - 0.05f, 0); bl[i].localRotation = Quaternion.LookRotation(dir, Vector3.forward); }
                        };
                        break;
                    }
                case TowerId.Thunder:
                    {
                        h = MakeHuman(T, new HumanOpts { Robe = 0x2c3a78, Trim = 0xffd54f, HairCol = 0xdde6ff, Style = Hair.Wild, Skin = 0x5a86d8, LongHair = false, Eye = 0xfff176, Sleeve = 0x3a4a95 });
                        Build.GlowSprite(T, 0xfff176, 1.5f, new Vector3(0, 0.8f, 0), 0.2f);
                        Build.ConeP(h.Head.transform, 0xffc233, 0.045f, 0.16f, new Vector3(0, -0.02f, 0.12f), new Vector3(90, 0, 0));
                        var ringO = Build.Node("drums", T, new Vector3(0, 0.95f, -0.24f)); var spin = Build.Node("spin", ringO.transform, Vector3.zero);
                        Build.Part(spin.transform, MeshUtil.Torus(0.46f, 0.018f, 36, 6), Mats.Lit(0xffd54f, 0.8f, 0.5f), Vector3.zero, Vector3.one, new Vector3(90, 0, 0));
                        for (int i = 0; i < 6; i++) { float a = i / 6f * Mathf.PI * 2f; var d = Build.Cyl(spin.transform, 0xc62828, 0.085f, 0.07f, new Vector3(Mathf.Cos(a) * 0.46f, Mathf.Sin(a) * 0.46f, 0), new Vector3(90, 0, 0)); d.transform.localRotation = Quaternion.Euler(0, 0, a * Mathf.Rad2Deg + 90f) * Quaternion.Euler(90, 0, 0) * Quaternion.Euler(0, 0, 0); }
                        var rg = Build.GlowSprite(ringO.transform, 0xfff176, 1.4f, Vector3.zero, 0.3f);
                        for (int s = -1; s <= 1; s += 2) { var w = Build.ConeP(T, 0x7a3b1a, 0.2f, 0.7f, new Vector3(s * 0.2f, 1.0f, -0.2f), new Vector3(-20, 0, -s * 55)); w.transform.localScale = new Vector3(1, 1, 0.45f); }
                        var ham = Build.Node("hammer", h.HandR, new Vector3(0, -0.02f, 0)); Build.Cyl(ham.transform, 0x4a2f2a, 0.02f, 0.45f, new Vector3(0, 0.12f, 0)); Build.Part(ham.transform, Build.Cube, Mats.Lit(0xffd54f, 0.8f, 0.5f), new Vector3(0, 0.36f, 0), new Vector3(0.12f, 0.12f, 0.22f));
                        var hg = Build.GlowSprite(ham.transform, 0xfff176, 0.6f, new Vector3(0, 0.36f, 0), 0f);
                        Build.ConeP(h.HandL, 0xcfd8dc, 0.025f, 0.28f, new Vector3(0, 0.1f, 0));
                        rig.Tick = (t, k) => { h.Pose(1, 0.3f + k * 1.2f, 2.3f - k * 1.0f); h.Pose(-1, 1.2f, 0.9f); spin.transform.localRotation = Quaternion.Euler(0, 0, t * 90f); Build.SetAlpha(rg, 0xfff176, 0.25f + k * 0.5f); Build.SetAlpha(hg, 0xfff176, k * 0.9f); };
                        break;
                    }
                case TowerId.Lotus:
                    {
                        h = MakeHuman(T, new HumanOpts { Robe = 0xe8fbff, Trim = 0x59d6ff, HairCol = 0x14181f, Style = Hair.Twinbun, Sleeve = 0xcdeeff });
                        Build.GlowSprite(T, 0xb388ff, 1.5f, new Vector3(0, 0.8f, 0), 0.2f);
                        var th = Build.Node("throne", T, Vector3.zero);
                        for (int i = 0; i < 8; i++) { float a = i / 8f * Mathf.PI * 2f; var p = Build.Part(th.transform, Build.Sphere, Mats.Lit(i % 2 == 1 ? 0xd1b3ffu : 0xb388ffu, 0, 0.5f, 0x4a2a8a, 0.4f), new Vector3(Mathf.Cos(a) * 0.3f, 0.02f, Mathf.Sin(a) * 0.3f), new Vector3(0.36f, 0.1f, 0.2f)); p.transform.localRotation = Quaternion.Euler(0, -a * Mathf.Rad2Deg, 20); }
                        var orb = Build.GlowBall(T, 0x9fe8ff, 0.13f, new Vector3(0, 1.35f, 0.32f), 0.9f); var og = Build.GlowSprite(T, 0x80e8ff, 0.8f, new Vector3(0, 1.35f, 0.32f), 0.7f);
                        rig.Tick = (t, k) => { h.Pose(1, 0.9f + k * 0.3f, 1.5f); h.Pose(-1, 0.9f + k * 0.3f, 1.5f); float s = 1 + k * 0.5f; orb.transform.localScale = Vector3.one * 0.26f * s; og.transform.localScale = Vector3.one * (0.8f * s + k * 0.5f); orb.transform.localPosition = og.transform.localPosition = new Vector3(0, 1.35f + Mathf.Sin(t * 2f) * 0.04f, 0.32f); th.transform.localRotation = Quaternion.Euler(0, t * 17f, 0); };
                        break;
                    }
                case TowerId.Cauldron:
                    {
                        h = MakeHuman(T, new HumanOpts { Robe = 0xc7782f, Trim = 0xffd54f, HairCol = 0xf2f2f2, Style = Hair.Crown, Beard = 0xf5f5f5, Sleeve = 0xe0a04a });
                        Build.GlowSprite(T, 0xff9a50, 1.5f, new Vector3(0, 0.8f, 0), 0.2f);
                        var whisk = Build.Node("whisk", h.HandR, Vector3.zero); Build.Cyl(whisk.transform, 0x4a2f2a, 0.015f, 0.34f, new Vector3(0, 0.1f, 0));
                        for (int i = 0; i < 9; i++) { var c = Build.ConeP(whisk.transform, 0xffffff, 0.012f, 0.34f, new Vector3(0, 0.26f, 0), new Vector3(Mathf.Sin(i * 2f) * 12, 0, (i - 4) * 7)); }
                        var cg = Build.Node("cauldron", T, new Vector3(-0.5f, 1.05f, 0.12f)); cg.transform.localScale = Vector3.one * (0.62f + level * 0.07f);
                        var bronze = Mats.Lit(0x9a6a35, 0.75f, 0.5f); Build.Part(cg.transform, Build.Sphere, bronze, new Vector3(0, 0.1f, 0), new Vector3(0.62f, 0.5f, 0.62f));
                        Build.Part(cg.transform, MeshUtil.Torus(0.28f, 0.04f, 24, 8), Mats.Lit(0xc4934a, 0.85f, 0.6f), new Vector3(0, 0.34f, 0));
                        for (int i = 0; i < 3; i++) { float a = i / 3f * Mathf.PI * 2f + 0.5f; Build.Cyl(cg.transform, 0x9a6a35, 0.05f, 0.22f, new Vector3(Mathf.Cos(a) * 0.2f, -0.18f, Mathf.Sin(a) * 0.2f), new Vector3(Mathf.Sin(a) * 14, 0, -Mathf.Cos(a) * 14), 0.7f); }
                        var fire = Build.Node("fire", cg.transform, new Vector3(0, 0.36f, 0)); var fl = new List<Transform>();
                        uint[] fc = { 0xffa726, 0xff7043, 0xffd54f }; float[] fh = { 0.5f, 0.38f, 0.34f }; float[] fx = { 0, 0.1f, -0.09f }; float[] fz = { 0, 0.05f, -0.04f };
                        for (int i = 0; i < 3; i++) { var f = Build.Part(fire.transform, MeshUtil.Cone(0.12f, fh[i], 10), Mats.GlowFlat(), new Vector3(fx[i], 0, fz[i]), Vector3.one, default, false); var pb = new MaterialPropertyBlock(); Mats.Tint(pb, Mats.C(fc[i], 0.9f)); f.GetComponent<Renderer>().SetPropertyBlock(pb); fl.Add(f.transform); }
                        var fgs = Build.GlowSprite(fire.transform, 0xff8a40, 1.6f, new Vector3(0, 0.3f, 0), 0.8f);
                        rig.Tick = (t, k) => { h.Pose(1, 0.9f + Mathf.Sin(t * 2f) * 0.1f, 0.6f); h.Pose(-1, 1.2f + k * 0.7f, 0.9f); cg.transform.localPosition = new Vector3(-0.5f, 1.05f + Mathf.Sin(t * 1.8f) * 0.05f + k * 0.1f, 0.12f); for (int i = 0; i < fl.Count; i++) { fl[i].localScale = new Vector3(1, 1 + Mathf.Sin(t * 9 + i * 2) * 0.18f + k * 0.7f, 1); } fgs.transform.localScale = Vector3.one * (1.6f + k * 0.9f); };
                        break;
                    }
                default:
                    {
                        h = MakeHuman(T, new HumanOpts { Robe = 0x2f5d4a, Trim = 0xe8c25a, HairCol = 0x14181f, Style = Hair.Topknot, Seated = true, Sleeve = 0x3d7a61, Beard = 0x1b1b1b });
                        h.Root.transform.localPosition = new Vector3(0, 0.12f, 0); Build.GlowSprite(T, def.Color, 1.7f, new Vector3(0, 0.7f, 0), 0.2f);
                        var plate = Build.Part(T, MeshUtil.Disc(0.34f), Mats.Textured(YinYang(), "yinyang", 0.2f, 0.5f), new Vector3(0, 0.02f, 0), Vector3.one);
                        var ring = Build.Node("bagua", T, new Vector3(0, 0.55f, 0));
                        for (int i = 0; i < 8; i++) { float a = i / 8f * Mathf.PI * 2f; var b = Build.Box(ring.transform, 0x2b2f3a, new Vector3(0.17f, 0.07f, 0.06f), new Vector3(Mathf.Sin(a) * 0.5f, 0, Mathf.Cos(a) * 0.5f)); b.transform.localRotation = Quaternion.Euler(0, a * Mathf.Rad2Deg, 0); Build.Part(b.transform, Build.Cube, Mats.GlowFlat(), new Vector3(0, 0.55f, 0), new Vector3(1.05f, 0.3f, 1.05f), default, false); Build.SetAlpha(b.transform.GetChild(0).gameObject, def.Color, 0.9f); }
                        var halo = Build.Node("halo", T, new Vector3(0, 0.95f, -0.12f)); Build.Part(halo.transform, MeshUtil.Torus(0.3f, 0.014f, 40, 6), Mats.GlowFlat(), Vector3.zero, Vector3.one, new Vector3(90, 0, 0), false); Build.SetAlpha(halo.transform.GetChild(0).gameObject, 0xfff2a8, 0.95f);
                        var beam = Build.Part(T, MeshUtil.Lathe("beam", new[] { (0.16f, 0.35f), (0.05f, 1.65f) }, 14), Mats.GlowFlat(), Vector3.zero, Vector3.one, default, false); Build.SetAlpha(beam, def.Color, 0.18f);
                        var lev = h.Root.transform;
                        rig.Tick = (t, k) => { h.Pose(1, 0.95f, 0.05f); h.Pose(-1, 0.95f, 0.05f); h.Head.transform.localRotation = Quaternion.Euler(8, 0, 0); lev.localPosition = new Vector3(0, 0.12f + Mathf.Sin(t * 1.6f) * 0.035f, 0); ring.transform.localRotation = Quaternion.Euler(0, t * 46f, 0); plate.transform.localRotation = Quaternion.Euler(0, -t * 34f, 0); float s = 1 + Mathf.Sin(t * 3f) * 0.12f + k * 0.4f; beam.transform.localScale = new Vector3(s, 1, s); };
                        break;
                    }
            }
            if (level >= 1 && id != TowerId.Array) { var ha = Build.Node("halo", T, new Vector3(0, 1.15f, -0.14f)); Build.Part(ha.transform, MeshUtil.Torus(0.2f, 0.012f, 32, 6), Mats.GlowFlat(), Vector3.zero, Vector3.one, new Vector3(90, 0, 0), false); Build.SetAlpha(ha.transform.GetChild(0).gameObject, 0xfff2a8, 0.9f); }
            if (level >= 2) Build.GlowSprite(T, def.Color, 2.0f, new Vector3(0, 0.9f, 0), 0.12f);
            return rig;
        }

        static Texture2D yy;
        static Texture2D YinYang()
        {
            if (yy != null) return yy; const int N = 128; yy = new Texture2D(N, N, TextureFormat.RGBA32, true);
            for (int y = 0; y < N; y++) for (int x = 0; x < N; x++)
                {
                    float px = (x + 0.5f) / N * 2f - 1f, py = (y + 0.5f) / N * 2f - 1f; float r = Mathf.Sqrt(px * px + py * py); bool dark;
                    if (r > 1f) { yy.SetPixel(x, y, new Color(0, 0, 0, 0)); continue; }
                    float d1 = Mathf.Sqrt(px * px + (py - 0.5f) * (py - 0.5f)), d2 = Mathf.Sqrt(px * px + (py + 0.5f) * (py + 0.5f));
                    if (d1 < 0.5f) dark = d1 < 0.15f ? false : false; else if (d2 < 0.5f) dark = true; else dark = px > 0;
                    if (d1 < 0.5f) dark = d1 < 0.15f ? true : false; if (d2 < 0.5f) dark = d2 < 0.15f ? false : true;
                    yy.SetPixel(x, y, dark ? new Color(0.1f, 0.16f, 0.13f, 1) : new Color(0.91f, 1f, 0.94f, 1));
                }
            yy.Apply(); return yy;
        }

        // ---------- inimigos ----------
        public static Rig MakeEnemy(EnemyId id)
        {
            var rig = new Rig(); var root = Build.Node("enemy", null, Vector3.zero); rig.Root = root; var body = Build.Node("body", root.transform, Vector3.zero).transform;
            switch (id)
            {
                case EnemyId.Fox:
                    {
                        var org = Mats.Lit(0xf08a2e, 0, 0.3f); var white = Mats.Lit(0xfff3e0, 0, 0.3f);
                        Build.Part(body, Build.Sphere, org, new Vector3(0, 0.26f, 0), new Vector3(0.35f, 0.38f, 0.6f));
                        Build.Part(body, Build.Sphere, org, new Vector3(0, 0.36f, 0.3f), Vector3.one * 0.28f); Build.Part(body, MeshUtil.Cone(0.06f, 0.16f, 8), white, new Vector3(0, 0.31f, 0.4f), Vector3.one, new Vector3(90, 0, 0));
                        for (int s = -1; s <= 1; s += 2) { Build.ConeP(body, 0xf08a2e, 0.05f, 0.14f, new Vector3(s * 0.08f, 0.47f, 0.27f), new Vector3(0, 0, -s * 12)); Build.Ball(body, 0x111111, 0.022f, new Vector3(s * 0.07f, 0.38f, 0.42f)); }
                        var tails = new List<Transform>();
                        for (int i = -1; i <= 1; i++) { var t = Build.Part(body, Build.Sphere, i == 0 ? white : org, new Vector3(i * 0.1f, 0.34f + (i == 0 ? 0 : 0.05f), -0.34f), new Vector3(0.2f, 0.22f, 0.45f)); t.transform.localRotation = Quaternion.Euler(0, i * 25, 0); tails.Add(t.transform); if (i != 0) Build.GlowBall(body, 0x7fd6ff, 0.045f, new Vector3(i * 0.17f, 0.4f, -0.52f), 0.9f); }
                        var legs = new List<Transform>(); foreach (var (x, z) in new[] { (0.1f, 0.15f), (-0.1f, 0.15f), (0.1f, -0.15f), (-0.1f, -0.15f) }) legs.Add(Build.Cyl(body, 0x5a3a1a, 0.025f, 0.14f, new Vector3(x, 0.07f, z)).transform);
                        rig.Tick = (t, s) => { body.localPosition = new Vector3(0, Mathf.Abs(Mathf.Sin(t * 14 + s)) * 0.08f, 0); for (int i = 0; i < tails.Count; i++) tails[i].localRotation = Quaternion.Euler(0, (i - 1) * 25 + Mathf.Sin(t * 12 + s + i) * 14, 0); for (int i = 0; i < legs.Count; i++) legs[i].localRotation = Quaternion.Euler(Mathf.Sin(t * 16 + s + i * 1.6f) * 40, 0, 0); };
                        break;
                    }
                case EnemyId.Wolf:
                    {
                        var gray = Mats.Lit(0x8b97a0, 0, 0.25f); var dark = Mats.Lit(0x5b6770, 0, 0.25f);
                        Build.Part(body, Build.Sphere, gray, new Vector3(0, 0.32f, 0), new Vector3(0.42f, 0.46f, 0.78f));
                        Build.Part(body, Build.Sphere, gray, new Vector3(0, 0.4f, 0.4f), Vector3.one * 0.34f); Build.Part(body, MeshUtil.Cone(0.08f, 0.22f, 8), dark, new Vector3(0, 0.36f, 0.56f), Vector3.one, new Vector3(90, 0, 0));
                        for (int s = -1; s <= 1; s += 2) { Build.ConeP(body, 0x5b6770, 0.06f, 0.18f, new Vector3(s * 0.1f, 0.56f, 0.32f)); Build.GlowBall(body, 0xff1744, 0.03f, new Vector3(s * 0.08f, 0.46f, 0.5f)); }
                        Build.ConeP(body, 0x5b6770, 0.08f, 0.38f, new Vector3(0, 0.36f, -0.4f), new Vector3(-120, 0, 0));
                        var legs = new List<Transform>(); foreach (var (x, z) in new[] { (0.12f, 0.2f), (-0.12f, 0.2f), (0.12f, -0.2f), (-0.12f, -0.2f) }) legs.Add(Build.Cyl(body, 0x5b6770, 0.035f, 0.22f, new Vector3(x, 0.1f, z)).transform);
                        rig.Tick = (t, s) => { body.localPosition = new Vector3(0, Mathf.Abs(Mathf.Sin(t * 9 + s)) * 0.06f, 0); for (int i = 0; i < legs.Count; i++) legs[i].localRotation = Quaternion.Euler(Mathf.Sin(t * 11 + s + i * 1.6f) * 35, 0, 0); };
                        break;
                    }
                case EnemyId.Jiangshi:
                    {
                        var j = MakeHuman(body, new HumanOpts { Robe = 0x1f4a5c, Trim = 0xffd54f, HairCol = 0x15181d, Style = Hair.Official, Skin = 0xbfe0c4, LongHair = false, Eye = 0xff5252 });
                        j.Root.transform.localScale = Vector3.one * 0.82f; j.Pose(1, 1.5f, 0.05f); j.Pose(-1, 1.5f, 0.05f);
                        Build.Box(j.Head.transform, 0xf7e08a, new Vector3(0.1f, 0.16f, 0.01f), new Vector3(0, 0.04f, 0.125f)); Build.Box(j.Head.transform, 0xc62828, new Vector3(0.04f, 0.1f, 0.012f), new Vector3(0, 0.04f, 0.13f));
                        rig.Tick = (t, s) => { float hop = Mathf.Abs(Mathf.Sin(t * 4.2f + s)); body.localPosition = new Vector3(0, hop * 0.34f, 0); body.localRotation = Quaternion.Euler(8 + Mathf.Sin(t * 4.2f + s) * 4, 0, 0); };
                        break;
                    }
                case EnemyId.Wraith:
                    {
                        var m = Mats.Lit(0x9575cd, 0, 0.6f, 0x4a2a9a, 0.9f);
                        Build.Part(body, Build.Sphere, m, new Vector3(0, 0.62f, 0), Vector3.one * 0.44f); var tail = Build.ConeP(body, 0x9575cd, 0.22f, 0.6f, new Vector3(0, 0.34f, -0.12f), new Vector3(-100, 0, 0)); tail.GetComponent<Renderer>().sharedMaterial = m;
                        for (int s = -1; s <= 1; s += 2) Build.GlowBall(body, 0xffffff, 0.04f, new Vector3(s * 0.09f, 0.66f, 0.18f));
                        Build.GlowSprite(body, 0xb388ff, 1.2f, new Vector3(0, 0.55f, 0), 0.4f);
                        rig.Tick = (t, s) => { body.localPosition = new Vector3(0, 0.18f + Mathf.Sin(t * 3 + s) * 0.08f, 0); tail.transform.localRotation = Quaternion.Euler(-100 + Mathf.Sin(t * 5 + s) * 14, 0, 0); };
                        break;
                    }
                default:
                    {
                        var b = MakeHuman(body, new HumanOpts { Robe = 0x5a1010, Trim = 0xffb300, HairCol = 0x1a0a0a, Style = Hair.Horned, Skin = 0xb85a4a, Eye = 0xffeb3b, Sleeve = 0x7a1818, Beard = 0x1a0a0a, Emissive = 0x330000, Emi = 0.6f });
                        b.Root.transform.localScale = Vector3.one * 1.45f; b.Pose(1, 0.5f, 0.5f); b.Pose(-1, 0.5f, 0.5f);
                        for (int s = -1; s <= 1; s += 2) { Build.ConeP(body, 0xeceff1, 0.09f, 0.38f, new Vector3(s * 0.36f, 1.5f, 0), new Vector3(0, 0, -s * 50)); var pl = Build.Ball(body, 0xffb300, 0.14f, new Vector3(s * 0.3f, 1.32f, 0), new Vector3(1, 0.6f, 1)); pl.GetComponent<Renderer>().sharedMaterial = Mats.Lit(0xffb300, 0.8f, 0.6f); }
                        Build.Box(body, 0xb0bec5, new Vector3(0.03f, 0.95f, 0.09f), new Vector3(0.62f, 0.9f, 0.3f), default, 0.9f);
                        var cape = Build.Box(body, 0x7a0f0f, new Vector3(0.7f, 1.0f, 0.03f), new Vector3(0, 0.75f, -0.4f));
                        var aura = Build.Part(root.transform, MeshUtil.Ring(0.7f, 0.95f, 48), Mats.GlowFlat(), new Vector3(0, 0.03f, 0), Vector3.one, default, false); Build.SetAlpha(aura, 0xff3d3d, 0.5f);
                        Build.GlowSprite(body, 0xff5252, 2.6f, new Vector3(0, 1.0f, 0), 0.3f);
                        rig.Tick = (t, s) => { body.localPosition = new Vector3(0, Mathf.Abs(Mathf.Sin(t * 2.2f + s)) * 0.08f, 0); float k = 1 + Mathf.Sin(t * 3) * 0.08f; aura.transform.localScale = new Vector3(k, 1, k); b.Pose(1, 0.5f + Mathf.Sin(t * 2.2f + s) * 0.35f, 0.5f); cape.transform.localRotation = Quaternion.Euler(Mathf.Sin(t * 4) * 6, 0, 0); };
                        break;
                    }
            }
            return rig;
        }
    }
}
