// Interface (IMGUI, sem assets): menu, HUD, cartas de torre com miniatura, painel da torre, pausa e fim de fase.
// IMGUI funciona com o Input System novo e com toque no iOS (eventos de mouse simulados). Para o visual final,
// substitua por UI Toolkit / uGUI com a arte do projeto — a lógica de ações (OnCard, Upgrade, ...) fica em GameManager.
using System.Collections.Generic;
using UnityEngine;
using Xianxia.Core;

namespace Xianxia.Game
{
    public static class Hud
    {
        public static uint DmgColor(DmgType t) => t == DmgType.Physical ? 0xdff6ffu : t == DmgType.Lightning ? 0xfff176u : t == DmgType.Fire ? 0xff8a50u : 0xb388ffu;
    }

    public sealed partial class GameManager
    {
        struct Lay { public float s, vw, vh, top, panelW, panelH, bottom, left, right; public bool wide; public Rect board; }
        Lay L; bool layoutDirty = true; int lastW, lastH;
        GUIStyle sBtn, sLabel, sTitle, sSmall, sBox; Texture2D texRound, texWhite;
        static readonly string[] targetNames = { "Primeiro", "Mais forte", "Mais fraco" };

        void EnsureStyles()
        {
            if (sBtn != null) return;
            texWhite = Texture2D.whiteTexture; texRound = RoundTex(32, 12);
            sBox = new GUIStyle { border = new RectOffset(12, 12, 12, 12) }; sBox.normal.background = texRound;
            sBtn = new GUIStyle { border = new RectOffset(12, 12, 12, 12), alignment = TextAnchor.MiddleCenter, fontStyle = FontStyle.Bold, wordWrap = true }; sBtn.normal.background = texRound; sBtn.hover.background = texRound; sBtn.active.background = texRound; sBtn.normal.textColor = sBtn.hover.textColor = sBtn.active.textColor = Color.white;
            sLabel = new GUIStyle { fontStyle = FontStyle.Bold, wordWrap = true }; sLabel.normal.textColor = Color.white;
            sTitle = new GUIStyle(sLabel) { alignment = TextAnchor.MiddleCenter }; sSmall = new GUIStyle(sLabel) { fontStyle = FontStyle.Normal };
        }
        static Texture2D RoundTex(int n, int r)
        {
            var t = new Texture2D(n, n, TextureFormat.RGBA32, false) { filterMode = FilterMode.Bilinear, wrapMode = TextureWrapMode.Clamp };
            for (int y = 0; y < n; y++) for (int x = 0; x < n; x++)
                {
                    float dx = Mathf.Max(r - x - 0.5f, x + 0.5f - (n - r), 0), dy = Mathf.Max(r - y - 0.5f, y + 0.5f - (n - r), 0); float d = Mathf.Sqrt(dx * dx + dy * dy); t.SetPixel(x, y, new Color(1, 1, 1, Mathf.Clamp01(r - d + 0.5f)));
                }
            t.Apply(); return t;
        }

        void ComputeLayout()
        {
            float s = Mathf.Max(0.5f, UnityEngine.Screen.height / 540f); float vw = UnityEngine.Screen.width / s, vh = 540f; var sa = UnityEngine.Screen.safeArea;
            L.s = s; L.vw = vw; L.vh = vh; L.left = sa.xMin / s; L.right = (UnityEngine.Screen.width - sa.xMax) / s; L.top = (UnityEngine.Screen.height - sa.yMax) / s; L.bottom = sa.yMin / s;
            L.wide = vw / vh > 1.6f; float hud = 46f + L.top;
            if (L.wide) { L.panelW = 176f + L.right; L.panelH = vh - hud; L.board = new Rect(L.left, hud, vw - L.panelW - L.left, vh - hud - L.bottom); }
            else { L.panelH = 110f + L.bottom; L.panelW = vw; L.board = new Rect(L.left, hud, vw - L.left - L.right, vh - hud - L.panelH); }
        }
        void ApplyLayout()
        {
            ComputeLayout(); layoutDirty = false; var b = L.board; world.Fit(new Rect(b.x * L.s, b.y * L.s, b.width * L.s, b.height * L.s));
        }

