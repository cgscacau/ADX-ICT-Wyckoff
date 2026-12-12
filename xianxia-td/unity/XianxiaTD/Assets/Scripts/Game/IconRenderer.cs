// Miniaturas 3D das torres (para as cartas): renderiza cada personagem fora de tela para uma textura.
using UnityEngine;
using Xianxia.Core;

namespace Xianxia.Game
{
    public static class IconRenderer
    {
        public static Texture2D[] RenderTowerIcons(int px)
        {
            var res = new Texture2D[5]; var origin = new Vector3(0, -500, 0);
            var camGo = new GameObject("IconCam"); var cam = camGo.AddComponent<Camera>(); cam.clearFlags = CameraClearFlags.SolidColor; cam.backgroundColor = new Color(0, 0, 0, 0); cam.fieldOfView = 27; cam.nearClipPlane = 0.1f; cam.farClipPlane = 30; cam.enabled = false;
            var lightGo = new GameObject("IconLight"); var l = lightGo.AddComponent<Light>(); l.type = LightType.Directional; l.intensity = 1.6f; l.transform.rotation = Quaternion.Euler(40, 150, 0); l.shadows = LightShadows.None;
            var rt = new RenderTexture(px, px, 24, RenderTextureFormat.ARGB32); cam.targetTexture = rt;
            foreach (var id in Data.TowerOrder)
            {
                var holder = new GameObject("icon"); holder.transform.position = origin; var ped = TowerView.MakePedestal(holder.transform, Data.Tower(id).Color, 1); var rig = Models.Tower(id, 1);
                rig.Root.transform.SetParent(holder.transform, false); rig.Root.transform.localPosition = new Vector3(0, 0.27f, 0); rig.Tick(0.5f, 0f); rig.Tick(0.62f, 0f);
                cam.transform.position = origin + new Vector3(-1.7f, 1.55f, 2.5f); cam.transform.LookAt(origin + new Vector3(0, 0.85f, 0.05f)); cam.Render();
                var prev = RenderTexture.active; RenderTexture.active = rt; var t = new Texture2D(px, px, TextureFormat.RGBA32, true); t.ReadPixels(new Rect(0, 0, px, px), 0, 0); t.Apply(); RenderTexture.active = prev; res[(int)id] = t;
                Object.DestroyImmediate(holder);
            }
            cam.targetTexture = null; rt.Release(); Object.Destroy(rt); Object.Destroy(camGo); Object.Destroy(lightGo); return res;
        }
    }
}
