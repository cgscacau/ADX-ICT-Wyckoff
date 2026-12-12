// Malhas procedurais suaves (robe torneada, cone, toro, anel) e materiais em cache.
using System.Collections.Generic;
using UnityEngine;

namespace Xianxia.Game
{
    public static class MeshUtil
    {
        static readonly Dictionary<string, Mesh> cache = new Dictionary<string, Mesh>();

        /// <summary>Sólido de revolução em torno de Y. pts = (raio, altura) de baixo para cima.</summary>
        public static Mesh Lathe(string key, (float r, float y)[] pts, int seg = 20)
        {
            if (cache.TryGetValue(key, out var m)) return m;
            int rows = pts.Length; var v = new Vector3[(seg + 1) * rows]; var uv = new Vector2[v.Length]; var tri = new List<int>();
            for (int j = 0; j < rows; j++)
                for (int i = 0; i <= seg; i++)
                {
                    float a = i / (float)seg * Mathf.PI * 2f;
                    v[j * (seg + 1) + i] = new Vector3(Mathf.Cos(a) * pts[j].r, pts[j].y, Mathf.Sin(a) * pts[j].r);
                    uv[j * (seg + 1) + i] = new Vector2(i / (float)seg, j / (float)(rows - 1));
                }
            for (int j = 0; j < rows - 1; j++)
                for (int i = 0; i < seg; i++)
                {
                    int a = j * (seg + 1) + i, b = a + 1, c = a + seg + 1, d = c + 1;
                    tri.Add(a); tri.Add(c); tri.Add(b); tri.Add(b); tri.Add(c); tri.Add(d);
                }
            m = new Mesh { name = key, vertices = v, uv = uv, triangles = tri.ToArray() };
            m.RecalculateNormals(); m.RecalculateBounds(); cache[key] = m; return m;
        }

        /// <summary>Cone com ápice em +Y e base em y=0 (centro da base na origem).</summary>
        public static Mesh Cone(float r, float h, int seg = 12) =>
            Lathe($"cone{r},{h},{seg}", new[] { (r, 0f), (r * 0.999f, 0.0001f), (0.0005f, h) }, seg);

        public static Mesh Torus(float R, float r, int seg = 28, int tube = 8)
        {
            string key = $"tor{R},{r},{seg},{tube}"; if (cache.TryGetValue(key, out var m)) return m;
            var v = new List<Vector3>(); var tri = new List<int>(); var uv = new List<Vector2>();
            for (int i = 0; i <= seg; i++)
                for (int j = 0; j <= tube; j++)
                {
                    float u = i / (float)seg * Mathf.PI * 2f, w = j / (float)tube * Mathf.PI * 2f;
                    v.Add(new Vector3((R + r * Mathf.Cos(w)) * Mathf.Cos(u), r * Mathf.Sin(w), (R + r * Mathf.Cos(w)) * Mathf.Sin(u))); uv.Add(new Vector2(i / (float)seg, j / (float)tube));
                }
            for (int i = 0; i < seg; i++)
                for (int j = 0; j < tube; j++)
                {
                    int a = i * (tube + 1) + j, b = a + tube + 1;
                    tri.Add(a); tri.Add(a + 1); tri.Add(b); tri.Add(b); tri.Add(a + 1); tri.Add(b + 1);
                }
            m = new Mesh { name = key, vertices = v.ToArray(), uv = uv.ToArray(), triangles = tri.ToArray() }; m.RecalculateNormals(); cache[key] = m; return m;
        }

        /// <summary>Anel plano (no plano XZ, normal +Y).</summary>
        public static Mesh Ring(float inner, float outer, int seg = 64)
        {
            string key = $"ring{inner},{outer},{seg}"; if (cache.TryGetValue(key, out var m)) return m;
            var v = new Vector3[(seg + 1) * 2]; var tri = new List<int>();
            for (int i = 0; i <= seg; i++) { float a = i / (float)seg * Mathf.PI * 2f; v[i * 2] = new Vector3(Mathf.Cos(a) * inner, 0, Mathf.Sin(a) * inner); v[i * 2 + 1] = new Vector3(Mathf.Cos(a) * outer, 0, Mathf.Sin(a) * outer); }
            for (int i = 0; i < seg; i++) { int a = i * 2; tri.Add(a); tri.Add(a + 1); tri.Add(a + 2); tri.Add(a + 1); tri.Add(a + 3); tri.Add(a + 2); tri.Add(a); tri.Add(a + 2); tri.Add(a + 1); tri.Add(a + 1); tri.Add(a + 2); tri.Add(a + 3); }
            m = new Mesh { name = key, vertices = v, triangles = tri.ToArray() }; m.RecalculateNormals(); cache[key] = m; return m;
        }

