// Controlador do jogo: menu, partida, passo fixo da simulação, eventos, entrada (toque/mouse via IMGUI) e câmera.
// Tudo é criado por código — basta dar Play em qualquer cena (ver Bootstrap.cs).
using System.Collections.Generic;
using UnityEngine;
using Xianxia.Core;

namespace Xianxia.Game
{
    public sealed partial class GameManager : MonoBehaviour
    {
        public enum Mode { Menu, Play }
        public Mode Screen_ = Mode.Menu;
        public Sim sim; public World world; public Fx fx; Views views;
        public int LevelIdx; public float Speed = 1; public bool Paused, Modal; public TowerId? Armed; public (int c, int r)? SelTile; public Tower SelTower; public bool CastMode;
        public (int c, int r)? Hover; double acc; float time; public Texture2D[] Icons;
        struct Popup { public Vector3 Pos; public string Text; public float T; public Color Col; }
        readonly List<Popup> popups = new List<Popup>(); float frostT, vignette; string hintMsg; float hintT;
        const double Step = 1.0 / 60.0;

        void Awake() { Application.targetFrameRate = 60; Sfx.Init(gameObject); Icons = null; }

        public void StartLevel(int idx)
        {
            EndLevel(); LevelIdx = idx; sim = new Sim(Data.Levels[idx]); world = new World(sim); fx = Fx.Create(world.Root.transform); views = new Views(world.Root.transform, sim);
            PostFx.Setup(world.Cam); Screen_ = Mode.Play; Speed = 1; Paused = false; Modal = false; Armed = null; SelTile = null; SelTower = null; CastMode = false; acc = 0; frostT = 0; vignette = 0; popups.Clear();
            if (Icons == null) Icons = IconRenderer.RenderTowerIcons(160);
            if (idx == 0) Hint("Toque num espaço livre (hexágono) e escolha uma torre.\nProteja a Veia Espiritual no portão.");
            layoutDirty = true; Sfx.Play("wave");
        }
        public void EndLevel() { if (world != null) { views?.Clear(); world.Destroy(); world = null; sim = null; } }
        public void ToMenu() { EndLevel(); Screen_ = Mode.Menu; Modal = false; }
        public void Hint(string s) { hintMsg = s; hintT = 6f; }

        void Update()
        {
            if (Screen_ != Mode.Play || sim == null) return;
            float dt = Mathf.Min(Time.deltaTime, 0.1f); time += dt;
            if (!Paused && !Modal)
            {
                acc += dt * Speed; int guard = 0;
                while (acc >= Step && guard++ < 8) { sim.Step(Step); acc -= Step; Drain(); }
                if (guard >= 8) acc = 0;
            }
            else Drain();
            if (hintT > 0) hintT -= dt; vignette = Mathf.Max(0, vignette - dt * 1.5f); frostT = Mathf.Max(0, frostT - dt);
            for (int i = popups.Count - 1; i >= 0; i--) { var p = popups[i]; p.T += dt; if (p.T > 1.1f) popups.RemoveAt(i); else popups[i] = p; }
            views.Sync(time, dt); world.UpdateSlots(!Modal);
            world.ApplyShake(fx.ShakeOffset);
            if (layoutDirty) { ApplyLayout(); }
            UpdateMarkers();
        }

        void Drain()
        {
            foreach (var ev in sim.Events)
            {
                fx.Handle(ev);
                switch (ev.K)
                {
                    case EventKind.Fire: Sfx.Play(ev.Tower.Type == TowerId.Thunder ? "zap" : "hit"); break;
                    case EventKind.Death: Sfx.Play("death"); popups.Add(new Popup { Pos = World.P(ev.X, ev.Y, 1f), Text = "+" + ev.Reward, T = 0, Col = new Color(0.55f, 0.94f, 1f) }); break;
                    case EventKind.Leak: Sfx.Play("lose"); vignette = 1f; popups.Add(new Popup { Pos = World.P(ev.X, ev.Y, 1f), Text = "-" + (int)ev.Dmg, T = 0, Col = new Color(1f, 0.5f, 0.5f) }); break;
                    case EventKind.Splash: Sfx.Play("boom"); break;
                    case EventKind.Wave: Sfx.Play("wave"); Hint("Onda " + ev.N + "/" + ev.Total); break;
                    case EventKind.Spell: if (ev.Spell == SpellKind.Freeze) frostT = 1f; Sfx.Play("boom"); break;
                    case EventKind.End: Modal = true; if (ev.Won) { Save.SetStars(sim.Level.Id, sim.Stars); Sfx.Play("win"); } else Sfx.Play("lose"); break;
                }
            }
            sim.Events.Clear();
        }

