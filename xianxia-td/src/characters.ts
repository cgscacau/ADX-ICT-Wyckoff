// Personagens procedurais: humanoide suave (robe torneada, rosto, cabelo, mangas largas, fitas ao vento)
// + as cinco divindades/imortais das torres. Tudo substituível por modelos .glb (ver models.ts).
import * as THREE from 'three';
import type { TowerId } from './core/data';
import type { Tower } from './core/sim';
import { std, glow, geo, mesh, box, cyl, cone, sph, tor, glowSprite, canvasTex } from './gfx';

export interface Figure { group: THREE.Group; update: (tw: Tower, now: number) => void }
export type HairStyle = 'topknot' | 'twinbun' | 'crown' | 'wild' | 'official' | 'horned' | 'bald';

const sm = (c: number, o: Parameters<typeof std>[1] = {}) => std(c, { flat: false, ...o });
const lathe = (key: string, pts: [number, number][], seg = 16) => geo(key, () => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg));
const gold = () => sm(0xffd54f, { metal: 0.85, rough: 0.3, emissive: 0x6a5000, ei: 0.35 });

// ---------- fita/echarpe ondulante ----------
export function ribbon(len: number, w: number, color: number, segs = 12) {
  const g = new THREE.PlaneGeometry(len, w, segs, 2); g.translate(len / 2, 0, 0);
  const pos = g.attributes.position as THREE.BufferAttribute; const base = Float32Array.from(pos.array as ArrayLike<number>);
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color, side: THREE.DoubleSide, roughness: 0.55, emissive: color, emissiveIntensity: 0.28 }));
  m.castShadow = true;
  const update = (t: number, amp = 0.1, sp = 4) => {
    for (let i = 0; i < pos.count; i++) {
      const x = base[i * 3], k = x / len;
      pos.setZ(i, Math.sin(x * 8 - t * sp) * amp * k);
      pos.setY(i, base[i * 3 + 1] + Math.sin(x * 6 - t * sp * 0.8 + 1) * amp * 0.7 * k - k * k * 0.12);
    }
    pos.needsUpdate = true;
  };
  return { mesh: m, update };
}

