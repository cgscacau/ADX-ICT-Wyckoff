// Cenário 3D: câmera, luz, chão (mapa pintado ou procedural), trilha, decoração, portal/cristal, espaços de construção.
using System.Collections.Generic;
using UnityEngine;
using Xianxia.Core;

namespace Xianxia.Game
{
    public sealed class World
    {
        public const float TileM = 1f; // 1 tile = 1 metro; sim px/64 -> metros
        public static Vector3 P(double px, double py, float y = 0f) => new Vector3((float)(px / Data.TILE), y, (float)(Data.ROWS - py / Data.TILE));
        public static Vector3 TileCenter(int c, int r, float y = 0f) => new Vector3(c + 0.5f, y, Data.ROWS - (r + 0.5f));

        public GameObject Root; public Camera Cam; public Light Sun; readonly Sim sim; readonly System.Random rnd;
        readonly List<(GameObject go, int c, int r)> slots = new List<(GameObject, int, int)>();
        Vector3 target = new Vector3(Data.COLS / 2f, 0, Data.ROWS / 2f); float elev = 66f * Mathf.Deg2Rad, fov = 27f; float dist = 20f;
        public GameObject Marker, RangeDisc, RangeRing; public GameObject Crystal, Portal;

        public World(Sim sim)
        {
            this.sim = sim; rnd = new System.Random(sim.Level.DecorSeed * 7 + 3); Root = new GameObject("World");
            BuildLighting(); BuildGround(); BuildDecor(); BuildScenery(); BuildPortals(); BuildSlots(); BuildMarkers();
        }

        void BuildLighting()
        {
            int id = sim.Level.Id; uint[] sky = { 0x1b2a3f, 0x1c1834, 0x3a1f1c }, sun = { 0xfff0d0, 0xd8d0ff, 0xffd2a8 }, amb = { 0x9ec9ff, 0xb9a8ff, 0xffb089 };
            var cgo = new GameObject("MainCamera") { tag = "MainCamera" }; cgo.transform.SetParent(Root.transform); Cam = cgo.AddComponent<Camera>(); cgo.AddComponent<AudioListener>();
            Cam.clearFlags = CameraClearFlags.SolidColor; Cam.backgroundColor = Mats.C(sky[id - 1]); Cam.fieldOfView = fov; Cam.nearClipPlane = 0.3f; Cam.farClipPlane = 150f;
            RenderSettings.fog = true; RenderSettings.fogMode = FogMode.Linear; RenderSettings.fogColor = Mats.C(sky[id - 1]); RenderSettings.fogStartDistance = 38; RenderSettings.fogEndDistance = 95;
            RenderSettings.ambientMode = UnityEngine.Rendering.AmbientMode.Flat; RenderSettings.ambientLight = Mats.C(amb[id - 1]) * 0.55f;
            var lg = new GameObject("Sun"); lg.transform.SetParent(Root.transform); Sun = lg.AddComponent<Light>(); Sun.type = LightType.Directional; Sun.color = Mats.C(sun[id - 1]); Sun.intensity = 1.5f;
            Sun.shadows = LightShadows.Soft; Sun.shadowStrength = 0.8f; lg.transform.rotation = Quaternion.Euler(52, 38, 0); QualitySettings.shadowDistance = 45;
            var rim = new GameObject("Rim").AddComponent<Light>(); rim.transform.SetParent(Root.transform); rim.type = LightType.Directional; rim.color = Mats.C(sim.Level.Theme.Accent); rim.intensity = 0.35f; rim.transform.rotation = Quaternion.Euler(30, -150, 0);
        }

