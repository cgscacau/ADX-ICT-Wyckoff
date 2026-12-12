// Renderizador 3D (Three.js) do campo de batalha. A simulação continua 2D/pura (core/sim.ts);
// aqui convertemos px -> tiles (x, z) e desenhamos modelos estilizados low-poly com luz, sombras e névoa.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { COLS, ROWS, TILE, TOWERS, ENEMIES, type DmgType, type EnemyId, type TowerId } from './core/data';
import type { Enemy, Projectile, Sim, SimEvent, Tower } from './core/sim';

const U = 1 / TILE;
const TOWER_SCALE = 1.4, ENEMY_SCALE = 1.35;
export interface ViewState {
  selTile: { c: number; r: number } | null; hoverTile: { c: number; r: number } | null; armed: TowerId | null; infoType: TowerId | null;
  selTower: Tower | null; castMode: boolean; castRadius: number; canBuild: (c: number, r: number) => boolean;
}
interface Area { x: number; y: number; w: number; h: number }

import { instantiate, mapImage } from './models';
import { buildFigure, human, makeSword, ribbon } from './characters';
import { talisman, std, glow, geo, mesh, box, cyl, cone, sph, ico, tor, glowTexture, glowSprite, canvasTex, hex, rng } from './gfx';

export const DMG_COLOR: Record<DmgType, number> = { physical: 0xdff6ff, lightning: 0xfff176, fire: 0xff8a50, ice: 0xb388ff };

// ---------- modelos de torres ----------
interface TView { group: THREE.Group; level: number; anim: (tw: Tower, now: number) => void }

function pedestal(col: number, level: number) {
  const g = new THREE.Group();
  g.add(mesh(cyl(0.44, 0.5, 0.2, 8), std(0x6b7585, { rough: 0.9 }), 0, 0.1, 0));
  g.add(mesh(cyl(0.38, 0.42, 0.07, 8), std(0x3a4350, { rough: 0.7 }), 0, 0.23, 0));
  const rim = mesh(tor(0.4, 0.022, 6, 32), glow(col, 0.9), 0, 0.27, 0); rim.rotation.x = Math.PI / 2; g.add(rim);
  if (level >= 1) { const r = mesh(tor(0.5, 0.03, 6, 32), std(0xffd54f, { metal: 0.9, rough: 0.3, emissive: 0x6a5000, ei: 0.5, flat: false }), 0, 0.12, 0); r.rotation.x = Math.PI / 2; g.add(r); }
  if (level >= 2) for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2 + Math.PI / 4; g.add(mesh(cyl(0.035, 0.045, 0.34, 6), std(0xffd54f, { metal: 0.85, rough: 0.35, flat: false }), Math.cos(a) * 0.46, 0.3, Math.sin(a) * 0.46)); g.add(mesh(sph(0.06), glow(col, 1), Math.cos(a) * 0.46, 0.5, Math.sin(a) * 0.46)); }
  return g;
}
function buildTower(type: TowerId, level: number): TView {
  const def = TOWERS[type], col = def.color, g = pedestal(col, level);
  let anim: TView['anim'] = () => {};
  if (level >= 2 && type !== 'array') { // orbes orbitando no nível máximo
    const orb = new THREE.Group(); for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2; const o = mesh(sph(0.055), glow(col, 1), Math.cos(a) * 0.6, 0.55, Math.sin(a) * 0.6); orb.add(o); orb.add(glowSprite(col, 0.28, 0.7)); orb.children[orb.children.length - 1].position.copy(o.position); }
    g.add(orb); const prev = anim; anim = (tw, now) => { orb.rotation.y = now * 1.4; prev(tw, now); };
  }
  const glb = instantiate('towers', type, 1.25);
  if (glb) { // modelo .glb do pacote de arte: gira suavemente para o alvo
    glb.group.position.y = 0.27; g.add(glb.group); let yaw = -Math.PI / 2, last = 0;
    const prev = anim; anim = (tw, now) => { prev(tw, now); const dt = Math.min(0.1, Math.max(0, now - last)); last = now; let d = -tw.aim - yaw; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; yaw += d * Math.min(1, dt * 9); glb.group.rotation.y = yaw; glb.update(dt); };
  } else {
    const fig = buildFigure(type, level, col); g.add(fig.group);
    const prev = anim; anim = (tw, now) => { prev(tw, now); fig.update(tw, now); };
  }
  return { group: g, level, anim };
}

