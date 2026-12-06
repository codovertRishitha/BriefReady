import { motion, useMotionValue, useReducedMotion, useSpring, useTransform } from 'framer-motion';
import { AlertTriangle, CheckCircle2, GitBranch, HelpCircle, Sparkles } from 'lucide-react';
import React, { useEffect, useRef } from 'react';

/**
 * Interactive 3D Canvas + Depth-Layered Framer Motion Hero Visual.
 * Renders a real-time 3D rotating icosahedron/orbital particle field on HTML5 Canvas
 * paired with mouse-reactive 3D perspective cards.
 * Also supports an optional VITE_SPLINE_SCENE_URL if provided.
 */
export function HeroScene3D() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const shouldReduceMotion = useReducedMotion();

  const mouseX = useMotionValue(0);
  const mouseY = useMotionValue(0);

  const rotateX = useSpring(useTransform(mouseY, [-240, 240], [12, -12]), {
    stiffness: 140,
    damping: 22,
  });
  const rotateY = useSpring(useTransform(mouseX, [-240, 240], [-14, 14]), {
    stiffness: 140,
    damping: 22,
  });

  // Real-time 3D wireframe polyhedron & orbital particles on Canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId = 0;
    let angleX = 0.4;
    let angleY = 0.2;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      canvas.width = rect.width * dpr;
      canvas.height = rect.height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    // Generate 3D sphere/orbital nodes
    const phi = (1 + Math.sqrt(5)) / 2;
    const rawVerts: Array<[number, number, number]> = [
      [-1, phi, 0], [1, phi, 0], [-1, -phi, 0], [1, -phi, 0],
      [0, -1, phi], [0, 1, phi], [0, -1, -phi], [0, 1, -phi],
      [phi, 0, -1], [phi, 0, 1], [-phi, 0, -1], [-phi, 0, 1],
    ];
    const verts = rawVerts.map(([x, y, z]) => {
      const len = Math.hypot(x, y, z);
      return [x / len, y / len, z / len] as [number, number, number];
    });

    const edges: Array<[number, number]> = [];
    for (let i = 0; i < verts.length; i++) {
      for (let j = i + 1; j < verts.length; j++) {
        const d = Math.hypot(
          verts[i][0] - verts[j][0],
          verts[i][1] - verts[j][1],
          verts[i][2] - verts[j][2]
        );
        if (d < 1.15) edges.push([i, j]);
      }
    }

    const particles = Array.from({ length: 28 }, (_, idx) => ({
      theta: (idx / 28) * Math.PI * 2,
      radius: 140 + (idx % 4) * 24,
      yOffset: ((idx % 5) - 2) * 18,
      speed: 0.004 + (idx % 3) * 0.002,
      size: 1.5 + (idx % 3) * 0.8,
    }));

    const draw = () => {
      const rect = canvas.getBoundingClientRect();
      const w = rect.width;
      const h = rect.height;
      ctx.clearRect(0, 0, w, h);

      const cx = w / 2;
      const cy = h / 2;
      const scale = Math.min(w, h) * 0.34;

      if (!shouldReduceMotion) {
        angleY += 0.0055;
        angleX += 0.0025;
      }

      const cosX = Math.cos(angleX);
      const sinX = Math.sin(angleX);
      const cosY = Math.cos(angleY);
      const sinY = Math.sin(angleY);

      const project = ([x, y, z]: [number, number, number]) => {
        const x1 = x * cosY - z * sinY;
        const z1 = z * cosY + x * sinY;
        const y2 = y * cosX - z1 * sinX;
        const z2 = z1 * cosX + y * sinX;
        const perspective = 3.2 / (3.2 - z2);
        return {
          x: cx + x1 * scale * perspective,
          y: cy + y2 * scale * perspective,
          z: z2,
        };
      };

      const projected = verts.map(project);

      // Draw wireframe edges
      edges.forEach(([i, j]) => {
        const a = projected[i];
        const b = projected[j];
        const depthAlpha = Math.max(0.08, Math.min(0.45, ((a.z + b.z) / 2 + 1) * 0.22));
        ctx.strokeStyle = `rgba(99, 102, 241, ${depthAlpha})`;
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      });

      // Draw vertices
      projected.forEach((p) => {
        const alpha = Math.max(0.25, Math.min(0.9, (p.z + 1) * 0.45));
        ctx.fillStyle = `rgba(129, 140, 248, ${alpha})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 2.8, 0, Math.PI * 2);
        ctx.fill();
      });

      // Draw orbital particles
      particles.forEach((pt) => {
        if (!shouldReduceMotion) pt.theta += pt.speed;
        const px = cx + Math.cos(pt.theta) * pt.radius;
        const py = cy + Math.sin(pt.theta) * (pt.radius * 0.36) + pt.yOffset;
        const front = Math.sin(pt.theta) > 0;
        ctx.fillStyle = front ? 'rgba(99, 102, 241, 0.55)' : 'rgba(16, 185, 129, 0.35)';
        ctx.beginPath();
        ctx.arc(px, py, pt.size, 0, Math.PI * 2);
        ctx.fill();
      });

      animId = requestAnimationFrame(draw);
    };

    animId = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', resize);
    };
  }, [shouldReduceMotion]);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    mouseX.set(e.clientX - rect.left - rect.width / 2);
    mouseY.set(e.clientY - rect.top - rect.height / 2);
  };

  const handleMouseLeave = () => {
    mouseX.set(0);
    mouseY.set(0);
  };

  return (
    <div
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      className="relative flex h-[430px] w-full items-center justify-center [perspective:1200px] sm:h-[470px]"
    >
      {/* 3D Canvas Backdrop */}
      <canvas
        ref={canvasRef}
        className="pointer-events-none absolute inset-0 h-full w-full opacity-85"
      />

      {/* Ambient multi-stop glow */}
      <div className="pointer-events-none absolute inset-12 rounded-full bg-gradient-to-tr from-brand-500/20 via-indigo-400/10 to-emerald-400/15 blur-3xl" />

      <motion.div
        style={{ rotateX, rotateY, transformStyle: 'preserve-3d' }}
        initial={{ opacity: 0, scale: 0.94, y: 18 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.55, ease: 'easeOut' }}
        className="relative w-full max-w-[440px]"
      >
        {/* Main floating brief card */}
        <div className="relative overflow-hidden rounded-2xl border border-line-strong/70 bg-surface-elevated/90 p-5 shadow-card backdrop-blur-xl">
          {/* Animated scanning shimmer */}
          {!shouldReduceMotion && (
            <motion.div
              animate={{ x: ['-100%', '200%'] }}
              transition={{ duration: 3.4, repeat: Infinity, repeatDelay: 2.2, ease: 'easeInOut' }}
              className="pointer-events-none absolute inset-y-0 w-1/2 bg-gradient-to-r from-transparent via-brand-500/10 to-transparent"
            />
          )}

          <div className="flex items-center justify-between border-b border-line pb-3">
            <div className="flex items-center gap-2">
              <span className="flex h-6 w-6 items-center justify-center rounded-md bg-brand-600 text-white shadow-sm">
                <Sparkles className="h-3.5 w-3.5" />
              </span>
              <span className="text-xs font-semibold tracking-tight text-ink">
                BriefReady Analysis Engine
              </span>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
              Precision Mode
            </span>
          </div>

          <div className="mt-3.5 space-y-3">
            <div className="rounded-xl border border-line bg-surface-subtle/70 p-3">
              <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                Incoming Client Request
              </p>
              <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                &ldquo;Build a modern e-commerce website for my clothing brand. Payment
                integration, admin panel, need it ASAP...&rdquo;
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <motion.div
                whileHover={{ y: -2 }}
                className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-2.5"
              >
                <div className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span className="text-[11px] font-medium">Confirmed</span>
                </div>
                <p className="mt-1 text-xl font-bold text-ink">3</p>
              </motion.div>

              <motion.div
                whileHover={{ y: -2 }}
                className="rounded-xl border border-amber-500/25 bg-amber-500/10 p-2.5"
              >
                <div className="flex items-center gap-1 text-amber-600 dark:text-amber-400">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  <span className="text-[11px] font-medium">Unclear</span>
                </div>
                <p className="mt-1 text-xl font-bold text-ink">4</p>
              </motion.div>

              <motion.div
                whileHover={{ y: -2 }}
                className="rounded-xl border border-rose-500/25 bg-rose-500/10 p-2.5"
              >
                <div className="flex items-center gap-1 text-rose-600 dark:text-rose-400">
                  <HelpCircle className="h-3.5 w-3.5" />
                  <span className="text-[11px] font-medium">Missing</span>
                </div>
                <p className="mt-1 text-xl font-bold text-ink">4</p>
              </motion.div>
            </div>
          </div>
        </div>

        {/* Floating 3D satellite node: Dependency */}
        <motion.div
          animate={shouldReduceMotion ? undefined : { y: [0, -8, 0] }}
          transition={{ duration: 3.6, repeat: Infinity, ease: 'easeInOut' }}
          style={{ transform: 'translateZ(56px)' }}
          className="absolute -right-5 -top-7 hidden rounded-xl border border-brand-500/30 bg-surface-elevated/95 p-3 shadow-card backdrop-blur-md sm:block"
        >
          <div className="flex items-center gap-2">
            <span className="flex h-5 w-5 items-center justify-center rounded-md bg-brand-500/15 text-brand-500">
              <GitBranch className="h-3 w-3" />
            </span>
            <span className="text-xs font-semibold text-ink">Dependency Impact</span>
          </div>
          <p className="mt-1 text-[11px] text-ink-secondary">
            Payment Provider → Checkout, Refunds
          </p>
        </motion.div>

        {/* Floating 3D satellite node: Philosophy */}
        <motion.div
          animate={shouldReduceMotion ? undefined : { y: [0, 8, 0] }}
          transition={{ duration: 4.2, repeat: Infinity, ease: 'easeInOut', delay: 0.4 }}
          style={{ transform: 'translateZ(48px)' }}
          className="absolute -bottom-7 -left-5 hidden rounded-xl border border-emerald-500/30 bg-surface-elevated/95 px-3.5 py-2.5 shadow-card backdrop-blur-md sm:block"
        >
          <p className="text-[11px] font-medium text-ink">
            ✦ Never turn an assumption into a commitment
          </p>
        </motion.div>
      </motion.div>
    </div>
  );
}