        void BuildGround()
        {
            var tex = Resources.Load<Texture2D>("Maps/map" + sim.Level.Id); bool painted = tex != null;
            if (!painted) tex = ProceduralGround();
            var g = Build.Part(Root.transform, MeshUtil.Quad("groundQuad"), Mats.Textured(tex, "ground" + sim.Level.Id, 0.05f, painted ? 0.55f : 0.15f), new Vector3(Data.COLS / 2f, 0, Data.ROWS / 2f), new Vector3(Data.COLS, Data.ROWS, 1), new Vector3(90, 0, 0));
            g.name = "Ground"; g.GetComponent<Renderer>().receiveShadows = true; g.GetComponent<Renderer>().shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
            var outer = Build.Part(Root.transform, MeshUtil.Quad("outerQuad"), Mats.Lit(Dim(sim.Level.Theme.Ground, 0.9f), 0, 0.1f), new Vector3(Data.COLS / 2f, -0.03f, Data.ROWS / 2f + 6), new Vector3(150, 110, 1), new Vector3(90, 0, 0));
            outer.GetComponent<Renderer>().shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
            if (!painted) // lajes de pedra quando não há mapa pintado
                foreach (var (c, r) in sim.PathTiles)
                {
                    if (c < -1 || c > Data.COLS || r < -1 || r > Data.ROWS) continue; float v = 0.92f + (float)rnd.NextDouble() * 0.16f;
                    Build.Box(Root.transform, Dim(sim.Level.Theme.Path, v), new Vector3(0.98f, 0.12f, 0.98f), TileCenter(c, r, 0.06f));
                }
        }
        static uint Dim(uint rgb, float k) { uint r = (uint)Mathf.Clamp(((rgb >> 16) & 255) * k, 0, 255), g = (uint)Mathf.Clamp(((rgb >> 8) & 255) * k, 0, 255), b = (uint)Mathf.Clamp((rgb & 255) * k, 0, 255); return (r << 16) | (g << 8) | b; }

        Texture2D ProceduralGround()
        {
            const int PX = 24; var t = new Texture2D(Data.COLS * PX, Data.ROWS * PX, TextureFormat.RGBA32, true) { wrapMode = TextureWrapMode.Clamp }; t.anisoLevel = 8;
            var th = sim.Level.Theme; var px = new Color[t.width * t.height];
            for (int y = 0; y < t.height; y++) for (int x = 0; x < t.width; x++)
                {
                    int c = x / PX, r = Data.ROWS - 1 - y / PX; var col = Mats.C(((c + r) & 1) == 0 ? th.Ground : th.Ground2) * 1.7f; float n = Mathf.PerlinNoise(x * 0.09f, y * 0.09f) * 0.25f + 0.88f;
                    bool path = sim.PathTiles.Contains((c, r)); if (path) col = Mats.C(th.Path) * (0.9f + n * 0.2f); else col *= n; col.a = 1; px[y * t.width + x] = col;
                }
            t.SetPixels(px); t.Apply(true); return t;
        }

        void BuildDecor()
        {
            foreach (var kv in sim.Decor)
            {
                var (c, r) = kv.Key; var p = TileCenter(c, r); var g = new GameObject("decor"); g.transform.SetParent(Root.transform); g.transform.position = p; g.transform.rotation = Quaternion.Euler(0, (float)rnd.NextDouble() * 360, 0);
                float s = 0.85f + (float)rnd.NextDouble() * 0.4f;
                switch (kv.Value) { case 0: Pine(g.transform, s); break; case 1: Rock(g.transform, s); break; default: Bamboo(g.transform, s); break; }
            }
        }
        void Pine(Transform p, float s)
        {
            Build.Cyl(p, 0x5d4037, 0.07f, 0.4f * s, new Vector3(0, 0.2f * s, 0));
            float[] rr = { 0.46f, 0.36f, 0.26f }, hh = { 0.55f, 0.5f, 0.45f }, yy = { 0.4f, 0.72f, 1.0f };
            for (int i = 0; i < 3; i++) Build.ConeP(p, i % 2 == 1 ? 0x2a7a4bu : 0x1f6a40u, rr[i] * s, hh[i] * s, new Vector3(0, yy[i] * s, 0), default, 0.15f);
        }
        void Rock(Transform p, float s)
        {
            var a = Build.Ball(p, 0x8d98a3, 0.34f * s, new Vector3(0, 0.2f * s, 0), new Vector3(1.2f, 0.8f, 1f), 0.1f); a.transform.localRotation = Quaternion.Euler(0, 30, 8);
            Build.Ball(p, 0x6f7a85, 0.2f * s, new Vector3(0.3f * s, 0.12f * s, 0.15f * s), new Vector3(1.1f, 0.8f, 1f), 0.1f);
        }
        void Bamboo(Transform p, float s) { for (int i = 0; i < 4; i++) Build.Cyl(p, 0x7cb342, 0.035f, (0.9f + (float)rnd.NextDouble() * 0.5f) * s, new Vector3(((float)rnd.NextDouble() - 0.5f) * 0.4f, 0.55f * s, ((float)rnd.NextDouble() - 0.5f) * 0.4f), new Vector3(((float)rnd.NextDouble() - 0.5f) * 8, 0, ((float)rnd.NextDouble() - 0.5f) * 8)); }