// ---------- humanoide ----------
export interface HumanOpts {
  robe: number; trim: number; hair: number; style: HairStyle; skin?: number; sleeve?: number; beard?: number; eye?: number;
  longHair?: boolean; seated?: boolean; emissive?: number;
}
export interface Human {
  root: THREE.Group; body: THREE.Group; head: THREE.Group; armL: THREE.Group; armR: THREE.Group; handL: THREE.Group; handR: THREE.Group;
  pose: (side: 1 | -1, fwd: number, out?: number) => void;
}
export function human(o: HumanOpts): Human {
  const skin = sm(o.skin ?? 0xf3d9c0, { rough: 0.6 }), robe = sm(o.robe, { rough: 0.55, emissive: o.emissive ?? 0x000000, ei: 0.4 }), trim = sm(o.trim, { rough: 0.4, metal: 0.3 });
  const hair = sm(o.hair, { rough: 0.5 }), sleeveM = sm(o.sleeve ?? o.robe, { rough: 0.55, emissive: o.emissive ?? 0x000000, ei: 0.4 });
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  // robe (torneada, suave)
  const robeM = mesh(lathe('robe', [[0, 0], [0.27, 0], [0.3, 0.03], [0.26, 0.3], [0.19, 0.58], [0.165, 0.74], [0.2, 0.84], [0.13, 0.9], [0.07, 0.93], [0, 0.93]]), robe);
  if (o.seated) robeM.scale.set(1.3, 0.6, 1.3); body.add(robeM);
  const yb = o.seated ? 0.57 : 0.93; // altura do pescoço
  const belt = mesh(tor(0.172, 0.028, 8, 20), trim, 0, o.seated ? 0.36 : 0.56, 0); belt.rotation.x = Math.PI / 2; body.add(belt);
  const collar = mesh(tor(0.11, 0.03, 8, 20), trim, 0, yb - 0.04, 0); collar.rotation.x = Math.PI / 2; collar.scale.set(1, 1.2, 1); body.add(collar);
  const hemT = mesh(tor(o.seated ? 0.36 : 0.285, 0.018, 6, 28), trim, 0, 0.03, 0); hemT.rotation.x = Math.PI / 2; hemT.scale.set(1, 1, o.seated ? 0.6 : 1); body.add(hemT);
  const shawl = mesh(cone(0.27, 0.16, 18), trim, 0, (o.seated ? 0.55 : 0.88) - 0.03, 0); shawl.scale.set(1, 1, 1.05); body.add(shawl);
  if (!o.seated) { const ap = mesh(box(0.025, 0.5, 0.13), trim, 0.26, 0.36, 0); ap.rotation.z = 0.12; body.add(ap); }
  if (!o.seated) { const sash = mesh(box(0.05, 0.3, 0.1), trim, 0.18, 0.4, 0); sash.rotation.z = 0.08; body.add(sash); }
  body.add(mesh(cyl(0.045, 0.055, 0.08, 8), skin, 0, yb + 0.02, 0));
  // cabeça
  const head = new THREE.Group(); head.position.y = yb + 0.15; head.scale.setScalar(1.28); body.add(head);
  const hd = mesh(sph(0.118, 14, 12), skin, 0, 0, 0); hd.scale.set(0.95, 1.1, 0.92); head.add(hd);
  head.add(mesh(sph(0.04, 8, 6), skin, 0.112, -0.01, 0)); // nariz
  for (const s of [-1, 1]) {
    const e = mesh(sph(0.017, 6, 5), glow(o.eye ?? 0x1a1a1a, 1), 0.105, 0.015, s * 0.045); e.castShadow = false; head.add(e);
    const b = mesh(box(0.02, 0.012, 0.05), hair, 0.1, 0.05, s * 0.05); b.rotation.x = -s * 0.25; head.add(b);
    head.add(mesh(sph(0.04, 6, 5), sm(0xf0b8a8, { opacity: 0.6 }), 0.09, -0.03, s * 0.07));
  }
  const cap = mesh(sph(0.125, 14, 10, ), hair, -0.02, 0.025, 0); cap.scale.set(1, 0.9, 1.0);
  const addBuns = () => { for (const s of [-1, 1]) head.add(mesh(sph(0.06, 10, 8), hair, -0.02, 0.13, s * 0.1)); };
  switch (o.style) {
    case 'topknot': head.add(cap); head.add(mesh(sph(0.055, 10, 8), hair, -0.03, 0.17, 0)); { const pin = mesh(cyl(0.01, 0.01, 0.22, 5), gold(), -0.03, 0.18, 0); pin.rotation.x = Math.PI / 2; head.add(pin); } break;
    case 'twinbun': head.add(cap); addBuns(); for (const s of [-1, 1]) head.add(mesh(sph(0.02, 6, 5), glow(0xfff59d, 1), 0.02, 0.13, s * 0.14)); break;
    case 'crown': head.add(cap); head.add(mesh(cyl(0.05, 0.065, 0.1, 8), gold(), -0.02, 0.15, 0)); { const pin = mesh(cyl(0.012, 0.012, 0.3, 5), gold(), -0.02, 0.19, 0); pin.rotation.x = Math.PI / 2; head.add(pin); } head.add(mesh(sph(0.02, 6, 5), glow(0xff5252, 1), 0.04, 0.15, 0)); break;
    case 'wild': head.add(cap); for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2, c = mesh(cone(0.04, 0.2, 5), hair, Math.cos(a) * 0.09 - 0.04, 0.12, Math.sin(a) * 0.09); c.rotation.z = Math.cos(a) * -0.7 + 0.15; c.rotation.x = Math.sin(a) * 0.7; head.add(c); } break;
    case 'official': head.add(mesh(cyl(0.125, 0.13, 0.1, 10), std(0x15181d), -0.01, 0.1, 0)); head.add(mesh(box(0.26, 0.05, 0.2), std(0x15181d), -0.01, 0.17, 0)); for (const s of [-1, 1]) head.add(mesh(box(0.12, 0.012, 0.03), std(0x15181d), -0.12, 0.12, s * 0.2)); break;
    case 'horned': head.add(cap); for (const s of [-1, 1]) { const h = mesh(cone(0.045, 0.3, 6), std(0xeceff1, { flat: false }), 0, 0.17, s * 0.09); h.rotation.x = s * 0.55; h.rotation.z = 0.25; head.add(h); } break;
    default: break;
  }
  if (o.longHair !== false && o.style !== 'official' && o.style !== 'bald') { const lh = mesh(cone(0.15, o.seated ? 0.5 : 0.75, 10), hair, -0.12, -0.22, 0); lh.scale.set(0.7, 1, 1.05); lh.rotation.z = 0.1; head.add(lh); }
  if (o.beard !== undefined) { const bd = mesh(cone(0.075, 0.34, 8), sm(o.beard, { rough: 0.8 }), 0.085, -0.2, 0); bd.rotation.z = Math.PI; bd.scale.set(0.8, 1, 1.3); bd.position.y = -0.2; head.add(bd); }
  // braços com mangas largas
  const mkArm = (s: 1 | -1) => {
    const arm = new THREE.Group(); arm.position.set(0, o.seated ? 0.52 : 0.82, s * 0.2);
    const sl = mesh(cone(0.085, 0.34, 12), sleeveM, 0, -0.16, 0); arm.add(sl);
    const hem = mesh(tor(0.082, 0.014, 6, 16), trim, 0, -0.33, 0); hem.rotation.x = Math.PI / 2; arm.add(hem);
    const hand = new THREE.Group(); hand.position.y = -0.34; hand.add(mesh(sph(0.042, 8, 6), skin, 0, 0, 0)); arm.add(hand);
    body.add(arm); return { arm, hand };
  };
  const L = mkArm(-1), R = mkArm(1);
  const pose = (side: 1 | -1, fwd: number, out = 0.12) => { const a = side === 1 ? R.arm : L.arm; a.rotation.z = fwd; a.rotation.x = -side * out; };
  pose(1, 0.1); pose(-1, 0.1);
  return { root, body, head, armL: L.arm, armR: R.arm, handL: L.hand, handR: R.hand, pose };
}

