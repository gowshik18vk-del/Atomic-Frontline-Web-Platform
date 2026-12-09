import React, { useEffect, useRef } from 'react';
import { useMotionPreferences } from './useMotionPreferences';

interface TacticalCanvasBackdropProps {
  className?: string;
  intensity?: 'hero' | 'subtle';
}

interface EmberMote {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  gold: boolean;
}

interface TracerVector {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  progress: number;
  speed: number;
}

export const TacticalCanvasBackdrop: React.FC<TacticalCanvasBackdropProps> = ({
  className = '',
  intensity = 'hero',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const { reducedMotion } = useMotionPreferences();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || reducedMotion) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let width = 0;
    let height = 0;
    let mouseX = 0.5;
    let mouseY = 0.5;

    const moteCount = intensity === 'hero' ? 38 : 18;
    const motes: EmberMote[] = [];
    const tracers: TracerVector[] = [];

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
      const rect = canvas.getBoundingClientRect();
      width = Math.max(1, rect.width);
      height = Math.max(1, rect.height);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const seed = () => {
      motes.length = 0;
      for (let i = 0; i < moteCount; i++) {
        motes.push({
          x: Math.random() * width,
          y: Math.random() * height,
          vx: (Math.random() - 0.35) * 0.25,
          vy: -0.15 - Math.random() * 0.35,
          size: 0.8 + Math.random() * 1.8,
          alpha: 0.12 + Math.random() * 0.35,
          gold: Math.random() > 0.32,
        });
      }
      tracers.length = 0;
      const tracerCount = intensity === 'hero' ? 4 : 2;
      for (let i = 0; i < tracerCount; i++) {
        tracers.push({
          x1: Math.random() * width,
          y1: Math.random() * height,
          x2: Math.random() * width,
          y2: Math.random() * height,
          progress: Math.random(),
          speed: 0.002 + Math.random() * 0.0025,
        });
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      mouseX = e.clientX / Math.max(1, window.innerWidth);
      mouseY = e.clientY / Math.max(1, window.innerHeight);
    };

    resize();
    seed();
    window.addEventListener('resize', resize);
    window.addEventListener('pointermove', onPointerMove, { passive: true });

    let tick = 0;
    const draw = () => {
      tick += 0.012;
      ctx.clearRect(0, 0, width, height);

      // Subtle mouse-reactive topographic radar ring
      const cx = width * (0.64 + (mouseX - 0.5) * 0.03);
      const cy = height * (0.48 + (mouseY - 0.5) * 0.03);
      const baseRadius = Math.min(width, height) * 0.36;

      ctx.save();
      ctx.strokeStyle = 'rgba(214, 163, 74, 0.075)';
      ctx.lineWidth = 1;
      for (let r = 1; r <= 3; r++) {
        ctx.beginPath();
        ctx.arc(cx, cy, baseRadius * (0.45 * r), 0, Math.PI * 2);
        ctx.stroke();
      }

      // Rotating precision arc
      ctx.strokeStyle = 'rgba(214, 163, 74, 0.22)';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.arc(cx, cy, baseRadius * 0.9, tick * 0.35, tick * 0.35 + Math.PI * 0.28);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(cx, cy, baseRadius * 1.15, -tick * 0.2, -tick * 0.2 + Math.PI * 0.18);
      ctx.stroke();
      ctx.restore();

      // Subtle ballistic trajectory vectors
      for (const tr of tracers) {
        tr.progress += tr.speed;
        if (tr.progress >= 1.25) {
          tr.progress = 0;
          tr.x1 = Math.random() * width;
          tr.y1 = Math.random() * height;
          tr.x2 = tr.x1 + (Math.random() - 0.5) * width * 0.45;
          tr.y2 = tr.y1 + (Math.random() - 0.5) * height * 0.35;
        }
        const head = Math.min(1, tr.progress);
        const tail = Math.max(0, tr.progress - 0.25);
        if (head > tail) {
          const sx = tr.x1 + (tr.x2 - tr.x1) * tail;
          const sy = tr.y1 + (tr.y2 - tr.y1) * tail;
          const ex = tr.x1 + (tr.x2 - tr.x1) * head;
          const ey = tr.y1 + (tr.y2 - tr.y1) * head;
          const grad = ctx.createLinearGradient(sx, sy, ex, ey);
          grad.addColorStop(0, 'rgba(214, 163, 74, 0)');
          grad.addColorStop(1, 'rgba(235, 192, 109, 0.24)');
          ctx.strokeStyle = grad;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(ex, ey);
          ctx.stroke();
        }
      }

      // Drifting ash / amber embers
      for (const m of motes) {
        m.x += m.vx + (mouseX - 0.5) * 0.12;
        m.y += m.vy;
        if (m.y < -10) {
          m.y = height + 10;
          m.x = Math.random() * width;
        }
        if (m.x < -10) m.x = width + 10;
        if (m.x > width + 10) m.x = -10;

        ctx.fillStyle = m.gold
          ? `rgba(214, 163, 74, ${m.alpha})`
          : `rgba(243, 243, 243, ${m.alpha * 0.55})`;
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.size, 0, Math.PI * 2);
        ctx.fill();
      }

      rafId = window.requestAnimationFrame(draw);
    };

    rafId = window.requestAnimationFrame(draw);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onPointerMove);
    };
  }, [intensity, reducedMotion]);

  if (reducedMotion) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 w-full h-full ${className}`}
    />
  );
};