// ---------- modelos de inimigos ----------
interface EView { group: THREE.Group; body: THREE.Group; flash: THREE.Mesh; slow: THREE.Mesh; anim: (e: Enemy, now: number, seed: number) => void }
function buildEnemy(type: EnemyId): EView {
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const def = ENEMIES[type]; let anim: EView['anim'] = () => {}; let flashR = 0.3;
  const eye = (x: number, y: number, z: number, c = 0xffffff, r = 0.03) => body.add(mesh(sph(r, 6, 5), glow(c, 1), x, y, z));
  if (type === 'fox') {
    const orange = std(0xf08a2e, { rough: 0.7 }), white = std(0xfff3e0);
    const b = mesh(sph(0.22, 10, 8), orange, 0, 0.26, 0); b.scale.set(1.35, 0.85, 0.8); body.add(b);
    body.add(mesh(sph(0.14, 8, 6), orange, 0.3, 0.34, 0)); const sn = mesh(cone(0.06, 0.16, 5), white, 0.46, 0.31, 0); sn.rotation.z = -Math.PI / 2; body.add(sn);
    for (const s of [-1, 1]) { const e = mesh(cone(0.05, 0.14, 4), orange, 0.27, 0.49, s * 0.08); e.rotation.x = s * 0.2; body.add(e); eye(0.4, 0.38, s * 0.07, 0x111111, 0.022); }
    const tail = mesh(sph(0.13, 10, 8), white, -0.35, 0.32, 0); tail.scale.set(1.8, 0.8, 0.8); body.add(tail);
    for (const s of [-1, 1]) { const t2 = mesh(sph(0.11, 10, 8), orange, -0.33, 0.4, s * 0.1); t2.scale.set(1.8, 0.7, 0.7); t2.rotation.y = s * 0.5; t2.rotation.z = 0.35; body.add(t2); body.add(mesh(sph(0.045, 6, 5), glow(0x7fd6ff, 1), -0.5, 0.44, s * 0.17)); }
    const legs: THREE.Mesh[] = []; for (const [x, z] of [[0.15, 0.1], [0.15, -0.1], [-0.15, 0.1], [-0.15, -0.1]]) { const l = mesh(cyl(0.025, 0.025, 0.14, 5), std(0x5a3a1a), x, 0.07, z); body.add(l); legs.push(l); }
    flashR = 0.3; anim = (_e, now, s) => { body.position.y = Math.abs(Math.sin(now * 14 + s)) * 0.08; tail.rotation.y = Math.sin(now * 12 + s) * 0.4; legs.forEach((l, i) => { l.rotation.z = Math.sin(now * 16 + s + i * 1.6) * 0.7; }); };
  } else if (type === 'wolf') {
    const gray = std(0x8b97a0, { rough: 0.85 }), dark = std(0x5b6770);
    const b = mesh(sph(0.26, 10, 8), gray, 0, 0.32, 0); b.scale.set(1.5, 0.9, 0.85); body.add(b);
    body.add(mesh(sph(0.17, 8, 6), gray, 0.38, 0.4, 0)); const sn = mesh(cone(0.08, 0.22, 5), dark, 0.58, 0.36, 0); sn.rotation.z = -Math.PI / 2; body.add(sn);
    for (const s of [-1, 1]) { body.add(mesh(cone(0.06, 0.18, 4), dark, 0.32, 0.58, s * 0.1)); eye(0.5, 0.46, s * 0.08, 0xff1744, 0.03); }
    const tail = mesh(cone(0.08, 0.38, 5), dark, -0.45, 0.36, 0); tail.rotation.z = Math.PI / 2 + 0.5; body.add(tail);
    const legs: THREE.Mesh[] = []; for (const [x, z] of [[0.2, 0.12], [0.2, -0.12], [-0.2, 0.12], [-0.2, -0.12]]) { const l = mesh(cyl(0.035, 0.03, 0.2, 5), dark, x, 0.1, z); body.add(l); legs.push(l); }
    flashR = 0.38; anim = (_e, now, s) => { body.position.y = Math.abs(Math.sin(now * 9 + s)) * 0.06; legs.forEach((l, i) => { l.rotation.z = Math.sin(now * 11 + s + i * 1.6) * 0.6; }); };
  } else if (type === 'jiangshi') {
    const j = human({ robe: 0x1f4a5c, trim: 0xffd54f, hair: 0x15181d, style: 'official', skin: 0xbfe0c4, longHair: false, eye: 0xff5252 });
    j.root.scale.setScalar(0.82); body.add(j.root); j.pose(1, 1.5, 0.05); j.pose(-1, 1.5, 0.05);
    const tl = talisman('封'); tl.scale.setScalar(0.5); tl.position.set(0.125, 0.04, 0); tl.rotation.y = Math.PI / 2; j.head.add(tl);
    flashR = 0.42; anim = (_e, now, s) => { const h = Math.abs(Math.sin(now * 4.2 + s)); body.position.y = h * 0.34; body.rotation.z = -0.1 + Math.sin(now * 4.2 + s) * 0.05; };
  } else if (type === 'wraith') {
    const m = std(0x9575cd, { emissive: 0x4a2a9a, ei: 0.8, opacity: 0.8, flat: false, rough: 0.4 });
    body.add(mesh(sph(0.22, 10, 8), m, 0, 0.62, 0)); const tail = mesh(cone(0.22, 0.6, 8), m, -0.12, 0.3, 0); tail.rotation.z = 0.55; body.add(tail);
    for (let i = 1; i <= 3; i++) body.add(mesh(sph(0.15 - i * 0.03, 6, 5), std(0x9575cd, { emissive: 0x4a2a9a, opacity: 0.4 - i * 0.08, flat: false }), -0.2 - i * 0.2, 0.34 - i * 0.04, 0));
    for (const s of [-1, 1]) eye(0.18, 0.66, s * 0.09, 0xffffff, 0.04);
    const gs = glowSprite(0xb388ff, 1.2, 0.45); gs.position.y = 0.55; body.add(gs);
    flashR = 0.36; anim = (_e, now, s) => { body.position.y = 0.18 + Math.sin(now * 3 + s) * 0.08; tail.rotation.x = Math.sin(now * 5 + s) * 0.25; };
  } else {
    const bs = human({ robe: 0x5a1010, trim: 0xffb300, hair: 0x1a0a0a, style: 'horned', skin: 0xb85a4a, eye: 0xffeb3b, sleeve: 0x7a1818, beard: 0x1a0a0a, emissive: 0x330000 });
    bs.root.scale.setScalar(1.45); body.add(bs.root); bs.pose(1, 0.5, 0.5); bs.pose(-1, 0.5, 0.5);
    const iv = std(0xeceff1, { rough: 0.5 });
    for (const sd of [-1, 1]) { const sp = mesh(cone(0.09, 0.38, 6), iv, -0.02, 1.52, sd * 0.36); sp.rotation.x = sd * 0.9; body.add(sp); const pl = mesh(sph(0.14, 8, 6), std(0xffb300, { metal: 0.8, rough: 0.35, flat: false }), 0, 1.32, sd * 0.3); pl.scale.set(1, 0.6, 1); body.add(pl); }
    const cape = ribbon(1.1, 0.5, 0x7a0f0f); cape.mesh.position.set(-0.2, 1.25, 0); cape.mesh.rotation.y = Math.PI; body.add(cape.mesh);
    const blade = mesh(box(0.09, 0.95, 0.03), std(0xb0bec5, { metal: 0.9, rough: 0.25, emissive: 0x551111, ei: 0.5 }), 0, 0.5, 0); bs.handR.add(blade);
    const aura = mesh(new THREE.RingGeometry(0.7, 0.95, 32), glow(0xff3d3d, 0.5), 0, 0.03, 0); aura.rotation.x = -Math.PI / 2; root.add(aura);
    const gs = glowSprite(0xff5252, 2.6, 0.4); gs.position.y = 1.0; body.add(gs);
    flashR = 0.75; anim = (_e, now, s) => { body.position.y = Math.abs(Math.sin(now * 2.2 + s)) * 0.08; const k = 1 + Math.sin(now * 3) * 0.08; aura.scale.set(k, k, 1); cape.update(now, 0.16, 5); bs.pose(1, 0.5 + Math.sin(now * 2.2 + s) * 0.35, 0.5); };
  }
  const glbE = instantiate('enemies', type, type === 'boss' ? 1.9 : type === 'fox' || type === 'wolf' ? 0.7 : 1.2);
  if (glbE) { // modelo .glb substitui o procedural (mantém o salto/andar do procedural apenas na posição)
    body.clear(); body.add(glbE.group); const prev = anim; let last = 0; anim = (e, now, sd) => { prev(e, now, sd); glbE.update(Math.min(0.1, Math.max(0, now - last))); last = now; };
  }
  const flash = mesh(sph(flashR * 1.15, 8, 6), glow(0xffffff, 0.55), 0, flashR * 1.2, 0); flash.visible = false; root.add(flash);
  const slow = mesh(sph(flashR * 1.35, 10, 8), glow(0x80d8ff, 0.3), 0, flashR * 1.1, 0); slow.visible = false; root.add(slow);
  root.scale.setScalar(type === 'boss' ? ENEMY_SCALE * 1.15 : ENEMY_SCALE);
  void def; return { group: root, body, flash, slow, anim };
}