// ---------- adereços ----------
export function makeSword(scale: number, blade = 0xe3f6ff) {
  const s = new THREE.Group(), bm = std(blade, { metal: 0.9, rough: 0.2, emissive: 0x4aa8d8, ei: 0.5 });
  s.add(mesh(box(0.56, 0.026, 0.08), bm, 0, 0, 0));
  const tip = mesh(cone(0.045, 0.16, 4), bm, 0.36, 0, 0); tip.rotation.z = -Math.PI / 2; tip.rotation.x = Math.PI / 4; s.add(tip);
  s.add(mesh(box(0.03, 0.04, 0.2), gold(), -0.28, 0, 0));
  const hilt = mesh(cyl(0.018, 0.018, 0.2, 6), std(0x4a2f2a), -0.4, 0, 0); hilt.rotation.z = Math.PI / 2; s.add(hilt);
  s.add(mesh(sph(0.03, 6, 5), glow(0xff5252, 1), -0.5, 0, 0));
  s.add(glowSprite(0x7fd6ff, 0.8, 0.5)); s.scale.setScalar(scale); return s;
}
const yinyang = () => canvasTex(128, 128, (g) => {
  g.fillStyle = '#e8fff0'; g.beginPath(); g.arc(64, 64, 62, 0, 7); g.fill(); g.fillStyle = '#1b2a22'; g.beginPath(); g.arc(64, 64, 62, -Math.PI / 2, Math.PI / 2); g.fill();
  g.fillStyle = '#e8fff0'; g.beginPath(); g.arc(64, 32, 31, 0, 7); g.fill(); g.fillStyle = '#1b2a22'; g.beginPath(); g.arc(64, 96, 31, 0, 7); g.fill();
  g.fillStyle = '#1b2a22'; g.beginPath(); g.arc(64, 32, 9, 0, 7); g.fill(); g.fillStyle = '#e8fff0'; g.beginPath(); g.arc(64, 96, 9, 0, 7); g.fill();
});
const wrap = (a: number) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };

