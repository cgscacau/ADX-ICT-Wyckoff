// Progresso salvo (PlayerPrefs): estrelas por fase, mudo e "jogo completo" (compra única).
using UnityEngine;
using Xianxia.Core;

namespace Xianxia.Game
{
    public static class Save
    {
        public static int Stars(int level) => PlayerPrefs.GetInt("stars" + level, 0);
        public static void SetStars(int level, int s) { if (s > Stars(level)) { PlayerPrefs.SetInt("stars" + level, s); PlayerPrefs.Save(); } }
        public static bool Unlocked(int level) => level <= 1 || Stars(level - 1) > 0;
        public static bool Muted { get => PlayerPrefs.GetInt("muted", 0) == 1; set { PlayerPrefs.SetInt("muted", value ? 1 : 0); PlayerPrefs.Save(); } }
        /// <summary>Fase 1 é grátis; as demais exigem a compra única. Ligue ao StoreKit 2 / Unity IAP em Purchases.cs.</summary>
        public static bool FullGame { get => PlayerPrefs.GetInt("fullgame", 0) == 1; set { PlayerPrefs.SetInt("fullgame", value ? 1 : 0); PlayerPrefs.Save(); } }
        public static bool CanPlay(int level) => (level <= 1 || FullGame) && Unlocked(level);
    }
}
