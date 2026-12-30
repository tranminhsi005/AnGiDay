import { useEffect, useRef } from 'react';

interface EffectsCanvasProps {
  rain: boolean;
  celebrateTrigger: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  rotation: number;
  vRot: number;
  color: string;
  shape: 'confetti' | 'spark' | 'ring';
  life: number;
  maxLife: number;
}

const CONFETTI_COLORS = ['#fb923c', '#f59e0b', '#fef08a', '#0f766e', '#5eead4', '#fff8ef', '#ea580c'];

function spawnBurst(
  out: Particle[],
  originX: number,
  originY: number,
  count: number,
  speedScale: number,
) {
  for (let i = 0; i < count; i += 1) {
    const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
    const speed = (5 + Math.random() * 14) * speedScale;
    const maxLife = 55 + Math.floor(Math.random() * 45);
    const roll = i % 10;
    out.push({
      x: originX,
      y: originY,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 4.5 * speedScale,
      size: roll === 0 ? 7 + Math.random() * 5 : 5 + Math.random() * 6,
      rotation: Math.random() * Math.PI * 2,
      vRot: (Math.random() - 0.5) * 0.28,
      color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
      shape: roll === 0 ? 'ring' : roll < 5 ? 'spark' : 'confetti',
      life: maxLife,
      maxLife,
    });
  }
}

export function EffectsCanvas({ rain, celebrateTrigger }: EffectsCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const particlesRef = useRef<Particle[]>([]);
  const rainRef = useRef(rain);
  const rafRef = useRef(0);
  const prevTriggerRef = useRef(celebrateTrigger);

  const ensureLoopRef = useRef<() => void>(() => {});

  useEffect(() => {
    rainRef.current = rain;
    if (rain) {
      ensureLoopRef.current();
    }
  }, [rain]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reduceQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    let width = 0;
    let height = 0;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener('resize', resize, { passive: true });

    const drawFrame = () => {
      rafRef.current = 0;
      if (reduceQuery.matches) {
        particlesRef.current = [];
        ctx.clearRect(0, 0, width, height);
        return;
      }

      ctx.clearRect(0, 0, width, height);

      if (rainRef.current) {
        const now = performance.now() * 0.72;
        ctx.strokeStyle = 'rgba(96, 165, 250, 0.42)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        for (let i = 0; i < 95; i += 1) {
          const speed = 0.85 + (i % 4) * 0.22;
          const x = ((i * 137.5 + now * 0.14) % (width + 80)) - 40;
          const y = (i * 97.3 + now * speed) % (height + 40) - 20;
          const len = 14 + (i % 3) * 7;
          ctx.moveTo(x, y);
          ctx.lineTo(x - len * 0.22, y + len);
        }
        ctx.stroke();

        ctx.strokeStyle = 'rgba(186, 230, 253, 0.26)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let i = 0; i < 55; i += 1) {
          const speed = 1.35 + (i % 3) * 0.2;
          const x = ((i * 211.7 + now * 0.2) % (width + 80)) - 40;
          const y = (i * 151.1 + now * speed) % (height + 40) - 20;
          ctx.moveTo(x, y);
          ctx.lineTo(x - 4, y + 22);
        }
        ctx.stroke();
      }

      const alive: Particle[] = [];
      for (const p of particlesRef.current) {
        p.life -= 1;
        if (p.life <= 0) continue;

        p.x += p.vx;
        p.y += p.vy;
        p.vx *= 0.985;
        p.vy += 0.34;
        p.rotation += p.vRot;

        const alpha = Math.min(1, p.life / (p.maxLife * 0.4));
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);

        if (p.shape === 'confetti') {
          ctx.fillStyle = p.color;
          ctx.fillRect(-p.size, -p.size * 0.45, p.size * 2, p.size * 0.9);
        } else if (p.shape === 'spark') {
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.moveTo(0, -p.size);
          ctx.lineTo(p.size * 0.35, -p.size * 0.35);
          ctx.lineTo(p.size, 0);
          ctx.lineTo(p.size * 0.35, p.size * 0.35);
          ctx.lineTo(0, p.size);
          ctx.lineTo(-p.size * 0.35, p.size * 0.35);
          ctx.lineTo(-p.size, 0);
          ctx.lineTo(-p.size * 0.35, -p.size * 0.35);
          ctx.closePath();
          ctx.fill();
        } else {
          ctx.strokeStyle = p.color;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(0, 0, p.size * 0.75, 0, Math.PI * 2);
          ctx.stroke();
        }

        ctx.restore();
        alive.push(p);
      }
      particlesRef.current = alive;

      if (alive.length > 0 || rainRef.current) {
        rafRef.current = window.requestAnimationFrame(drawFrame);
      }
    };

    const ensureLoop = () => {
      if (reduceQuery.matches) return;
      if (!rafRef.current) {
        rafRef.current = window.requestAnimationFrame(drawFrame);
      }
    };

    ensureLoopRef.current = ensureLoop;
    if (rainRef.current) {
      ensureLoop();
    }

    return () => {
      window.removeEventListener('resize', resize);
      if (rafRef.current) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = 0;
      }
      ensureLoopRef.current = () => {};
    };
  }, []);

  useEffect(() => {
    if (celebrateTrigger <= prevTriggerRef.current) return;
    prevTriggerRef.current = celebrateTrigger;

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const w = window.innerWidth;
    const h = window.innerHeight;
    spawnBurst(particlesRef.current, w * 0.5, h * 0.45, 76, 1.0);
    spawnBurst(particlesRef.current, w * 0.16, h * 0.85, 28, 1.15);
    spawnBurst(particlesRef.current, w * 0.84, h * 0.85, 28, 1.15);
    ensureLoopRef.current();
  }, [celebrateTrigger]);

  return <canvas ref={canvasRef} className="effects-canvas" aria-hidden="true" />;
}