// ---------- as cinco divindades das torres ----------
export function buildFigure(type: TowerId, level: number, col: number): Figure {
  const g = new THREE.Group(); g.position.y = 0.27; g.scale.setScalar(0.92);
  let yaw = 0, last = 0, ready = false, upd: (tw: Tower, now: number, dt: number) => void = () => {};
  let h: Human;
  const aura = (c: number, size: number, y: number) => { const s = glowSprite(c, size, 0.2); s.position.y = y; g.add(s); return s; };

  if (type === 'sword') { // 剑仙: o imortal da espada
    h = human({ robe: 0xeaf6ff, trim: 0x4fb8e8, hair: 0x14181f, style: 'topknot', sleeve: 0xf6fbff });
    g.add(h.root); aura(0x7fd6ff, 1.5, 0.8);
    const sc = ribbon(0.75, 0.1, 0x4fb8e8); sc.mesh.position.set(-0.17, 0.8, 0.0); sc.mesh.rotation.y = Math.PI; h.body.add(sc.mesh);
    const fan = new THREE.Group(); fan.position.set(-0.3, 1.0, 0); g.add(fan); const n = level + 3, bl: THREE.Group[] = [];
    for (let i = 0; i < n; i++) { const s = makeSword(i % 2 ? 0.8 : 0.95); fan.add(s); bl.push(s); }
    
    upd = (tw, now) => {
      h.pose(1, 0.2 + tw.recoil * 0.5, 2.2 - tw.recoil * 0.3); h.pose(-1, 0.15 - Math.sin(now * 1.5) * 0.04, 0.25); // dedos de espada para cima
      fan.position.x = -0.3 + tw.recoil * 0.28;
      bl.forEach((b, i) => { const a = (i - (n - 1) / 2) * 0.34 + Math.PI / 2, r = 0.28 + tw.recoil * 0.1; b.position.set(Math.cos(a) * r, Math.sin(a) * r - 0.05 + Math.sin(now * 2.5 + i) * 0.03, 0); b.rotation.z = a; });
      sc.update(now, 0.12, 4);
    };
  } else if (type === 'thunder') { // 雷公: duque do trovão
    h = human({ robe: 0x2c3a78, trim: 0xffd54f, hair: 0xdde6ff, style: 'wild', skin: 0x5a86d8, longHair: false, eye: 0xfff176, sleeve: 0x3a4a95 });
    g.add(h.root); aura(0xfff176, 1.5, 0.8);
    const beak = mesh(cone(0.045, 0.16, 5), std(0xffc233, { flat: false, metal: 0.3 }), 0.17, -0.02, 0); beak.rotation.z = -Math.PI / 2; h.head.add(beak);
    // anel de tambores às costas
    const ringO = new THREE.Group(); ringO.position.set(-0.24, 0.95, 0); ringO.rotation.y = Math.PI / 2; g.add(ringO);
    const spin = new THREE.Group(); ringO.add(spin);
    spin.add(mesh(tor(0.46, 0.018, 6, 36), gold(), 0, 0, 0));
    for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2, d = mesh(cyl(0.085, 0.085, 0.07, 12), sm(0xc62828, { rough: 0.4 }), Math.cos(a) * 0.46, Math.sin(a) * 0.46, 0); d.rotation.x = Math.PI / 2; d.rotation.z = a; spin.add(d); const hb = mesh(tor(0.087, 0.012, 6, 14), gold(), Math.cos(a) * 0.46, Math.sin(a) * 0.46, 0); hb.rotation.y = Math.PI / 2 - 0; hb.rotation.set(0, 0, 0); hb.lookAt(0, 0, 100); spin.add(hb); }
    const ringGlow = glowSprite(0xfff176, 1.4, 0.35); ringO.add(ringGlow);
    // asas de morcego
    const wing = (s: number) => { const w = mesh(cone(0.2, 0.7, 4), sm(0x7a3b1a, { rough: 0.7 }), -0.2, 1.0, s * 0.2); w.scale.set(0.5, 1, 1); w.rotation.set(s * 0.95, 0, 0.5); g.add(w); return w; };
    const w1 = wing(1), w2 = wing(-1);
    // martelo e cinzel
    const ham = new THREE.Group(); ham.add(mesh(cyl(0.02, 0.02, 0.45, 6), std(0x4a2f2a), 0, 0.12, 0)); const hh = mesh(box(0.22, 0.12, 0.12), gold(), 0, 0.36, 0); ham.add(hh);
    const hg = glowSprite(0xfff176, 0.6, 0.0); hg.position.y = 0.36; ham.add(hg); ham.position.y = -0.02; h.handR.add(ham);
    const ch = mesh(cone(0.025, 0.28, 5), std(0xcfd8dc, { metal: 0.8, rough: 0.3 }), 0, 0.1, 0); h.handL.add(ch);
    upd = (tw, now) => {
      h.pose(1, 0.3 + tw.recoil * 1.2, 2.3 - tw.recoil * 1.0); h.pose(-1, 1.2, 0.9);
      spin.rotation.z = now * 1.6; ringGlow.material.opacity = 0.3 + tw.recoil * 0.5 + Math.sin(now * 9) * 0.05; hg.material.opacity = tw.recoil * 0.9;
      w1.rotation.x = 0.95 + Math.sin(now * 3) * 0.1; w2.rotation.x = -0.95 - Math.sin(now * 3) * 0.1;
    };
  } else if (type === 'lotus') { // 冰莲仙子: fada do lótus gélido
    h = human({ robe: 0xe8fbff, trim: 0x59d6ff, hair: 0x14181f, style: 'twinbun', sleeve: 0xcdeeff });
    g.add(h.root); aura(0xb388ff, 1.5, 0.8);
    const th = new THREE.Group(); g.add(th); // trono de lótus
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2, p = mesh(sph(0.15, 10, 8), sm(i % 2 ? 0xd1b3ff : 0xb388ff, { emissive: 0x4a2a8a, ei: 0.4 }), Math.cos(a) * 0.3, 0.02, Math.sin(a) * 0.3); p.scale.set(1.2, 0.35, 0.6); p.rotation.y = -a; p.rotation.z = 0.35; th.add(p); }
    const orb = mesh(sph(0.13, 14, 12), std(0xcdf3ff, { flat: false, emissive: 0x59d6ff, ei: 1.1, opacity: 0.85 }), 0.32, 1.35, 0); orb.castShadow = false; g.add(orb);
    const og = glowSprite(0x80e8ff, 0.8, 0.8); og.position.copy(orb.position); g.add(og);
    const s1 = ribbon(0.95, 0.14, 0xbfeaff), s2 = ribbon(0.85, 0.12, 0xd1b3ff);
    s1.mesh.position.set(-0.12, 0.78, 0.16); s2.mesh.position.set(-0.12, 0.78, -0.16); s1.mesh.rotation.y = Math.PI * 0.85; s2.mesh.rotation.y = Math.PI * 1.15; h.body.add(s1.mesh, s2.mesh);
    const flakes = new THREE.Group(); g.add(flakes); for (let i = 0; i < 6; i++) flakes.add(mesh(sph(0.025, 5, 4), glow(0xe6faff, 0.9), Math.cos(i) * 0.45, 0.4 + i * 0.16, Math.sin(i) * 0.45));
    upd = (tw, now) => {
      h.pose(1, 0.9 + tw.recoil * 0.3, 1.5); h.pose(-1, 0.9 + tw.recoil * 0.3, 1.5);
      const k = 1 + tw.recoil * 0.5; orb.scale.setScalar(k); og.scale.setScalar(0.8 * k + tw.recoil * 0.5); orb.position.y = 1.35 + Math.sin(now * 2) * 0.04; og.position.y = orb.position.y;
      th.rotation.y = now * 0.3; flakes.rotation.y = now * 0.7; flakes.position.y = Math.sin(now * 1.5) * 0.04;
      s1.update(now, 0.14, 3.5); s2.update(now + 1, 0.14, 3.2);
    };
  } else if (type === 'cauldron') { // 炼丹: sábio da fornalha
    h = human({ robe: 0xc7782f, trim: 0xffd54f, hair: 0xf2f2f2, style: 'crown', beard: 0xf5f5f5, sleeve: 0xe0a04a });
    g.add(h.root); aura(0xff9a50, 1.5, 0.8);
    // fuê (espanador): cabo + fios brancos
    const whisk = new THREE.Group(); whisk.add(mesh(cyl(0.015, 0.015, 0.34, 6), std(0x4a2f2a), 0, 0.1, 0)); for (let i = 0; i < 9; i++) { const c = mesh(cone(0.012, 0.34, 4), sm(0xffffff, { rough: 0.9 }), 0, 0.42, 0); c.rotation.z = (i - 4) * 0.12; c.rotation.x = Math.sin(i * 2) * 0.2; whisk.add(c); } h.handR.add(whisk);
    // caldeirão flutuante com chamas
    const cg = new THREE.Group(); cg.position.set(0.12, 1.05, -0.5); cg.scale.setScalar(0.62 + level * 0.07); g.add(cg);
    const bronze = sm(0x9a6a35, { metal: 0.75, rough: 0.45 });
    const bowl = mesh(sph(0.31, 16, 12), bronze, 0, 0.1, 0); bowl.scale.set(1, 0.82, 1); cg.add(bowl);
    const rim = mesh(tor(0.28, 0.04, 8, 24), sm(0xc4934a, { metal: 0.85, rough: 0.35 }), 0, 0.34, 0); rim.rotation.x = Math.PI / 2; cg.add(rim);
    for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2 + 0.5, l = mesh(cyl(0.045, 0.06, 0.22, 6), bronze, Math.cos(a) * 0.2, -0.18, Math.sin(a) * 0.2); l.rotation.z = Math.cos(a) * 0.25; l.rotation.x = -Math.sin(a) * 0.25; cg.add(l); }
    for (const s of [-1, 1]) { const hd = mesh(tor(0.07, 0.022, 6, 12), bronze, s * 0.3, 0.3, 0); hd.rotation.y = Math.PI / 2; cg.add(hd); }
    const fire = new THREE.Group(); fire.position.y = 0.36; cg.add(fire); const fl: THREE.Mesh[] = [];
    ([[0, 0, 0.5, 0xffa726], [0.1, 0.05, 0.38, 0xff7043], [-0.09, -0.04, 0.34, 0xffd54f]] as number[][]).forEach(([x, z, hgt, c]) => { const f = mesh(cone(0.12, hgt, 6), glow(c, 0.95), x, hgt / 2, z); fire.add(f); fl.push(f); });
    const fg = glowSprite(0xff8a40, 1.6, 0.85); fg.position.y = 0.3; fire.add(fg);
    upd = (tw, now) => {
      h.pose(1, 0.9 + Math.sin(now * 2) * 0.1, 0.6); h.pose(-1, 1.2 + tw.recoil * 0.7, 0.9);
      cg.position.y = 1.05 + Math.sin(now * 1.8) * 0.05 + tw.recoil * 0.1; cg.rotation.y = now * 0.4;
      fl.forEach((f, i) => { const s = 1 + Math.sin(now * 9 + i * 2) * 0.18 + tw.recoil * 0.7; f.scale.set(1, s, 1); f.rotation.y = now * 2 + i; }); fg.scale.setScalar(1.6 + tw.recoil * 0.9 + Math.sin(now * 7) * 0.1);
    };
  } else { // 阵法: mestre das formações, sentado em meditação
    h = human({ robe: 0x2f5d4a, trim: 0xe8c25a, hair: 0x14181f, style: 'topknot', seated: true, sleeve: 0x3d7a61, beard: 0x1b1b1b });
    const lev = new THREE.Group(); g.add(lev); lev.add(h.root); h.root.position.y = 0.12; aura(col, 1.7, 0.7);
    const plate = new THREE.Group(); plate.position.y = 0.02; g.add(plate);
    const disc = new THREE.Mesh(geo('circ.34', () => new THREE.CircleGeometry(0.34, 28)), new THREE.MeshBasicMaterial({ map: yinyang(), transparent: true, opacity: 0.95 })); disc.rotation.x = -Math.PI / 2; plate.add(disc);
    const ring = new THREE.Group(); ring.position.y = 0.55; g.add(ring);
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2, b = mesh(box(0.06, 0.07, 0.17), std(0x2b2f3a, { rough: 0.5 }), Math.cos(a) * 0.5, 0, Math.sin(a) * 0.5); b.rotation.y = -a; b.add(mesh(box(0.065, 0.02, 0.18), glow(col, 0.9), 0, 0.045, 0)); ring.add(b); }
    const halo = new THREE.Group(); halo.position.set(-0.12, 0.95, 0); halo.rotation.y = Math.PI / 2; g.add(halo);
    halo.add(mesh(tor(0.3, 0.014, 6, 40), glow(0xfff2a8, 0.95), 0, 0, 0)); halo.add(glowSprite(0xfff2a8, 0.9, 0.35));
    const beam = mesh(cyl(0.05, 0.16, 1.3, 10), glow(col, 0.2), 0, 1.0, 0); g.add(beam);
    upd = (tw, now) => {
      h.pose(1, 0.95, 0.05); h.pose(-1, 0.95, 0.05); h.head.rotation.x = 0.12;
      lev.position.y = 0.06 + Math.sin(now * 1.6) * 0.035; ring.rotation.y = now * 0.8; disc.rotation.z = -now * 0.6;
      beam.scale.set(1 + Math.sin(now * 3) * 0.12 + tw.recoil * 0.4, 1, 1 + Math.sin(now * 3) * 0.12 + tw.recoil * 0.4);
    };
  }

  // decoração por nível: auréola e aura reforçadas
  if (level >= 1 && type !== 'array') { const ha = new THREE.Group(); ha.position.set(-0.14, 1.15, 0); ha.rotation.y = Math.PI / 2; ha.add(mesh(tor(0.2, 0.012, 6, 32), glow(0xfff2a8, 0.9), 0, 0, 0)); ha.add(glowSprite(0xfff2a8, 0.55, 0.3)); g.add(ha); }
  if (level >= 2) { const s = glowSprite(col, 2.0, 0.12); s.position.y = 0.9; g.add(s); }

  return {
    group: g,
    update: (tw, now) => {
      const dt = ready ? Math.min(0.1, now - last) : 0; last = now;
      const target = -tw.aim; if (!ready) { yaw = target; ready = true; }
      yaw += wrap(target - yaw) * Math.min(1, dt * 9); g.rotation.y = yaw;
      upd(tw, now, dt);
    },
  };
}