        void OnGUI()
        {
            EnsureStyles();
            if (UnityEngine.Screen.width != lastW || UnityEngine.Screen.height != lastH) { lastW = UnityEngine.Screen.width; lastH = UnityEngine.Screen.height; layoutDirty = true; ComputeLayout(); if (world != null) ApplyLayout(); }
            ComputeLayout();
            var oldM = GUI.matrix; GUI.matrix = Matrix4x4.Scale(new Vector3(L.s, L.s, 1));
            var e = Event.current;
            if (Screen_ == Mode.Menu) DrawMenu(); else if (sim != null) DrawPlay(e);
            GUI.matrix = oldM;
        }

        // ---------- widgets ----------
        void Fill(Rect r, Color c) { var o = GUI.color; GUI.color = c; GUI.Box(r, GUIContent.none, sBox); GUI.color = o; }
        bool Button(Rect r, string label, Color bg, int font = 15, bool enabled = true)
        {
            var oc = GUI.color; GUI.color = enabled ? bg : new Color(bg.r * 0.5f, bg.g * 0.5f, bg.b * 0.5f, 0.8f); sBtn.fontSize = font; bool hit = GUI.Button(r, label, sBtn) && enabled; GUI.color = oc; if (hit) Sfx.Play("click"); return hit;
        }
        void Text(Rect r, string t, int size, Color c, TextAnchor a = TextAnchor.UpperLeft, bool bold = true)
        {
            var st = bold ? sLabel : sSmall; st.fontSize = size; st.alignment = a; var o = st.normal.textColor; st.normal.textColor = new Color(0, 0, 0, 0.6f); GUI.Label(new Rect(r.x + 1, r.y + 1, r.width, r.height), t, st); st.normal.textColor = c; GUI.Label(r, t, st); st.normal.textColor = o;
        }
        static Color Col(uint rgb, float a = 1f) => Mats.C(rgb, a);

        // ---------- menu ----------
        Vector2 menuScroll;
        void DrawMenu()
        {
            float vw = L.vw, vh = L.vh; Fill(new Rect(-10, -10, vw + 20, vh + 20), new Color(0.05f, 0.07f, 0.12f, 1)); 
            for (int i = 0; i < 6; i++) Fill(new Rect(0, vh * 0.55f + i * 40, vw, 40), new Color(0.1f, 0.2f, 0.22f, 0.12f));
            var title = new Rect(0, 24 + L.top, vw, 70); Text(title, "Guardiões da Veia Espiritual", 40, Col(0xf4efe0), TextAnchor.MiddleCenter);
            Text(new Rect(0, 90 + L.top, vw, 30), "Cultivadores imortais contra as hordas demoníacas", 17, Col(0x9fb4d0), TextAnchor.MiddleCenter, false);
            int n = Data.Levels.Length; float cw = Mathf.Min(260, (vw - 60) / n - 16), ch = 190, x0 = (vw - (cw * n + 16 * (n - 1))) / 2, y0 = 150 + L.top;
            for (int i = 0; i < n; i++)
            {
                var lv = Data.Levels[i]; var r = new Rect(x0 + i * (cw + 16), y0, cw, ch); bool can = Save.CanPlay(lv.Id); bool lockedByPay = lv.Id > 1 && !Save.FullGame && Save.Unlocked(lv.Id);
                Fill(r, Col(lv.Theme.Ground, 1f) * 1.6f); Fill(new Rect(r.x + 3, r.y + 3, r.width - 6, r.height - 6), new Color(0.1f, 0.14f, 0.22f, 0.92f));
                Text(new Rect(r.x + 10, r.y + 10, r.width - 20, 50), lv.Name, 21, Col(0xf4efe0)); Text(new Rect(r.x + 10, r.y + 52, r.width - 20, 24), lv.Subtitle, 14, Col(0x9fb4d0), TextAnchor.UpperLeft, false);
                Text(new Rect(r.x + 10, r.y + 84, r.width - 20, 24), lv.Waves.Length + " ondas", 14, Col(0xb9c6dd), TextAnchor.UpperLeft, false);
                int st = Save.Stars(lv.Id); Text(new Rect(r.x + 10, r.y + 108, r.width - 20, 30), new string('★', st) + new string('☆', 3 - st), 24, Col(0xffd54f));
                string lbl = can ? "Jogar" : lockedByPay ? "Requer jogo completo" : "Bloqueada";
                if (Button(new Rect(r.x + 10, r.y + ch - 52, r.width - 20, 42), lbl, can ? Col(0x2f6f4f) : Col(0x3b4a63), 16, can)) StartLevel(i);
            }
            float by = y0 + ch + 28; var fr = new Rect(vw / 2 - 170, by, 340, 46);
            if (!Save.FullGame) { if (Button(fr, "Desbloquear jogo completo (teste)", Col(0x8a6a14), 16)) Save.FullGame = true; Text(new Rect(0, by + 52, vw, 24), "Fase 1 grátis · compra única libera todas as fases (ligar ao StoreKit em Purchases)", 13, Col(0x9fb4d0), TextAnchor.MiddleCenter, false); }
            else Text(fr, "Jogo completo desbloqueado ✓", 17, Col(0x8ff0ff), TextAnchor.MiddleCenter);
            if (Button(new Rect(vw - 70 - L.right, 14 + L.top, 56, 40), Save.Muted ? "mudo" : "som", Col(0x3b4a63), 13)) Save.Muted = !Save.Muted;
        }