        void BuildScenery()
        {
            for (int i = 0; i < 70; i++)
            {
                float x = -4 + (float)rnd.NextDouble() * 26, z = -3 + (float)rnd.NextDouble() * 15;
                if (x > -0.6f && x < Data.COLS + 0.6f && z > -0.6f && z < Data.ROWS + 0.6f) continue;
                var g = new GameObject("scenery"); g.transform.SetParent(Root.transform); g.transform.position = new Vector3(x, -0.02f, z); g.transform.rotation = Quaternion.Euler(0, (float)rnd.NextDouble() * 360, 0);
                if (rnd.NextDouble() < 0.7) Pine(g.transform, 1.3f + (float)rnd.NextDouble() * 0.7f); else Rock(g.transform, 1.5f + (float)rnd.NextDouble());
            }
            for (int i = 0; i < 9; i++) // montanhas distantes
            {
                float x = -12 + i * 4.5f + (float)rnd.NextDouble() * 2, z = Data.ROWS + 12 + (float)rnd.NextDouble() * 6; var m = Build.ConeP(Root.transform, Dim(sim.Level.Theme.Ground2, 1.8f), 5 + (float)rnd.NextDouble() * 3, 7 + (float)rnd.NextDouble() * 6, new Vector3(x, -0.5f, z), default, 0.05f);
                m.GetComponent<Renderer>().shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
            }
        }

        void BuildPortals()
        {
            var a = sim.PathPts[0]; var b = sim.PathPts[sim.PathPts.Count - 1];
            var ps = P(a.x + Data.TILE * 0.5, a.y, 0.9f); Portal = Build.Node("portal", Root.transform, ps);
            Build.Part(Portal.transform, MeshUtil.Torus(0.55f, 0.07f, 32, 8), Mats.Lit(0xff2e63, 0.2f, 0.5f, 0xff2e63, 1.5f), Vector3.zero, Vector3.one, new Vector3(70, 0, 0));
            Build.GlowSprite(Portal.transform, 0xff2e63, 2.0f, Vector3.zero, 0.6f);
            var pe = P(b.x - Data.TILE * 0.5, b.y, 0.55f); Crystal = Build.Node("crystal", Root.transform, pe);
            Build.Part(Crystal.transform, Build.Sphere, Mats.Lit(0x7fe8ff, 0.1f, 0.9f, 0x3ad0ff, 1.4f), Vector3.zero, new Vector3(0.45f, 0.75f, 0.45f), new Vector3(0, 45, 0));
            Build.GlowSprite(Crystal.transform, 0x7fe8ff, 2.2f, Vector3.zero, 0.55f);
        }

        Texture2D hexTex;
        void BuildSlots()
        {
            const int N = 128; hexTex = new Texture2D(N, N, TextureFormat.RGBA32, true) { wrapMode = TextureWrapMode.Clamp };
            for (int y = 0; y < N; y++) for (int x = 0; x < N; x++)
                {
                    float px = (x + 0.5f) / N * 2 - 1, py = (y + 0.5f) / N * 2 - 1; float ax = Mathf.Abs(px), ay = Mathf.Abs(py);
                    float hex = Mathf.Max(ax * 0.866f + ay * 0.5f, ay); // distância hexagonal
                    float edge = Mathf.Abs(hex - 0.88f) < 0.05f ? 1f : 0f; float fill = hex < 0.88f ? 0.14f : 0f;
                    float plus = ((ax < 0.1f && ay < 0.5f) || (ay < 0.1f && ax < 0.5f)) ? 0.95f : 0f;
                    float a = Mathf.Max(edge * 0.95f, Mathf.Max(fill, plus)); t(x, y, new Color(1f, 0.85f, 0.35f, a));
                }
            hexTex.Apply(true);
            void t(int x, int y, Color c) => hexTex.SetPixel(x, y, c);
            var m = new Material(Mats.Glow()); if (m.HasProperty("_BaseMap")) m.SetTexture("_BaseMap", hexTex); if (m.HasProperty("_MainTex")) m.SetTexture("_MainTex", hexTex);
            for (int r = 0; r < Data.ROWS; r++) for (int c = 0; c < Data.COLS; c++)
                {
                    if (!sim.CanBuild(c, r)) continue; bool near = false;
                    for (int dc = -1; dc <= 1; dc++) for (int dr = -1; dr <= 1; dr++) if (sim.PathTiles.Contains((c + dc, r + dr))) near = true;
                    if (!near) continue;
                    var g = Build.Part(Root.transform, MeshUtil.Quad(), m, TileCenter(c, r, 0.05f), Vector3.one * 0.72f, new Vector3(90, 0, 0), false); slots.Add((g, c, r));
                    var pb = new MaterialPropertyBlock(); Mats.Tint(pb, new Color(1, 0.85f, 0.35f, 0.75f)); g.GetComponent<Renderer>().SetPropertyBlock(pb);
                }
        }
        public void UpdateSlots(bool show) { foreach (var (go, c, r) in slots) go.SetActive(show && sim.CanBuild(c, r)); }

