// Efeitos sonoros sintetizados (sem arquivos de áudio): beeps/ruídos gerados em AudioClips.
using System.Collections.Generic;
using UnityEngine;

namespace Xianxia.Game
{
    public sealed class Sfx : MonoBehaviour
    {
        static Sfx inst; AudioSource src; readonly Dictionary<string, AudioClip> clips = new Dictionary<string, AudioClip>();
        public static void Init(GameObject host) { if (inst == null) { inst = host.AddComponent<Sfx>(); inst.src = host.AddComponent<AudioSource>(); inst.src.spatialBlend = 0; } }
        static AudioClip Make(string name, float f0, float f1, float dur, float noise, float vol)
        {
            int sr = 22050, n = (int)(sr * dur); var d = new float[n]; var rnd = new System.Random(name.GetHashCode()); float ph = 0;
            for (int i = 0; i < n; i++) { float t = i / (float)n; float f = Mathf.Lerp(f0, f1, t); ph += f / sr * Mathf.PI * 2f; float env = Mathf.Pow(1f - t, 2f); d[i] = ((Mathf.Sin(ph) * (1f - noise)) + ((float)rnd.NextDouble() * 2f - 1f) * noise) * env * vol; }
            var c = AudioClip.Create(name, n, 1, sr, false); c.SetData(d, 0); return c;
        }
        public static void Play(string id)
        {
            if (inst == null || Save.Muted) return;
            if (!inst.clips.TryGetValue(id, out var c))
            {
                switch (id)
                {
                    case "build": c = Make(id, 300, 600, 0.14f, 0.05f, 0.35f); break;
                    case "hit": c = Make(id, 520, 260, 0.05f, 0.2f, 0.18f); break;
                    case "death": c = Make(id, 220, 80, 0.18f, 0.5f, 0.3f); break;
                    case "boom": c = Make(id, 120, 40, 0.4f, 0.7f, 0.5f); break;
                    case "zap": c = Make(id, 900, 200, 0.2f, 0.4f, 0.3f); break;
                    case "wave": c = Make(id, 200, 400, 0.4f, 0.05f, 0.4f); break;
                    case "win": c = Make(id, 500, 900, 0.6f, 0.02f, 0.4f); break;
                    case "lose": c = Make(id, 300, 90, 0.7f, 0.1f, 0.4f); break;
                    default: c = Make(id, 440, 440, 0.06f, 0f, 0.25f); break;
                }
                inst.clips[id] = c;
            }
            inst.src.PlayOneShot(c, 0.8f);
        }
    }
}