// ---------- miniaturas das cartas (render estático, fora da tela) ----------
export function renderTowerIcons(px: number): Record<TowerId, HTMLCanvasElement> {
  const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); r.setPixelRatio(1); r.setSize(px, px, false);
  r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.3; r.setClearColor(0x000000, 0);
  const sc = new THREE.Scene(); sc.add(new THREE.HemisphereLight(0xcfe0ff, 0x3a3326, 1.5));
  const key = new THREE.DirectionalLight(0xfff0d8, 2.6); key.position.set(3, 4, 2.5); sc.add(key);
  const rim = new THREE.DirectionalLight(0x9ec9ff, 1.4); rim.position.set(-3, 2, -2); sc.add(rim);
  const cam = new THREE.PerspectiveCamera(27, 1, 0.1, 50); cam.position.set(2.5, 1.5, 1.8); cam.lookAt(-0.05, 0.85, 0);
  const out = {} as Record<TowerId, HTMLCanvasElement>;
  for (const id of Object.keys(TOWERS) as TowerId[]) {
    const v = buildTower(id, 1); sc.add(v.group); v.group.scale.setScalar(1);
    const fake = { aim: 0, recoil: 0 } as Tower; v.anim(fake, 0.5); v.anim(fake, 0.62);
    r.render(sc, cam); const c = document.createElement('canvas'); c.width = c.height = px; c.getContext('2d')!.drawImage(r.domElement, 0, 0); out[id] = c; sc.remove(v.group);
  }
  r.dispose(); return out;
}

// ---------- FX ----------
interface Fx { obj: THREE.Object3D; t: number; dur: number; update: (p: number, dt: number) => void; mats: THREE.Material[] }

export class World3D {
  readonly renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene(); private camera = new THREE.PerspectiveCamera(27, 1, 0.1, 200);
  private area: Area = { x: 0, y: 0, w: 100, h: 100 }; private cssH = 100;
  private tViews = new Map<number, TView>(); private eViews = new Map<number, EView>(); private pViews = new Map<number, THREE.Object3D>();
  private composer: EffectComposer | null = null; private composerDirty = true; private fxOn = true; private ema = 0.016; private frames = 0;
  private slots: THREE.Mesh[] = []; private fxs: Fx[] = []; private shakeT = 0; private shakeAmp = 0; private time = 0;
  private marker: THREE.Mesh; private range: THREE.Group; private range2: THREE.Mesh; private castRing: THREE.Mesh; private rangeFill: THREE.Mesh; private rangeLine: THREE.Mesh;
  private motes!: THREE.Points; private crystal!: THREE.Group; private portalSwirl!: THREE.Mesh; private mists: THREE.Sprite[] = [];
  private ray = new THREE.Raycaster(); private tmp = new THREE.Vector3(); private plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private sun: THREE.DirectionalLight; private baseCam = new THREE.Vector3(); private target = new THREE.Vector3(COLS / 2, 0, ROWS / 2);

  constructor(host: HTMLElement, private sim: Sim, dpr: number) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    const q = Math.min(dpr, 2); // 3D em no máx. 2x: equilíbrio nitidez/bateria em iPhones 3x
    this.renderer.setPixelRatio(q); this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping; this.renderer.toneMappingExposure = 1.1; this.renderer.setClearColor(0x000000, 0);
    { const pm = new THREE.PMREMGenerator(this.renderer); this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; this.scene.environmentIntensity = 0.14; pm.dispose(); } // luz de ambiente (IBL): reflexos em metal/seda/jade
    const cv = this.renderer.domElement; cv.style.position = 'absolute'; cv.style.left = '0'; cv.style.top = '0'; cv.style.pointerEvents = 'none';
    host.insertBefore(cv, host.firstChild);

    const th = sim.level.theme, id = sim.level.id;
    const sky = [0x1b2a3f, 0x1c1834, 0x3a1f1c][id - 1] ?? 0x1b2a3f;
    this.scene.background = new THREE.Color(sky); this.scene.fog = new THREE.Fog(sky, 38, 95);
    this.scene.add(new THREE.HemisphereLight([0x9ec9ff, 0xb9a8ff, 0xffb089][id - 1] ?? 0x9ec9ff, 0x2a2f1f, 1.15));
    this.sun = new THREE.DirectionalLight([0xfff0d0, 0xd8d0ff, 0xffd2a8][id - 1] ?? 0xfff0d0, 2.4);
    this.sun.position.set(this.target.x - 6, 15, this.target.z + 8); this.sun.target.position.copy(this.target); this.scene.add(this.sun, this.sun.target);
    this.sun.castShadow = true; const s = this.sun.shadow; s.mapSize.set(q >= 2 ? 1536 : 2048, q >= 2 ? 1536 : 2048); s.camera.left = -15; s.camera.right = 15; s.camera.top = 11; s.camera.bottom = -11; s.camera.near = 1; s.camera.far = 45; s.bias = -0.0006; s.normalBias = 0.03;
    const rim = new THREE.DirectionalLight(th.accent, 0.7); rim.position.set(this.target.x + 8, 6, this.target.z - 10); this.scene.add(rim);