        // ---------- partida ----------
        void DrawPlay(Event e)
        {
            var s = sim; float vw = L.vw, vh = L.vh, hud = 46f + L.top;
            // vinheta de dano / gelo
            if (vignette > 0) Fill(L.board, new Color(1, 0.1f, 0.1f, 0.25f * vignette)); if (frostT > 0) Fill(L.board, new Color(0.5f, 0.85f, 1f, 0.25f * frostT));
            // popups (+recompensa)
            foreach (var p in popups) { var sp = world.Cam.WorldToScreenPoint(p.Pos + Vector3.up * p.T * 0.6f); if (sp.z < 0) continue; float gx = sp.x / L.s, gy = (UnityEngine.Screen.height - sp.y) / L.s; var c = p.Col; c.a = 1 - p.T / 1.1f; Text(new Rect(gx - 40, gy - 12, 80, 24), p.Text, 15, c, TextAnchor.MiddleCenter); }
            // barra superior
            Fill(new Rect(-4, -4, vw + 8, hud + 4), new Color(0.07f, 0.1f, 0.16f, 1)); float cy = L.top + 4;
            Text(new Rect(L.left + 12, cy, 110, 38), "◆ " + (int)s.Money, 22, Col(0x8ff0ff)); Text(new Rect(L.left + 124, cy, 80, 38), "♥ " + s.Lives, 22, Col(0xff8a80));
            string wv = "Onda " + s.WavesStarted + "/" + s.TotalWaves + (s.AllWavesStarted ? "" : "\npróx. " + Mathf.Max(0, (int)s.Countdown) + "s"); Text(new Rect(L.left + 206, cy - 2, 120, 44), wv, 13, Col(0xf4efe0));
            float bx = vw - 8 - L.right, bh = 36, by = cy; float[] ws = { 62, 40, 40, 100, 92, 104 }; string[] lb = { "Menu", "II", Speed + "x", "Selo Gélido" + (s.SpellCdFreeze > 0 ? " " + (int)s.SpellCdFreeze : ""), "Tribulação" + (s.SpellCdLightning > 0 ? " " + (int)s.SpellCdLightning : ""), s.AllWavesStarted ? "—" : "Chamar +" + Mathf.Max(0, (int)(s.Countdown * 1.5)) };
            Color[] cols = { Col(0x3b4a63), Col(0x3b4a63), Col(0x3b4a63), Col(0x1d5f7a), Col(0x6b5a14), Col(0x2f6f4f) };
            for (int i = 0; i < 6; i++)
            {
                bx -= ws[i]; var r = new Rect(bx, by, ws[i], bh); bx -= 6; bool act = i == 4 && CastMode;
                bool en = !Modal && (i < 3 || (i == 3 && s.SpellCdFreeze <= 0) || (i == 4 && s.SpellCdLightning <= 0) || (i == 5 && !s.AllWavesStarted));
                if (Button(r, lb[i], act ? Col(0xc9a31a) : cols[i], 13, en || i < 3))
                    switch (i) { case 0: ToMenu(); return; case 1: Paused = !Paused; break; case 2: Speed = Speed == 1 ? 2 : Speed == 2 ? 3 : 1; break; case 3: Freeze(); break; case 4: ToggleCast(); break; case 5: CallWave(); break; }
            }
            // painel
            Rect pr = L.wide ? new Rect(vw - L.panelW, hud, L.panelW, vh - hud) : new Rect(0, vh - L.panelH, vw, L.panelH); Fill(pr, new Color(0.07f, 0.1f, 0.16f, 1));
            if (SelTower != null) DrawTowerPanel(pr); else DrawCards(pr);
            // dica
            if (hintT > 0 && !string.IsNullOrEmpty(hintMsg)) { var hr = new Rect(L.board.x + 10, L.board.yMax - 64, Mathf.Min(460, L.board.width - 20), 54); Fill(hr, new Color(0.03f, 0.05f, 0.09f, 0.82f)); Text(new Rect(hr.x + 10, hr.y + 4, hr.width - 20, hr.height - 8), hintMsg, 14, Col(0xe6eefc), TextAnchor.MiddleLeft, false); }
            if (Armed.HasValue || CastMode) Text(new Rect(L.board.x + 10, L.board.y + 4, 420, 24), CastMode ? "Tribulação: toque no campo para invocar o raio" : "Construir: " + Data.Tower(Armed.Value).Persona, 14, Col(0xffe08a));
            if (Paused && !Modal) DrawOverlay("Pausado", null);
            if (Modal) DrawOverlay(s.State == SimState.Won ? "Vitória!" : "Derrota", s);
            // entrada no campo
            var mp = e.mousePosition; bool inBoard = L.board.Contains(mp) && !Modal && !Paused;
            if (e.type == EventType.MouseMove || e.type == EventType.MouseDrag || e.type == EventType.MouseDown) { Hover = inBoard && world.Pick(new Vector2(mp.x * L.s, UnityEngine.Screen.height - mp.y * L.s), out int hc, out int hr2) ? ((int, int)?)(hc, hr2) : null; }
            if (e.type == EventType.MouseUp && e.button == 0 && inBoard) { BoardTap(new Vector2(mp.x * L.s, UnityEngine.Screen.height - mp.y * L.s)); e.Use(); }
            if (e.type == EventType.KeyDown) HandleKey(e.keyCode);
        }