        // ---------- ações ----------
        public void OnCard(TowerId id)
        {
            var d = Data.Tower(id);
            if (SelTile.HasValue)
            {
                var (c, r) = SelTile.Value; if (sim.Money < d.Levels[0].Cost) { Hint("Pedras espirituais insuficientes."); return; }
                var t = sim.Build(id, c, r); if (t != null) { Sfx.Play("build"); SelTile = null; Armed = null; SelTower = null; fx.Ring(World.TileCenter(c, r), 0.6f, d.Color, 0.4f); }
                return;
            }
            Armed = Armed == id ? (TowerId?)null : id; SelTower = null; CastMode = false;
            if (Armed.HasValue) Hint("Toque num hexágono para construir: " + d.Persona);
        }
        public void CallWave() { if (!sim.AllWavesStarted) sim.StartNextWave(true); }
        public void ToggleCast() { CastMode = !CastMode; Armed = null; SelTile = null; SelTower = null; }
        public void Freeze() { sim.CastFreeze(); }
        public void Upgrade() { if (SelTower != null && sim.Upgrade(SelTower)) { Sfx.Play("build"); fx.Ring(World.P(SelTower.X, SelTower.Y), 0.8f, 0xffd54f, 0.5f); } }
        public void SellSel() { if (SelTower != null) { sim.Sell(SelTower); SelTower = null; Sfx.Play("build"); } }
        public void CycleTarget() { if (SelTower != null) sim.CycleTargeting(SelTower); }
        public void RestartLevel() { StartLevel(LevelIdx); }

        public void BoardTap(Vector2 screenPx)
        {
            if (!world.Pick(screenPx, out int c, out int r)) { SelTile = null; SelTower = null; Armed = null; CastMode = false; return; }
            if (CastMode) { if (sim.CastLightning((c + 0.5) * Data.TILE, (r + 0.5) * Data.TILE)) CastMode = false; return; }
            var t = sim.TowerAt(c, r);
            if (t != null) { SelTower = t; SelTile = null; Armed = null; Sfx.Play("click"); return; }
            if (!sim.CanBuild(c, r)) { SelTile = null; SelTower = null; return; }
            if (Armed.HasValue) { var id = Armed.Value; if (sim.Money >= Data.Tower(id).Levels[0].Cost && sim.Build(id, c, r) != null) { Sfx.Play("build"); fx.Ring(World.TileCenter(c, r), 0.6f, Data.Tower(id).Color, 0.4f); if (sim.Money < Data.Tower(id).Levels[0].Cost) Armed = null; } else Hint("Pedras espirituais insuficientes."); return; }
            SelTile = (c, r); SelTower = null; Sfx.Play("click");
        }

        void UpdateMarkers()
        {
            world.HideRange(); world.Marker.SetActive(false);
            if (SelTile.HasValue) { world.Marker.SetActive(true); world.Marker.transform.position = World.TileCenter(SelTile.Value.c, SelTile.Value.r, 0.07f); }
            if (SelTower != null) { var d = Data.Tower(SelTower.Type); world.ShowRange(World.P(SelTower.X, SelTower.Y), (float)d.Levels[SelTower.Level].Range, d.Color); }
            else if (Armed.HasValue && Hover.HasValue) { var d = Data.Tower(Armed.Value); world.ShowRange(World.TileCenter(Hover.Value.c, Hover.Value.r), (float)d.Levels[0].Range, d.Color); world.Marker.SetActive(true); world.Marker.transform.position = World.TileCenter(Hover.Value.c, Hover.Value.r, 0.07f); }
            else if (CastMode && Hover.HasValue) world.ShowRange(World.TileCenter(Hover.Value.c, Hover.Value.r), (float)(Spells.LightningRadius / Data.TILE), 0xfff176);
        }

        void OnDestroy() { EndLevel(); }
    }
}
