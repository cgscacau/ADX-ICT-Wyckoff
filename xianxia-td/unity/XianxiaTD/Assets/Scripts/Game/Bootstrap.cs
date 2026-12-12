// Ponto de entrada: ao dar Play em QUALQUER cena (mesmo vazia), cria o GameManager. Nenhuma montagem manual de cena é necessária.
using UnityEngine;

namespace Xianxia.Game
{
    public static class Bootstrap
    {
        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
        static void Init()
        {
            if (Object.FindObjectOfType<GameManager>() != null) return;
            var go = new GameObject("XianxiaTD"); Object.DontDestroyOnLoad(go); go.AddComponent<GameManager>();
            var menuCam = new GameObject("MenuCamera").AddComponent<Camera>(); menuCam.transform.SetParent(go.transform); menuCam.clearFlags = CameraClearFlags.SolidColor; menuCam.backgroundColor = new Color(0.05f, 0.07f, 0.12f); menuCam.cullingMask = 0; menuCam.tag = "Untagged";
            foreach (var c in Object.FindObjectsOfType<Camera>()) if (c != menuCam && c.CompareTag("MainCamera")) c.gameObject.SetActive(false); // câmera da cena padrão
        }
    }
}