        void HandleKey(KeyCode k)
        {
            if (Modal) return;
            if (k >= KeyCode.Alpha1 && k <= KeyCode.Alpha5) OnCard(Data.TowerOrder[k - KeyCode.Alpha1]);
            else if (k == KeyCode.Space) Paused = !Paused; else if (k == KeyCode.N) CallWave(); else if (k == KeyCode.F) Freeze(); else if (k == KeyCode.Q) ToggleCast();
            else if (k == KeyCode.U) Upgrade(); else if (k == KeyCode.S) SellSel(); else if (k == KeyCode.Escape) { Armed = null; SelTile = null; SelTower = null; CastMode = false; }
        }

        void DrawCards(Rect pr)
        {
            int n = 5; float gap = 6;
            for (int i = 0; i < n; i++)
            {
                var id = Data.TowerOrder[i]; var d = Data.Tower(id); Rect r; bool can = sim.Money >= d.Levels[0].Cost, armed = Armed == id;
                if (L.wide) { float ch = (pr.height - 12 - gap * 4) / 5f; r = new Rect(pr.x + 7, pr.y + 6 + i * (ch + gap), pr.width - 14 - L.right, ch); }
                else { float cw = (pr.width - L.left - L.right - 14 - gap * 4) / 5f; r = new Rect(L.left + 7 + i * (cw + gap), pr.y + 6, cw, pr.height - 12 - L.bottom); }
                Fill(r, armed ? new Color(0.35f, 0.3f, 0.12f, 1) : new Color(0.14f, 0.19f, 0.28f, can ? 1f : 0.7f)); var oc = GUI.color; GUI.color = new Color(d.Color >> 16 & 255, d.Color >> 8 & 255, d.Color & 255, 255) / 255f * (armed ? 1f : 0.45f); GUI.Box(new Rect(r.x, r.y, r.width, 2), GUIContent.none, sBox); GUI.color = oc;
                float isz = L.wide ? Mathf.Min(r.height - 6, 66) : Mathf.Min(r.height - 34, r.width - 8); Rect ir = L.wide ? new Rect(r.x + 4, r.y + (r.height - isz) / 2, isz, isz) : new Rect(r.x + (r.width - isz) / 2, r.y + 3, isz, isz);
                Fill(ir, new Color(d.Color >> 16 & 255, d.Color >> 8 & 255, d.Color & 255, 255) / 255f * 0.2f);
                if (Icons != null && Icons[(int)id] != null) GUI.DrawTexture(new Rect(ir.x - isz * 0.06f, ir.y - isz * 0.06f, isz * 1.12f, isz * 1.12f), Icons[(int)id], ScaleMode.ScaleToFit, true);
                Text(new Rect(ir.x + 3, ir.yMax - 20, ir.width, 18), "◆" + d.Levels[0].Cost, 13, can ? Col(0x8ff0ff) : Col(0xff8a80));
                if (L.wide) { Text(new Rect(ir.xMax + 6, r.y + 4, r.xMax - ir.xMax - 8, 34), d.Persona, 12, Col(0xf1ead6)); Text(new Rect(ir.xMax + 6, r.yMax - 22, r.xMax - ir.xMax - 8, 18), d.Role, 11, Col(d.Color)); }
                else { Text(new Rect(r.x + 2, ir.yMax + 1, r.width - 4, 16), d.Persona, 10, Col(0xf1ead6), TextAnchor.MiddleCenter); Text(new Rect(r.x + 2, ir.yMax + 15, r.width - 4, 14), d.Role, 9, Col(d.Color), TextAnchor.MiddleCenter); }
                if (GUI.Button(r, GUIContent.none, GUIStyle.none)) { Sfx.Play("click"); OnCard(id); }
            }
            // descrição da carta com foco
            var showId = Armed ?? (Hover.HasValue ? (TowerId?)null : null);
            if (Armed.HasValue || SelTile.HasValue) { var d = Data.Tower(Armed ?? Data.TowerOrder[0]); if (Armed.HasValue) { var lv = d.Levels[0]; string stats = d.Kind == TowerKind.Aura ? "Bônus +" + (int)(lv.Extra * 100) + "% dano" : "Dano " + lv.Dmg + " · Alcance " + lv.Range + " · " + (1 / lv.Cooldown).ToString("0.0") + "/s"; var ir = new Rect(L.board.x + 10, L.board.yMax - 132, Mathf.Min(440, L.board.width - 20), 66); Fill(ir, new Color(0.03f, 0.05f, 0.09f, 0.86f)); Text(new Rect(ir.x + 10, ir.y + 4, ir.width - 20, ir.height - 8), d.Persona + " · " + d.Name + "\n" + stats + "\n" + d.Desc, 12, Col(0xe6eefc), TextAnchor.UpperLeft, false); } }
        }