        public static Mesh Disc(float r, int seg = 48)
        {
            string key = $"disc{r},{seg}"; if (cache.TryGetValue(key, out var m)) return m;
            var v = new List<Vector3> { Vector3.zero }; var uv = new List<Vector2> { new Vector2(0.5f, 0.5f) }; var tri = new List<int>();
            for (int i = 0; i <= seg; i++) { float a = i / (float)seg * Mathf.PI * 2f; v.Add(new Vector3(Mathf.Cos(a) * r, 0, Mathf.Sin(a) * r)); uv.Add(new Vector2(0.5f + Mathf.Cos(a) * 0.5f, 0.5f + Mathf.Sin(a) * 0.5f)); }
            for (int i = 1; i <= seg; i++) { tri.Add(0); tri.Add(i + 1); tri.Add(i); }
            m = new Mesh { name = key, vertices = v.ToArray(), uv = uv.ToArray(), triangles = tri.ToArray() }; m.RecalculateNormals(); cache[key] = m; return m;
        }

        public static Mesh Quad(string key = "quad")
        {
            if (cache.TryGetValue(key, out var m)) return m;
            m = new Mesh { name = key, vertices = new[] { new Vector3(-.5f, -.5f, 0), new Vector3(.5f, -.5f, 0), new Vector3(-.5f, .5f, 0), new Vector3(.5f, .5f, 0) }, uv = new[] { new Vector2(0, 0), new Vector2(1, 0), new Vector2(0, 1), new Vector2(1, 1) }, triangles = new[] { 0, 2, 1, 2, 3, 1 } };
            m.RecalculateNormals(); cache[key] = m; return m;
        }
    }

    public static class Mats
    {
        static readonly Dictionary<string, Material> cache = new Dictionary<string, Material>();
        static Texture2D glowTex;

        public static Color C(uint rgb, float a = 1f) => new Color(((rgb >> 16) & 255) / 255f, ((rgb >> 8) & 255) / 255f, (rgb & 255) / 255f, a);

        static Shader Find(params string[] names) { foreach (var n in names) { var s = Shader.Find(n); if (s != null) return s; } return Shader.Find("Sprites/Default"); }
        static void SetColor(Material m, Color c) { if (m.HasProperty("_BaseColor")) m.SetColor("_BaseColor", c); if (m.HasProperty("_Color")) m.SetColor("_Color", c); }

        /// <summary>Material opaco (PBR). Usa o modelo gerado pelo menu Xianxia (Resources/Materials/XLit) se existir.</summary>
        public static Material Lit(uint rgb, float metal = 0f, float smooth = 0.35f, uint emissive = 0, float emi = 0f)
        {
            string key = $"lit{rgb}-{metal}-{smooth}-{emissive}-{emi}"; if (cache.TryGetValue(key, out var m)) return m;
            var tpl = Resources.Load<Material>("Materials/XLit");
            m = tpl != null ? new Material(tpl) : new Material(Find("Universal Render Pipeline/Lit", "Standard"));
            SetColor(m, C(rgb)); if (m.HasProperty("_Metallic")) m.SetFloat("_Metallic", metal); if (m.HasProperty("_Smoothness")) m.SetFloat("_Smoothness", smooth); if (m.HasProperty("_Glossiness")) m.SetFloat("_Glossiness", smooth);
            if (emi > 0f && m.HasProperty("_EmissionColor")) { m.EnableKeyword("_EMISSION"); m.SetColor("_EmissionColor", C(emissive) * emi); }
            cache[key] = m; return m;
        }

