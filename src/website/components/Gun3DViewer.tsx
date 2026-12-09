import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { RotateCw } from 'lucide-react';
import { useMotionPreferences } from '../motion/useMotionPreferences';

interface Gun3DViewerProps {
  modelKey: string;
  weaponName: string;
  attachments: Record<string, number>;
}

export const Gun3DViewer: React.FC<Gun3DViewerProps> = ({
  modelKey,
  weaponName,
  attachments,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const { reducedMotion } = useMotionPreferences();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let disposed = false;
    let rafId = 0;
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
    renderer.toneMappingExposure = 1.25;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();

    const camera = new THREE.PerspectiveCamera(34, width / height, 0.05, 50);
    camera.position.set(1.65, 0.42, 1.85);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.enablePan = false;
    controls.minDistance = 1.1;
    controls.maxDistance = 3.8;
    controls.autoRotate = !reducedMotion;
    controls.autoRotateSpeed = 1.15;

    // Studio 3-point tactical lighting (champagne gold key + cool steel rim)
    const hemi = new THREE.HemisphereLight(0xeef2f7, 0x1a1c22, 1.35);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffdfb0, 2.6);
    keyLight.position.set(3, 4, 3);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x8cb4e8, 1.75);
    rimLight.position.set(-3.5, 2.2, -2.5);
    scene.add(rimLight);

    const fillLight = new THREE.DirectionalLight(0xd6a34a, 0.9);
    fillLight.position.set(0, -2.5, 2);
    scene.add(fillLight);

    // Subtle tactical turntable ring
    const ringGeo = new THREE.RingGeometry(0.72, 0.74, 64);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xd6a34a,
      transparent: true,
      opacity: 0.25,
      side: THREE.DoubleSide,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = -0.34;
    scene.add(ring);

    const gunGroup = new THREE.Group();
    scene.add(gunGroup);

    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);

    loader
      .loadAsync(`/assets/models/weapons/${modelKey}.glb`)
      .then((gltf) => {
        if (disposed) return;
        const root = gltf.scene;

        // Normalize materials for clean PBR studio readability
        root.traverse((obj) => {
          if (!(obj instanceof THREE.Mesh)) return;
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of mats) {
            if (!m) continue;
            if (m.transmission > 0) {
              m.transmission = 0;
              m.transparent = true;
              m.opacity = Math.min(m.opacity ?? 1, 0.35);
              m.depthWrite = false;
            }
            if ('metalness' in m && typeof m.metalness === 'number') {
              m.metalness = Math.min(0.85, Math.max(0.35, m.metalness));
            }
            if ('roughness' in m && typeof m.roughness === 'number') {
              m.roughness = Math.max(0.26, Math.min(0.75, m.roughness));
            }
            m.needsUpdate = true;
          }
        });

        // Auto-center and fit weapon into studio frame
        root.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(root);
        const size = box.getSize(new THREE.Vector3());
        const maxDim = Math.max(size.x, size.y, size.z, 0.001);
        const scale = 1.65 / maxDim;
        root.scale.setScalar(scale);

        // Rotate so longest horizontal axis faces broadside to camera
        if (size.z > size.x) {
          root.rotation.y = Math.PI / 2;
        }

        root.updateMatrixWorld(true);
        const scaledBox = new THREE.Box3().setFromObject(root);
        const center = scaledBox.getCenter(new THREE.Vector3());
        root.position.sub(center);

        gunGroup.add(root);

        // Procedural Tac Laser dot accent when Tac Laser is enabled
        if ((attachments['Tac Laser'] ?? 0) > 0) {
          const laserGeo = new THREE.CylinderGeometry(0.003, 0.003, 0.65, 8);
          laserGeo.rotateZ(Math.PI / 2);
          const laserMat = new THREE.MeshBasicMaterial({
            color: 0xff3b2f,
            transparent: true,
            opacity: 0.72,
          });
          const beam = new THREE.Mesh(laserGeo, laserMat);
          beam.position.set(0.75, 0.02, 0.03);
          gunGroup.add(beam);
        }

        setLoading(false);
      })
      .catch(() => {
        if (disposed) return;
        setLoading(false);
        setError(`3D model (${modelKey}.glb) could not be loaded.`);
      });

    const onResize = () => {
      if (!container || disposed) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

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
      window.removeEventListener('resize', onResize);
      controls.dispose();
      renderer.dispose();
    };
  }, [modelKey, attachments, reducedMotion]);

  return (
    <div className="relative w-full h-64 sm:h-72 bg-[#0B0C0F] border border-[#D6A34A]/25 overflow-hidden">
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(circle at 50% 52%, rgba(214, 163, 74, 0.14) 0%, rgba(11, 12, 15, 0) 68%)',
        }}
      />

      <div ref={containerRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

      {loading && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#0B0C0F]/80 text-xs font-tactical uppercase tracking-[0.2em] text-[#D6A34A]">
          LOADING 3D WEAPON MODEL // {weaponName}...
        </div>
      )}

      {error && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#0B0C0F]/90 text-xs font-tactical uppercase tracking-[0.16em] text-[#A0A3A8] px-4 text-center">
          {error}
        </div>
      )}

      <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between text-[10px] font-tactical uppercase tracking-[0.18em] text-[#A0A3A8] pointer-events-none">
        <span className="inline-flex items-center gap-1.5 bg-[#0C0D10]/80 px-2 py-1 border border-[#F3F3F3]/10">
          <RotateCw className="w-3 h-3 text-[#D6A34A]" />
          DRAG TO INSPECT 360°
        </span>
        <span className="bg-[#0C0D10]/80 px-2 py-1 border border-[#D6A34A]/30 text-[#EBC06D]">
          LIVE 3D // {modelKey.toUpperCase()}.GLB
        </span>
      </div>
    </div>
  );
};