        void DrawTowerPanel(Rect pr)
        {
            var t = SelTower; var d = Data.Tower(t.Type); var Lv = d.Levels[t.Level]; var N = t.Level < 2 ? d.Levels[t.Level + 1] : null;
            string St(double cur, double? nxt, string f = "0.#") => nxt.HasValue && nxt.Value != cur ? cur.ToString(f) + " → " + nxt.Value.ToString(f) : cur.ToString(f);
            var sb = new System.Text.StringBuilder(); sb.Append(d.Persona).Append("\n").Append(d.Name).Append(" · Nível ").Append(t.Level + 1).Append("/3\n");
            if (d.Kind == TowerKind.Aura) sb.Append("Bônus +").Append(St(Lv.Extra * 100, N != null ? (double?)(N.Extra * 100) : null, "0")).Append("%\n");
            else { sb.Append("Dano ").Append(St(Lv.Dmg, N != null ? (double?)N.Dmg : null)).Append(t.Buff > 0 ? " (+" + (int)(t.Buff * 100) + "%)" : "").Append("\n"); sb.Append("Vel. ").Append(St(1 / Lv.Cooldown, N != null ? (double?)(1 / N.Cooldown) : null, "0.0")).Append("/s\n"); if (d.Kind == TowerKind.Chain) sb.Append("Saltos ").Append(St(Lv.Extra, N != null ? (double?)N.Extra : null, "0")).Append("\n"); else if (d.Kind == TowerKind.Slow) sb.Append("Lentidão ").Append(St(Lv.Extra * 100, N != null ? (double?)(N.Extra * 100) : null, "0")).Append("%\n"); else if (d.Kind == TowerKind.Aoe) sb.Append("Raio ").Append(St(Lv.Extra, N != null ? (double?)N.Extra : null, "0.0#")).Append(" tiles\n"); }
            sb.Append("Alcance ").Append(St(Lv.Range, N != null ? (double?)N.Range : null, "0.0"));
            float x = pr.x + 8, w = pr.width - 16 - (L.wide ? L.right : 0);
            if (L.wide)
            {
                Text(new Rect(x, pr.y + 8, w, 190), sb.ToString(), 13, Col(0xf4efe0), TextAnchor.UpperLeft, false);
                float bh = 40, y = pr.yMax - 8 - bh; if (Button(new Rect(x, y, w, bh), "Alvo: " + targetNames[(int)t.Targeting], Col(0x3b4a63), 13, d.Kind != TowerKind.Aura)) CycleTarget(); y -= bh + 6;
                if (Button(new Rect(x, y, w, bh), "Vender +" + sim.SellValue(t), Col(0x7a2f2f), 14)) SellSel(); y -= bh + 6;
                var uc = sim.UpgradeCost(t); if (Button(new Rect(x, y, w, bh), uc == null ? "Nível máximo" : "Melhorar ◆" + uc, Col(0x2f6f4f), 14, uc != null && sim.Money >= uc.Value)) Upgrade();
            }
            else
            {
                Text(new Rect(L.left + 14, pr.y + 8, pr.width * 0.5f, pr.height - 14), sb.ToString().Replace("\n", " · "), 13, Col(0xf4efe0), TextAnchor.UpperLeft, false);
                float bw = 150, bh = 44, y = pr.y + (pr.height - bh) / 2 - L.bottom / 2, bx = pr.xMax - L.right - 8; var uc = sim.UpgradeCost(t);
                bx -= bw; if (Button(new Rect(bx, y, bw, bh), uc == null ? "Nível máximo" : "Melhorar ◆" + uc, Col(0x2f6f4f), 14, uc != null && sim.Money >= uc.Value)) Upgrade(); bx -= bw * 0.7f + 6;
                if (Button(new Rect(bx, y, bw * 0.7f, bh), "Vender +" + sim.SellValue(t), Col(0x7a2f2f), 14)) SellSel(); bx -= bw * 0.8f + 6; if (Button(new Rect(bx, y, bw * 0.8f, bh), "Alvo: " + targetNames[(int)t.Targeting], Col(0x3b4a63), 12, d.Kind != TowerKind.Aura)) CycleTarget();
            }
        }