        public static Material Textured(Texture tex, string key, float smooth = 0.1f, float emissionK = 0f)
        {
            if (cache.TryGetValue(key, out var m)) return m;
            var tpl = Resources.Load<Material>("Materials/XLit");
            m = tpl != null ? new Material(tpl) : new Material(Find("Universal Render Pipeline/Lit", "Standard"));
            SetColor(m, Color.white); if (m.HasProperty("_BaseMap")) m.SetTexture("_BaseMap", tex); if (m.HasProperty("_MainTex")) m.SetTexture("_MainTex", tex);
            if (m.HasProperty("_Smoothness")) m.SetFloat("_Smoothness", smooth); if (m.HasProperty("_Glossiness")) m.SetFloat("_Glossiness", smooth);
            if (emissionK > 0f && m.HasProperty("_EmissionMap")) { m.EnableKeyword("_EMISSION"); m.SetTexture("_EmissionMap", tex); m.SetColor("_EmissionColor", Color.white * emissionK); }
            cache[key] = m; return m;
        }

        public static Texture2D GlowTexture()
        {
            if (glowTex != null) return glowTex;
            const int N = 64; glowTex = new Texture2D(N, N, TextureFormat.RGBA32, false) { wrapMode = TextureWrapMode.Clamp, name = "glow" };
            for (int y = 0; y < N; y++) for (int x = 0; x < N; x++)
                {
                    float d = Vector2.Distance(new Vector2(x, y), new Vector2(N / 2f - .5f, N / 2f - .5f)) / (N / 2f); float a = Mathf.Clamp01(1f - d); a = a * a * (3f - 2f * a);
                    glowTex.SetPixel(x, y, new Color(1, 1, 1, a));
                }
            glowTex.Apply(); return glowTex;
        }

        /// <summary>Material aditivo sem iluminação para brilhos/raios. Cor via MaterialPropertyBlock (_BaseColor/_Color/_TintColor).</summary>
        public static Material Glow()
        {
            if (cache.TryGetValue("glow", out var m)) return m;
            var tpl = Resources.Load<Material>("Materials/XGlow");
            if (tpl != null) m = new Material(tpl);
            else
            {
                m = new Material(Find("Legacy Shaders/Particles/Additive", "Universal Render Pipeline/Particles/Unlit", "Sprites/Default"));
                if (m.HasProperty("_Surface")) { m.SetFloat("_Surface", 1); m.SetFloat("_Blend", 2); m.SetFloat("_SrcBlend", 1); m.SetFloat("_DstBlend", 1); m.SetFloat("_ZWrite", 0); m.EnableKeyword("_SURFACE_TYPE_TRANSPARENT"); m.renderQueue = 3000; }
            }
            if (m.HasProperty("_BaseMap")) m.SetTexture("_BaseMap", GlowTexture()); if (m.HasProperty("_MainTex")) m.SetTexture("_MainTex", GlowTexture());
            cache["glow"] = m; return m;
        }

        /// <summary>Material plano sem iluminação (barras de vida, marcadores). Cor via MaterialPropertyBlock.</summary>
        public static Material Flat()
        {
            if (cache.TryGetValue("flat", out var m)) return m;
            m = new Material(Find("Sprites/Default", "Universal Render Pipeline/Unlit")); cache["flat"] = m; return m;
        }

        /// <summary>Material aditivo sem textura (para anéis, raios).</summary>
        public static Material GlowFlat()
        {
            if (cache.TryGetValue("glowflat", out var m)) return m;
            m = new Material(Glow()); if (m.HasProperty("_BaseMap")) m.SetTexture("_BaseMap", Texture2D.whiteTexture); if (m.HasProperty("_MainTex")) m.SetTexture("_MainTex", Texture2D.whiteTexture);
            cache["glowflat"] = m; return m;
        }

        static readonly int idBase = Shader.PropertyToID("_BaseColor"), idCol = Shader.PropertyToID("_Color"), idTint = Shader.PropertyToID("_TintColor");
        public static void Tint(MaterialPropertyBlock pb, Color c) { pb.SetColor(idBase, c); pb.SetColor(idCol, c); pb.SetColor(idTint, c * 0.5f); }
    }
}