        void BuildMarkers()
        {
            Marker = Build.Part(Root.transform, MeshUtil.Disc(0.47f, 4), Mats.GlowFlat(), Vector3.zero, Vector3.one, new Vector3(0, 45, 0), false); Build.SetAlpha(Marker, 0x69f0ae, 0.35f); Marker.SetActive(false);
            RangeDisc = Build.Part(Root.transform, MeshUtil.Disc(1f, 64), Mats.GlowFlat(), Vector3.zero, Vector3.one, default, false); Build.SetAlpha(RangeDisc, 0xffffff, 0.08f); RangeDisc.SetActive(false);
            RangeRing = Build.Part(Root.transform, MeshUtil.Ring(0.975f, 1f, 96), Mats.GlowFlat(), Vector3.zero, Vector3.one, default, false); Build.SetAlpha(RangeRing, 0xffffff, 0.8f); RangeRing.SetActive(false);
        }
        public void ShowRange(Vector3 center, float radius, uint color)
        {
            RangeDisc.SetActive(true); RangeRing.SetActive(true); RangeDisc.transform.position = center + Vector3.up * 0.12f; RangeRing.transform.position = center + Vector3.up * 0.13f;
            RangeDisc.transform.localScale = new Vector3(radius, 1, radius); RangeRing.transform.localScale = new Vector3(radius, 1, radius); Build.SetAlpha(RangeDisc, color, 0.08f); Build.SetAlpha(RangeRing, color, 0.8f);
        }
        public void HideRange() { RangeDisc.SetActive(false); RangeRing.SetActive(false); }

        // ---------- câmera ----------
        /// <summary>Enquadra o tabuleiro dentro de uma área (em pixels, origem no topo-esquerdo) usando Camera.rect.</summary>
        public void Fit(Rect areaTopLeftPx)
        {
            float sw = Screen.width, sh = Screen.height;
            Cam.rect = new Rect(areaTopLeftPx.x / sw, 1f - (areaTopLeftPx.y + areaTopLeftPx.height) / sh, areaTopLeftPx.width / sw, areaTopLeftPx.height / sh);
            Cam.aspect = areaTopLeftPx.width / Mathf.Max(1f, areaTopLeftPx.height);
            float lo = 8, hi = 90; Vector3 dir = new Vector3(0, Mathf.Sin(elev), -Mathf.Cos(elev));
            for (int it = 0; it < 28; it++)
            {
                float mid = (lo + hi) / 2; Cam.transform.position = target + dir * mid; Cam.transform.LookAt(target);
                bool fits = true;
                foreach (var cp in new[] { new Vector3(0, 0, 0), new Vector3(Data.COLS, 0, 0), new Vector3(0, 0, Data.ROWS), new Vector3(Data.COLS, 1.7f, Data.ROWS), new Vector3(0, 1.7f, 0), new Vector3(Data.COLS, 0, Data.ROWS), new Vector3(Data.COLS, 1.7f, 0), new Vector3(0, 1.7f, Data.ROWS) })
                { var v = Cam.WorldToViewportPoint(cp); if (v.x < 0.02f || v.x > 0.98f || v.y < 0.02f || v.y > 0.98f) { fits = false; break; } }
                if (fits) hi = mid; else lo = mid;
            }
            dist = hi * 1.01f; Cam.transform.position = target + dir * dist; Cam.transform.LookAt(target);
        }
        public void ApplyShake(Vector3 offset) { Cam.transform.position = target + new Vector3(0, Mathf.Sin(elev), -Mathf.Cos(elev)) * dist + offset; }

        /// <summary>Converte um ponto de tela (px, origem embaixo-esquerda) em tile; retorna false fora do tabuleiro.</summary>
        public bool Pick(Vector2 screenPx, out int c, out int r)
        {
            c = r = -1; var ray = Cam.ScreenPointToRay(screenPx); var plane = new Plane(Vector3.up, Vector3.zero);
            if (!plane.Raycast(ray, out float e)) return false; var p = ray.GetPoint(e); c = Mathf.FloorToInt(p.x); r = Mathf.FloorToInt(Data.ROWS - p.z);
            return c >= 0 && r >= 0 && c < Data.COLS && r < Data.ROWS;
        }

        public void Destroy() { if (Root != null) Object.Destroy(Root); }
    }
}