        void DrawOverlay(string title, Sim s)
        {
            float vw = L.vw, vh = L.vh; Fill(new Rect(-10, -10, vw + 20, vh + 20), new Color(0, 0, 0, 0.62f)); var pr = new Rect(vw / 2 - 190, vh / 2 - 150, 380, 300); Fill(pr, new Color(0.09f, 0.13f, 0.2f, 1));
            Text(new Rect(pr.x, pr.y + 12, pr.width, 50), title, 32, s != null && s.State == SimState.Won ? Col(0xffd54f) : Col(0xf4efe0), TextAnchor.MiddleCenter);
            float y = pr.y + 70;
            if (s != null) { if (s.State == SimState.Won) Text(new Rect(pr.x, y, pr.width, 40), new string('★', s.Stars) + new string('☆', 3 - s.Stars), 32, Col(0xffd54f), TextAnchor.MiddleCenter); else Text(new Rect(pr.x, y, pr.width, 40), "A Veia Espiritual foi corrompida...", 14, Col(0xb9c6dd), TextAnchor.MiddleCenter, false); y += 52; }
            float bw = 300, bh = 44, bx = pr.x + (pr.width - bw) / 2;
            if (s == null) { if (Button(new Rect(bx, y, bw, bh), "Continuar", Col(0x2f6f4f), 16)) Paused = false; y += bh + 8; }
            else if (s.State == SimState.Won && LevelIdx + 1 < Data.Levels.Length && Save.CanPlay(Data.Levels[LevelIdx + 1].Id)) { if (Button(new Rect(bx, y, bw, bh), "Próxima fase", Col(0x2f6f4f), 16)) { StartLevel(LevelIdx + 1); return; } y += bh + 8; }
            if (Button(new Rect(bx, y, bw, bh), "Jogar de novo", Col(0x3b4a63), 16)) { RestartLevel(); return; } y += bh + 8;
            if (Button(new Rect(bx, y, bw, bh), "Menu", Col(0x3b4a63), 16)) { ToMenu(); }
        }
    }
}
