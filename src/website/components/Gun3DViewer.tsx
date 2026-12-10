import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Pause, Play, RotateCcw } from 'lucide-react';
import { useMotionPreferences } from '../motion/useMotionPreferences';

interface Gun3DViewerProps {
  modelKey: string;
  weaponName: string;
  attachments: Record<string, number>;
}

const UP_AXIS = new THREE.Vector3(0, 1, 0);
const FRAME_LENGTH = 1.65;

/** Dispose every geometry/material/texture under a root exactly once. */
function disposeObject(root: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    if (obj.geometry) geometries.add(obj.geometry);
    const mats = obj.material ? (Array.isArray(obj.material) ? obj.material : [obj.material]) : [];
    for (const mat of mats) {
      materials.add(mat);
      const record = mat as unknown as Record<string, unknown>;
      for (const key of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap']) {
        const tex = record[key];
        if (tex instanceof THREE.Texture) textures.add(tex);
      }
    }
  });
  geometries.forEach((g) => g.dispose());
  materials.forEach((m) => m.dispose());
  textures.forEach((t) => t.dispose());
}

export const Gun3DViewer: React.FC<Gun3DViewerProps> = ({ modelKey, weaponName, attachments }) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const laserRef = useRef<THREE.Group | null>(null);
  const spinRef = useRef(true);
  const userInteractedRef = useRef(false);
  const { reducedMotion } = useMotionPreferences();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [spinEnabled, setSpinEnabled] = useState(() => !reducedMotion);
  const [retryNonce, setRetryNonce] = useState(0);

  const laserEnabled = (attachments['Tac Laser'] ?? 0) > 0;
  spinRef.current = spinEnabled;

  // Respect a changed motion preference: stop the turntable when reduced motion is on.
  useEffect(() => {
    setSpinEnabled(!reducedMotion);
  }, [reducedMotion]);

  useEffect(() => {
    if (controlsRef.current) controlsRef.current.autoRotate = spinEnabled;
  }, [spinEnabled]);

  useEffect(() => {
    if (laserRef.current) laserRef.current.visible = laserEnabled;
  }, [laserEnabled]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let disposed = false;
    let rafId = 0;
    const extraRoots: THREE.Object3D[] = [];
    userInteractedRef.current = false;
    laserRef.current = null;
    setLoading(true);
    setError(null);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    } catch {
      setLoading(false);
      setError('WebGL2 context unavailable for 3D preview.');
      return;
    }

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();

    // Image-based lighting: metals and PBR textures need an environment to
    // reflect, otherwise steel renders near-black and flat colours wash out.
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTexture;
    scene.environmentIntensity = 0.5;

    const camera = new THREE.PerspectiveCamera(34, width / height, 0.05, 60);
    cameraRef.current = camera;
    camera.position.set(1.65, 0.5, 1.9);

    const controls = new OrbitControls(camera, renderer.domElement);
    controlsRef.current = controls;
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.enablePan = false;
    controls.rotateSpeed = 0.85;
    controls.autoRotate = spinRef.current;
    controls.autoRotateSpeed = -1.1;
    controls.minPolarAngle = Math.PI * 0.12;
    controls.maxPolarAngle = Math.PI * 0.6;
    const markInteracted = () => {
      userInteractedRef.current = true;
    };
    controls.addEventListener('start', markInteracted);

    // Neutral studio lighting (the previous gold-tinted rig turned the tan
    // SCAR polymer into shiny gold plastic).
    scene.add(new THREE.HemisphereLight(0xdfe8f2, 0x14161a, 0.45));

    const keyLight = new THREE.DirectionalLight(0xffffff, 2.1);
    keyLight.position.set(2.6, 3.6, 2.4);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.left = -1.4;
    keyLight.shadow.camera.right = 1.4;
    keyLight.shadow.camera.top = 1.4;
    keyLight.shadow.camera.bottom = -1.4;
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 14;
    keyLight.shadow.bias = -0.0003;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x9db8e8, 1.15);
    rimLight.position.set(-3.2, 1.9, -2.6);
    scene.add(rimLight);

    const fillLight = new THREE.DirectionalLight(0xffffff, 0.35);
    fillLight.position.set(-1.2, -1.4, 2.4);
    scene.add(fillLight);

    const gunGroup = new THREE.Group();
    scene.add(gunGroup);

    const fitCameraDistance = (aspect: number, length: number, gunHeight: number) => {
      const vFov = THREE.MathUtils.degToRad(camera.fov);
      const hFov = 2 * Math.atan(Math.tan(vFov / 2) * Math.max(0.4, aspect));
      const distH = (length / 2 + 0.3) / Math.tan(hFov / 2);
      const distV = (gunHeight / 2 + 0.36) / Math.tan(vFov / 2);
      return Math.max(distH, distV, 1.5);
    };

    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    const maxAnisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());

    // Prefer the high-detail textured first-person meshes (models/fp/*, rigid
    // Gun_<id> subtree + separate skinned arms) over the flat low-poly
    // models/weapons/* exports; fall back to the latter when unavailable.
    const loadGun = async (): Promise<{ wrap: THREE.Group; muzzleSocket?: THREE.Object3D }> => {
      const wrap = new THREE.Group();
      try {
        const gltf = await loader.loadAsync(`/assets/models/fp/${modelKey}.glb`);
        extraRoots.push(gltf.scene);
        const gun = gltf.scene.getObjectByName(`Gun_${modelKey}`);
        if (!gun) throw new Error('FP gun subtree missing');
        // Muzzle marker naming varies by model (MuzzleSocket on most rigs,
        // MuzzleDeviceTip / SuppressorTip on the AK platform).
        const muzzleSocket =
          gun.getObjectByName('MuzzleSocket') ??
          gun.getObjectByName('SuppressorTip') ??
          gun.getObjectByName('MuzzleDeviceTip');
        gunGroup.add(wrap);
        wrap.attach(gun);
        return { wrap, muzzleSocket };
      } catch {
        const gltf = await loader.loadAsync(`/assets/models/weapons/${modelKey}.glb`);
        extraRoots.push(gltf.scene);
        gunGroup.add(wrap);
        wrap.attach(gltf.scene);
        const muzzleSocket =
          wrap.getObjectByName('MuzzleSocket') ??
          wrap.getObjectByName('SuppressorTip') ??
          wrap.getObjectByName('MuzzleDeviceTip');
        return { wrap, muzzleSocket };
      }
    };

    loadGun()
      .then(({ wrap, muzzleSocket }) => {
        if (disposed) return;

        // Drop spare-magazine props: FP bind poses park a spare mag off-gun
        // for the reload animation, which looks like a detached part here.
        const spareProps: THREE.Object3D[] = [];
        wrap.traverse((obj) => {
          if (obj.name.startsWith('SpareMagazine')) spareProps.push(obj);
        });
        spareProps.forEach((obj) => obj.removeFromParent());

        // Keep the model's authored PBR materials intact (clamping metalness /
        // roughness made polymer look metallic-gold and wood look like steel).
        // Only raise texture sampling quality and let the env map do its job.
        wrap.traverse((obj) => {
          if (!(obj instanceof THREE.Mesh)) return;
          obj.castShadow = true;
          const mats = obj.material ? (Array.isArray(obj.material) ? obj.material : [obj.material]) : [];
          for (const mat of mats) {
            if (!mat) continue;
            const std = mat as THREE.MeshStandardMaterial;
            if ('envMapIntensity' in std) std.envMapIntensity = 0.85;
            const record = mat as unknown as Record<string, unknown>;
            for (const key of ['map', 'normalMap', 'roughnessMap', 'metalnessMap']) {
              const tex = record[key];
              if (tex instanceof THREE.Texture) tex.anisotropy = maxAnisotropy;
            }
            mat.needsUpdate = true;
          }
        });

        gunGroup.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(wrap);
        const size = box.getSize(new THREE.Vector3());
        const maxDim = Math.max(size.x, size.y, size.z, 0.001);
        wrap.scale.setScalar(FRAME_LENGTH / maxDim);

        // Broadside the longest axis to the camera…
        if (size.z > size.x) wrap.rotation.y = Math.PI / 2;
        gunGroup.updateMatrixWorld(true);

        // …then make sure the muzzle faces +X using the model's own socket.
        if (muzzleSocket) {
          const orientedBox = new THREE.Box3().setFromObject(wrap);
          const orientedCenter = orientedBox.getCenter(new THREE.Vector3());
          const muzzlePos = muzzleSocket.getWorldPosition(new THREE.Vector3());
          if (muzzlePos.x < orientedCenter.x) wrap.rotation.y += Math.PI;
          gunGroup.updateMatrixWorld(true);
        }

        const scaledBox = new THREE.Box3().setFromObject(wrap);
        const scaledSize = scaledBox.getSize(new THREE.Vector3());
        const center = scaledBox.getCenter(new THREE.Vector3());
        wrap.position.sub(center);
        gunGroup.updateMatrixWorld(true);

        const halfLength = scaledSize.x / 2;
        const floorY = scaledBox.min.y - center.y;

        // Ground shadow catcher + turntable ring fitted to this model's footprint.
        const ground = new THREE.Mesh(
          new THREE.PlaneGeometry(7, 7),
          new THREE.ShadowMaterial({ opacity: 0.34 }),
        );
        ground.rotation.x = -Math.PI / 2;
        ground.position.y = floorY - 0.002;
        ground.receiveShadow = true;
        scene.add(ground);

        const ringRadius = Math.max(0.3, halfLength * 0.92);
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(ringRadius * 0.975, ringRadius, 72),
          new THREE.MeshBasicMaterial({ color: 0xd6a34a, transparent: true, opacity: 0.32, side: THREE.DoubleSide }),
        );
        ring.rotation.x = -Math.PI / 2;
        ring.position.y = floorY + 0.001;
        scene.add(ring);

        // Tac laser anchored at the real muzzle (socket) — never floating mid-air.
        const laserGroup = new THREE.Group();
        const muzzleAnchor = muzzleSocket
          ? muzzleSocket.getWorldPosition(new THREE.Vector3())
          : new THREE.Vector3(halfLength, floorY + scaledSize.y * 0.72, 0);
        // Some markers sit slightly beyond the drawn geometry (e.g. the AK's
        // SuppressorTip) — clamp the emitter to the model's actual muzzle face.
        muzzleAnchor.x = Math.min(muzzleAnchor.x, halfLength);
        const beamLength = 0.5;
        const beamGeo = new THREE.CylinderGeometry(0.0035, 0.0035, beamLength, 8);
        beamGeo.rotateZ(Math.PI / 2);
        const beam = new THREE.Mesh(
          beamGeo,
          new THREE.MeshBasicMaterial({
            color: 0xff453a,
            transparent: true,
            opacity: 0.85,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          }),
        );
        beam.position.set(muzzleAnchor.x + beamLength / 2, muzzleAnchor.y, muzzleAnchor.z);
        const emitterDot = new THREE.Mesh(
          new THREE.SphereGeometry(0.011, 12, 12),
          new THREE.MeshBasicMaterial({ color: 0xff6b5e }),
        );
        emitterDot.position.copy(muzzleAnchor);
        laserGroup.add(beam, emitterDot);
        laserGroup.visible = (attachments['Tac Laser'] ?? 0) > 0;
        gunGroup.add(laserGroup);
        laserRef.current = laserGroup;

        // Frame the model for this container's aspect (fits phones and wide panels).
        const dist = fitCameraDistance(camera.aspect, scaledSize.x, scaledSize.y);
        const viewDir = new THREE.Vector3(1.55, 0.52, 1.9).normalize();
        camera.position.copy(viewDir.multiplyScalar(dist));
        controls.target.set(0, 0, 0);
        controls.minDistance = dist * 0.42;
        controls.maxDistance = dist * 2.4;
        controls.update();
        controls.saveState();

        setLoading(false);
      })
      .catch(() => {
        if (disposed) return;
        setLoading(false);
        setError(`3D model for ${weaponName} could not be loaded.`);
      });

    const resizeObserver = new ResizeObserver(() => {
      if (!container || disposed) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      // Refit framing on container resize only until the user takes over.
      if (!userInteractedRef.current && controlsRef.current) {
        const box = new THREE.Box3().setFromObject(gunGroup);
        if (!box.isEmpty()) {
          const size = box.getSize(new THREE.Vector3());
          const dist = fitCameraDistance(camera.aspect, size.x, size.y);
          const dir = camera.position.clone().sub(controls.target).normalize();
          camera.position.copy(controls.target).add(dir.multiplyScalar(dist));
          controls.minDistance = dist * 0.42;
          controls.maxDistance = dist * 2.4;
          controls.update();
          controls.saveState();
        }
      }
    });
    resizeObserver.observe(container);

    const animate = () => {
      if (disposed) return;
      controls.update();
      renderer.render(scene, camera);
      rafId = window.requestAnimationFrame(animate);
    };
    rafId = window.requestAnimationFrame(animate);

    return () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      controls.removeEventListener('start', markInteracted);
      controls.dispose();
      disposeObject(scene);
      extraRoots.forEach((root) => disposeObject(root));
      envTexture.dispose();
      pmrem.dispose();
      controlsRef.current = null;
      cameraRef.current = null;
      laserRef.current = null;
      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
    };
    // Model/retry drive scene creation; attachment toggles and spin are handled
    // by the lightweight effects above so changing the Gunsmith never reloads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modelKey, retryNonce]);

  const handleViewerKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const controls = controlsRef.current;
    const camera = cameraRef.current;
    if (!controls || !camera) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      userInteractedRef.current = true;
      const delta = e.key === 'ArrowRight' ? -0.18 : 0.18;
      const offset = camera.position.clone().sub(controls.target);
      offset.applyAxisAngle(UP_AXIS, delta);
      camera.position.copy(controls.target).add(offset);
      camera.lookAt(controls.target);
    } else if (e.key === 'Home') {
      e.preventDefault();
      userInteractedRef.current = false;
      controls.reset();
    }
  };

  const handleResetView = () => {
    userInteractedRef.current = false;
    controlsRef.current?.reset();
  };

  return (
    <div className="relative w-full h-[300px] sm:h-[340px] lg:h-[360px] bg-[#0B0C0F] border border-[#D6A34A]/25 overflow-hidden">
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(circle at 50% 54%, rgba(214, 163, 74, 0.13) 0%, rgba(11, 12, 15, 0) 70%)',
        }}
      />

      <div
        ref={containerRef}
        tabIndex={0}
        role="application"
        aria-label={`Interactive 3D model of ${weaponName}. Drag to rotate, scroll to zoom, or use the arrow keys. Press Home to reset the view.`}
        onKeyDown={handleViewerKeyDown}
        className="w-full h-full cursor-grab active:cursor-grabbing focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#D6A34A]"
      />

      {laserEnabled && !error && (
        <div className="absolute top-12 sm:top-2.5 left-3 inline-flex items-center gap-1.5 bg-[#0C0D10]/85 px-2 py-1 border border-red-400/40 text-[10px] font-tactical uppercase tracking-[0.18em] text-red-300 pointer-events-none">
          <span className="w-1.5 h-1.5 rounded-full bg-red-400 animate-pulse" aria-hidden="true" />
          Tac Laser Equipped
        </div>
      )}

      <div className="absolute top-2.5 right-3 bg-[#0C0D10]/85 px-2 py-1 border border-[#D6A34A]/30 text-[10px] font-tactical uppercase tracking-[0.18em] text-[#EBC06D] pointer-events-none">
        Interactive 3D // {weaponName}
      </div>

      {!loading && !error && (
        <div className="absolute bottom-2.5 left-3 right-3 flex items-end justify-between gap-2">
          <span className="hidden sm:inline-flex items-center gap-1.5 bg-[#0C0D10]/85 px-2 py-1.5 border border-[#F3F3F3]/10 text-[10px] font-tactical uppercase tracking-[0.18em] text-[#A0A3A8] pointer-events-none">
            Drag to rotate · Scroll to zoom · ←/→ keys
          </span>
          <span className="inline-flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSpinEnabled((v) => !v)}
              aria-pressed={spinEnabled}
              aria-label={spinEnabled ? 'Pause turntable rotation' : 'Resume turntable rotation'}
              className="inline-flex items-center gap-1.5 bg-[#0C0D10]/85 px-2.5 py-1.5 border border-[#F3F3F3]/15 hover:border-[#D6A34A] text-[10px] font-tactical uppercase tracking-[0.18em] text-[#F3F3F3] transition-colors"
            >
              {spinEnabled ? <Pause className="w-3 h-3 text-[#D6A34A]" /> : <Play className="w-3 h-3 text-[#D6A34A]" />}
              {spinEnabled ? 'Pause Spin' : 'Resume Spin'}
            </button>
            <button
              type="button"
              onClick={handleResetView}
              aria-label="Reset 3D view"
              className="inline-flex items-center gap-1.5 bg-[#0C0D10]/85 px-2.5 py-1.5 border border-[#F3F3F3]/15 hover:border-[#D6A34A] text-[10px] font-tactical uppercase tracking-[0.18em] text-[#F3F3F3] transition-colors"
            >
              <RotateCcw className="w-3 h-3 text-[#D6A34A]" />
              Reset View
            </button>
          </span>
        </div>
      )}

      {loading && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#0B0C0F]/85">
          <span
            className="block w-9 h-9 rounded-full border-2 border-[#D6A34A]/25 border-t-[#D6A34A] animate-spin"
            aria-hidden="true"
          />
          <span className="text-xs font-tactical uppercase tracking-[0.2em] text-[#D6A34A]">
            Loading 3D weapon model // {weaponName}…
          </span>
        </div>
      )}

      {error && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-[#0B0C0F]/92 px-4 text-center">
          <p className="text-xs font-tactical uppercase tracking-[0.16em] text-[#A0A3A8] max-w-sm">{error}</p>
          <button
            type="button"
            onClick={() => setRetryNonce((n) => n + 1)}
            className="af-btn-secondary px-4 py-2 text-xs"
          >
            Retry
          </button>
        </div>
      )}
    </div>
  );
};
