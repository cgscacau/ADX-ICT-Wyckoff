// Pós-processamento URP (Bloom + ACES + vinheta) criado por código via reflexão: não quebra a compilação
// se o projeto não usar URP. Em caso de falha apenas registra um aviso.
using System;
using UnityEngine;

namespace Xianxia.Game
{
    public static class PostFx
    {
        static Type T(string name, string asm) => Type.GetType(name + ", " + asm);
        public static void Setup(Camera cam)
        {
            try
            {
                var camData = T("UnityEngine.Rendering.Universal.UniversalAdditionalCameraData", "Unity.RenderPipelines.Universal.Runtime");
                var volType = T("UnityEngine.Rendering.Volume", "Unity.RenderPipelines.Core.Runtime");
                var profType = T("UnityEngine.Rendering.VolumeProfile", "Unity.RenderPipelines.Core.Runtime");
                if (camData == null || volType == null || profType == null) { Debug.Log("[Xianxia] URP não encontrado: pós-processamento desativado (use o template 3D URP)."); return; }
                var cd = cam.gameObject.GetComponent(camData) ?? cam.gameObject.AddComponent(camData);
                camData.GetProperty("renderPostProcessing").SetValue(cd, true);
                var go = new GameObject("PostFx Volume"); var vol = go.AddComponent(volType);
                volType.GetProperty("isGlobal").SetValue(vol, true);
                var prof = ScriptableObject.CreateInstance(profType);
                var add = profType.GetMethod("Add", new[] { typeof(Type), typeof(bool) });
                void Set(object comp, string field, object val, Type argType = null) { var f = comp.GetType().GetField(field); var p = f.GetValue(comp); p.GetType().GetMethod("Override", new[] { argType ?? val.GetType() }).Invoke(p, new[] { val }); }
                var bloom = add.Invoke(prof, new object[] { T("UnityEngine.Rendering.Universal.Bloom", "Unity.RenderPipelines.Universal.Runtime"), true });
                Set(bloom, "intensity", 0.55f); Set(bloom, "threshold", 1.05f); Set(bloom, "scatter", 0.6f);
                var tone = add.Invoke(prof, new object[] { T("UnityEngine.Rendering.Universal.Tonemapping", "Unity.RenderPipelines.Universal.Runtime"), true });
                var modeType = T("UnityEngine.Rendering.Universal.TonemappingMode", "Unity.RenderPipelines.Universal.Runtime");
                Set(tone, "mode", Enum.Parse(modeType, "ACES"), modeType);
                var vig = add.Invoke(prof, new object[] { T("UnityEngine.Rendering.Universal.Vignette", "Unity.RenderPipelines.Universal.Runtime"), true });
                Set(vig, "intensity", 0.25f);
                volType.GetProperty("sharedProfile").SetValue(vol, prof);
            }
            catch (Exception e) { Debug.LogWarning("[Xianxia] Pós-processamento não aplicado: " + e.Message); }
        }
    }
}
