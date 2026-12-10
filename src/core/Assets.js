import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';

const BASE = './assets/';

// Ultra HD texture tiers. Only the most visible material sets are uploaded to the GPU; the rest of
// the pack stays on disk so the installed edition reaches the requested ~2 GB without exhausting
// VRAM on an 8 GB card.
const HD_4K_SETS = new Set([
  'Ground110', 'Asphalt031', 'Concrete034', 'Bricks097', 'Plaster003',
]);
const HD_8K_SETS = new Set(['Ground110', 'Asphalt031', 'Concrete034', 'Bricks097', 'Plaster003']);

/** Central asset cache + loading progress. */
export class Assets {
  constructor(renderer, settings = null) {
    this.renderer = renderer;
    this.manager = new THREE.LoadingManager();
    this.gltf = new GLTFLoader(this.manager);
    this.gltf.setMeshoptDecoder(MeshoptDecoder); // EXT_meshopt_compression (perf: ~3x smaller geometry)
    this.tex = new THREE.TextureLoader(this.manager);
    this.hdr = new HDRLoader(this.manager);
    this.models = {};
    this.textures = {};
    this.materialsets = {};
    this.onProgress = null;
    this.total = 0;
    this.done = 0;
    // Anisotropy improves grazing-angle detail, but maxing it on every texture spends texture
    // sampling bandwidth on the same laptops that need the most headroom. Keep the look crisp while
    // matching the render quality tier selected by Renderer.autoQuality().
    const quality = THREE.MathUtils.clamp(settings?.quality ?? 2, 0, 3);
    const qualityCap = [8, 8, 12, 16][quality];
    this.maxAniso = Math.min(qualityCap, renderer.capabilities.getMaxAnisotropy());
    // 0 = bundled 1K/2K set, 1 = 4K HD pack, 2 = 8K cinematic pack (hero sets only).
    this.hdTier = Math.min(2, Math.max(0, Number(settings?.ultraHdTier) || 0));
  }

  _tick(label) {
    this.done++;
    this.onProgress?.(this.done / Math.max(1, this.total), label);
  }

  async model(key, path) {
    this.total++;
    try {
      const g = await this.gltf.loadAsync(BASE + path);
      // Perf: any KHR_materials_transmission material makes three re-render every opaque object into a
      // transmission buffer each frame (2x the world pass draw calls) — two tiny prop glasses did exactly that.
      // Glass becomes plain alpha-blended glass instead (docs/PERF.md).
      g.scene.traverse((o) => {
        if (!o.isMesh) return;
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
          if (!(m?.transmission > 0)) continue;
          m.transmission = 0;
          m.transparent = true;
          m.opacity = Math.min(m.opacity ?? 1, 0.35);
          m.depthWrite = false;
          m.needsUpdate = true;
        }
      });
      this.models[key] = g;
      return g;
    } catch (e) {
      console.error('model failed', path, e);
      return null;
    } finally { this._tick(path); }
  }

  async texture(path, srgb = true, repeat = true, fallbackPath = null, base = BASE) {
    if (this.textures[path]) return this.textures[path];
    this.total++;
    try {
      const t = await this.tex.loadAsync(base + path);
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = this.maxAniso;
      this.textures[path] = t;
      return t;
    } catch (e) {
      if (fallbackPath) return this.texture(fallbackPath, srgb, repeat, null, BASE);
      console.error('texture failed', path, e);
      return null;
    } finally { this._tick(path); }
  }

  /** PBR set from textures/<name>/{Color,NormalGL,Roughness}.webp (or the Ultra HD pack). */
  async materialSet(name) {
    if (this.materialsets[name]) return this.materialsets[name];
    const use8k = this.hdTier === 2 && HD_8K_SETS.has(name);
    const use4k = this.hdTier >= 1 && HD_4K_SETS.has(name);
    const hd = use8k || use4k;
    const base = hd ? (use8k ? './ultra-assets/textures-hd-8k/' : './ultra-assets/textures-hd-4k/') : BASE;
    const prefix = hd ? name : `textures/${name}`;
    const ext = hd ? 'png' : 'webp';
    const [map, normalMap, roughnessMap] = await Promise.all([
      this.texture(`${prefix}/Color.${ext}`, true, true, `textures/${name}/Color.webp`, base),
      this.texture(`${prefix}/NormalGL.${ext}`, false, true, `textures/${name}/NormalGL.webp`, base),
      this.texture(`${prefix}/Roughness.${ext}`, false, true, `textures/${name}/Roughness.webp`, base),
    ]);
    const set = { map, normalMap, roughnessMap };
    this.materialsets[name] = set;
    return set;
  }

  async hdri(path) {
    this.total++;
    try {
      const t = await this.hdr.loadAsync(BASE + path);
      t.mapping = THREE.EquirectangularReflectionMapping;
      return t;
    } finally { this._tick(path); }
  }

  dispose() {
    for (const t of Object.values(this.textures)) t?.dispose?.();
    for (const g of Object.values(this.models)) {
      g?.scene?.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        for (const m of [].concat(o.material ?? [])) m?.dispose?.();
      });
    }
    this.textures = {};
    this.materialsets = {};
    this.models = {};
  }
}
