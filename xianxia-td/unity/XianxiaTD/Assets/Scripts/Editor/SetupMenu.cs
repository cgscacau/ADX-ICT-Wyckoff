#if UNITY_EDITOR
// Menu "Xianxia > Gerar materiais" — cria Resources/Materials/XLit e XGlow (URP). Opcional: o jogo tem fallback em runtime.
// Menu "Xianxia > Configurar iOS (paisagem)" — ajusta orientação e nome do produto.
using UnityEditor;
using UnityEngine;

public static class XianxiaSetup
{
    [MenuItem("Xianxia/Gerar materiais (URP)")]
    public static void MakeMaterials()
    {
        System.IO.Directory.CreateDirectory("Assets/Resources/Materials");
        var lit = Shader.Find("Universal Render Pipeline/Lit") ?? Shader.Find("Standard");
        var glow = Shader.Find("Universal Render Pipeline/Particles/Unlit") ?? Shader.Find("Sprites/Default");
        if (lit == null || glow == null) { Debug.LogError("Shaders não encontrados. Use o template Universal 3D (URP)."); return; }
        var m1 = new Material(lit) { name = "XLit" };
        AssetDatabase.CreateAsset(m1, "Assets/Resources/Materials/XLit.mat");
        var m2 = new Material(glow) { name = "XGlow" };
        m2.SetFloat("_Surface", 1); m2.SetFloat("_Blend", 2); m2.SetFloat("_SrcBlend", 5); m2.SetFloat("_DstBlend", 1); m2.SetFloat("_ZWrite", 0);
        m2.renderQueue = 3000; m2.EnableKeyword("_SURFACE_TYPE_TRANSPARENT");
        AssetDatabase.CreateAsset(m2, "Assets/Resources/Materials/XGlow.mat");
        AssetDatabase.SaveAssets(); Debug.Log("Materiais Xianxia criados.");
    }

    [MenuItem("Xianxia/Configurar iOS (paisagem)")]
    public static void ConfigIOS()
    {
        PlayerSettings.productName = "Guardiões da Veia Espiritual";
        PlayerSettings.defaultInterfaceOrientation = UIOrientation.LandscapeLeft;
        PlayerSettings.allowedAutorotateToPortrait = false; PlayerSettings.allowedAutorotateToPortraitUpsideDown = false;
        PlayerSettings.allowedAutorotateToLandscapeLeft = true; PlayerSettings.allowedAutorotateToLandscapeRight = true;
        Debug.Log("Orientação paisagem configurada. Defina o Bundle Identifier em Player Settings.");
    }
}
#endif
