// Utilitários gráficos compartilhados: materiais/geometrias em cache, brilhos e texturas por canvas.
import * as THREE from 'three';

// ---------- caches ----------
const matCache = new Map<string, THREE.Material>();
export interface MatOpts { rough?: number; metal?: number; emissive?: number; ei?: number; flat?: boolean; opacity?: number; side?: THREE.Side }
export function std(color: number, o: MatOpts = {}): THREE.MeshStandardMaterial {
  const key = 's' + color + JSON.stringify(o);
  let m = matCache.get(key) as THREE.MeshStandardMaterial | undefined;
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness: o.rough ?? 0.78, metalness: o.metal ?? 0, emissive: o.emissive ?? 0x000000, emissiveIntensity: o.ei ?? 1, flatShading: o.flat ?? true, transparent: (o.opacity ?? 1) < 1, opacity: o.opacity ?? 1, side: o.side ?? THREE.FrontSide });
    matCache.set(key, m);
  }
  return m;
}
export function glow(color: number, opacity = 1): THREE.MeshBasicMaterial {
  const key = 'g' + color + opacity; let m = matCache.get(key) as THREE.MeshBasicMaterial | undefined;
  if (!m) { m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false }); matCache.set(key, m); }
  return m;
}
const geoCache = new Map<string, THREE.BufferGeometry>();
export function geo<T extends THREE.BufferGeometry>(key: string, make: () => T): T {
  let g = geoCache.get(key) as T | undefined; if (!g) { g = make(); geoCache.set(key, g); } return g;
}
export function mesh(g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const o = new THREE.Mesh(g, m); o.position.set(x, y, z);
  const add = m.blending === THREE.AdditiveBlending; o.castShadow = !add; o.receiveShadow = !add; return o;
}
export const box = (w: number, h: number, d: number) => geo(`b${w},${h},${d}`, () => new THREE.BoxGeometry(w, h, d));
export const cyl = (rt: number, rb: number, h: number, s = 8) => geo(`c${rt},${rb},${h},${s}`, () => new THREE.CylinderGeometry(rt, rb, h, s));
export const cone = (r: number, h: number, s = 6) => geo(`k${r},${h},${s}`, () => new THREE.ConeGeometry(r, h, s));
export const sph = (r: number, w = 10, h = 8) => geo(`s${r},${w},${h}`, () => new THREE.SphereGeometry(r, w, h));
export const ico = (r: number, d = 0) => geo(`i${r},${d}`, () => new THREE.IcosahedronGeometry(r, d));
export const tor = (r: number, t: number, rs = 8, ts = 24) => geo(`t${r},${t},${rs},${ts}`, () => new THREE.TorusGeometry(r, t, rs, ts));

let glowTex: THREE.CanvasTexture | null = null;
export function glowTexture() {
  if (glowTex) return glowTex;
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128); glowTex = new THREE.CanvasTexture(c); return glowTex;
}
export function glowSprite(color: number, size: number, opacity = 0.8) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false }));
  s.scale.set(size, size, 1); return s;
}
export function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d')!; draw(g);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
export const hex = (c: number) => '#' + c.toString(16).padStart(6, '0');
export function rng(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }


export function talisman(txt: string) {
  const tex = canvasTex(64, 96, (g) => { g.fillStyle = '#f7e08a'; g.fillRect(0, 0, 64, 96); g.strokeStyle = '#c62828'; g.lineWidth = 3; g.strokeRect(4, 4, 56, 88); g.fillStyle = '#c62828'; g.font = 'bold 44px serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, 32, 40); g.fillRect(14, 70, 36, 4); g.fillRect(20, 80, 24, 3); });
  return new THREE.Mesh(geo('plane.22.34', () => new THREE.PlaneGeometry(0.22, 0.34)), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9, side: THREE.DoubleSide, emissive: 0x553300, emissiveIntensity: 0.4 }));
}
