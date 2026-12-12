// Pacote de modelos 3D opcionais (.glb). Se `models/manifest.json` existir, cada personagem listado
// substitui o modelo procedural correspondente; o que faltar continua procedural. Ver docs/art-brief.md.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';

export interface ModelEntry { url: string; height?: number; yaw?: number; y?: number; clip?: string }
export interface MapEntry { url: string; hidePath?: boolean }
export interface Manifest { towers?: Record<string, ModelEntry>; enemies?: Record<string, ModelEntry>; maps?: Record<string, MapEntry> }
interface Loaded { scene: THREE.Group; clips: THREE.AnimationClip[]; entry: ModelEntry }
export interface ModelInstance { group: THREE.Group; update: (dt: number) => void }

const maps = new Map<number, { tex: THREE.Texture; hidePath: boolean }>();
const pack = { towers: new Map<string, Loaded>(), enemies: new Map<string, Loaded>() };

export async function loadModelPack(timeoutMs = 6000): Promise<number> {
  try {
    const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), timeoutMs);
    const res = await fetch('./models/manifest.json', { signal: ctl.signal, cache: 'no-cache' }); clearTimeout(to);
    if (!res.ok) return 0;
    const man = (await res.json()) as Manifest; const loader = new GLTFLoader(); let n = 0;
    const jobs: Promise<void>[] = [];
    const add = (kind: 'towers' | 'enemies', id: string, entry: ModelEntry) => jobs.push(
      loader.loadAsync(new URL(entry.url, new URL('./models/', document.baseURI)).href).then((g) => {
        g.scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
        pack[kind].set(id, { scene: g.scene, clips: g.animations, entry }); n++;
      }).catch((e) => console.warn(`[models] falha ao carregar ${id}:`, e)),
    );
    for (const [id, e] of Object.entries(man.towers ?? {})) add('towers', id, e);
    for (const [id, e] of Object.entries(man.enemies ?? {})) add('enemies', id, e);
    const tl = new THREE.TextureLoader();
    for (const [lv, m] of Object.entries(man.maps ?? {})) jobs.push(tl.loadAsync(new URL(m.url, new URL('./models/', document.baseURI)).href).then((t) => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; maps.set(Number(lv), { tex: t, hidePath: m.hidePath ?? true }); n++; }).catch((e) => console.warn(`[models] mapa ${lv}:`, e)));
    await Promise.all(jobs); return n;
  } catch { return 0; }
}

/** Instância de um modelo do pacote, normalizada para a altura desejada e com base no chão (y=0). */
export function instantiate(kind: 'towers' | 'enemies', id: string, defaultHeight: number): ModelInstance | null {
  const src = pack[kind].get(id); if (!src) return null;
  const inner = cloneSkinned(src.scene) as THREE.Group, g = new THREE.Group(); g.add(inner);
  const box = new THREE.Box3().setFromObject(inner), size = box.getSize(new THREE.Vector3());
  const k = (src.entry.height ?? defaultHeight) / Math.max(1e-3, size.y);
  inner.scale.multiplyScalar(k); inner.rotation.y = ((src.entry.yaw ?? 0) * Math.PI) / 180;
  const b2 = new THREE.Box3().setFromObject(inner); inner.position.y -= b2.min.y; inner.position.y += src.entry.y ?? 0;
  let mixer: THREE.AnimationMixer | null = null;
  if (src.clips.length) { mixer = new THREE.AnimationMixer(inner); const clip = src.clips.find((c) => c.name === src.entry.clip) ?? src.clips[0]; mixer.clipAction(clip).play(); }
  return { group: g, update: (dt) => mixer?.update(dt) };
}

/** Imagem pintada do mapa da fase (vista de cima, cobre o tabuleiro 18×9), se houver no pacote. */
export const mapImage = (level: number) => maps.get(level) ?? null;