    this.buildEnvironment();
    // espaços de construção: hexágonos com "+" (somem quando ocupados)
    const slotTex = canvasTex(128, 128, (g) => {
      g.strokeStyle = 'rgba(255,214,90,0.95)'; g.lineWidth = 6; g.fillStyle = 'rgba(255,214,90,0.14)'; g.beginPath();
      for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; g.lineTo(64 + Math.cos(a) * 54, 64 + Math.sin(a) * 54); } g.closePath(); g.fill(); g.stroke();
      g.fillStyle = 'rgba(255,230,140,0.95)'; g.fillRect(52, 30, 24, 68); g.fillRect(30, 52, 68, 24);
    });
    const slotMat = new THREE.MeshBasicMaterial({ map: slotTex, transparent: true, depthWrite: false, opacity: 0.8 });
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      if (!sim.canBuild(c, r)) continue;
      let near = false; for (let dc = -1; dc <= 1; dc++) for (let dr = -1; dr <= 1; dr++) if (sim.pathTiles.has(`${c + dc},${r + dr}`)) near = true;
      if (!near) continue;
      const m = new THREE.Mesh(geo('plane1', () => new THREE.PlaneGeometry(1, 1)), slotMat); m.rotation.x = -Math.PI / 2; m.scale.set(0.72, 0.72, 1);
      m.position.set(c + 0.5, 0.05, r + 0.5); m.renderOrder = 2; m.userData.slot = [c, r]; this.scene.add(m); this.slots.push(m);
    }

    const flat = (w: number, c: number, o: number) => { const m = new THREE.Mesh(geo('plane1', () => new THREE.PlaneGeometry(1, 1)), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.scale.set(w, w, 1); m.renderOrder = 3; m.visible = false; this.scene.add(m); return m; };
    this.marker = flat(0.94, 0x69f0ae, 0.35);
    this.range = new THREE.Group(); this.scene.add(this.range); this.range.visible = false;
    this.rangeFill = new THREE.Mesh(geo('circ1', () => new THREE.CircleGeometry(1, 64)), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.1, depthWrite: false })); this.rangeFill.rotation.x = -Math.PI / 2;
    this.rangeLine = new THREE.Mesh(geo('ring.98', () => new THREE.RingGeometry(0.975, 1, 96)), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, depthWrite: false })); this.rangeLine.rotation.x = -Math.PI / 2;
    this.range.add(this.rangeFill, this.rangeLine); this.range.position.y = 0.16; this.range.renderOrder = 3;
    this.range2 = new THREE.Mesh(geo('ring.985', () => new THREE.RingGeometry(0.985, 1, 96)), new THREE.MeshBasicMaterial({ color: 0xffd54f, transparent: true, opacity: 0.45, depthWrite: false })); this.range2.rotation.x = -Math.PI / 2; this.range2.visible = false; this.range2.position.y = 0.17; this.scene.add(this.range2);
    this.castRing = this.range2.clone(); this.castRing.material = new THREE.MeshBasicMaterial({ color: 0xfff176, transparent: true, opacity: 0.9, depthWrite: false }); this.scene.add(this.castRing); this.castRing.visible = false;
  }

  // ----- ambiente -----
  private buildEnvironment() {
    const sim = this.sim, th = sim.level.theme, R = rng(sim.level.decorSeed * 7 + 3);
    const bright = (c: number, k: number) => new THREE.Color(c).multiplyScalar(k).getHex();
    // chão do tabuleiro (textura pintada por tile)
    const PX = 96, tex = canvasTex(COLS * PX, ROWS * PX, (g) => {
      for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
        g.fillStyle = hex(bright((c + r) % 2 ? th.ground : th.ground2, 1.75)); g.fillRect(c * PX, r * PX, PX, PX);
        for (let i = 0; i < 26; i++) { g.fillStyle = `rgba(${R() < 0.5 ? '255,255,255' : '0,0,0'},${0.03 + R() * 0.05})`; g.beginPath(); g.arc(c * PX + R() * PX, r * PX + R() * PX, 1 + R() * 4, 0, 7); g.fill(); }
        for (let i = 0; i < 5; i++) { g.strokeStyle = `rgba(210,255,200,${0.06 + R() * 0.07})`; g.lineWidth = 2; const x = c * PX + R() * PX, y = r * PX + R() * PX; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (R() - 0.5) * 8, y - 8 - R() * 8); g.stroke(); }
      }
    });
    tex.anisotropy = 8; tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    const painted = mapImage(sim.level.id); // mapa pintado (imagem) substitui o chão procedural
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(COLS, ROWS), painted ? new THREE.MeshStandardMaterial({ map: painted.tex, roughness: 1, color: 0x707070, emissive: 0xffffff, emissiveMap: painted.tex, emissiveIntensity: 0.7 }) : new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 }));
    ground.rotation.x = -Math.PI / 2; ground.position.set(COLS / 2, 0, ROWS / 2); ground.receiveShadow = true; this.scene.add(ground);
    const outer = new THREE.Mesh(new THREE.PlaneGeometry(140, 100), new THREE.MeshStandardMaterial({ color: bright(th.ground, 1.25), roughness: 1 }));
    outer.rotation.x = -Math.PI / 2; outer.position.set(COLS / 2, -0.03, ROWS / 2 - 8); outer.receiveShadow = true; this.scene.add(outer);

    // trilha em lajes de pedra
    const cobble = canvasTex(256, 256, (g) => {
      g.fillStyle = '#c9b48a'; g.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 18; i++) { const x = R() * 256, y = R() * 256, w = 36 + R() * 40, h = 28 + R() * 30; g.fillStyle = `rgba(${R() < 0.5 ? '0,0,0' : '255,255,255'},${0.06 + R() * 0.1})`; g.beginPath(); g.roundRect(x, y, w, h, 10); g.fill(); g.strokeStyle = 'rgba(0,0,0,0.18)'; g.lineWidth = 3; g.stroke(); }
    });
    cobble.wrapS = cobble.wrapT = THREE.RepeatWrapping; cobble.anisotropy = 8;
    const tiles = [...sim.pathTiles].map((k) => k.split(',').map(Number) as [number, number]).filter(([c, r]) => c >= -1 && c <= COLS && r >= -1 && r <= ROWS);
    const slabs = new THREE.InstancedMesh(box(0.98, 0.13, 0.98), new THREE.MeshStandardMaterial({ map: cobble, color: 0xffffff, roughness: 0.9 }), tiles.length);
    const m4 = new THREE.Matrix4(), col = new THREE.Color();
    tiles.forEach(([c, r], i) => { m4.makeTranslation(c + 0.5, 0.065, r + 0.5); slabs.setMatrixAt(i, m4); col.setHex(th.path).multiplyScalar(1.15 + (R() - 0.5) * 0.3); slabs.setColorAt(i, col); });
    slabs.castShadow = false; slabs.receiveShadow = true; if (!(painted && painted.hidePath)) this.scene.add(slabs);

    // decoração (bloqueia construção) + cenário ao redor
    const pine = (x: number, z: number, s: number) => {
      const g = new THREE.Group(); g.add(mesh(cyl(0.06, 0.09, 0.4, 6), std(0x5d4037), 0, 0.2, 0));
      [[0.42, 0.5, 0.42], [0.34, 0.45, 0.72], [0.25, 0.42, 0.98]].forEach(([r, h, y], i) => g.add(mesh(cone(r, h, 7), std(i % 2 ? 0x2a7a4b : 0x1f6a40, { rough: 0.9 }), 0, y + 0.1, 0)));
      g.position.set(x, 0, z); g.scale.setScalar(s); g.rotation.y = R() * 6; this.scene.add(g); return g;
    };
    const rock = (x: number, z: number, s: number) => { const g = mesh(ico(0.34, 0), std(0x7d8892, { rough: 0.95 }), x, 0.2 * s, z); g.scale.set(s * 1.2, s * 0.8, s); g.rotation.set(R(), R() * 6, R() * 0.4); this.scene.add(g); const g2 = mesh(ico(0.2, 0), std(0x68737c, { rough: 0.95 }), x + 0.3 * s, 0.1 * s, z + 0.18 * s); g2.scale.setScalar(s); this.scene.add(g2); };
    const bamboo = (x: number, z: number, s: number) => { const g = new THREE.Group(); for (let i = 0; i < 4; i++) { const h = 1 + R() * 0.7, bx = (R() - 0.5) * 0.5, bz = (R() - 0.5) * 0.5; g.add(mesh(cyl(0.035, 0.04, h, 6), std(0x6bbf59, { rough: 0.6 }), bx, h / 2, bz)); for (const y of [0.3, 0.65]) g.add(mesh(cyl(0.045, 0.045, 0.025, 6), std(0x3e8e41), bx, y * h, bz)); g.add(mesh(cone(0.12, 0.3, 4), std(0x7ed66a), bx, h + 0.06, bz)); } g.position.set(x, 0, z); g.scale.setScalar(s); this.scene.add(g); };
    for (const [k, kind] of sim.decor) { const [c, r] = k.split(',').map(Number), x = c + 0.5 + (R() - 0.5) * 0.2, z = r + 0.5 + (R() - 0.5) * 0.2, s = 0.85 + R() * 0.45; (kind === 0 ? pine : kind === 1 ? rock : bamboo)(x, z, s); }
    for (let i = 0; i < 90; i++) { // cinturão externo
      const side = R(); let x: number, z: number;
      if (side < 0.45) { x = -2 + R() * (COLS + 4); z = -1 - R() * 7; } else if (side < 0.7) { x = -1.2 - R() * 5; z = -1 + R() * (ROWS + 3); } else if (side < 0.9) { x = COLS + 1.2 + R() * 5; z = -1 + R() * (ROWS + 3); } else { x = -2 + R() * (COLS + 4); z = ROWS + 1.2 + R() * 3; }
      const near = [...sim.pathTiles].some((k) => { const [c, r] = k.split(',').map(Number); return Math.abs(c + 0.5 - x) < 1.3 && Math.abs(r + 0.5 - z) < 1.3; }); if (near) continue;
      const v = R(); (v < 0.62 ? pine : v < 0.82 ? rock : bamboo)(x, z, 0.9 + R() * 0.9);
    }
    // montanhas distantes
    for (let i = 0; i < 9; i++) { const m = mesh(cone(3 + R() * 3, 6 + R() * 7, 6), std(bright(th.ground, 0.9), { rough: 1 }), -6 + i * 4.2 + R() * 2, 2.5, -15 - R() * 8); m.castShadow = false; m.rotation.y = R() * 6; m.scale.x = 1.4; this.scene.add(m); }

    // portal de entrada
    const first = sim.pathPts[0], fx = Math.min(Math.max(first.x * U, 0.5), COLS - 0.5), fz = Math.min(Math.max(first.y * U, 0.5), ROWS - 0.5);
    const horiz = Math.abs(sim.pathPts[1].x - first.x) > Math.abs(sim.pathPts[1].y - first.y);
    const portal = new THREE.Group(); portal.position.set(fx, 0.95, fz); portal.rotation.x = -0.35; void horiz;
    const pr = mesh(tor(0.72, 0.08, 8, 32), std(0x3a1010, { emissive: 0xb71c1c, ei: 0.9, rough: 0.5 }), 0, 0, 0); portal.add(pr);
    const sw = canvasTex(128, 128, (g) => { const gr = g.createRadialGradient(64, 64, 4, 64, 64, 64); gr.addColorStop(0, '#000'); gr.addColorStop(0.5, '#3a0030'); gr.addColorStop(0.85, '#ff2e63'); gr.addColorStop(1, 'rgba(255,46,99,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); g.strokeStyle = 'rgba(255,120,160,0.7)'; g.lineWidth = 4; for (let k = 0; k < 4; k++) { g.beginPath(); for (let a = 0; a < 12; a += 0.2) { const rr = 6 + a * 4.6; g.lineTo(64 + Math.cos(a + k * 1.57) * rr, 64 + Math.sin(a + k * 1.57) * rr); } g.stroke(); } });
    this.portalSwirl = new THREE.Mesh(geo('circ.7', () => new THREE.CircleGeometry(0.7, 32)), new THREE.MeshBasicMaterial({ map: sw, transparent: true, side: THREE.DoubleSide })); portal.add(this.portalSwirl);
    const pg = glowSprite(0xff3d71, 2.6, 0.55); portal.add(pg); this.scene.add(portal);

    // portão torii + cristal da veia espiritual
    const last = sim.pathPts[sim.pathPts.length - 1], prevP = sim.pathPts[sim.pathPts.length - 2];
    const lx = Math.min(Math.max(last.x * U, 0.5), COLS - 0.5), lz = Math.min(Math.max(last.y * U, 0.5), ROWS - 0.5);
    const lh = Math.abs(last.x - prevP.x) > Math.abs(last.y - prevP.y);
    const dx = lh ? Math.sign(last.x - prevP.x) : 0, dz = lh ? 0 : Math.sign(last.y - prevP.y);
    if (!lh) {
      const torii = new THREE.Group(), red = std(0xc62828, { rough: 0.55, emissive: 0x330000, ei: 0.4 });
      for (const sd of [-1, 1]) torii.add(mesh(cyl(0.09, 0.11, 1.5, 8), red, sd * 0.62, 0.75, 0));
      torii.add(mesh(box(1.75, 0.14, 0.2), red, 0, 1.5, 0)); torii.add(mesh(box(1.45, 0.1, 0.14), std(0x1a1a1f), 0, 1.3, 0)); torii.add(mesh(box(1.95, 0.07, 0.24), std(0x1a1a1f), 0, 1.62, 0));
      torii.position.set(lx - dx * 0.2, 0, lz - dz * 0.2); this.scene.add(torii);
    } else {
      for (const sd of [-1, 1]) { // lanternas de pedra ladeando o fim da trilha
        const l = new THREE.Group(); l.add(mesh(cyl(0.12, 0.16, 0.5, 6), std(0x8a93a0), 0, 0.25, 0)); l.add(mesh(box(0.3, 0.26, 0.3), std(0xdfe4ea, { emissive: 0xffc46b, ei: 0.8 }), 0, 0.64, 0));
        l.add(mesh(cone(0.28, 0.22, 4), std(0x5b6370), 0, 0.92, 0)); l.add(glowSprite(0xffc46b, 1.2, 0.6)); l.children[l.children.length - 1].position.y = 0.64;
        l.position.set(lx - dx * 0.1, 0, lz + sd * 0.78); this.scene.add(l);
      }
    }
    this.crystal = new THREE.Group(); this.crystal.position.set(lx + dx * 0.15, 0.85, lz + dz * 0.15);
    this.crystal.add(mesh(geo('oct.3', () => new THREE.OctahedronGeometry(0.3, 0)), std(0xaef6ff, { emissive: 0x29d4ff, ei: 1.3, rough: 0.2, metal: 0.2 }), 0, 0, 0));
    this.crystal.add(glowSprite(0x7ae7ff, 2.4, 0.85)); const cr = mesh(tor(0.45, 0.015, 6, 36), glow(0x7ae7ff, 0.8), 0, 0, 0); cr.rotation.x = Math.PI / 2; this.crystal.add(cr); this.scene.add(this.crystal);

    // partículas ambientes e névoa
    const N = 140, pos = new Float32Array(N * 3); for (let i = 0; i < N; i++) { pos[i * 3] = R() * COLS; pos[i * 3 + 1] = 0.3 + R() * 3; pos[i * 3 + 2] = R() * ROWS - 1; }
    const pg2 = new THREE.BufferGeometry(); pg2.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.motes = new THREE.Points(pg2, new THREE.PointsMaterial({ map: glowTexture(), color: th.accent, size: 0.16, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false })); this.scene.add(this.motes);
    for (let i = 0; i < 9; i++) { const m = glowSprite(0xdfe9ff, 9 + R() * 5, painted ? 0.025 : 0.07); m.position.set(R() * COLS, 0.5 + R() * 0.6, R() * ROWS - 2); this.scene.add(m); this.mists.push(m); }
  }

  // ----- câmera / tela -----
  setSize(w: number, h: number) { this.cssH = h; this.renderer.setSize(w, h, true); }
  setArea(x: number, y: number, w: number, h: number) { this.area = { x, y, w, h }; this.composerDirty = true; this.camera.aspect = w / h; this.fitCamera(); }
  private fitCamera() {
    const cam = this.camera, el = (66 * Math.PI) / 180, dir = new THREE.Vector3(0, Math.sin(el), Math.cos(el));
    const corners: THREE.Vector3[] = []; for (const x of [0, COLS]) for (const z of [0, ROWS]) for (const y of [0, 1.7]) corners.push(new THREE.Vector3(x, y, z));
    let lo = 6, hi = 90;
    for (let i = 0; i < 34; i++) {
      const d = (lo + hi) / 2; cam.position.copy(this.target).addScaledVector(dir, d); cam.lookAt(this.target); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
      const ok = corners.every((c) => { const p = c.clone().project(cam); return Math.abs(p.x) <= 0.992 && Math.abs(p.y) <= 0.992; });
      if (ok) hi = d; else lo = d;
    }
    cam.position.copy(this.target).addScaledVector(dir, hi * 1.005); cam.lookAt(this.target); cam.updateMatrixWorld(); cam.updateProjectionMatrix(); this.baseCam.copy(cam.position);
  }
  shake(amp: number, dur: number) { this.shakeAmp = Math.max(this.shakeAmp, amp); this.shakeT = Math.max(this.shakeT, dur); }

  /** px CSS (relativos ao container) -> tile do campo */
  pick(px: number, py: number): { c: number; r: number } | null {
    const a = this.area; if (px < a.x || py < a.y || px > a.x + a.w || py > a.y + a.h) return null;
    this.ray.setFromCamera(new THREE.Vector2(((px - a.x) / a.w) * 2 - 1, -(((py - a.y) / a.h) * 2 - 1)), this.camera);
    if (!this.ray.ray.intersectPlane(this.plane, this.tmp)) return null;
    const c = Math.floor(this.tmp.x), r = Math.floor(this.tmp.z);
    return c >= 0 && r >= 0 && c < COLS && r < ROWS ? { c, r } : null;
  }
  /** posição em unidades do mundo (tiles) -> px CSS */
  project(x: number, y: number, z: number) {
    const v = this.tmp.set(x, y, z).project(this.camera), a = this.area;
    return { x: a.x + ((v.x + 1) / 2) * a.w, y: a.y + ((1 - v.y) / 2) * a.h };
  }
  /** coordenadas da sim (px) -> px de tela */
  simToScreen(sx: number, sy: number, h = 0.5) { return this.project(sx * U, h, sy * U); }

  // ----- efeitos -----
  private addFx(obj: THREE.Object3D, dur: number, update: Fx['update'], mats: THREE.Material[] = []) { this.scene.add(obj); this.fxs.push({ obj, t: 0, dur, update, mats }); }
  ring(sx: number, sy: number, rPx: number, color: number, dur = 0.5, y = 0.2) {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const m = new THREE.Mesh(geo('ring.9', () => new THREE.RingGeometry(0.88, 1, 56)), mat); m.rotation.x = -Math.PI / 2; m.position.set(sx * U, y, sy * U);
    const R = rPx * U; this.addFx(m, dur, (p) => { const e = 1 - (1 - p) * (1 - p); m.scale.setScalar(Math.max(0.01, R * e)); mat.opacity = 0.9 * (1 - p); }, [mat]);
  }
  private spark(x: number, y: number, z: number, color: number, size: number, dur: number, vx = 0, vy = 0.8, vz = 0, op = 0.9) {
    const s = glowSprite(color, size, op); s.position.set(x, y, z); const m = s.material as THREE.SpriteMaterial;
    this.addFx(s, dur, (p, dt) => { s.position.x += vx * dt; s.position.y += vy * dt; s.position.z += vz * dt; m.opacity = op * (1 - p); s.scale.setScalar(size * (1 - p * 0.5)); }, [m]);
  }
  private smoke(x: number, z: number, size: number, dur: number, dark = 0.35) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0x2a2623, transparent: true, opacity: dark, depthWrite: false })); s.position.set(x, 0.3, z); const m = s.material as THREE.SpriteMaterial;
    const vx = (Math.random() - 0.5) * 0.5, vz = (Math.random() - 0.5) * 0.5;
    this.addFx(s, dur, (p, dt) => { s.position.x += vx * dt; s.position.z += vz * dt; s.position.y += 0.7 * dt; m.opacity = dark * (1 - p); s.scale.setScalar(size * (0.5 + p)); }, [m]);
  }
  private explosion(sx: number, sy: number, r: number) {
    const x = sx * U, z = sy * U; this.spark(x, 0.5, z, 0xffffff, r * 1.3, 0.16, 0, 0, 0, 1); this.spark(x, 0.5, z, 0xffb74d, r * 2.8, 0.45, 0, 0.3, 0, 0.9);
    this.spark(x, 0.9, z, 0xff6a2a, r * 2.0, 0.65, 0, 0.9, 0, 0.8);
    for (let i = 0; i < 10; i++) this.spark(x, 0.3, z, i % 2 ? 0xffa040 : 0xffe082, 0.2 + Math.random() * 0.15, 0.6 + Math.random() * 0.5, (Math.random() - 0.5) * 4, 1.5 + Math.random() * 2.5, (Math.random() - 0.5) * 4, 1);
    for (let i = 0; i < 5; i++) this.smoke(x + (Math.random() - 0.5) * 0.4, z + (Math.random() - 0.5) * 0.4, r * 2.2, 1.4 + Math.random() * 0.8);
    const sc = new THREE.Mesh(geo('circ1', () => new THREE.CircleGeometry(1, 20)), new THREE.MeshBasicMaterial({ color: 0x0b0806, transparent: true, opacity: 0.45, depthWrite: false })); // marca de queimado
    sc.rotation.x = -Math.PI / 2; sc.position.set(x, 0.045, z); sc.scale.setScalar(r * 0.8); sc.renderOrder = 1; this.addFx(sc, 3.5, (p) => { (sc.material as THREE.MeshBasicMaterial).opacity = 0.45 * (1 - p); }, [sc.material as THREE.Material]);
  }
  private boltFx(pts: [number, number][], color: number, dur: number, jag: number, y: number) {
    const v: THREE.Vector3[] = [new THREE.Vector3(pts[0][0] * U, y, pts[0][1] * U)];
    for (let i = 1; i < pts.length; i++) { const a = v[v.length - 1], b = new THREE.Vector3(pts[i][0] * U, y, pts[i][1] * U); for (let j = 1; j <= 5; j++) { const f = j / 5; v.push(new THREE.Vector3(a.x + (b.x - a.x) * f + (j < 5 ? (Math.random() - 0.5) * jag : 0), a.y + (b.y - a.y) * f + (j < 5 ? (Math.random() - 0.5) * jag * 0.6 : 0), a.z + (b.z - a.z) * f + (j < 5 ? (Math.random() - 0.5) * jag : 0))); } }
    const g = new THREE.Group(), mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false }), core = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false });
    const curve = new THREE.CatmullRomCurve3(v, false, 'catmullrom', 0.1);
    g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, v.length * 2, 0.075, 5, false), mat), new THREE.Mesh(new THREE.TubeGeometry(curve, v.length * 2, 0.028, 5, false), core));
    this.addFx(g, dur, (p) => { mat.opacity = 0.8 * (1 - p); core.opacity = 1 - p; }, [mat, core]);
    g.userData.dispose = () => g.children.forEach((c) => (c as THREE.Mesh).geometry.dispose());
  }

  fxEvent(ev: SimEvent) {
    switch (ev.k) {
      case 'hit': if (this.fxs.length < 140) this.spark(ev.x * U, 0.55, ev.y * U, DMG_COLOR[ev.dmgType], 0.55, 0.22, 0, 0.5, 0, 0.95); break;
      case 'death': {
        const n = ev.type === 'boss' ? 18 : 4, c = ENEMIES[ev.type].color;
        for (let i = 0; i < n; i++) this.spark(ev.x * U, 0.4, ev.y * U, c, 0.3 + Math.random() * 0.2, 0.7 + Math.random() * 0.5, (Math.random() - 0.5) * 1.2, 0.8 + Math.random() * 1.2, (Math.random() - 0.5) * 1.2, 0.9);
        if (ev.type === 'boss') { this.explosion(ev.x, ev.y, 1.6); this.ring(ev.x, ev.y, 150, 0xff5252, 0.8); this.shake(0.22, 0.4); this.spark(ev.x * U, 0.8, ev.y * U, 0xff8a80, 4, 0.5); }
        break;
      }
      case 'leak': this.shake(0.12, 0.2); break;
      case 'bolt': this.boltFx(ev.pts, 0xfff176, 0.28, 0.22, 0.75); break;
      case 'splash': {
        this.ring(ev.x, ev.y, ev.r, 0xff8a50, 0.4); this.explosion(ev.x, ev.y, Math.max(0.5, ev.r * U)); this.shake(0.08, 0.15);
        for (let i = 0; i < 7; i++) this.spark(ev.x * U, 0.2, ev.y * U, 0xffa040, 0.28, 0.55, (Math.random() - 0.5) * 2.2, 1.2 + Math.random() * 1.6, (Math.random() - 0.5) * 2.2, 0.95);
        break;
      }
      case 'pulse': this.ring(ev.x, ev.y, ev.r, ev.color, 0.55, 0.22); this.spark(ev.x * U, 0.6, ev.y * U, ev.color, ev.r * U * 1.4, 0.4, 0, 0, 0, 0.35); break;
      case 'spell':
        if (ev.spell === 'lightning') {
          this.shake(0.3, 0.45); this.boltFx([[ev.x + 20, -TILE * 9], [ev.x, ev.y]], 0xffffff, 0.55, 0.5, 0);
          const mat = new THREE.MeshBasicMaterial({ color: 0xfff6b0, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }); const col = new THREE.Mesh(cyl(0.6, 0.6, 16, 16), mat); col.position.set(ev.x * U, 8, ev.y * U);
          this.addFx(col, 0.6, (p) => { col.scale.set(1 - p, 1, 1 - p); mat.opacity = 0.8 * (1 - p); }, [mat]);
          this.ring(ev.x, ev.y, 1.7 * TILE, 0xfff176, 0.6); this.spark(ev.x * U, 0.6, ev.y * U, 0xffffff, 5, 0.4, 0, 0, 0, 0.9);
        } else this.ring(ev.x, ev.y, 11 * TILE, 0x80d8ff, 0.9, 0.3);
        break;
      default: break;
    }
  }

  // ----- sincronização + desenho -----
  render(dt: number, view: ViewState) {
    const sim = this.sim, now = (this.time += dt);
    for (const m of this.slots) { const [c, r] = m.userData.slot as [number, number]; m.visible = sim.canBuild(c, r); }
    (this.slots[0]?.material as THREE.MeshBasicMaterial | undefined)?.setValues({ opacity: 0.6 + Math.sin(now * 3) * 0.2 });
    // torres
    const alive = new Set<number>();
    for (const t of sim.towers) {
      alive.add(t.uid); let v = this.tViews.get(t.uid);
      if (!v || v.level !== t.level) {
        if (v) this.scene.remove(v.group); v = buildTower(t.type, t.level); this.tViews.set(t.uid, v); this.scene.add(v.group);
        v.group.position.set(t.x * U, 0, t.y * U); const bump = v.group.scale; bump.setScalar(0.01); v.group.userData.pop = 0;
      }
      const pop = Math.min(1, (v.group.userData.pop ?? 1) + dt * 4); v.group.userData.pop = pop; const k = 1 - Math.pow(1 - pop, 3) * Math.cos(pop * 6) * 0.5 - (1 - pop) * 0.0; v.group.scale.setScalar(TOWER_SCALE * Math.max(0.01, pop < 1 ? k : 1));
      v.anim(t, now);
    }
    for (const [id, v] of this.tViews) if (!alive.has(id)) { this.scene.remove(v.group); this.tViews.delete(id); }
    // inimigos
    const eAlive = new Set<number>();
    for (const e of sim.enemies) {
      eAlive.add(e.uid); let v = this.eViews.get(e.uid);
      if (!v) { v = buildEnemy(e.type); this.eViews.set(e.uid, v); this.scene.add(v.group); }
      v.group.position.set(e.x * U, 0.13, e.y * U); v.group.rotation.y = -e.ang; v.anim(e, now, e.uid * 1.37);
      v.flash.visible = e.flash > 0; v.slow.visible = sim.time < e.slowUntil && e.slowFactor > 0.05;
    }
    for (const [id, v] of this.eViews) if (!eAlive.has(id)) { this.scene.remove(v.group); this.eViews.delete(id); }
    // projéteis
    const pAlive = new Set<number>();
    for (const p of sim.projectiles) {
      pAlive.add(p.uid); let o = this.pViews.get(p.uid);
      if (!o) { o = this.makeProjectile(p); this.pViews.set(p.uid, o); this.scene.add(o); }
      o.position.set(p.x * U, p.kind === 'sword' ? 0.85 : 0.9 + Math.sin(Math.min(1, 1) * 3) * 0.0, p.y * U); o.rotation.y = -p.ang; o.rotation.x = now * 6;
      if (this.fxs.length < 160 && (p.uid + Math.floor(now * 30)) % 2 === 0) this.spark(o.position.x, o.position.y, o.position.z, p.kind === 'fire' ? 0xff9e40 : 0x9fe0ff, p.kind === 'fire' ? 0.55 : 0.32, 0.28, 0, 0, 0, 0.7);
      if (p.kind === 'fire') { o.rotation.set(0, 0, 0); o.scale.setScalar(1 + Math.sin(now * 20) * 0.1); }
    }
    for (const [id, o] of this.pViews) if (!pAlive.has(id)) { this.scene.remove(o); this.pViews.delete(id); }
    // fx
    for (const f of this.fxs) { f.t += dt; f.update(Math.min(1, f.t / f.dur), dt); }
    this.fxs = this.fxs.filter((f) => { if (f.t < f.dur) return true; this.scene.remove(f.obj); f.mats.forEach((m) => m.dispose()); (f.obj.userData.dispose as (() => void) | undefined)?.(); return false; });
    // ambiente animado
    this.crystal.rotation.y = now * 0.8; this.crystal.position.y = 0.85 + Math.sin(now * 1.6) * 0.1; this.portalSwirl.rotation.z = -now * 1.4;
    const pa = (this.motes.geometry.getAttribute('position') as THREE.BufferAttribute);
    for (let i = 0; i < pa.count; i++) { pa.setY(i, pa.getY(i) + dt * (0.12 + (i % 5) * 0.03)); pa.setX(i, pa.getX(i) + Math.sin(now * 0.5 + i) * dt * 0.1); if (pa.getY(i) > 3.4) pa.setY(i, 0.2); }
    pa.needsUpdate = true; this.mists.forEach((m, i) => { m.position.x += Math.sin(now * 0.08 + i) * dt * 0.15; });

    this.updateMarkers(view, now);

    // câmera (tremor) e desenho na área do campo
    this.camera.position.copy(this.baseCam);
    if (this.shakeT > 0) { this.shakeT -= dt; const a = this.shakeAmp * Math.min(1, this.shakeT * 4); this.camera.position.x += (Math.random() - 0.5) * a; this.camera.position.y += (Math.random() - 0.5) * a * 0.6; this.camera.lookAt(this.target); if (this.shakeT <= 0) this.shakeAmp = 0; } else this.camera.lookAt(this.target);
    const a = this.area;
    this.renderer.setScissorTest(true); this.renderer.setViewport(a.x, this.cssH - a.y - a.h, a.w, a.h); this.renderer.setScissor(a.x, this.cssH - a.y - a.h, a.w, a.h);
    // pós-processamento (bloom) com queda automática se o aparelho não sustentar ~28 fps
    const force = (window as unknown as { __fxForce?: boolean }).__fxForce;
    if (this.fxOn && !force && ++this.frames > 90) { this.ema = this.ema * 0.95 + Math.min(dt, 0.2) * 0.05; if (this.frames > 240 && this.ema > 0.036) this.fxOn = false; }
    if (this.fxOn) {
      if (!this.composer) {
        const c = new EffectComposer(this.renderer); c.addPass(new RenderPass(this.scene, this.camera));
        c.addPass(new UnrealBloomPass(new THREE.Vector2(a.w, a.h), 0.4, 0.4, 2.4)); c.addPass(new OutputPass()); this.composer = c;
      }
      if (this.composerDirty) { this.composer.setPixelRatio(this.renderer.getPixelRatio()); this.composer.setSize(a.w, a.h); this.composerDirty = false; }
      this.composer.render(dt);
    } else this.renderer.render(this.scene, this.camera);
    this.camera.position.copy(this.baseCam); this.camera.lookAt(this.target); this.camera.updateMatrixWorld();
  }

  private makeProjectile(p: Projectile): THREE.Object3D {
    if (p.kind === 'sword') { const s = makeSword(0.55); return s; }
    const g = new THREE.Group(); g.add(mesh(sph(0.16, 8, 6), glow(0xff9e40, 1))); g.add(mesh(sph(0.09, 6, 5), glow(0xfff3b0, 1))); g.add(glowSprite(0xff7043, 1.1, 0.8)); return g;
  }

  private updateMarkers(v: ViewState, now: number) {
    const sim = this.sim; this.marker.visible = false; this.range.visible = false; this.range2.visible = false; this.castRing.visible = false;
    const ringAt = (x: number, z: number, rTiles: number, col: number) => { this.range.position.set(x, 0.16, z); this.range.scale.set(rTiles, 1, rTiles); (this.rangeFill.material as THREE.MeshBasicMaterial).color.setHex(col); (this.rangeLine.material as THREE.MeshBasicMaterial).color.setHex(col); this.range.visible = true; };
    const target = v.selTile ?? (v.armed ? v.hoverTile : null);
    if (target) {
      const ok = v.canBuild(target.c, target.r); this.marker.position.set(target.c + 0.5, 0.17, target.r + 0.5); this.marker.visible = true;
      (this.marker.material as THREE.MeshBasicMaterial).color.setHex(ok ? 0x69f0ae : 0xff5252); (this.marker.material as THREE.MeshBasicMaterial).opacity = 0.3 + Math.sin(now * 5) * 0.06;
      const id = v.armed ?? v.infoType; if (id && ok) ringAt(target.c + 0.5, target.r + 0.5, TOWERS[id].levels[0].range, TOWERS[id].color);
    } else if (v.hoverTile && !v.armed && !v.castMode && v.canBuild(v.hoverTile.c, v.hoverTile.r)) {
      this.marker.position.set(v.hoverTile.c + 0.5, 0.17, v.hoverTile.r + 0.5); this.marker.visible = true; (this.marker.material as THREE.MeshBasicMaterial).color.setHex(0xffffff); (this.marker.material as THREE.MeshBasicMaterial).opacity = 0.12;
    }
    if (v.selTower && sim.towers.includes(v.selTower)) {
      const t = v.selTower, def = TOWERS[t.type]; ringAt(t.x * U, t.y * U, def.levels[t.level].range, def.color);
      if (t.level < 2) { this.range2.position.set(t.x * U, 0.17, t.y * U); this.range2.scale.set(def.levels[t.level + 1].range, def.levels[t.level + 1].range, 1); this.range2.visible = true; }
    }
    if (v.castMode && v.hoverTile) { this.castRing.position.set(v.hoverTile.c + 0.5, 0.18, v.hoverTile.r + 0.5); const r = v.castRadius * U; this.castRing.scale.set(r, r, 1); this.castRing.visible = true; }
  }

  dispose() {
    this.composer?.dispose(); this.renderer.domElement.remove(); this.renderer.dispose();
  }
}
